import type { ScenarioProgress } from "./types";

const STORAGE_KEY = "aprobarcarnet_v2_progress";

const DEFAULT_PROGRESS: ScenarioProgress = {
  masteredIds: [],
  failedIds: [],
  bestExamScore: 0,
  totalAnswered: 0,
  totalCorrect: 0,
};

export function loadProgress(): ScenarioProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<ScenarioProgress>;
    return {
      masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
      failedIds: Array.isArray(parsed.failedIds) ? parsed.failedIds : [],
      bestExamScore: typeof parsed.bestExamScore === "number" ? parsed.bestExamScore : 0,
      totalAnswered: typeof parsed.totalAnswered === "number" ? parsed.totalAnswered : 0,
      totalCorrect: typeof parsed.totalCorrect === "number" ? parsed.totalCorrect : 0,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: ScenarioProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignorar errores en modo privado o almacenamiento lleno
  }
}

export function recordScenarioOutcome(
  current: ScenarioProgress,
  scenarioId: string,
  isCorrect: boolean
): ScenarioProgress {
  const mastered = new Set(current.masteredIds);
  const failed = new Set(current.failedIds);

  if (isCorrect) {
    mastered.add(scenarioId);
    failed.delete(scenarioId);
  } else {
    failed.add(scenarioId);
  }

  const next: ScenarioProgress = {
    masteredIds: Array.from(mastered),
    failedIds: Array.from(failed),
    bestExamScore: current.bestExamScore,
    totalAnswered: current.totalAnswered + 1,
    totalCorrect: current.totalCorrect + (isCorrect ? 1 : 0),
  };
  saveProgress(next);
  return next;
}

export function recordExamScore(
  current: ScenarioProgress,
  scoreOutOfTen: number
): ScenarioProgress {
  const next: ScenarioProgress = {
    ...current,
    bestExamScore: Math.max(current.bestExamScore, scoreOutOfTen),
  };
  saveProgress(next);
  return next;
}
