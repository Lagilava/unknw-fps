/** Lifetime record kept in this browser. Story unlocks and menu stats read it. */
export const CAREER_KEY = "rb-career-v1";

export interface Career {
  bestWaveCleared: number;
  runs: number;
  kills: number;
  deaths: number;
  blackouts: number;
  secondsSurvived: number;
}

const EMPTY: Career = { bestWaveCleared: 0, runs: 0, kills: 0, deaths: 0, blackouts: 0, secondsSurvived: 0 };

export function loadCareer(): Career {
  try {
    const parsed = JSON.parse(localStorage.getItem(CAREER_KEY) || "null");
    return { ...EMPTY, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch (_) {
    return { ...EMPTY };
  }
}

function store(next: Career) {
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(next)); } catch (_) {}
  window.dispatchEvent(new CustomEvent("rb:career"));
}

/** Returns the best wave cleared before and after, so callers can announce new unlocks. */
export function recordWaveCleared(wave: number) {
  const career = loadCareer();
  const before = career.bestWaveCleared;
  career.bestWaveCleared = Math.max(before, wave);
  if (wave > 0 && wave % 10 === 0) career.blackouts++;
  store(career);
  return { before, after: career.bestWaveCleared };
}

/** `again`: the same run, picked up from a save after an earlier death. */
export function recordRunEnd(run: { kills: number; seconds: number; died: boolean; again?: boolean }) {
  const career = loadCareer();
  if (!run.again) career.runs++;
  career.kills += Math.max(0, run.kills | 0);
  career.secondsSurvived += Math.max(0, Math.round(run.seconds) || 0);
  if (run.died) career.deaths++;
  store(career);
}
