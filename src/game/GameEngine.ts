import {
  recordExamScore,
  recordScenarioOutcome,
  loadProgress,
} from "./ProgressStorage";
import { SCENARIOS } from "./scenarios";
import type {
  AnswerFeedback,
  BlinkerSide,
  CityZone,
  DgtOptionId,
  ExamMistake,
  GameMode,
  GamePhase,
  GameStateSnapshot,
  PoliceFineInfo,
  ScenarioConfig,
  ScenarioProgress,
} from "./types";
import { START_DISTANCE } from "../scene/RoadScene";

const INITIAL_POINTS = 8;
const MAX_EXAM_FAILS = 2;

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickCityExamSlice(
  city: CityZone,
  count: number,
  failedSet: ReadonlySet<string>,
  masteredSet: ReadonlySet<string>
): ScenarioConfig[] {
  const cityItems = SCENARIOS.filter((s) => s.city === city);
  const failed = shuffleArray(cityItems.filter((s) => failedSet.has(s.id)));
  const unmastered = shuffleArray(
    cityItems.filter((s) => !failedSet.has(s.id) && !masteredSet.has(s.id))
  );
  const mastered = shuffleArray(
    cityItems.filter((s) => !failedSet.has(s.id) && masteredSet.has(s.id))
  );
  return [...failed, ...unmastered, ...mastered].slice(0, count);
}

function buildExamQueue(progress: ScenarioProgress): ScenarioConfig[] {
  const failedSet = new Set(progress.failedIds);
  const masteredSet = new Set(progress.masteredIds);
  const bcn = pickCityExamSlice("Barcelona", 5, failedSet, masteredSet);
  const sbd = pickCityExamSlice("Sabadell", 5, failedSet, masteredSet);
  return shuffleArray([...bcn, ...sbd]);
}

export interface GameEngineCallbacks {
  onScenarioChange?: (config: ScenarioConfig) => void;
  onSlowMoEnter?: () => void;
  onAnswerResult?: (isCorrect: boolean) => void;
  onMirrorValidated?: () => void;
  onExamCompleted?: (passed: boolean) => void;
  onCheckCollision?: (s: number, lateral: number) => { label: string } | null;
  onPolicePulloverStart?: (
    startS: number,
    startLateral: number,
    isCollision: boolean
  ) => void;
  onPolicePulloverUpdate?: (
    targetS: number,
    targetLateral: number,
    realDt: number
  ) => void;
  onPoliceClear?: () => void;
}

export type GameStateListener = (snapshot: GameStateSnapshot) => void;

function computeGearLabel(speedKmh: number): string {
  if (speedKmh < 2) return "P";
  if (speedKmh < 22) return "D1";
  if (speedKmh < 38) return "D2";
  if (speedKmh < 56) return "D3";
  if (speedKmh < 76) return "D4";
  return "D5";
}

export class GameEngine {
  private mode: GameMode = "campaign";
  private phase: GamePhase = "menu";
  private runQueue: ScenarioConfig[] = [...SCENARIOS];
  private activeIndex = 0;

  private points = INITIAL_POINTS;
  private examFails = 0;
  private examCorrect = 0;
  private streak = 0;
  private examMistakes: ExamMistake[] = [];
  private progress: ScenarioProgress = loadProgress();

  private timeScale = 1.0;
  private visualSlowMo = 0.0;
  private blinkerSide: BlinkerSide = "none";
  private distanceMeters = START_DISTANCE;
  private currentLateralOffset = SCENARIOS[0].startLateralOffset;
  private targetLateralOffset = SCENARIOS[0].startLateralOffset;
  private effectiveSpeedKmh = 42;
  private targetSpeedKmh = 42;
  private accelG = 0;
  private mirrorsChecked = false;
  private muted = false;
  private lastAnswer: AnswerFeedback | null = null;
  private policeFine: PoliceFineInfo | null = null;
  private policePulloverTimer = 0;
  private policeTargetS = 0;
  private policeTargetLateral = 0;
  private steerInput: -1 | 0 | 1 = 0;
  private throttleInput: -1 | 0 | 1 = 0;
  private speedingTimer = 0;
  private maneuverStage = 0;
  private maneuverHoldTimer = 0;

