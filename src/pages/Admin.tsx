import { useEffect, useState } from "react";
import { Link } from "react-router";
import { settings } from "../content";
import { sample } from "../lib/data";
import { conditionLabel, noiseVersion, roundsFor, wordCount, type ResultsPage } from "../lib/experiment";
import { dateTimeKo } from "../lib/format";
import { OwnerGate, useOwner } from "../owner/OwnerGate";
import { downloadCsv, ownerApi } from "../owner/ownerApi";

const demo = sample({}, settings);
const demoResults: ResultsPage = {
  summary: { total: 3, quiet_avg: 6, noise_avg: 7, improved: 1, tied: 1, lower: 1 },
  rows: [
    { id: 3, variant: 3, quiet_score: 8, noise_score: 7, noise_version: noiseVersion, created_at: "2026-01-01T01:00:00Z" },
    { id: 2, variant: 1, quiet_score: 6, noise_score: 6, noise_version: noiseVersion, created_at: "2026-01-01T00:10:00Z" },
    { id: 1, variant: 0, quiet_score: 4, noise_score: 8, noise_version: noiseVersion, created_at: "2026-01-01T00:00:00Z" },
  ],
};
type Payload = ResultsPage & { versions: string[] };
const noiseLabel = (v: string) => v.startsWith("generated-draft") ? `임시 백색소음 (${v.split("-").at(-1)})` : v;
const outline = "min-h-11 rounded-xl border border-[#cbc2e9] bg-white px-4 py-2 font-semibold text-[#49359d] hover:bg-[#f5f1ff] disabled:opacity-50";

export default function Admin() {
  return <OwnerGate title="실험 결과" sample={demo}><Statistics /></OwnerGate>;
}

