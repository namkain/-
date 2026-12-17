import { getStore, type Store } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";
import { conditionLabel, noiseVersion, roundsFor, type ExperimentResult, type Summary } from "../../src/lib/experiment.ts";
import { scoreSubmission } from "../../server/score.ts";

export const config = {
  path: ["/api/health", "/api/results", "/api/admin/settings", "/api/admin/results", "/api/admin/results.csv"],
};
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const json = (data: unknown, status = 200) => Response.json(data, { headers, status });
type BlobStore = Pick<Store, "getWithMetadata" | "setJSON">;
type OpenStore = () => BlobStore;
type Saved = ExperimentResult & { attempt: string };
const partitions = 16;
const maxRowsPerPartition = 1000;
const partition = (n: number) => `results-v1/${n.toString(16)}`;

function allowed(request: Request, token: string | undefined) {
  if (!token) return false;
  const bearer = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer || bearer.length > 4096) return false;
  try {
    const digest = (v: string) => createHash("sha256").update(v).digest();
    return timingSafeEqual(digest(decodeURIComponent(bearer)), digest(token));
  } catch { return false; }
}

async function readSmallJson(request: Request): Promise<unknown> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  try {
    const decoder = new TextDecoder();
    let length = 0, text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      length += value.byteLength;
      if (length > 2048) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
}

async function readPartition(store: BlobStore, key: string) {
  const snapshot = await store.getWithMetadata(key);
  if (!snapshot) return { rows: [] as Saved[], etag: undefined };
  if (!snapshot.etag) throw new Error("Missing ETag for existing result partition");
  return { rows: JSON.parse(snapshot.data) as Saved[], etag: snapshot.etag };
}

async function submit(request: Request, openStore: OpenStore) {
  const submission = scoreSubmission(await readSmallJson(request));
  if (!submission) return json({ error: "두 라운드의 답안을 확인할 수 없어요" }, 400);
  const { attempt, variant, scores } = submission;
  const store = openStore();
  const key = partition(Number.parseInt(attempt[0], 16));
  const row: Saved = { attempt, id: attempt.split("-").at(-1)!, variant, ...scores, created_at: new Date().toISOString(), noise_version: noiseVersion };
  for (let retry = 0; retry < 8; retry++) {
    const { rows, etag } = await readPartition(store, key);
    const existing = rows.find(r => r.attempt === attempt);
    if (existing) return json({ quiet_score: existing.quiet_score, noise_score: existing.noise_score });
    if (rows.length >= maxRowsPerPartition) return json({ error: "저장 공간이 가득 찼어요. 운영자에게 알려 주세요" }, 507);
    const write = await store.setJSON(key, [...rows, row], etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (write.modified) return json(scores, 201);
    await new Promise(resolve => setTimeout(resolve, (retry + 1) * 15 + Math.random() * 35));
  }
  return json({ error: "동시에 저장 중인 응답이 많아요. 잠시 뒤 다시 저장해 주세요" }, 503);
}

function asCsv(rows: ExperimentResult[]) {
  const columns = ["참가 번호", "무음 점수", "백색소음 점수", "진행 순서", "단어 세트 순서", "소음 버전", "완료 시각(UTC)"];
  const cells = rows.map(r => {
    const [a, b] = roundsFor(r.variant);
    return [r.id, r.quiet_score, r.noise_score, `${conditionLabel[a.condition]} → ${conditionLabel[b.condition]}`, `${a.set} → ${b.set}`, r.noise_version, r.created_at];
  });
  const quote = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  return new Response("\uFEFF" + [columns, ...cells].map(row => row.map(quote).join(",")).join("\r\n"), { headers: {
    ...headers,
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent("단어-실험-결과.csv")}`,
  } });
}

export function makeHandler(openStore: OpenStore, getToken: () => string | undefined) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (!config.path.includes(url.pathname)) return json({ error: "not found" }, 404);
    const admin = url.pathname.startsWith("/api/admin/");
    if (admin && !allowed(request, getToken())) return json({ error: "not found" }, 404);
    if (request.method !== (url.pathname === "/api/results" ? "POST" : "GET")) return json({ error: "허용되지 않는 요청이에요" }, 405);
    if (url.pathname === "/api/health") return json({ ok: true });
    if (url.pathname === "/api/admin/settings") return json({ values: {}, updated: null });
    try {
      if (url.pathname === "/api/results") return await submit(request, openStore);
      const store = openStore();
      const partitionsData = await Promise.all(Array.from({ length: partitions }, (_, n) => readPartition(store, partition(n))));
      const all = partitionsData.flatMap(({ rows }) => rows);
      const version = url.searchParams.get("noise") || noiseVersion;
      const rows = all.filter(r => r.noise_version === version).sort((a, b) => b.created_at.localeCompare(a.created_at) || String(a.id).localeCompare(String(b.id)));
      if (url.pathname.endsWith(".csv")) return asCsv(rows.slice(0, 5000));
      let quiet = 0, sound = 0, improved = 0, tied = 0, lower = 0;
      for (const r of rows) {
        quiet += r.quiet_score;
        sound += r.noise_score;
        if (r.noise_score > r.quiet_score) improved++;
        else if (r.noise_score === r.quiet_score) tied++;
        else lower++;
      }
      const total = rows.length;
      const summary: Summary = { total, quiet_avg: total ? quiet / total : null, noise_avg: total ? sound / total : null, improved, tied, lower };
      const recent = rows.slice(0, 100).map(({ id, variant, quiet_score, noise_score, noise_version, created_at }) => ({ id, variant, quiet_score, noise_score, noise_version, created_at }));
      return json({ summary, rows: recent, versions: [...new Set([noiseVersion, ...all.map(r => r.noise_version)])] });
    } catch (error) {
      console.error("Experiment storage request failed", error instanceof Error ? error.name : "UnknownError");
      return json({ error: "잠시 뒤 다시 시도해 주세요" }, 500);
    }
  };
}

export default makeHandler(
  () => getStore({ name: "word-experiment-results", consistency: "strong" }),
  () => process.env.ADMIN_TOKEN,
);
