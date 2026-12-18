import { test } from "node:test";
import assert from "node:assert/strict";
import { AppUpdatedError, isStaleAssetMessage, newerVersionPublished, workerError } from "./stale";

const versionFetch = (build: string | null) =>
  (async () => {
    if (build === null) throw new TypeError("offline");
    return new Response(JSON.stringify({ build }));
  }) as unknown as typeof fetch;

test("reconhece as mensagens de página antiga depois de um deploy (as dos logs)", () => {
  for (const m of [
    "Uncaught NetworkError: Failed to execute 'importScripts' on 'WorkerGlobalScope': The script at 'https://x/_next/static/immutable/chunks/1e0.js' failed to load.",
    "ChunkLoadError: Loading chunk 123 failed.",
    "Failed to fetch dynamically imported module: https://x/a.js",
    "Importing a module script failed.",
  ])
    assert.equal(isStaleAssetMessage(m), true, m);
  assert.equal(isStaleAssetMessage("TypeError: undefined is not an object"), false);
});

test("worker com importScripts falho vira AppUpdatedError, sem consultar a versão", async () => {
  let called = false;
  const f = (async () => {
    called = true;
    return new Response("{}");
  }) as unknown as typeof fetch;
  const e = await workerError({ message: "Failed to execute 'importScripts'" } as ErrorEvent, "x", f);
  assert.ok(e instanceof AppUpdatedError);
  assert.equal(called, false);
});

test("worker sem mensagem: só culpa a atualização se houver versão nova publicada", async () => {
  process.env.NEXT_PUBLIC_BUILD_ID = "aaa";
  assert.ok((await workerError({ message: "" } as ErrorEvent, "Falha", versionFetch("bbb"))) instanceof AppUpdatedError);
  const same = await workerError({ message: "" } as ErrorEvent, "Falha", versionFetch("aaa"));
  assert.ok(!(same instanceof AppUpdatedError));
  assert.equal(same.message, "Falha");
  assert.equal(await newerVersionPublished(versionFetch(null)), false);
});

test("erro comum do worker segue com a própria mensagem", async () => {
  const e = await workerError({ message: "out of memory" } as ErrorEvent, "Falha", versionFetch("zzz"));
  assert.equal(e.message, "out of memory");
});