function Statistics() {
  const { data, leave } = useOwner();
  const example = data === demo;
  const [version, setVersion] = useState(noiseVersion);
  const [payload, setPayload] = useState<Payload | null>(example ? { ...demoResults, versions: [noiseVersion] } : null);
  const [error, setError] = useState("");
  const [csvError, setCsvError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (example) return;
    const controller = new AbortController();
    void ownerApi<Payload>(`/api/admin/results?noise=${encodeURIComponent(version)}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) { setPayload(value); setError(""); } }, () => {
        if (!controller.signal.aborted) setError("결과를 불러오지 못했어요. 다시 시도해 주세요.");
      });
    return () => controller.abort();
  }, [example, reload, version]);

  async function download() {
    setDownloading(true); setCsvError("");
    try { await downloadCsv(`/api/admin/results.csv?noise=${encodeURIComponent(version)}`, "단어-실험-결과.csv"); }
    catch { setCsvError("결과 파일을 내려받지 못했어요. 다시 시도해 주세요."); }
    finally { setDownloading(false); }
  }

  const s = payload?.summary;
  const average = (n: number | null) => n === null ? "—" : `${n.toFixed(1)} / ${wordCount}`;
  const rate = (n: number | null) => n === null ? "아직 응답이 없어요" : `정답률 ${(n / wordCount * 100).toFixed(1)}%`;
  const count = (n: number) => `${n}명${s?.total ? ` (${(n / s.total * 100).toFixed(1)}%)` : ""}`;
  return <main className="min-h-dvh bg-[#f5f4fc] px-5 pb-16 text-[#242142]">
    <div className="mx-auto max-w-[1080px]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ddd8ef] py-5"><Link to="/" className="font-bold text-[#49359d] underline-offset-4 hover:underline">단어 실험실</Link><button type="button" className={outline} onClick={leave}>나가기</button></header>
      <div className="mb-6 mt-8 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-4xl font-bold tracking-tight">실험 결과</h1><p className="mt-2 break-keep text-[#5b5572]">두 라운드를 모두 마친 응답만 비교해요.</p></div>
        <div className="flex flex-wrap gap-2">
          {!example && <button type="button" className={outline} onClick={() => { setError(""); setReload(v => v + 1); }}>다시 불러오기</button>}
          {!example && <button type="button" className={outline} onClick={() => void download()} disabled={downloading || !s?.total}>{downloading ? "내려받는 중…" : "CSV 내려받기"}</button>}
        </div>
      </div>
      {example && <p className="mb-4 rounded-xl bg-[#e9e3fa] p-3 font-semibold text-[#47378d]" role="note">견본 화면이에요. 실제 참가 기록이 아니에요.</p>}
      <label className="mb-5 grid w-fit gap-1 text-sm font-semibold">사용한 소리
        <select value={version} className="min-h-11 min-w-48 rounded-xl border border-[#cbc2e9] bg-white px-3" onChange={e => { setPayload(null); setError(""); setCsvError(""); setVersion(e.target.value); }}>
          {[...new Set([version, ...(payload?.versions ?? [])])].map(v => <option value={v} key={v}>{noiseLabel(v)}</option>)}
        </select>
      </label>
      {(error || csvError) && <p role="alert" className="mb-4 text-[#a02248]">{error || csvError}</p>}
      {!s && !error && <p role="status">결과를 불러오는 중이에요…</p>}
      {s && payload && <>
        <dl className="grid gap-3 sm:grid-cols-3">
          {[["완료 인원", `${s.total}명`, "익명 응답"], ["무음 평균", average(s.quiet_avg), rate(s.quiet_avg)], ["백색소음 평균", average(s.noise_avg), rate(s.noise_avg)]].map(([label, val, note]) => <div key={label} className="rounded-2xl border border-[#ddd8ef] bg-white p-5"><dt className="font-semibold text-[#47378d]">{label}</dt><dd className="mt-2 text-3xl font-bold tabular-nums">{val}</dd><dd className="mt-1 text-sm text-[#5b5572]">{note}</dd></div>)}
        </dl>
        <section className="my-5 rounded-2xl border border-[#ddd8ef] bg-white p-5" aria-labelledby="compare"><h2 id="compare" className="text-xl font-bold">백색소음에서 점수가 어떻게 달라졌나요?</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">{[["높아짐", s.improved], ["같음", s.tied], ["낮아짐", s.lower]].map(([label, n]) => <div key={label} className="flex justify-between gap-2 rounded-xl bg-[#f2eefc] px-4 py-3"><dt>{label}</dt><dd className="font-bold tabular-nums">{count(Number(n))}</dd></div>)}</dl>
        </section>
        <section className="rounded-2xl border border-[#ddd8ef] bg-white p-5" aria-labelledby="records"><h2 id="records" className="text-xl font-bold">응답 목록</h2>
          {!payload.rows.length ? <p className="mt-3 text-[#5b5572]">아직 완료한 참가자가 없어요.</p> : <div className="mt-3 overflow-x-auto focus-visible:outline-2" role="region" aria-labelledby="records" tabIndex={0}>
            <table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-[#ddd8ef]">{["참가 번호", "무음", "백색소음", "진행 순서", "단어 세트", "완료 시각"].map(col => <th key={col} scope="col" className="px-3 py-3">{col}</th>)}</tr></thead>
              <tbody>{payload.rows.map(r => { const [a, b] = roundsFor(r.variant); return <tr key={r.id} className="border-b border-[#ede8f6]">{[r.id, r.quiet_score, r.noise_score, `${conditionLabel[a.condition]} → ${conditionLabel[b.condition]}`, `${a.set} → ${b.set}`, dateTimeKo(r.created_at)].map((v, i) => <td key={i} className="px-3 py-3 tabular-nums">{v}</td>)}</tr>; })}</tbody>
            </table>
          </div>}
          {s.total > 100 && <p className="mt-3 text-sm text-[#5b5572]">최근 100건을 보여줘요. CSV에는 최근 최대 5,000건이 들어 있어요.</p>}
        </section>
      </>}
    </div>
  </main>;
}
