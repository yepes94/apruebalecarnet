export type GameMode = "campaign" | "exam" | "practice";

export type GamePhase =
  | "menu"
  | "driving"
  | "question"
  | "feedback-ok"
  | "police-pullover"
  | "feedback-err"
  | "scenario-complete"
  | "exam-summary";

export type CityZone = "Barcelona" | "Sabadell";

export type ScenarioTopic =
  | "prioridad"
  | "velocidad"
  | "senales"
  | "maniobras"
  | "seguridad";

export type DgtOptionId = "A" | "B" | "C";

export type RoadEnvironmentType =
  | "ronda-merge"
  | "litoral-exit"
  | "tunnel"
  | "eixample-bus"
  | "urban-cross"
  | "zone-30"
  | "highway-c58"
  | "roundabout"
  | "unmarked-right"
  | "cyclist-solid"
  | "red-arrow"
  | "rain-highway"
  | "double-stop"
  | "steady-amber-cross"
  | "ambulance-cross"
  | "pedestrian-turn"
  | "tram-cross"
  | "no-parking-r308"
  | "workzone-cones"
  | "no-left-r303"
  | "steep-narrowing"
  | "contraflow-c58"
  | "cyclist-peloton"
  | "night-travesia"
  | "sharp-curve"
  | "breakdown-v16"
  | "residential-s28"
  | "auto-road-s3";

export type WeatherPreset =
  | "mediterranean-day"
  | "golden-litoral"
  | "tunnel-day"
  | "rainy-dusk"
  | "night-urban";

export type ManeuverType =
  | "merge-left"
  | "exit-right"
  | "tunnel-cruise"
  | "keep-lane"
  | "yield-cross"
  | "slow-zone30"
  | "overtake-legal"
  | "roundabout-outer"
  | "yield-right"
  | "overtake-cyclist"
  | "turn-right-arrow"
  | "rain-cruise"
  | "double-stop"
  | "stop-at-line"
  | "yield-stop"
  | "yield-right-turn"
  | "workzone-shift"
  | "steep-yield-right"
  | "curve-slow"
  | "shoulder-stop";

export type TrafficLightMode =
  | "none"
  | "green"
  | "flashing-amber"
  | "steady-amber"
  | "red-green-arrow";

export type BlinkerSide = "none" | "left" | "right";

export type DgtSignCode =
  | "R-1"
  | "R-2"
  | "R-301-20"
  | "R-301-30"
  | "R-301-50"
  | "R-301-60"
  | "R-301-80"
  | "R-301-90"
  | "R-301-120"
  | "R-303"
  | "R-308"
  | "R-402"
  | "S-1"
  | "S-3"
  | "S-5"
  | "S-18"
  | "S-28"
  | "S-500"
  | "P-13a"
  | "P-16a"
  | "P-18"
  | "P-20"
  | "P-22";

export interface VerticalSignPlacement {
  readonly code: DgtSignCode;
  readonly stackedCode?: DgtSignCode;
  readonly distance: number;
  readonly side: "left" | "right";
  readonly extraOffset?: number;
}

export interface DgtOption {
  readonly id: DgtOptionId;
  readonly label: string;
  readonly isCorrect: boolean;
}

export interface DgtQuestion {
  readonly prompt: string;
  readonly options: readonly [DgtOption, DgtOption, DgtOption];
  readonly ruleRef: string;
  readonly examTip: string;
  readonly explanationSuccess: string;
  readonly explanationError: string;
}

export interface ScenarioConfig {
  readonly id: string;
  readonly index: number;
  readonly city: CityZone;
  readonly topic: ScenarioTopic;
  readonly locationTitle: string;
  readonly subtitle: string;
  readonly gpsLabel: string;
  readonly gantryText: string;
  readonly gantrySubtext: string;
  readonly gantryTheme: "blue" | "green" | "white";
  readonly envType: RoadEnvironmentType;
  readonly weather: WeatherPreset;
  readonly roadLanes: 2 | 3;
  readonly roadWidth: number;
  readonly startLateralOffset: number;
  readonly baseSpeedKmh: number;
  readonly speedLimitKmh: number;
  readonly decisionDistance: number;
  readonly solidStartDistance: number;
  readonly stopDistance: number;
  readonly intersectionEndDistance: number;
  readonly completeDistance: number;
  readonly hasIntersection: boolean;
  readonly hasZebra: boolean;
  readonly stopStyle: 0 | 1 | 2;
  readonly hasBusLane: boolean;
  readonly hasAccelGore: boolean;
  readonly isTunnel: boolean;
  readonly wetness: number;
  readonly headlightsRecommended: boolean;
  readonly wipersActive: boolean;
  readonly maneuver: ManeuverType;
  readonly trafficLight: TrafficLightMode;
  readonly verticalSigns: readonly VerticalSignPlacement[];
  readonly mirrorCheckSide: "left" | "right" | "both";
  readonly question: DgtQuestion;
}

export interface AnswerFeedback {
  readonly selectedId: DgtOptionId;
  readonly correctId: DgtOptionId;
  readonly isCorrect: boolean;
  readonly message: string;
  readonly ruleRef: string;
  readonly examTip: string;
}

export interface ExamMistake {
  readonly scenarioId: string;
  readonly locationTitle: string;
  readonly ruleRef: string;
  readonly explanation: string;
}

export interface ScenarioProgress {
  readonly masteredIds: string[];
  readonly failedIds: string[];
  readonly bestExamScore: number;
  readonly totalAnswered: number;
  readonly totalCorrect: number;
}

export interface PoliceFineInfo {
  readonly reason: string;
  readonly detail: string;
  readonly amountEur: number;
  readonly pointsLost: number;
  readonly isCollision: boolean;
}

export interface GameStateSnapshot {
  readonly mode: GameMode;
  readonly phase: GamePhase;
  readonly scenario: ScenarioConfig;
  readonly activeIndex: number;
  readonly totalInRun: number;
  readonly speedKmh: number;
  readonly speedLimitKmh: number;
  readonly gearLabel: string;
  readonly points: number;
  readonly maxPoints: number;
  readonly examFails: number;
  readonly maxExamFails: number;
  readonly examCorrect: number;
  readonly streak: number;
  readonly timeScale: number;
  readonly blinkerSide: BlinkerSide;
  readonly headlightsOn: boolean;
  readonly wipersOn: boolean;
  readonly mirrorsChecked: boolean;
  readonly scenarioProgressRatio: number;
  readonly lastAnswer: AnswerFeedback | null;
  readonly policeFine: PoliceFineInfo | null;
  readonly examMistakes: readonly ExamMistake[];
  readonly progress: ScenarioProgress;
  readonly muted: boolean;
}
