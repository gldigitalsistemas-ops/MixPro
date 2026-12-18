"use client";

/**
 * Projetos salvos no próprio aparelho (IndexedDB). Tudo que a pessoa começa no Estúdio ou no VS vira um projeto:
 * o arquivo original, as escolhas da edição e (no VS) as pistas separadas. Se ela fechar o app, a página cair
 * ou o celular ficar sem memória, o projeto continua em Meus projetos por LOCAL_RETENTION_DAYS desde a última
 * mudança. Nada daqui vai para o servidor.
 *
 * Estrutura: "meta" guarda o cartão de cada projeto (pequeno, para listar rápido) e "parts" guarda as partes
 * pesadas com a chave "<id>:<parte>" (Estúdio: "file" e "state"; VS: "vs"). Assim, salvar uma escolha não
 * regrava o vídeo.
 */
import { byRecent, isExpired, newProjectId, oldestEvictable, toEvict, type LocalProjectMeta, type LocalProjectType } from "./rules";

const DB = "mixpro-projects";
const META = "meta";
const PARTS = "parts";
export const PROJECTS_EVENT = "mixpro:projects";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      if (!db.objectStoreNames.contains(PARTS)) db.createObjectStore(PARTS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new DOMException("abortado", "AbortError"));
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

const partRange = (id: string) => IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);

function changed() {
  try {
    window.dispatchEvent(new Event(PROJECTS_EVENT));
  } catch {}
}

const isQuota = (e: unknown) => e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);

/** Pede ao navegador para não apagar os dados do app quando faltar espaço (uma vez). */
let persistAsked = false;
function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {}
}

async function allMeta(db: IDBDatabase): Promise<LocalProjectMeta[]> {
  const t = db.transaction(META, "readonly");
  return (await req(t.objectStore(META).getAll())) as LocalProjectMeta[];
}

async function remove(db: IDBDatabase, ids: string[]) {
  if (!ids.length) return;
  const t = db.transaction([META, PARTS], "readwrite");
  for (const id of ids) {
    t.objectStore(META).delete(id);
    t.objectStore(PARTS).delete(partRange(id));
  }
  await done(t);
}

/** Lista os projetos (mais recente primeiro) e apaga os vencidos. */
export async function listProjects(type?: LocalProjectType): Promise<LocalProjectMeta[]> {
  try {
    await migrateLegacy();
    const list = await withDb(async (db) => {
      const all = await allMeta(db);
      const now = Date.now();
      const expired = all.filter((m) => isExpired(m, now)).map((m) => m.id);
      await remove(db, expired).catch(() => {});
      return all.filter((m) => !expired.includes(m.id));
    });
    return byRecent(type ? list.filter((m) => m.type === type) : list);
  } catch {
    return [];
  }
}

export async function getProject(id: string): Promise<LocalProjectMeta | null> {
  try {
    const m = await withDb(async (db) => (await req(db.transaction(META, "readonly").objectStore(META).get(id))) as LocalProjectMeta | undefined);
    return m && !isExpired(m, Date.now()) ? m : null;
  } catch {
    return null;
  }
}

export async function getPart<T>(id: string, part: string): Promise<T | null> {
  try {
    return await withDb(async (db) => ((await req(db.transaction(PARTS, "readonly").objectStore(PARTS).get(`${id}:${part}`))) as T | undefined) ?? null);
  } catch {
    return null;
  }
}

/** Grava partes e atualiza o cartão numa transação só. Sem espaço: apaga o projeto mais antigo (nunca este) e tenta de novo. */
async function write(meta: LocalProjectMeta, parts: Record<string, unknown>): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await withDb(async (db) => {
        const t = db.transaction([META, PARTS], "readwrite");
        for (const [k, v] of Object.entries(parts)) t.objectStore(PARTS).put(v, `${meta.id}:${k}`);
        t.objectStore(META).put(meta, meta.id);
        await done(t);
      });
      return;
    } catch (e) {
      if (!isQuota(e) || attempt >= 6) throw e;
      const victim = await withDb(async (db) => oldestEvictable(await allMeta(db), meta.id));
      if (!victim) throw e;
      await withDb((db) => remove(db, [victim]));
    }
  }
}

