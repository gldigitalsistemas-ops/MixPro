import { test } from "node:test";
import assert from "node:assert/strict";
import { daysLeft, isExpired, isLocalProjectId, LOCAL_RETENTION_MS, MAX_PROJECTS, MAX_VS_PROJECTS, newProjectId, oldestEvictable, resumeHref, toEvict, type LocalProjectMeta } from "./rules";

const DAY = 24 * 3600_000;
const NOW = 1_800_000_000_000;
const p = (id: string, ageMs: number, type: LocalProjectMeta["type"] = "estudio"): LocalProjectMeta => ({ id, type, title: id, createdAt: NOW - ageMs, updatedAt: NOW - ageMs });

test("prazo: 7 dias desde a última mudança", () => {
  assert.equal(isExpired(p("a", LOCAL_RETENTION_MS - 1), NOW), false);
  assert.equal(isExpired(p("a", LOCAL_RETENTION_MS), NOW), true);
  assert.equal(daysLeft(p("a", 0), NOW), 7);
  assert.equal(daysLeft(p("a", 1000), NOW), 7);
  assert.equal(daysLeft(p("a", 6.5 * DAY), NOW), 1);
  assert.equal(daysLeft(p("a", 30 * DAY), NOW), 0);
});

test("vencidos saem; o aberto nunca sai", () => {
  const list = [p("velho", 8 * DAY), p("novo", DAY), p("aberto", 9 * DAY)];
  assert.deepEqual(toEvict(list, null, NOW, "aberto"), ["velho"]);
});

test("limite de projetos: ao criar, sai o mais antigo para abrir vaga", () => {
  const list = Array.from({ length: MAX_PROJECTS }, (_, i) => p(`e${i}`, i * 1000));
  assert.deepEqual(toEvict(list, null, NOW), []);
  assert.deepEqual(toEvict(list, "estudio", NOW), [`e${MAX_PROJECTS - 1}`]);
});

test("VS tem limite próprio (pistas pesadas) e não tira projetos do Estúdio", () => {
  const list = [...Array.from({ length: MAX_VS_PROJECTS }, (_, i) => p(`v${i}`, i * 1000, "vs")), p("e", 99_000)];
  assert.deepEqual(toEvict(list, "vs", NOW), [`v${MAX_VS_PROJECTS - 1}`]);
  assert.deepEqual(toEvict(list, "estudio", NOW), []);
});

test("sem espaço: sai o mais antigo, menos o que está sendo salvo", () => {
  const list = [p("a", 1000), p("b", 5000), p("c", 3000)];
  assert.equal(oldestEvictable(list), "b");
  assert.equal(oldestEvictable(list, "b"), "c");
  assert.equal(oldestEvictable([p("só", 1)], "só"), null);
});

test("ids e endereço para continuar", () => {
  const id = newProjectId();
  assert.ok(isLocalProjectId(id));
  assert.equal(isLocalProjectId("1b2c3d4e-0000-0000-0000-000000000000"), false);
  assert.equal(isLocalProjectId("p_<script>"), false);
  assert.equal(resumeHref({ id, type: "vs" }), `/vs?abrir=${id}`);
  assert.equal(resumeHref({ id, type: "estudio" }), `/estudio?abrir=${id}`);
});
