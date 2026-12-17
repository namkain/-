import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { makeHandler } from "../netlify/functions/experiment.ts";
import { noiseVersion, sets } from "../src/lib/experiment.ts";

function localStore() {
  const entries = new Map();
  return {
    getWithMetadata: async key => entries.get(key) ?? null,
    setJSON: async (key, rows, condition) => {
      const current = entries.get(key);
      if (condition.onlyIfNew ? Boolean(current) : current?.etag !== condition.onlyIfMatch) return { modified: false };
      const entry = { data: JSON.stringify(rows), etag: randomUUID(), metadata: {} };
      entries.set(key, entry);
      return { modified: true, etag: entry.etag };
    },
  };
}
const address = "https://example.test";
const makeAttempt = attempt => ({ attempt, variant: 2, noise: noiseVersion, answers: [sets.A.map(w => w.correct), Array(10).fill(0)] });
const post = value => new Request(`${address}/api/results`, { method: "POST", body: JSON.stringify(value) });

test("private statistics, simultaneous writes, deduplication, and CSV", async () => {
  const store = localStore(), secret = randomUUID() + "비밀번호";
  const handle = makeHandler(() => store, () => secret);
  const token = { authorization: `Bearer ${encodeURIComponent(secret)}` };
  const requestStats = (headers = token) => new Request(`${address}/api/admin/results`, { headers });
  assert.equal((await handle(requestStats({}))).status, 404);
  const empty = await (await handle(requestStats())).json();
  assert.deepEqual(empty.summary, { total: 0, quiet_avg: null, noise_avg: null, improved: 0, tied: 0, lower: 0 });
  const a = makeAttempt(`a${randomUUID().slice(1)}`), b = makeAttempt(`a${randomUUID().slice(1)}`);
  const replies = await Promise.all([handle(post(a)), handle(post(a)), handle(post(b))]);
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 201, 201]);
  assert.deepEqual(await replies[0].json(), { quiet_score: 2, noise_score: 10 });
  const reopened = makeHandler(() => store, () => secret);
  const data = await (await reopened(requestStats())).json();
  assert.deepEqual(data.summary, { total: 2, quiet_avg: 2, noise_avg: 10, improved: 2, tied: 0, lower: 0 });
  assert.ok(data.rows.every(r => !("attempt" in r)));
  const csv = await reopened(new Request(`${address}/api/admin/results.csv`, { headers: token }));
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /^text\/csv/);
  assert.match(await csv.text(), /"2","10","백색소음 → 무음"/);
});

test("invalid input and missing admin password never open the store", async () => {
  const handle = makeHandler(() => assert.fail("Unexpected storage request"), () => undefined);
  assert.equal((await handle(post({}))).status, 400);
  assert.equal((await handle(post("X".repeat(3000)))).status, 400);
  assert.equal((await handle(new Request(`${address}/api/admin/settings`))).status, 404);
  assert.equal((await handle(new Request(`${address}/api/admin/results.csv`))).status, 404);
});