/** Cria um projeto (ou continua o do mesmo arquivo, se ainda existir). Devolve o id, ou o erro (sem espaço, modo privado). */
export async function createProject(
  input: { type: LocalProjectType; title: string; media?: "audio" | "video"; fileKey?: string },
  parts: Record<string, unknown>,
): Promise<{ id: string } | { error: Error }> {
  try {
    askPersist();
    await migrateLegacy();
    const now = Date.now();
    const existing = await withDb(allMeta);
    const same = input.fileKey ? existing.find((m) => m.type === input.type && m.fileKey === input.fileKey && !isExpired(m, now)) : undefined;
    const meta: LocalProjectMeta = { id: same?.id ?? newProjectId(), type: input.type, title: input.title, media: input.media, fileKey: input.fileKey, createdAt: same?.createdAt ?? now, updatedAt: now };
    if (!same) await withDb((db) => remove(db, toEvict(existing, input.type, now)));
    await write(meta, parts);
    changed();
    return { id: meta.id };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}

/** Atualiza partes de um projeto existente (e a data, que renova o prazo). */
export async function updateProject(id: string, parts: Record<string, unknown>): Promise<Error | null> {
  try {
    const meta = await getProject(id);
    if (!meta) return new Error("projeto não encontrado");
    await write({ ...meta, updatedAt: Date.now() }, parts);
    changed();
    return null;
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
}

export async function deleteProject(id: string): Promise<void> {
  try {
    await withDb((db) => remove(db, [id]));
    changed();
  } catch {}
}

// ── formato antigo (um projeto só por tipo): passa para a lista uma vez ──

const MIGRATED = "mixpro.projects.migrated";
let migrating: Promise<void> | null = null;

function legacyGet(dbName: string, store: string, key: string): Promise<unknown> {
  return new Promise((resolve) => {
    const r = indexedDB.open(dbName);
    r.onupgradeneeded = () => {
      // o banco antigo não existia: não cria nada
      r.transaction?.abort();
    };
    r.onerror = () => resolve(undefined);
    r.onsuccess = () => {
      const db = r.result;
      try {
        if (!db.objectStoreNames.contains(store)) {
          db.close();
          return resolve(undefined);
        }
        const g = db.transaction(store, "readonly").objectStore(store).get(key);
        g.onsuccess = () => {
          db.close();
          resolve(g.result);
        };
        g.onerror = () => {
          db.close();
          resolve(undefined);
        };
      } catch {
        db.close();
        resolve(undefined);
      }
    };
  });
}

function legacyClear(dbName: string, store: string, keys: string[]): Promise<void> {
  return new Promise((resolve) => {
    const r = indexedDB.open(dbName);
    r.onupgradeneeded = () => r.transaction?.abort();
    r.onerror = () => resolve();
    r.onsuccess = () => {
      const db = r.result;
      try {
        if (!db.objectStoreNames.contains(store)) {
          db.close();
          return resolve();
        }
        const t = db.transaction(store, "readwrite");
        for (const k of keys) t.objectStore(store).delete(k);
        t.oncomplete = t.onerror = t.onabort = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    };
  });
}

async function migrateOnce(): Promise<void> {
  if (localStorage.getItem(MIGRATED)) return;
  const now = Date.now();
  const file = (await legacyGet("mixpro", "session", "file")) as { file?: File; savedAt?: number } | undefined;
  const legacyCur = (await legacyGet("mixpro", "session", "current")) as { file?: File; savedAt?: number; state?: unknown } | undefined;
  const state = (await legacyGet("mixpro", "session", "state")) as { state?: unknown; savedAt?: number } | undefined;
  const f = file?.file ?? legacyCur?.file;
  const savedAt = Math.max(file?.savedAt ?? legacyCur?.savedAt ?? 0, state?.savedAt ?? 0);
  if (f && !isExpired({ updatedAt: savedAt }, now)) {
    const id = newProjectId();
    await write(
      { id, type: "estudio", title: f.name, media: f.type.startsWith("video") ? "video" : "audio", createdAt: savedAt, updatedAt: savedAt },
      { file: f, state: state?.state ?? legacyCur?.state ?? null },
    ).catch(() => {});
  }
  const vs = (await legacyGet("mixpro-vs", "vs", "last")) as { name?: string; key?: string; savedAt?: number; stems?: unknown } | undefined;
  if (vs?.stems && vs.savedAt && !isExpired({ updatedAt: vs.savedAt }, now)) {
    await write({ id: newProjectId(), type: "vs", title: vs.name ?? "VS", fileKey: vs.key, createdAt: vs.savedAt, updatedAt: vs.savedAt }, { vs }).catch(() => {});
  }
  await legacyClear("mixpro", "session", ["file", "state", "current"]);
  await legacyClear("mixpro-vs", "vs", ["last", "meta"]);
  localStorage.setItem(MIGRATED, "1");
}

function migrateLegacy(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  migrating ??= migrateOnce().catch(() => {});
  return migrating;
}