  private readonly listeners = new Set<GameStateListener>();
  private readonly callbacks: GameEngineCallbacks;

  constructor(callbacks: GameEngineCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getCurrentScenario(): ScenarioConfig {
    return this.runQueue[this.activeIndex] ?? SCENARIOS[0];
  }

  public subscribe(listener: GameStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): GameStateSnapshot {
    const scenario = this.getCurrentScenario();
    const totalSpan = Math.max(1, scenario.completeDistance - START_DISTANCE);
    const ratio = Math.max(
      0,
      Math.min(1, (this.distanceMeters - START_DISTANCE) / totalSpan)
    );

    return {
      mode: this.mode,
      phase: this.phase,
      scenario,
      activeIndex: this.activeIndex,
      totalInRun: this.runQueue.length,
      speedKmh: Math.round(this.effectiveSpeedKmh),
      speedLimitKmh: scenario.speedLimitKmh,
      gearLabel: computeGearLabel(this.effectiveSpeedKmh),
      points: this.points,
      maxPoints: INITIAL_POINTS,
      examFails: this.examFails,
      maxExamFails: MAX_EXAM_FAILS,
      examCorrect: this.examCorrect,
      streak: this.streak,
      timeScale: this.timeScale,
      blinkerSide: this.blinkerSide,
      headlightsOn: scenario.headlightsRecommended || scenario.isTunnel || scenario.wetness > 0.3,
      wipersOn: scenario.wipersActive,
      mirrorsChecked: this.mirrorsChecked,
      scenarioProgressRatio: ratio,
      lastAnswer: this.lastAnswer,
      policeFine: this.policeFine,
      examMistakes: this.examMistakes,
      progress: this.progress,
      muted: this.muted,
    };
  }

  public openMenu(): void {
    this.mode = "campaign";
    this.phase = "menu";
    this.runQueue = [SCENARIOS[0]];
    this.activeIndex = 0;
    this.timeScale = 1.0;
    this.blinkerSide = "none";
    this.lastAnswer = null;
    this.policeFine = null;
    this.steerInput = 0;
    this.throttleInput = 0;
    this.speedingTimer = 0;
    this.callbacks.onPoliceClear?.();
    this.maneuverStage = 0;
    this.maneuverHoldTimer = 0;
    this.distanceMeters = START_DISTANCE;
    this.currentLateralOffset = SCENARIOS[0].startLateralOffset;
    this.targetLateralOffset = SCENARIOS[0].startLateralOffset;
    this.effectiveSpeedKmh = 42;
    this.targetSpeedKmh = 42;
    this.callbacks.onScenarioChange?.(SCENARIOS[0]);
    this.emit();
  }

  public startCampaign(onlyFailed = false): void {
    const failedSet = new Set(this.progress.failedIds);
    const filtered = onlyFailed
      ? SCENARIOS.filter((s) => failedSet.has(s.id))
      : [...SCENARIOS];

    this.mode = "campaign";
    this.runQueue = filtered.length > 0 ? filtered : [...SCENARIOS];
    this.activeIndex = 0;
    this.points = INITIAL_POINTS;
    this.streak = 0;
    this.examMistakes = [];
    this.loadActiveScenario(true);
  }

  public startExam(): void {
    this.mode = "exam";
    this.runQueue = buildExamQueue(this.progress);
    this.activeIndex = 0;
    this.examFails = 0;
    this.examCorrect = 0;
    this.streak = 0;
    this.examMistakes = [];
    this.loadActiveScenario(true);
  }

  public startScenario(scenarioId: string): void {
    const found = SCENARIOS.find((s) => s.id === scenarioId);
    if (!found) return;
    this.mode = "practice";
    this.runQueue = [found];
    this.activeIndex = 0;
    this.points = INITIAL_POINTS;
    this.examMistakes = [];
    this.loadActiveScenario(true);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.emit();
  }

  public setSteerInput(dir: -1 | 0 | 1): void {
    this.steerInput = dir;
  }

  public setThrottleInput(throttle: -1 | 0 | 1): void {
    this.throttleInput = throttle;
  }

  public registerMirrorGlance(side: "left" | "right"): void {
    if (this.mirrorsChecked) return;
    if (this.phase !== "driving" && this.phase !== "question") return;
    const scenario = this.getCurrentScenario();
    if (scenario.mirrorCheckSide === "both" || scenario.mirrorCheckSide === side) {
      this.mirrorsChecked = true;
      this.callbacks.onMirrorValidated?.();
      this.emit();
    }
  }

  public submitAnswer(optionId: DgtOptionId): void {
    if (this.phase !== "question") return;
    const scenario = this.getCurrentScenario();
    const chosen = scenario.question.options.find((o) => o.id === optionId);
    const correct = scenario.question.options.find((o) => o.isCorrect);
    if (!chosen || !correct) return;

    this.progress = recordScenarioOutcome(this.progress, scenario.id, chosen.isCorrect);
    this.callbacks.onAnswerResult?.(chosen.isCorrect);

    if (chosen.isCorrect) {
      this.streak += 1;
      if (this.mode === "exam") {
        this.examCorrect += 1;
      }
      this.phase = "feedback-ok";
      this.timeScale = 1.0;
      this.maneuverStage = 0;
      this.maneuverHoldTimer = 0;
      this.applyManeuverStart(scenario);
      this.lastAnswer = {
        selectedId: optionId,
        correctId: correct.id,
        isCorrect: true,
        message: scenario.question.explanationSuccess,
        ruleRef: scenario.question.ruleRef,
        examTip: scenario.question.examTip,
      };
      this.emit();
      return;
    }

    this.streak = 0;
    this.blinkerSide = "none";
    this.lastAnswer = {
      selectedId: optionId,
      correctId: correct.id,
      isCorrect: false,
      message: scenario.question.explanationError,
      ruleRef: scenario.question.ruleRef,
      examTip: scenario.question.examTip,
    };

    this.triggerPolicePullover(
      scenario,
      {
        reason: "Infracción DGT · Respuesta incorrecta",
        detail: scenario.question.ruleRef,
        amountEur: 200,
        pointsLost: 1,
        isCollision: false,
      },
      1.65
    );
  }

  public retrySegment(resetPoints = false): void {
    if (resetPoints || this.points === 0) {
      this.points = INITIAL_POINTS;
    }
    this.loadActiveScenario(false);
  }

  public nextScenario(): void {
    if (this.mode === "exam") {
      if (this.activeIndex + 1 >= this.runQueue.length) {
        this.finishExam();
        return;
      }
      this.activeIndex += 1;
      this.loadActiveScenario(true);
      return;
    }

    if (this.activeIndex + 1 < this.runQueue.length) {
      this.activeIndex += 1;
      this.loadActiveScenario(true);
    } else {
      this.openMenu();
    }
  }

  public update(rawRealDt: number): void {
    const realDt = Math.min(rawRealDt, 0.05);
    const scenario = this.getCurrentScenario();

    const targetSlowMo = this.phase === "question" ? 1.0 : 0.0;
    this.visualSlowMo += (targetSlowMo - this.visualSlowMo) * (1 - Math.exp(-8.0 * realDt));

    const prevSpeed = this.effectiveSpeedKmh;
    const speedAlpha = 1 - Math.exp(-4.2 * realDt);
    this.effectiveSpeedKmh += (this.targetSpeedKmh - this.effectiveSpeedKmh) * speedAlpha;
    this.accelG = (this.effectiveSpeedKmh - prevSpeed) / Math.max(realDt, 0.008) / 35;

    const lateralAlpha = 1 - Math.exp(-3.4 * realDt * Math.max(0.25, this.timeScale));
    this.currentLateralOffset +=
      (this.targetLateralOffset - this.currentLateralOffset) * lateralAlpha;

    const mps = this.effectiveSpeedKmh / 3.6;

    switch (this.phase) {
      case "menu": {
        this.effectiveSpeedKmh = 42;
        this.targetSpeedKmh = 42;
        this.distanceMeters += mps * realDt;
        if (this.distanceMeters > 195) {
          this.distanceMeters = START_DISTANCE;
        }
        break;
      }
      case "driving": {
        const roadHalf = Math.max(2.6, scenario.roadWidth * 0.5 - 0.88);
        if (this.steerInput !== 0) {
          this.targetLateralOffset = Math.max(
            -roadHalf,
            Math.min(roadHalf, this.targetLateralOffset + this.steerInput * 3.8 * realDt)
          );
          this.blinkerSide = this.steerInput < 0 ? "left" : "right";
        } else {
          this.blinkerSide = "none";
        }

        if (this.throttleInput > 0) {
          this.targetSpeedKmh = Math.min(130, this.targetSpeedKmh + 38 * realDt);
        } else if (this.throttleInput < 0) {
          this.targetSpeedKmh = Math.max(0, this.targetSpeedKmh - 56 * realDt);
        } else {
          // Crucero suave hacia la velocidad base del tramo
          this.targetSpeedKmh += (scenario.baseSpeedKmh - this.targetSpeedKmh) * (1 - Math.exp(-1.8 * realDt));
        }

        this.distanceMeters += mps * realDt * this.timeScale;

        // Comprobar colisión real con tráfico, peatones, ciclistas o conos
        const collision = this.callbacks.onCheckCollision?.(
          this.distanceMeters,
          this.currentLateralOffset
        );
        if (collision) {
          this.streak = 0;
          this.blinkerSide = "none";
          this.lastAnswer = {
            selectedId: "A",
            correctId: scenario.question.options.find((o) => o.isCorrect)?.id ?? "A",
            isCorrect: false,
            message: `Has colisionado con ${collision.label}. Mantén la distancia lateral, anticipa el cruce y modera la velocidad.`,
            ruleRef: "Art. 3 y 45 RGC · Conducción negligente",
            examTip: "Usa ◀/▶ (A/D) para esquivar obstáculos y S/Freno para detenerte a tiempo.",
          };
          this.triggerPolicePullover(
            scenario,
            {
              reason: `Colisión con ${collision.label}`,
              detail: "Art. 3 RGC · Daños y conducción sin precaución",
              amountEur: 500,
              pointsLost: 2,
              isCollision: true,
            },
            1.85
          );
          break;
        }

        // Control de radar por exceso grave de velocidad (+20 km/h sobre el límite)
        if (this.effectiveSpeedKmh > scenario.speedLimitKmh + 20) {
          this.speedingTimer += realDt;
          if (this.speedingTimer >= 1.15) {
            this.streak = 0;
            this.blinkerSide = "none";
            this.lastAnswer = {
              selectedId: "A",
              correctId: scenario.question.options.find((o) => o.isCorrect)?.id ?? "A",
              isCorrect: false,
              message: `Circulabas a ${Math.round(this.effectiveSpeedKmh)} km/h en una vía limitada a ${scenario.speedLimitKmh} km/h.`,
              ruleRef: "Art. 48-50 RGC · Exceso de velocidad",
              examTip: "Respeta siempre la señal R-301 del tramo antes de llegar a la zona de decisión.",
            };
            this.triggerPolicePullover(
              scenario,
              {
                reason: `Exceso de velocidad (${Math.round(this.effectiveSpeedKmh)}/${scenario.speedLimitKmh} km/h)`,
                detail: "Radar DGT · Art. 50 RGC",
                amountEur: 300,
                pointsLost: 2,
                isCollision: false,
              },
              1.65
            );
            break;
          }
        } else {
          this.speedingTimer = Math.max(0, this.speedingTimer - realDt * 2);
        }

        if (this.distanceMeters >= scenario.decisionDistance) {
          this.distanceMeters = scenario.decisionDistance;
          this.phase = "question";
          this.timeScale = 0.05;
          this.steerInput = 0;
          this.throttleInput = 0;
          this.callbacks.onSlowMoEnter?.();
          this.emit();
        }
        break;
      }
      case "police-pullover": {
        this.targetSpeedKmh = 0;
        this.distanceMeters = Math.min(
          scenario.completeDistance,
          this.distanceMeters + mps * realDt * 0.45
        );
        this.policePulloverTimer -= realDt;
        this.callbacks.onPolicePulloverUpdate?.(
          this.policeTargetS,
          this.policeTargetLateral,
          realDt
        );
        if (this.policePulloverTimer <= 0) {
          this.phase = "feedback-err";
          this.timeScale = 0;
          this.effectiveSpeedKmh = 0;
          this.targetSpeedKmh = 0;
          this.emit();
        }
        break;
      }
      case "question": {
        const maxDrift = Math.min(
          scenario.stopDistance - 4,
          scenario.decisionDistance + 8.5
        );
        this.distanceMeters = Math.min(
          maxDrift,
          this.distanceMeters + mps * realDt * this.timeScale
        );
        break;
      }
      case "feedback-ok": {
        if (this.updateManeuverProgress(scenario, realDt)) {
          this.phase = "scenario-complete";
          this.targetSpeedKmh = 0;
          this.blinkerSide = "none";
          this.emit();
          break;
        }
        this.distanceMeters += mps * realDt * this.timeScale;
        if (this.distanceMeters >= scenario.completeDistance) {
          this.phase = "scenario-complete";
          this.targetSpeedKmh = 0;
          this.emit();
        }
        break;
      }
      case "scenario-complete": {
        this.targetSpeedKmh = 0;
        if (this.effectiveSpeedKmh < 1) {
          this.effectiveSpeedKmh = 0;
        } else {
          this.distanceMeters = Math.min(
            scenario.completeDistance + 14,
            this.distanceMeters + mps * realDt
          );
        }
        break;
      }
      case "feedback-err":
      case "exam-summary": {
        this.effectiveSpeedKmh = 0;
        this.targetSpeedKmh = 0;
        break;
      }
    }
  }

  public getDistanceMeters(): number {
    return this.distanceMeters;
  }

  public getLateralOffset(): number {
    return this.currentLateralOffset;
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  public getVisualSlowMo(): number {
    return this.visualSlowMo;
  }

  public getBlinkerSide(): BlinkerSide {
    return this.blinkerSide;
  }

  public getEffectiveSpeedKmh(): number {
    return this.effectiveSpeedKmh;
  }

  public getAccelG(): number {
    return this.accelG;
  }

  public isUsingRightTurnPath(): boolean {
    if (this.phase !== "feedback-ok" && this.phase !== "scenario-complete") {
      return false;
    }
    const m = this.getCurrentScenario().maneuver;
    return (
      m === "turn-right-arrow" ||
      m === "yield-right-turn" ||
      m === "roundabout-outer" ||
      m === "exit-right"
    );
  }

  private loadActiveScenario(notifyScene: boolean): void {
    const scenario = this.getCurrentScenario();
    this.phase = "driving";
    this.timeScale = 1.0;
    this.blinkerSide = "none";
    this.mirrorsChecked = false;
    this.lastAnswer = null;
    this.policeFine = null;
    this.policePulloverTimer = 0;
    this.steerInput = 0;
    this.throttleInput = 0;
    this.speedingTimer = 0;
    this.callbacks.onPoliceClear?.();
    this.maneuverStage = 0;
    this.maneuverHoldTimer = 0;
    this.distanceMeters = START_DISTANCE;
    this.currentLateralOffset = scenario.startLateralOffset;
    this.targetLateralOffset = scenario.startLateralOffset;
    this.effectiveSpeedKmh = scenario.baseSpeedKmh;
    this.targetSpeedKmh = scenario.baseSpeedKmh;
    if (notifyScene) {
      this.callbacks.onScenarioChange?.(scenario);
    }
    this.emit();
  }

  private triggerPolicePullover(
    scenario: ScenarioConfig,
    fine: PoliceFineInfo,
    durationSec: number
  ): void {
    this.phase = "police-pullover";
    this.timeScale = 1.0;
    this.targetSpeedKmh = 0;
    this.steerInput = 0;
    this.throttleInput = 0;
    this.policeFine = fine;
    this.policePulloverTimer = durationSec;

    if (this.mode === "exam") {
      this.examFails += 1;
      this.examMistakes = [
        ...this.examMistakes,
        {
          scenarioId: scenario.id,
          locationTitle: scenario.locationTitle,
          ruleRef: fine.detail,
          explanation: this.lastAnswer?.message ?? fine.reason,
        },
      ];
    } else {
      this.points = Math.max(0, this.points - fine.pointsLost);
    }

    const roadHalf = Math.max(2.6, scenario.roadWidth * 0.5 - 0.9);
    const sideOffset = this.currentLateralOffset > 0 ? -1.85 : 1.85;
    this.policeTargetS = Math.min(scenario.completeDistance - 2, this.distanceMeters + 7.4);
    this.policeTargetLateral = Math.max(
      -roadHalf,
      Math.min(roadHalf, this.currentLateralOffset + sideOffset)
    );

    const startS = Math.max(6, this.distanceMeters - 16);
    this.callbacks.onPolicePulloverStart?.(startS, this.policeTargetLateral, fine.isCollision);
    this.emit();
  }

  private finishExam(): void {
    this.phase = "exam-summary";
    this.timeScale = 0;
    this.blinkerSide = "none";
    this.progress = recordExamScore(this.progress, this.examCorrect);
    this.callbacks.onExamCompleted?.(this.examFails <= MAX_EXAM_FAILS);
    this.emit();
  }

  private applyManeuverStart(scenario: ScenarioConfig): void {
    switch (scenario.maneuver) {
      case "merge-left":
        this.blinkerSide = "left";
        this.targetLateralOffset = -0.33;
        this.targetSpeedKmh = 78;
        break;
      case "exit-right":
        this.blinkerSide = "right";
        this.targetLateralOffset = 3.18;
        this.targetSpeedKmh = 72;
        break;
      case "overtake-cyclist":
        this.blinkerSide = "left";
        this.targetLateralOffset = -1.25;
        this.targetSpeedKmh = 46;
        break;
      case "overtake-legal":
        this.blinkerSide = "left";
        this.targetLateralOffset = -2.05;
        this.targetSpeedKmh = 88;
        break;
      case "roundabout-outer":
        this.blinkerSide = "right";
        this.targetSpeedKmh = 24;
        break;
      case "yield-cross":
      case "yield-right":
      case "turn-right-arrow":
        this.blinkerSide = scenario.maneuver === "turn-right-arrow" ? "right" : "none";
        this.targetSpeedKmh = 14;
        break;
      case "keep-lane":
      case "tunnel-cruise":
      case "slow-zone30":
      case "rain-cruise":
        this.blinkerSide = "none";
        this.targetSpeedKmh = Math.min(scenario.baseSpeedKmh, scenario.speedLimitKmh);
        break;
      case "double-stop":
        this.blinkerSide = "none";
        this.targetSpeedKmh = 18;
        break;
      case "stop-at-line":
        this.blinkerSide = "none";
        this.targetSpeedKmh = 18;
        break;
      case "yield-stop":
        this.blinkerSide = "none";
        this.targetSpeedKmh = 16;
        break;
      case "yield-right-turn":
        this.blinkerSide = "right";
        this.targetSpeedKmh = 16;
        break;
      case "workzone-shift":
        this.blinkerSide = "left";
        this.targetLateralOffset = -1.65;
        this.targetSpeedKmh = 30;
        break;
      case "steep-yield-right":
        this.blinkerSide = "right";
        this.targetLateralOffset = 2.05;
        this.targetSpeedKmh = 14;
        break;
      case "curve-slow":
        this.blinkerSide = "none";
        this.targetSpeedKmh = 46;
        break;
      case "shoulder-stop":
        this.blinkerSide = "right";
        this.targetLateralOffset = 3.85;
        this.targetSpeedKmh = 32;
        break;
    }
  }

  private updateManeuverProgress(scenario: ScenarioConfig, realDt: number): boolean {
    if (scenario.maneuver === "overtake-cyclist" && this.maneuverStage === 0 && this.distanceMeters > 152) {
      this.maneuverStage = 1;
      this.blinkerSide = "right";
      this.targetLateralOffset = scenario.startLateralOffset;
    } else if (scenario.maneuver === "overtake-legal" && this.maneuverStage === 0 && this.distanceMeters > 162) {
      this.maneuverStage = 1;
      this.blinkerSide = "right";
      this.targetLateralOffset = scenario.startLateralOffset;
    } else if (scenario.maneuver === "exit-right" && this.maneuverStage === 0 && this.distanceMeters > 118) {
      this.maneuverStage = 1;
      this.targetSpeedKmh = 44;
    } else if (scenario.maneuver === "roundabout-outer" && this.maneuverStage === 0 && this.distanceMeters > 116) {
      this.maneuverStage = 1;
      this.targetLateralOffset = 1.62;
      this.targetSpeedKmh = 30;
    } else if (scenario.maneuver === "turn-right-arrow") {
      if (this.maneuverStage === 0 && this.distanceMeters >= scenario.stopDistance - 5.5) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 0.85;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 2;
          this.targetSpeedKmh = 28;
        }
      }
    } else if (
      (scenario.maneuver === "yield-cross" || scenario.maneuver === "yield-right") &&
      this.maneuverStage === 0 &&
      this.distanceMeters > scenario.stopDistance - 1.5
    ) {
      this.maneuverStage = 1;
      this.targetSpeedKmh = scenario.baseSpeedKmh;
    } else if (scenario.maneuver === "double-stop") {
      if (this.maneuverStage === 0 && this.distanceMeters >= scenario.stopDistance - 3.8) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.0;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 2;
          this.targetSpeedKmh = 10;
        }
      } else if (this.maneuverStage === 2 && this.distanceMeters >= scenario.stopDistance + 1.0) {
        this.maneuverStage = 3;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 0.9;
      } else if (this.maneuverStage === 3) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 4;
          this.targetSpeedKmh = scenario.baseSpeedKmh;
        }
      }
    } else if (scenario.maneuver === "stop-at-line") {
      if (this.maneuverStage === 0 && this.distanceMeters >= scenario.stopDistance - 7.5) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.6;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          return true;
        }
      }
    } else if (scenario.maneuver === "yield-stop") {
      if (this.maneuverStage === 0 && this.distanceMeters >= scenario.stopDistance - 6.0) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.6;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 2;
          this.targetSpeedKmh = scenario.baseSpeedKmh;
        }
      }
    } else if (scenario.maneuver === "yield-right-turn") {
      if (this.maneuverStage === 0 && this.distanceMeters >= scenario.stopDistance - 5.5) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.4;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 2;
          this.targetSpeedKmh = 26;
        }
      }
    } else if (scenario.maneuver === "workzone-shift") {
      if (this.maneuverStage === 0 && this.distanceMeters > 172) {
        this.maneuverStage = 1;
        this.blinkerSide = "right";
        this.targetLateralOffset = scenario.startLateralOffset;
      }
    } else if (scenario.maneuver === "steep-yield-right") {
      if (this.maneuverStage === 0 && this.distanceMeters >= 118) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.7;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          this.maneuverStage = 2;
          this.blinkerSide = "left";
          this.targetLateralOffset = -0.85;
          this.targetSpeedKmh = 34;
        }
      }
    } else if (scenario.maneuver === "curve-slow") {
      if (this.maneuverStage === 0 && this.distanceMeters > 158) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 70;
      }
    } else if (scenario.maneuver === "shoulder-stop") {
      if (this.maneuverStage === 0 && this.distanceMeters >= 132) {
        this.maneuverStage = 1;
        this.targetSpeedKmh = 0;
        this.maneuverHoldTimer = 1.6;
      } else if (this.maneuverStage === 1) {
        this.maneuverHoldTimer -= realDt;
        if (this.maneuverHoldTimer <= 0) {
          return true;
        }
      }
    }
    return false;
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
