import { test } from "node:test";
import assert from "node:assert/strict";
import { resetStorageHealth, storageHealth } from "./storage-health";

test("404 no objeto de teste = armazenamento ok", async () => {
  resetStorageHealth();
  assert.deepEqual(await storageHealth(async () => 404, 0), { ok: true, status: 404 });
});

test("403 NotEntitled (R2 desligado na Cloudflare) = fora do ar", async () => {
  resetStorageHealth();
  assert.deepEqual(await storageHealth(async () => 403, 0), { ok: false, status: 403 });
});

test("sem resposta (timeout) = fora do ar", async () => {
  resetStorageHealth();
  const r = await storageHealth(async () => {
    throw new Error("timeout");
  }, 0);
  assert.deepEqual(r, { ok: false, status: null });
});

test("resultado guardado: ok por 60 s, falha por 20 s", async () => {
  resetStorageHealth();
  let calls = 0;
  const probe = async () => {
    calls++;
    return 404;
  };
  await storageHealth(probe, 0);
  await storageHealth(probe, 59_000);
  assert.equal(calls, 1);
  await storageHealth(probe, 61_000);
  assert.equal(calls, 2);

  resetStorageHealth();
  let fails = 0;
  const bad = async () => {
    fails++;
    return 403;
  };
  await storageHealth(bad, 0);
  await storageHealth(bad, 19_000);
  assert.equal(fails, 1);
  await storageHealth(bad, 21_000);
  assert.equal(fails, 2);
});
