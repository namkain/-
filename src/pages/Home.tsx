import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { conditionLabel, noiseVersion, roundsFor, sets, studySeconds, wordCount, type Scores } from "../lib/experiment";
import { playNoise } from "../lib/noise";

const primary = "min-h-12 rounded-xl bg-[#4e3ab5] px-6 py-3 font-semibold text-white hover:bg-[#3e2b96] disabled:opacity-50";
const secondary = "min-h-12 rounded-xl border border-[#cbc2e9] px-5 py-3 font-semibold text-[#49359d] hover:bg-[#f5f1ff] disabled:opacity-50";
type Stage = "intro" | "ready" | "study" | "quiz" | "result";
type Attempt = { id: string; variant: number };

export default function Home() {
  const [stage, setStage] = useState<Stage>("intro");
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [roundIndex, setRoundIndex] = useState(0);
  const [left, setLeft] = useState(studySeconds);
  const [answers, setAnswers] = useState<number[][]>([[], []]);
  const [choice, setChoice] = useState<number | null>(null);
  const [scores, setScores] = useState<Scores | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const stopSound = useRef<(() => void) | null>(null);
  const soundRequest = useRef(0);
  const deadline = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const index = answers[roundIndex].length;
  const round = roundsFor(attempt?.variant ?? 0)[roundIndex];
  const words = sets[round.set];

  useEffect(() => () => { soundRequest.current++; stopSound.current?.(); }, []);
  useEffect(() => {
    if (stage === "intro") return;
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [stage, index]);

  useEffect(() => {
    if (stage === "intro" || scores) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage, scores]);

  useEffect(() => {
    if (stage !== "study") return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0) {
        stopSound.current?.();
        stopSound.current = null;
        setStage("quiz");
      }
    };
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [stage]);

  async function checkSound() {
    setError("");
    if (testing) return;
    const request = ++soundRequest.current;
    setTesting(true);
    try {
      const stop = await playNoise(2);
      if (request !== soundRequest.current) return stop();
      stopSound.current = stop;
      window.setTimeout(() => {
        if (request === soundRequest.current) { stopSound.current = null; setTesting(false); }
      }, 2100);
    } catch {
      if (request !== soundRequest.current) return;
      setTesting(false);
      setError("소리를 재생하지 못했어요. 기기의 소리 설정을 확인해 주세요.");
    }
  }

  function startGame() {
    soundRequest.current++;
    stopSound.current?.();
    stopSound.current = null;
    setTesting(false);
    setAttempt({ id: crypto.randomUUID(), variant: crypto.getRandomValues(new Uint8Array(1))[0] % 4 });
    setAnswers([[], []]); setRoundIndex(0); setScores(null); setChoice(null); setError(""); setStage("ready");
  }

  async function startStudy() {
    setError(""); setBusy(true);
    const request = ++soundRequest.current;
    try {
      if (round.condition === "noise") {
        const stop = await playNoise(studySeconds);
        if (request !== soundRequest.current) return stop();
        stopSound.current = stop;
      }
      setLeft(studySeconds);
      deadline.current = performance.now() + studySeconds * 1000;
      setStage("study");
    } catch {
      setError("백색소음을 재생하지 못했어요. 기기의 소리 설정을 확인하고 다시 눌러 주세요.");
    } finally { if (request === soundRequest.current) setBusy(false); }
  }

  async function saveResult(completed: number[][]) {
    if (!attempt) return;
    setBusy(true); setError("");
    try {
      setScores(await api<Scores>("/api/results", { method: "POST", body: JSON.stringify({ attempt: attempt.id, variant: attempt.variant, answers: completed, noise: noiseVersion }) }));
    } catch { setError("결과를 저장하지 못했어요. 연결을 확인하고 다시 저장해 주세요."); }
    finally { setBusy(false); }
  }

  function next() {
    if (choice === null || stage !== "quiz" || index >= wordCount) return;
    const updated = answers.map((list, n) => n === roundIndex ? [...list, choice] : list);
    setAnswers(updated); setChoice(null);
    if (index + 1 < wordCount) return;
    if (roundIndex === 0) { setRoundIndex(1); setStage("ready"); }
    else { setStage("result"); void saveResult(updated); }
  }

  if (stage !== "intro") return <main className="min-h-dvh bg-[#f5f4fc] px-5 pb-16 text-[#242142]">
    <div className="mx-auto max-w-[760px]">
      <header className="flex flex-wrap items-center justify-between gap-3 py-6"><Brand />{stage !== "result" && <span className="rounded-full bg-[#e9e3fa] px-4 py-1 text-sm font-bold text-[#47378d]">라운드 {roundIndex + 1} / 2 · {conditionLabel[round.condition]}</span>}</header>
      <section className="rounded-[24px] border border-[#ddd8ef] bg-white p-6 sm:p-10">
        {stage === "ready" && <>
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold">{roundIndex === 0 ? "첫 번째 라운드" : "두 번째 라운드"}</h1>
          <p className="my-4 break-keep text-[#5b5572]">시작하면 {studySeconds}초 동안 영어 단어 {wordCount}개와 뜻을 볼 수 있어요. {round.condition === "noise" ? "외우는 동안 임시 백색소음이 나오고, 퀴즈가 시작되면 멈춰요." : "이번 라운드에서는 소리가 나오지 않아요."}</p>
          <button type="button" className={primary} disabled={busy} onClick={() => void startStudy()}>{busy ? "준비 중…" : "암기 시작"}</button>
        </>}
        {stage === "study" && <>
          <div className="flex flex-wrap items-center justify-between gap-3"><h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">단어와 뜻을 외워 보세요</h1><span role="timer" className="rounded-full bg-[#e9e3fa] px-4 py-1 font-bold text-[#47378d] tabular-nums">{left}초 남음</span></div>
          <progress aria-label="남은 암기 시간" max={studySeconds} value={left} className="my-4 h-2 w-full accent-[#4e3ab5]" />
          <dl className="grid gap-x-7 sm:grid-cols-2">{words.map(w => <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-[#e5e0f3] py-2.5" key={w.en}><dt lang="en" className="font-bold">{w.en}</dt><dd className="text-[#5b5572]">{w.meaning}</dd></div>)}</dl>
        </>}
        {stage === "quiz" && index < wordCount && <>
          <p className="text-sm font-bold text-[#5541a7]">문제 {index + 1} / {wordCount}</p>
          <h1 ref={heading} tabIndex={-1} lang="en" className="mt-2 break-words text-[clamp(2rem,7vw,3.1rem)] font-bold leading-tight tracking-tight">{words[index].en}</h1>
          <form onSubmit={e => { e.preventDefault(); next(); }} className="mt-5">
            <fieldset key={index} className="grid gap-2"><legend className="mb-3 text-[#5b5572]">알맞은 한국어 뜻을 골라 주세요.</legend>
              {words[index].options.map((opt, i) => <label key={opt} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 ${choice === i ? "border-[#5b46bd] bg-[#f1ecff]" : "border-[#ddd8ef] hover:bg-[#f9f7ff]"}`}><input type="radio" name="meaning" checked={choice === i} onChange={() => setChoice(i)} className="accent-[#4e3ab5]" /> <span aria-hidden="true" className="text-sm font-bold text-[#5b5572]">{i + 1}.</span> {opt}</label>)}
            </fieldset>
            <button className={`${primary} mt-5`} disabled={choice === null}>{index + 1 < wordCount ? "다음 문제" : roundIndex === 0 ? "다음 라운드" : "결과 저장 및 확인"}</button>
          </form>
        </>}
        {stage === "result" && <>
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold">두 라운드를 마쳤어요</h1>
          {busy && <p role="status" className="mt-4">결과를 저장하고 있어요…</p>}
          {scores && <>
            <div className="my-5 grid grid-cols-2 gap-3">{(["quiet", "noise"] as const).map(key => <div key={key} className="rounded-xl bg-[#f2eefc] p-4"><p className="font-semibold text-[#47378d]">{conditionLabel[key]}</p><p className="mt-1 text-2xl font-bold tabular-nums">{scores[`${key}_score`]} / {wordCount}</p></div>)}</div>
            <p role="status" className="mb-5 break-keep text-[#5b5572]">이름이나 연락처 없이 결과를 저장했어요.</p>
            <button type="button" className={secondary} onClick={() => setStage("intro")}>첫 화면으로</button>
          </>}
          {!scores && !busy && error && <button type="button" className={`${primary} mt-5`} onClick={() => void saveResult(answers)}>다시 저장</button>}
        </>}
        {error && <p role="alert" className="mt-4 break-keep text-[#a02248]">{error}</p>}
      </section>
    </div>
  </main>;

  return <main className="min-h-screen bg-[#f5f4fc] text-[#242142]">
    <header className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-3 px-6 py-6"><Brand /><Link className="rounded-md px-2 py-2 text-sm font-semibold text-[#514299] underline-offset-4 hover:underline" to="/admin">운영자 통계</Link></header>
    <div className="mx-auto max-w-[1080px] px-6 pb-16 pt-4 sm:pt-10">
      <section className="grid overflow-hidden rounded-[28px] bg-[#27204e] text-white md:grid-cols-[1.1fr_.9fr]">
        <div className="p-7 sm:p-12 lg:p-15">
          <p className="mb-5 inline-block rounded-full border border-[#7667a9] px-3 py-1 text-sm text-[#e2d9ff]">영어 단어 기억 실험</p>
          <h1 className="text-balance text-[clamp(2rem,5vw,3.65rem)] font-bold leading-[1.16] tracking-[-.02em]">소리가 달라지면,<br />기억도 달라질까요?</h1>
          <p className="mt-5 max-w-[29ch] break-keep text-[#dbd5f0]">무음과 백색소음, 두 환경에서 영어 단어를 외우고 한국어 뜻을 맞혀 보세요.</p>
        </div>
        <div aria-hidden="true" className="grid min-h-36 place-items-center self-stretch bg-[#30265e] px-8 py-6 text-[#beabff]">
          <svg viewBox="0 0 400 135" className="w-full max-w-[400px]" fill="none"><path d="M0 67H400M0 26H400M0 108H400" stroke="#564985" strokeDasharray="3 7"/><path d="M0 67h72l10-3 8 6 8-13 8 21 9-37 9 54 10-66 10 81 10-99 11 116 10-96 10 72 10-87 10 100 10-84 11 55 10-75 10 104 10-94 10 60 10-43 10 45 10-31 10 20 10-10 12 3h60" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/></svg>
        </div>
      </section>
      <section className="mt-8 rounded-[24px] border border-[#ddd8ef] bg-white p-6 sm:p-9" aria-labelledby="guide">
        <h2 id="guide" className="text-xl font-bold">게임은 이렇게 진행돼요</h2>
        <ol className="my-6 grid gap-5 sm:grid-cols-3">
          {[["01", "40초 동안 암기", "영어 단어 10개와 한국어 뜻을 봐요."], ["02", "뜻 고르기", "단어마다 고정된 보기 4개 중 하나를 골라요."], ["03", "두 환경 비교", "두 라운드가 끝나면 조건별 점수를 확인해요."]].map(([n, title, text]) => <li key={n} className="border-t border-[#e5e0f3] pt-4"><span className="text-sm font-bold text-[#5541b7]">{n}</span><h3 className="mt-1 font-bold">{title}</h3><p className="mt-1 break-keep text-sm text-[#5b5572]">{text}</p></li>)}
        </ol>
        <p className="mb-4 max-w-[48ch] break-keep text-sm leading-relaxed text-[#5b5572]">두 라운드를 끝낸 결과만 익명으로 저장해요. 현재는 임시 백색소음으로 진행하며, 참여 중에는 기기 음량을 그대로 유지해 주세요.</p>
        <div className="flex flex-wrap gap-3"><button type="button" className={primary} onClick={startGame}>게임 시작</button><button type="button" className={secondary} disabled={testing} onClick={() => void checkSound()}>{testing ? "소리 재생 중…" : "소리 미리 듣기"}</button></div>
        {error && <p role="alert" className="mt-4 break-keep text-[#a02248]">{error}</p>}
      </section>
    </div>
  </main>;
}

function Brand() {
  return <strong className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#4e3ab5] text-xl text-white" aria-hidden="true">≈</span> 단어 실험실</strong>;
}
