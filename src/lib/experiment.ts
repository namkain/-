type Options = readonly [string, string, string, string];
const word = (en: string, correct: 0 | 1 | 2 | 3, options: Options) => ({ en, correct, options, meaning: options[correct] });

export const sets = {
  A: [
    word("timid", 1, ["무뚝뚝한", "소심한", "대담한", "성급한"]),
    word("anonymous", 3, ["비공식적인", "낯선", "유명한", "익명의"]),
    word("unity", 0, ["단결", "경쟁", "타협", "분열"]),
    word("carnivore", 2, ["초식동물", "잡식동물", "육식동물", "식충동물"]),
    word("ailment", 1, ["부상", "질환", "안락사", "감염"]),
    word("euthanasia", 0, ["안락사", "장기 기증", "질환", "응급 처치"]),
    word("preposterous", 3, ["다작의", "그럴듯한", "사소한", "터무니없는"]),
    word("prolific", 2, ["독창적인", "터무니없는", "다작의", "저명한"]),
    word("jeopardize", 0, ["위태롭게 하다", "정당화하다", "발산하다", "보호하다"]),
    word("exude", 2, ["흡수하다", "위태롭게 하다", "발산하다", "응축하다"]),
  ],
  B: [
    word("arrogant", 3, ["신중한", "짓궂은", "완고한", "거만한"]),
    word("numerous", 0, ["수많은", "드문", "일정한", "충분한"]),
    word("bankruptcy", 1, ["합병", "파산", "투자", "인수"]),
    word("furnace", 2, ["굴뚝", "발전기", "용광로", "냉각탑"]),
    word("torrent", 3, ["물보라", "소용돌이", "이슬비", "급류"]),
    word("pedagogy", 1, ["심리학", "교육학", "언어학", "윤리학"]),
    word("metaphysical", 0, ["형이상학의", "생리학의", "통계학의", "경제학의"]),
    word("mischievous", 3, ["거만한", "무심한", "진지한", "짓궂은"]),
    word("disseminate", 1, ["비밀로 하다", "널리 알리다", "자세히 기록하다", "잘못을 바로잡다"]),
    word("euphoria", 2, ["깊은 슬픔", "극심한 불안", "강한 행복감", "심한 당혹감"]),
  ],
};

export type SetName = keyof typeof sets;
export type Condition = "quiet" | "noise";
export const conditionLabel = { quiet: "무음", noise: "백색소음" } as const;
export const noiseVersion = "generated-draft-v1";
export const studySeconds = 40;
export const wordCount = 10;
export type Round = { set: SetName; condition: Condition };
export function roundsFor(variant: number): [Round, Round] {
  return [
    { set: variant % 2 === 0 ? "A" : "B", condition: variant < 2 ? "quiet" : "noise" },
    { set: variant % 2 === 0 ? "B" : "A", condition: variant < 2 ? "noise" : "quiet" },
  ];
}

export type Scores = { quiet_score: number; noise_score: number };
export type ExperimentResult = Scores & { id: number | string; variant: number; noise_version: string; created_at: string };
export type Summary = { total: number; quiet_avg: number | null; noise_avg: number | null; improved: number; tied: number; lower: number };
export type ResultsPage = { summary: Summary; rows: ExperimentResult[] };
