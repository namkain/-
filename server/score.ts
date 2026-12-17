import { noiseVersion, roundsFor, sets, wordCount, type Scores } from "../src/lib/experiment.ts";

export function scoreSubmission(input: unknown): { attempt: string; variant: number; scores: Scores } | null {
  if (!input || typeof input !== "object") return null;
  const { attempt, variant, answers, noise } = input as Record<string, unknown>;
  if (typeof attempt !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt) ||
    typeof variant !== "number" || !Number.isInteger(variant) || variant < 0 || variant > 3 || noise !== noiseVersion ||
    !Array.isArray(answers) || answers.length !== 2 || !answers.every(a => Array.isArray(a) && a.length === wordCount &&
      a.every(v => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 4))) return null;
  const rounds = roundsFor(variant);
  const [first, second] = rounds.map((r, i) => sets[r.set].reduce((sum, w, j) => sum + Number(w.correct === answers[i][j]), 0));
  return { attempt, variant, scores: rounds[0].condition === "quiet" ? { quiet_score: first, noise_score: second } : { quiet_score: second, noise_score: first } };
}
