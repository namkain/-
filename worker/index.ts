// /api 는 여기서, 나머지 화면은 정적 파일(ASSETS)이 처리한다.
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { settings } from "../src/content";
import { conditionLabel, noiseVersion, roundsFor, sets, wordCount, type ExperimentResult, type Scores, type Summary } from "../src/lib/experiment";
import { type Bindings, bad, csv, describeError, ownerOnly, rateLimited } from "./lib";
import { mountSettings } from "./settings";

const app = new Hono<{ Bindings: Bindings }>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
  c.header("x-robots-tag", "noindex");
});

app.get("/health", c => c.json({ ok: true }));

app.get("/admin/summary", ownerOnly, c => c.json({ ok: true }));

mountSettings(app, settings);

app.post("/results", bodyLimit({ maxSize: 2048 }), async c => {
  const b = await c.req.json<{ attempt?: unknown; variant?: unknown; answers?: unknown; noise?: unknown }>().catch(() => null);
  const answers = b?.answers;
  const variant = b?.variant;
  if (!b || typeof b.attempt !== "string" || !/^[a-f0-9-]{36}$/.test(b.attempt) ||
    typeof variant !== "number" || !Number.isInteger(variant) || variant < 0 || variant > 3 || b.noise !== noiseVersion ||
    !Array.isArray(answers) || answers.length !== 2 || !answers.every(a => Array.isArray(a) && a.length === wordCount &&
      a.every(v => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 4))) {
    return bad(c, "두 라운드의 답안을 확인할 수 없어요");
  }
  const lookup = () => c.env.DB.prepare("SELECT quiet_score, noise_score FROM experiment_results WHERE attempt_id = ?").bind(b.attempt).first<Scores>();
  const saved = await lookup();
  if (saved) return c.json(saved);
  if (await rateLimited(c, "experiment", 120, 600)) return bad(c, "잠시 뒤 다시 저장해 주세요", 429);
  const rounds = roundsFor(variant);
  const scores = rounds.map((r, i) => sets[r.set].reduce((total, w, j) => total + Number(w.correct === answers[i][j]), 0));
  if (rounds[0].condition === "noise") scores.reverse();
  await c.env.DB.prepare("INSERT INTO experiment_results (attempt_id, variant, quiet_score, noise_score, noise_version) VALUES (?, ?, ?, ?, ?) ON CONFLICT(attempt_id) DO NOTHING")
    .bind(b.attempt, variant, scores[0], scores[1], noiseVersion).run();
  const result = await lookup();
  if (!result) return bad(c, "결과를 저장하지 못했어요. 다시 시도해 주세요", 409);
  return c.json(result, 201);
});

const resultColumns = "id, variant, quiet_score, noise_score, noise_version, created_at";
app.get("/admin/results", ownerOnly, async c => {
  const version = c.req.query("noise") || noiseVersion;
  const [totals, recent, variants] = await c.env.DB.batch<Summary | ExperimentResult | { noise_version: string }>([
    c.env.DB.prepare(`SELECT COUNT(*) AS total, AVG(quiet_score) AS quiet_avg, AVG(noise_score) AS noise_avg,
      COUNT(CASE WHEN noise_score > quiet_score THEN 1 END) AS improved,
      COUNT(CASE WHEN noise_score = quiet_score THEN 1 END) AS tied,
      COUNT(CASE WHEN noise_score < quiet_score THEN 1 END) AS lower FROM experiment_results WHERE noise_version = ?`).bind(version),
    c.env.DB.prepare(`SELECT ${resultColumns} FROM experiment_results WHERE noise_version = ? ORDER BY id DESC LIMIT 100`).bind(version),
    c.env.DB.prepare("SELECT DISTINCT noise_version FROM experiment_results ORDER BY noise_version"),
  ]);
  return c.json({ summary: totals.results[0], rows: recent.results, versions: [...new Set([noiseVersion, ...variants.results.map(r => "noise_version" in r ? r.noise_version : noiseVersion)])] });
});

app.get("/admin/results.csv", ownerOnly, async c => {
  const version = c.req.query("noise") || noiseVersion;
  const { results } = await c.env.DB.prepare(`SELECT ${resultColumns} FROM experiment_results WHERE noise_version = ? ORDER BY id DESC LIMIT 5000`).bind(version).all<ExperimentResult>();
  return csv(c, "단어-실험-결과.csv", ["참가 번호", "무음 점수", "백색소음 점수", "진행 순서", "단어 세트 순서", "소음 버전", "완료 시각(UTC)"], results.map(r => {
    const [first, second] = roundsFor(r.variant);
    return [r.id, r.quiet_score, r.noise_score, `${conditionLabel[first.condition]} → ${conditionLabel[second.condition]}`, `${first.set} → ${second.set}`, r.noise_version, r.created_at];
  }));
});

app.notFound(c => c.json({ error: "not found" }, 404));
app.onError((err, c) => {
  console.error(`[api] ${c.req.method} ${c.req.path} 500\n${describeError(err)}`);
  return c.json({ error: "잠시 뒤 다시 시도해 주세요" }, 500);
});

export default app;
