import "@ui-sdk/web/button";
import "@ui-sdk/web/dialog";
import "@ui-sdk/web/meter";
import "@ui-sdk/web/progress";
import "@ui-sdk/web/toast";
import {
  registerShortcut,
  type UiButtonElement,
  type UiDialogElement,
  type UiGaugeElement,
  type UiMeterElement,
  type UiToastRegionElement,
} from "@ui-sdk/web";
import { createToaster, type ToastContent, type Toaster } from "@ui-sdk/web/toast";
import { SCENARIOS } from "../game/scenarios";
import type {
  CityZone,
  DgtOptionId,
  GamePhase,
  GameStateSnapshot,
  ScenarioConfig,
  ScenarioProgress,
  ScenarioTopic,
} from "../game/types";

type MenuFilter = "all" | "pending" | ScenarioTopic;

const TOPIC_LABELS: Record<ScenarioTopic, string> = {
  prioridad: "Prioridad",
  senales: "Señales",
  velocidad: "Velocidad",
  maniobras: "Maniobras",
  seguridad: "Seguridad",
};

export interface HudCallbacks {
  onStartCampaign: (onlyFailed: boolean) => void;
  onStartExam: () => void;
  onStartScenario: (scenarioId: string) => void;
  onOpenMenu: () => void;
  onToggleMute: () => void;
  onAnswer: (optionId: DgtOptionId) => void;
  onRetry: (resetPoints: boolean) => void;
  onNext: () => void;
  onSteerInput: (dir: -1 | 0 | 1) => void;
  onThrottleInput: (throttle: -1 | 0 | 1) => void;
}

export class HudOverlay {
  private readonly callbacks: HudCallbacks;
  private readonly topStackEl: HTMLElement;
  private readonly speedValueEl: HTMLElement;
  private readonly gearValueEl: HTMLElement;
  private readonly speedLimitEl: HTMLElement;
  private readonly slowmoBadgeEl: HTMLElement;
  private readonly blinkerBadgeEl: HTMLElement;
  private readonly mirrorBadgeEl: HTMLElement;
  private readonly lightsBadgeEl: HTMLElement;
  private readonly vignetteEl: HTMLElement;
  private readonly policeVignetteEl: HTMLElement;
  private readonly policeBannerEl: HTMLElement;
  private readonly dragHintEl: HTMLElement;
  private readonly touchControlsEl: HTMLElement;
  private readonly orientationGuardEl: HTMLElement;
  private readonly orientationDismissBtn: HTMLButtonElement;

  private readonly pointsMeter: UiMeterElement;
  private readonly meterLabelEl: HTMLElement;
  private readonly routeProgress: UiGaugeElement;
  private readonly routeProgressLabelEl: HTMLElement;
  private readonly muteWrapper: UiButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly menuBtnWrapper: UiButtonElement;

  private readonly menuOverlayEl: HTMLElement;
  private readonly statsStripEl: HTMLElement;
  private readonly filterStripEl: HTMLElement;
  private readonly campaignBtnWrapper: UiButtonElement;
  private readonly examBtnWrapper: UiButtonElement;
  private readonly failedBtnWrapper: UiButtonElement;
  private readonly failedSubEl: HTMLElement;
  private readonly bcnSectionEl: HTMLElement;
  private readonly bcnTitleEl: HTMLElement;
  private readonly bcnGridEl: HTMLElement;
  private readonly sbdSectionEl: HTMLElement;
  private readonly sbdTitleEl: HTMLElement;
  private readonly sbdGridEl: HTMLElement;
  private readonly emptyFilterMsgEl: HTMLElement;

  private readonly questionDialog: UiDialogElement;
  private readonly dialogContentEl: HTMLElement;
  private readonly dialogTagEl: HTMLElement;
  private readonly dialogTitleEl: HTMLElement;
  private readonly dialogDescEl: HTMLElement;
  private readonly ruleRefEl: HTMLElement;

  private readonly optionWrappers: Record<DgtOptionId, UiButtonElement>;
  private readonly optionButtons: Record<DgtOptionId, HTMLButtonElement>;

  private readonly errorBoxEl: HTMLElement;
  private readonly fineTicketEl: HTMLElement;
  private readonly errorTextEl: HTMLElement;
  private readonly errorTipEl: HTMLElement;
  private readonly errorRetryWrapper: UiButtonElement;
  private readonly errorRetryBtn: HTMLButtonElement;

  private readonly completeCardEl: HTMLElement;
  private readonly completeTitleEl: HTMLElement;
  private readonly completeDescEl: HTMLElement;
  private readonly completeTipEl: HTMLElement;
  private readonly completeNextWrapper: UiButtonElement;
  private readonly completeNextBtn: HTMLButtonElement;
  private readonly completeRepeatWrapper: UiButtonElement;

  private readonly examSummaryEl: HTMLElement;
  private readonly examStampEl: HTMLElement;
  private readonly examScoreEl: HTMLElement;
  private readonly examMistakesEl: HTMLElement;
  private readonly examRetryWrapper: UiButtonElement;
  private readonly examMenuWrapper: UiButtonElement;

  private readonly toaster: Toaster<ToastContent>;
  private readonly unregisterShortcuts: Array<() => void> = [];

  private currentPhase: GamePhase = "menu";
  private currentMode: GameStateSnapshot["mode"] = "campaign";
  private lastToastedKey = "";
  private currentPoints = 8;
  private lastProgressFingerprint = "";
  private selectedFilter: MenuFilter = "all";
  private lastProgress: ScenarioProgress | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.toaster = createToaster();

    root.innerHTML = `
      <div class="slowmo-vignette" data-active="false" aria-hidden="true"></div>
      <div class="police-vignette" data-active="false" aria-hidden="true"></div>

      <div class="orientation-guard" data-role="orientation-guard" data-dismissed="false" aria-live="polite">
        <div class="orientation-card">
          <div class="orientation-icon" aria-hidden="true">📱↻</div>
          <h2 class="orientation-title">Mejor en horizontal</h2>
          <p class="orientation-desc">
            Gira tu móvil en horizontal para ver el salpicadero, los retrovisores y conducir con comodidad.
          </p>
          <button type="button" class="orientation-dismiss-btn" data-role="orientation-dismiss">
            Continuar en vertical
          </button>
        </div>
      </div>

      <div class="hud-top-stack" data-role="top-stack" hidden>
        <header class="hud-top-bar" aria-label="Panel de conducción">
          <div class="hud-cluster">
            <div class="hud-pill" aria-live="off">
              <span class="speed-value" data-role="speed-value">45</span>
              <span class="speed-unit">km/h</span>
              <span class="gear-pill" data-role="gear-value">D3</span>
            </div>
            <span class="status-badge slowmo-badge" data-role="slowmo-badge" hidden>0.05× Decisión</span>
            <span class="status-badge blinker-badge" data-role="blinker-badge" hidden>◀ Intermitente</span>
            <span class="status-badge mirror-badge" data-role="mirror-badge" hidden>👀 Espejos OK</span>
            <span class="status-badge lights-badge" data-role="lights-badge" hidden>💡 Cruce</span>
          </div>

          <div class="speed-sign" data-role="speed-limit" aria-label="Velocidad máxima">50</div>

          <div class="hud-right-cluster">
            <div class="points-card">
              <ui-meter value="8" min="0" max="8" data-level="high">
                <ui-meter-label>Carnet</ui-meter-label>
                <ui-meter-value></ui-meter-value>
                <ui-meter-track>
                  <ui-meter-indicator></ui-meter-indicator>
                </ui-meter-track>
              </ui-meter>
            </div>
            <ui-button data-role="toggle-mute">
              <button type="button" class="icon-hud-btn" aria-label="Silenciar o activar sonido">🔊</button>
            </ui-button>
            <ui-button data-role="open-menu">
              <button type="button" class="icon-hud-btn">Mapa</button>
            </ui-button>
          </div>
        </header>

        <div class="route-strip">
          <ui-progress value="0" max="100">
            <ui-progress-label data-role="route-label"></ui-progress-label>
            <ui-progress-value></ui-progress-value>
            <ui-progress-track>
              <ui-progress-indicator></ui-progress-indicator>
            </ui-progress-track>
          </ui-progress>
        </div>

        <div class="drag-hint" data-role="drag-hint" data-hidden="false">
          ↔ Arrastra o ◀ ▶: retrovisores · A/D: esquivar · W/S: gas/freno
        </div>

        <div class="police-alert-banner" data-role="police-banner" hidden>
          🚓 ¡ALTO! POLICÍA · DETENIENDO VEHÍCULO...
        </div>
      </div>

      <section class="menu-overlay" data-role="menu-overlay" aria-label="Selector de situaciones Barcelona y Sabadell">
        <div class="menu-shell">
          <div class="menu-hero">
            <div>
              <span class="menu-eyebrow">Simulador Vial 3D · DGT España</span>
              <h1 class="menu-title">AprobarCarnet 3D · Barcelona &amp; Sabadell</h1>
              <p class="menu-subtitle">
                ${SCENARIOS.length} maniobras reales y preguntas trampa del examen teórico sobre el asfalto de Barcelona y Sabadell.
              </p>
            </div>
            <div class="stats-strip" data-role="stats-strip"></div>
          </div>

          <div class="menu-actions">
            <ui-button data-role="start-campaign">
              <button type="button" class="primary-cta">
                <span>Iniciar Campaña (${SCENARIOS.length} retos)</span>
                <span class="cta-sub">Recorrido progresivo BCN + Sabadell</span>
              </button>
            </ui-button>
            <ui-button data-role="start-exam">
              <button type="button" class="secondary-cta">
                <span>Simulacro Examen Oficial DGT</span>
                <span class="cta-sub">10 preguntas aleatorias · máx. 2 fallos</span>
              </button>
            </ui-button>
            <ui-button data-role="start-failed" hidden>
              <button type="button" class="warn-cta">
                <span>Repasar preguntas falladas</span>
                <span class="cta-sub" data-role="failed-sub">0 pendientes</span>
              </button>
            </ui-button>
          </div>

          <div class="filter-strip" data-role="filter-strip" role="group" aria-label="Filtrar situaciones por temática">
            <button type="button" class="filter-chip" data-filter="all" data-active="true">Todas (${SCENARIOS.length})</button>
            <button type="button" class="filter-chip" data-filter="prioridad" data-active="false">Prioridad</button>
            <button type="button" class="filter-chip" data-filter="senales" data-active="false">Señales</button>
            <button type="button" class="filter-chip" data-filter="velocidad" data-active="false">Velocidad</button>
            <button type="button" class="filter-chip" data-filter="maniobras" data-active="false">Maniobras</button>
            <button type="button" class="filter-chip" data-filter="seguridad" data-active="false">Seguridad</button>
            <button type="button" class="filter-chip" data-filter="pending" data-active="false">Sin dominar</button>
          </div>

          <div data-role="bcn-section">
            <h2 class="city-section-title" data-role="bcn-title">Barcelona · Rondas, Túnel y Eixample</h2>
            <div class="scenarios-grid" data-role="bcn-grid"></div>
          </div>

          <div data-role="sbd-section">
            <h2 class="city-section-title" data-role="sbd-title">Sabadell &amp; C-58 · Rotonda, Ciclistas y Carreteras</h2>
            <div class="scenarios-grid" data-role="sbd-grid"></div>
          </div>

          <p class="empty-filter-msg" data-role="empty-filter-msg" hidden>
            ¡Has dominado todas las situaciones! Selecciona «Todas» o haz un simulacro oficial.
          </p>
        </div>
      </section>

      <ui-toast-region side="top" align="center" aria-label="Notificaciones DGT">
        <template>
          <ui-toast>
            <ui-toast-title></ui-toast-title>
            <ui-toast-description></ui-toast-description>
          </ui-toast>
        </template>
      </ui-toast-region>

      <div class="touch-controls" data-role="touch-controls" hidden>
        <div class="touch-group">
          <button type="button" class="touch-btn touch-steer" data-steer="-1" aria-label="Girar izquierda">◀</button>
          <button type="button" class="touch-btn touch-steer" data-steer="1" aria-label="Girar derecha">▶</button>
        </div>
        <div class="touch-group">
          <button type="button" class="touch-btn touch-brake" data-throttle="-1" aria-label="Frenar">FRENO</button>
          <button type="button" class="touch-btn touch-gas" data-throttle="1" aria-label="Acelerar">GAS</button>
        </div>
      </div>

      <div class="hud-bottom-slot">
        <ui-dialog modal="false" close-on-outside-press="false" dismissible="false">
          <ui-dialog-content inline keep-mounted initial-focus="none" hidden>
            <div class="dialog-meta">
              <span class="dgt-tag" data-role="dialog-tag">Test DGT · En ruta</span>
              <span class="dgt-rule" data-role="rule-ref"></span>
            </div>
            <ui-dialog-title></ui-dialog-title>
            <ui-dialog-description>
              Comprueba espejos, señales verticales y marcas viales antes de decidir.
            </ui-dialog-description>
            <div class="options-grid">
              <ui-button data-option="A">
                <button type="button" class="option-btn"></button>
              </ui-button>
              <ui-button data-option="B">
                <button type="button" class="option-btn"></button>
              </ui-button>
              <ui-button data-option="C">
                <button type="button" class="option-btn"></button>
              </ui-button>
            </div>
            <div class="error-box" hidden>
              <div class="fine-ticket" data-role="fine-ticket" hidden></div>
              <p class="error-text"></p>
              <p class="tip-pill" data-role="error-tip"></p>
              <div class="action-row">
                <ui-button data-role="retry-error">
                  <button type="button" class="action-btn" data-variant="danger">
                    Reintentar tramo
                  </button>
                </ui-button>
              </div>
            </div>
          </ui-dialog-content>
        </ui-dialog>

        <section class="complete-card" aria-label="Resultado del tramo" hidden>
          <div>
            <h2 class="complete-title" data-role="complete-title">Maniobra ejecutada con éxito</h2>
            <p class="complete-desc" data-role="complete-desc"></p>
          </div>
          <p class="tip-pill" data-role="complete-tip"></p>
          <div class="action-row">
            <ui-button data-role="complete-repeat">
              <button type="button" class="action-btn" data-variant="ghost">Repetir</button>
            </ui-button>
            <ui-button data-role="complete-next">
              <button type="button" class="action-btn">Siguiente situación →</button>
            </ui-button>
          </div>
        </section>

        <section class="exam-summary-card" aria-label="Calificación final Examen DGT" hidden>
          <span class="exam-stamp" data-role="exam-stamp" data-passed="true">APTO</span>
          <h2 class="complete-title" data-role="exam-score"></h2>
          <ul class="mistake-list" data-role="exam-mistakes"></ul>
          <div class="action-row">
            <ui-button data-role="exam-menu">
              <button type="button" class="action-btn" data-variant="ghost">Volver al mapa</button>
            </ui-button>
            <ui-button data-role="exam-retry">
              <button type="button" class="action-btn">Repetir Simulacro</button>
            </ui-button>
          </div>
        </section>
      </div>
    `;

    this.topStackEl = root.querySelector<HTMLElement>('[data-role="top-stack"]')!;
    this.speedValueEl = root.querySelector<HTMLElement>('[data-role="speed-value"]')!;
    this.gearValueEl = root.querySelector<HTMLElement>('[data-role="gear-value"]')!;
    this.speedLimitEl = root.querySelector<HTMLElement>('[data-role="speed-limit"]')!;
    this.slowmoBadgeEl = root.querySelector<HTMLElement>('[data-role="slowmo-badge"]')!;
    this.blinkerBadgeEl = root.querySelector<HTMLElement>('[data-role="blinker-badge"]')!;
    this.mirrorBadgeEl = root.querySelector<HTMLElement>('[data-role="mirror-badge"]')!;
    this.lightsBadgeEl = root.querySelector<HTMLElement>('[data-role="lights-badge"]')!;
    this.vignetteEl = root.querySelector<HTMLElement>(".slowmo-vignette")!;
    this.policeVignetteEl = root.querySelector<HTMLElement>(".police-vignette")!;
    this.policeBannerEl = root.querySelector<HTMLElement>('[data-role="police-banner"]')!;
    this.dragHintEl = root.querySelector<HTMLElement>('[data-role="drag-hint"]')!;
    this.touchControlsEl = root.querySelector<HTMLElement>('[data-role="touch-controls"]')!;
    this.orientationGuardEl = root.querySelector<HTMLElement>('[data-role="orientation-guard"]')!;
    this.orientationDismissBtn = root.querySelector<HTMLButtonElement>(
      '[data-role="orientation-dismiss"]'
    )!;

    this.pointsMeter = root.querySelector<UiMeterElement>("ui-meter")!;
    this.meterLabelEl = root.querySelector<HTMLElement>("ui-meter-label")!;
    this.routeProgress = root.querySelector<UiGaugeElement>("ui-progress")!;
    this.routeProgressLabelEl = root.querySelector<HTMLElement>('[data-role="route-label"]')!;
    this.muteWrapper = root.querySelector<UiButtonElement>('ui-button[data-role="toggle-mute"]')!;
    this.muteBtn = this.muteWrapper.querySelector<HTMLButtonElement>("button")!;
    this.menuBtnWrapper = root.querySelector<UiButtonElement>('ui-button[data-role="open-menu"]')!;

    this.menuOverlayEl = root.querySelector<HTMLElement>('[data-role="menu-overlay"]')!;
    this.statsStripEl = root.querySelector<HTMLElement>('[data-role="stats-strip"]')!;
    this.filterStripEl = root.querySelector<HTMLElement>('[data-role="filter-strip"]')!;
    this.campaignBtnWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="start-campaign"]'
    )!;
    this.examBtnWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="start-exam"]'
    )!;
    this.failedBtnWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="start-failed"]'
    )!;
    this.failedSubEl = root.querySelector<HTMLElement>('[data-role="failed-sub"]')!;
    this.bcnSectionEl = root.querySelector<HTMLElement>('[data-role="bcn-section"]')!;
    this.bcnTitleEl = root.querySelector<HTMLElement>('[data-role="bcn-title"]')!;
    this.bcnGridEl = root.querySelector<HTMLElement>('[data-role="bcn-grid"]')!;
    this.sbdSectionEl = root.querySelector<HTMLElement>('[data-role="sbd-section"]')!;
    this.sbdTitleEl = root.querySelector<HTMLElement>('[data-role="sbd-title"]')!;
    this.sbdGridEl = root.querySelector<HTMLElement>('[data-role="sbd-grid"]')!;
    this.emptyFilterMsgEl = root.querySelector<HTMLElement>('[data-role="empty-filter-msg"]')!;

    const toastRegion = root.querySelector<UiToastRegionElement>("ui-toast-region")!;
    toastRegion.toaster = this.toaster;

    this.questionDialog = root.querySelector<UiDialogElement>("ui-dialog")!;
    this.dialogContentEl = root.querySelector<HTMLElement>("ui-dialog-content")!;
    this.dialogTagEl = root.querySelector<HTMLElement>('[data-role="dialog-tag"]')!;
    this.dialogTitleEl = root.querySelector<HTMLElement>("ui-dialog-title")!;
    this.dialogDescEl = root.querySelector<HTMLElement>("ui-dialog-description")!;
    this.ruleRefEl = root.querySelector<HTMLElement>('[data-role="rule-ref"]')!;

    const optA = root.querySelector<UiButtonElement>('ui-button[data-option="A"]')!;
    const optB = root.querySelector<UiButtonElement>('ui-button[data-option="B"]')!;
    const optC = root.querySelector<UiButtonElement>('ui-button[data-option="C"]')!;
    this.optionWrappers = { A: optA, B: optB, C: optC };
    this.optionButtons = {
      A: optA.querySelector<HTMLButtonElement>("button")!,
      B: optB.querySelector<HTMLButtonElement>("button")!,
      C: optC.querySelector<HTMLButtonElement>("button")!,
    };

    this.errorBoxEl = root.querySelector<HTMLElement>(".error-box")!;
    this.fineTicketEl = root.querySelector<HTMLElement>('[data-role="fine-ticket"]')!;
    this.errorTextEl = root.querySelector<HTMLElement>(".error-text")!;
    this.errorTipEl = root.querySelector<HTMLElement>('[data-role="error-tip"]')!;
    this.errorRetryWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="retry-error"]'
    )!;
    this.errorRetryBtn = this.errorRetryWrapper.querySelector<HTMLButtonElement>("button")!;

    this.completeCardEl = root.querySelector<HTMLElement>(".complete-card")!;
    this.completeTitleEl = root.querySelector<HTMLElement>('[data-role="complete-title"]')!;
    this.completeDescEl = root.querySelector<HTMLElement>('[data-role="complete-desc"]')!;
    this.completeTipEl = root.querySelector<HTMLElement>('[data-role="complete-tip"]')!;
    this.completeRepeatWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="complete-repeat"]'
    )!;
    this.completeNextWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="complete-next"]'
    )!;
    this.completeNextBtn = this.completeNextWrapper.querySelector<HTMLButtonElement>("button")!;

    this.examSummaryEl = root.querySelector<HTMLElement>(".exam-summary-card")!;
    this.examStampEl = root.querySelector<HTMLElement>('[data-role="exam-stamp"]')!;
    this.examScoreEl = root.querySelector<HTMLElement>('[data-role="exam-score"]')!;
    this.examMistakesEl = root.querySelector<HTMLElement>('[data-role="exam-mistakes"]')!;
    this.examRetryWrapper = root.querySelector<UiButtonElement>(
      'ui-button[data-role="exam-retry"]'
    )!;
    this.examMenuWrapper = root.querySelector<UiButtonElement>('ui-button[data-role="exam-menu"]')!;

    this.bindInteractions();
  }

  public render(snapshot: GameStateSnapshot): void {
    this.currentPhase = snapshot.phase;
    this.currentMode = snapshot.mode;
    this.currentPoints = snapshot.points;

    const isMenu = snapshot.phase === "menu";
    this.menuOverlayEl.hidden = !isMenu;
    this.topStackEl.hidden = isMenu;

    if (isMenu) {
      this.toaster.dismiss();
      this.renderMenu(snapshot.progress);
      if (this.questionDialog.open) this.questionDialog.open = false;
      this.completeCardEl.hidden = true;
      this.examSummaryEl.hidden = true;
      this.vignetteEl.dataset.active = "false";
      this.policeVignetteEl.dataset.active = "false";
      this.policeBannerEl.hidden = true;
      this.touchControlsEl.hidden = true;
      return;
    }

    this.speedValueEl.textContent = String(snapshot.speedKmh);
    this.gearValueEl.textContent = snapshot.gearLabel;
    this.speedLimitEl.textContent = String(snapshot.speedLimitKmh);
    this.slowmoBadgeEl.hidden = snapshot.phase !== "question";
    this.vignetteEl.dataset.active = snapshot.phase === "question" ? "true" : "false";
    const isPoliceActive =
      snapshot.phase === "police-pullover" || snapshot.phase === "feedback-err";
    this.policeVignetteEl.dataset.active = isPoliceActive ? "true" : "false";
    this.policeBannerEl.hidden = snapshot.phase !== "police-pullover";
    this.touchControlsEl.hidden = snapshot.phase !== "driving";
    if (snapshot.phase === "police-pullover" && snapshot.policeFine) {
      this.policeBannerEl.textContent = snapshot.policeFine.isCollision
        ? `🚨 ¡COLISIÓN! POLICÍA DANDO EL ALTO...`
        : `🚓 ¡ALTO! POLICÍA · TRAMITANDO MULTA...`;
    }

    if (snapshot.blinkerSide === "none") {
      this.blinkerBadgeEl.hidden = true;
    } else {
      this.blinkerBadgeEl.hidden = false;
      this.blinkerBadgeEl.textContent =
        snapshot.blinkerSide === "left" ? "◀ Intermitente Izq." : "Intermitente Der. ▶";
    }

    this.mirrorBadgeEl.hidden = !snapshot.mirrorsChecked;
    this.lightsBadgeEl.hidden = !snapshot.headlightsOn;
    this.muteBtn.textContent = snapshot.muted ? "🔇" : "🔊";

    // Meter: puntos en campaña/práctica o fallos permitidos en modo examen
    if (snapshot.mode === "exam") {
      this.meterLabelEl.textContent = "Fallos";
      this.pointsMeter.max = snapshot.maxExamFails + 1;
      this.pointsMeter.format = (v: number) => `${Math.round(v)}/${snapshot.maxExamFails}`;
      this.pointsMeter.value = snapshot.examFails;
      this.pointsMeter.dataset.level =
        snapshot.examFails === 0 ? "high" : snapshot.examFails <= 2 ? "medium" : "low";
    } else {
      this.meterLabelEl.textContent = "Carnet";
      this.pointsMeter.max = snapshot.maxPoints;
      this.pointsMeter.format = (v: number) => `${Math.round(v)} pts`;
      this.pointsMeter.value = snapshot.points;
      this.pointsMeter.dataset.level =
        snapshot.points >= 6 ? "high" : snapshot.points >= 3 ? "medium" : "low";
    }

    const routePrefix = snapshot.scenario.locationTitle.startsWith(snapshot.scenario.city)
      ? ""
      : `${snapshot.scenario.city} · `;
    this.routeProgressLabelEl.textContent = `${routePrefix}${snapshot.scenario.locationTitle} (${snapshot.activeIndex + 1}/${snapshot.totalInRun})`;
    this.routeProgress.value = Math.round(snapshot.scenarioProgressRatio * 100);

    // Tarjeta de pregunta DGT (A/B/C)
    this.dialogContentEl.dataset.phase = snapshot.phase;
    this.dialogTagEl.textContent =
      snapshot.mode === "exam"
        ? `Examen Oficial · ${snapshot.activeIndex + 1}/${snapshot.totalInRun}`
        : `${snapshot.scenario.city} · Reto ${snapshot.activeIndex + 1}/${snapshot.totalInRun}`;
    this.dialogTitleEl.textContent = snapshot.scenario.question.prompt;
    this.ruleRefEl.textContent = snapshot.scenario.question.ruleRef;

    const isQuestion = snapshot.phase === "question";
    const isError = snapshot.phase === "feedback-err";
    const shouldOpenDialog = isQuestion || isError;

    for (const option of snapshot.scenario.question.options) {
      const wrapper = this.optionWrappers[option.id];
      const btn = this.optionButtons[option.id];
      btn.textContent = option.label;
      wrapper.disabled = !isQuestion;

      if (isError && snapshot.lastAnswer) {
        if (option.id === snapshot.lastAnswer.correctId) {
          btn.dataset.state = "correct";
        } else if (option.id === snapshot.lastAnswer.selectedId) {
          btn.dataset.state = "wrong";
        } else {
          delete btn.dataset.state;
        }
      } else {
        delete btn.dataset.state;
      }
    }

    if (isError && snapshot.lastAnswer) {
      this.dialogDescEl.textContent = "La Policía ha tramitado la denuncia. Revisa la norma:";
      this.errorBoxEl.hidden = false;
      if (snapshot.policeFine) {
        this.fineTicketEl.hidden = false;
        const ptsBadge =
          snapshot.mode === "exam"
            ? "+1 fallo examen"
            : `−${snapshot.policeFine.pointsLost} ${snapshot.policeFine.pointsLost === 1 ? "punto" : "puntos"}`;
        this.fineTicketEl.innerHTML = `
          <span class="fine-badge">🚓 MULTA DGT · ${snapshot.policeFine.amountEur} €</span>
          <span class="fine-pts">${ptsBadge}</span>
          <span class="fine-reason">${snapshot.policeFine.reason}</span>
        `;
      } else {
        this.fineTicketEl.hidden = true;
      }
      this.errorTextEl.textContent = snapshot.lastAnswer.message;
      this.errorTipEl.textContent = snapshot.lastAnswer.examTip;
      if (snapshot.mode === "exam") {
        this.errorRetryBtn.textContent =
          snapshot.activeIndex + 1 >= snapshot.totalInRun
            ? "Ver calificación oficial →"
            : `Siguiente pregunta (${snapshot.activeIndex + 2}/${snapshot.totalInRun}) →`;
      } else {
        this.errorRetryBtn.textContent =
          snapshot.points > 0 ? "Reintentar tramo" : "Reiniciar carnet (8 pts)";
      }
    } else {
      this.dialogDescEl.textContent =
        "Observa retrovisores, señales y marcas viales antes de responder.";
      this.errorBoxEl.hidden = true;
    }

    if (this.questionDialog.open !== shouldOpenDialog) {
      this.questionDialog.open = shouldOpenDialog;
    }

    // Tarjeta de tramo completado
    const isCompleted = snapshot.phase === "scenario-complete";
    this.completeCardEl.hidden = !isCompleted;
    if (isCompleted) {
      this.completeTitleEl.textContent = `${snapshot.scenario.locationTitle} · ¡Superado!`;
      this.completeDescEl.textContent = snapshot.scenario.question.explanationSuccess;
      this.completeTipEl.textContent = snapshot.scenario.question.examTip;
      this.completeRepeatWrapper.hidden = snapshot.mode === "exam";
      this.completeNextBtn.textContent =
        snapshot.mode === "exam"
          ? snapshot.activeIndex + 1 >= snapshot.totalInRun
            ? "Ver calificación oficial →"
            : `Siguiente (${snapshot.activeIndex + 2}/${snapshot.totalInRun}) →`
          : snapshot.activeIndex + 1 >= snapshot.totalInRun
            ? "Finalizar y volver al mapa"
            : "Siguiente situación →";
    }

    // Resumen oficial de examen
    const isExamSummary = snapshot.phase === "exam-summary";
    this.examSummaryEl.hidden = !isExamSummary;
    if (isExamSummary) {
      const passed = snapshot.examFails <= snapshot.maxExamFails;
      this.examStampEl.dataset.passed = passed ? "true" : "false";
      this.examStampEl.textContent = passed ? "APTO · Examen DGT" : "NO APTO · Examen DGT";
      this.examScoreEl.textContent = `Resultado: ${snapshot.examCorrect}/${snapshot.totalInRun} aciertos (${snapshot.examFails} ${snapshot.examFails === 1 ? "fallo" : "fallos"}, máximo ${snapshot.maxExamFails})`;

      if (snapshot.examMistakes.length === 0) {
        this.examMistakesEl.innerHTML = `<li class="mistake-item" style="background:rgba(20,83,45,0.45);border-color:rgba(74,222,128,0.45);color:#dcfce7;">¡Pleno perfecto ${snapshot.examCorrect}/${snapshot.totalInRun} sin ningún fallo en Barcelona y Sabadell!</li>`;
      } else {
        this.examMistakesEl.innerHTML = snapshot.examMistakes
          .map(
            (m) =>
              `<li class="mistake-item"><strong>${m.locationTitle}</strong> (${m.ruleRef})<br/>${m.explanation}</li>`
          )
          .join("");
      }
    }

    // Notificaciones Toast solo al cambiar de estado relevante
    const toastKey = `${snapshot.phase}|${snapshot.scenario.id}|${snapshot.activeIndex}|${snapshot.points}|${snapshot.examFails}`;
    if (toastKey !== this.lastToastedKey) {
      this.lastToastedKey = toastKey;
      if (snapshot.phase === "feedback-ok" && snapshot.lastAnswer) {
        this.toaster.success(`¡Correcto! Racha ×${snapshot.streak}`, {
          description: snapshot.lastAnswer.ruleRef,
          duration: 3000,
        });
      } else if (snapshot.phase === "feedback-err") {
        const title =
          snapshot.mode === "exam"
            ? `Fallo en examen (${snapshot.examFails}/${snapshot.maxExamFails} máx.)`
            : `−1 punto · Quedan ${snapshot.points} pts`;
        this.toaster.error(title, {
          description: snapshot.scenario.question.ruleRef,
          duration: 3200,
        });
      } else if (snapshot.phase === "driving") {
        this.toaster.dismiss();
      }
    }
  }

  public hideDragHint(): void {
    this.dragHintEl.dataset.hidden = "true";
  }

  public dispose(): void {
    for (const unregister of this.unregisterShortcuts) {
      unregister();
    }
    this.toaster.dismiss();
  }

  private renderMenu(progress: ScenarioProgress): void {
    this.lastProgress = progress;
    const fingerprint = `${this.selectedFilter}|${progress.masteredIds.join(",")}|${progress.failedIds.join(",")}|${progress.bestExamScore}|${progress.totalAnswered}`;
    if (fingerprint === this.lastProgressFingerprint) return;
    this.lastProgressFingerprint = fingerprint;

    const accuracy =
      progress.totalAnswered > 0
        ? Math.round((progress.totalCorrect / progress.totalAnswered) * 100)
        : 0;

    this.statsStripEl.innerHTML = `
      <span class="stat-chip">Clio Esprit Alpine · 4635 NHC</span>
      <span class="stat-chip">Dominados: ${progress.masteredIds.length}/${SCENARIOS.length}</span>
      <span class="stat-chip">Mejor Examen: ${progress.bestExamScore}/10</span>
      <span class="stat-chip">Precisión: ${accuracy}%</span>
    `;

    this.filterStripEl.querySelectorAll<HTMLButtonElement>("button[data-filter]").forEach((btn) => {
      btn.dataset.active = btn.dataset.filter === this.selectedFilter ? "true" : "false";
    });

    this.failedBtnWrapper.hidden = progress.failedIds.length === 0;
    this.failedSubEl.textContent = `${progress.failedIds.length} ${progress.failedIds.length === 1 ? "situación pendiente" : "situaciones pendientes"}`;

    const bcnCount = this.renderCityGrid(
      this.bcnSectionEl,
      this.bcnTitleEl,
      this.bcnGridEl,
      "Barcelona",
      "Barcelona · Rondas, Túnel y Cruces",
      progress
    );
    const sbdCount = this.renderCityGrid(
      this.sbdSectionEl,
      this.sbdTitleEl,
      this.sbdGridEl,
      "Sabadell",
      "Sabadell & C-58 · Rotondas, Obras y Carreteras",
      progress
    );
    this.emptyFilterMsgEl.hidden = bcnCount + sbdCount > 0;
  }

  private renderCityGrid(
    sectionEl: HTMLElement,
    titleEl: HTMLElement,
    container: HTMLElement,
    city: CityZone,
    baseTitle: string,
    progress: ScenarioProgress
  ): number {
    const masteredSet = new Set(progress.masteredIds);
    const failedSet = new Set(progress.failedIds);
    const items = SCENARIOS.filter((s) => {
      if (s.city !== city) return false;
      if (this.selectedFilter === "all") return true;
      if (this.selectedFilter === "pending") return !masteredSet.has(s.id);
      return s.topic === this.selectedFilter;
    });

    sectionEl.hidden = items.length === 0;
    titleEl.textContent = `${baseTitle} (${items.length})`;

    container.innerHTML = items
      .map((s) => this.renderScenarioTile(s, masteredSet.has(s.id), failedSet.has(s.id)))
      .join("");

    container.querySelectorAll<UiButtonElement>("ui-button[data-scenario-id]").forEach((el) => {
      el.addEventListener("action", () => {
        const id = el.dataset.scenarioId;
        if (id) {
          this.tryLockLandscape();
          this.callbacks.onStartScenario(id);
        }
      });
    });

    return items.length;
  }

  private renderScenarioTile(
    s: ScenarioConfig,
    mastered: boolean,
    failed: boolean
  ): string {
    const status = mastered ? "mastered" : failed ? "failed" : "pending";
    const statusText = mastered ? "✓ Dominado" : failed ? "! Repasar" : `${s.speedLimitKmh} km/h`;
    return `
      <ui-button data-scenario-id="${s.id}">
        <button type="button" class="scenario-tile" data-status="${status}">
          <div class="tile-top">
            <span class="tile-city">#${s.index} · ${TOPIC_LABELS[s.topic]}</span>
            <span class="tile-status">${statusText}</span>
          </div>
          <span class="tile-title">${s.locationTitle}</span>
          <span class="tile-sub">${s.subtitle}</span>
        </button>
      </ui-button>
    `;
  }

  private tryLockLandscape(): void {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === "function" && window.matchMedia("(pointer: coarse)").matches) {
        void orientation.lock("landscape").catch(() => {});
      }
    } catch {
      // Muchos navegadores móviles ignoran lock() fuera de pantalla completa
    }
  }

  private bindInteractions(): void {
    this.orientationDismissBtn.addEventListener("click", () => {
      this.orientationGuardEl.dataset.dismissed = "true";
    });

    this.campaignBtnWrapper.addEventListener("action", () => {
      this.tryLockLandscape();
      this.callbacks.onStartCampaign(false);
    });
    this.examBtnWrapper.addEventListener("action", () => {
      this.tryLockLandscape();
      this.callbacks.onStartExam();
    });
    this.failedBtnWrapper.addEventListener("action", () => {
      this.tryLockLandscape();
      this.callbacks.onStartCampaign(true);
    });
    this.muteWrapper.addEventListener("action", () => this.callbacks.onToggleMute());
    this.menuBtnWrapper.addEventListener("action", () => this.callbacks.onOpenMenu());

    // Controles táctiles en pantalla (volante y pedales)
    this.touchControlsEl.querySelectorAll<HTMLButtonElement>("button[data-steer]").forEach((btn) => {
      const dir = Number(btn.dataset.steer) as -1 | 1;
      const start = (e: PointerEvent): void => {
        e.preventDefault();
        btn.dataset.pressed = "true";
        this.callbacks.onSteerInput(dir);
      };
      const end = (): void => {
        delete btn.dataset.pressed;
        this.callbacks.onSteerInput(0);
      };
      btn.addEventListener("pointerdown", start);
      btn.addEventListener("pointerup", end);
      btn.addEventListener("pointercancel", end);
      btn.addEventListener("pointerleave", end);
    });

    this.touchControlsEl
      .querySelectorAll<HTMLButtonElement>("button[data-throttle]")
      .forEach((btn) => {
        const val = Number(btn.dataset.throttle) as -1 | 1;
        const start = (e: PointerEvent): void => {
          e.preventDefault();
          btn.dataset.pressed = "true";
          this.callbacks.onThrottleInput(val);
        };
        const end = (): void => {
          delete btn.dataset.pressed;
          this.callbacks.onThrottleInput(0);
        };
        btn.addEventListener("pointerdown", start);
        btn.addEventListener("pointerup", end);
        btn.addEventListener("pointercancel", end);
        btn.addEventListener("pointerleave", end);
      });

    this.filterStripEl.querySelectorAll<HTMLButtonElement>("button[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextFilter = btn.dataset.filter as MenuFilter | undefined;
        if (!nextFilter || nextFilter === this.selectedFilter) return;
        this.selectedFilter = nextFilter;
        if (this.lastProgress) {
          this.renderMenu(this.lastProgress);
        }
      });
    });

    (["A", "B", "C"] as const).forEach((optId) => {
      this.optionWrappers[optId].addEventListener("action", () => this.callbacks.onAnswer(optId));
    });

    this.errorRetryWrapper.addEventListener("action", () => {
      if (this.currentMode === "exam") {
        this.callbacks.onNext();
      } else {
        this.callbacks.onRetry(this.currentPoints === 0);
      }
    });

    this.completeRepeatWrapper.addEventListener("action", () => this.callbacks.onRetry(false));
    this.completeNextWrapper.addEventListener("action", () => this.callbacks.onNext());

    this.examRetryWrapper.addEventListener("action", () => this.callbacks.onStartExam());
    this.examMenuWrapper.addEventListener("action", () => this.callbacks.onOpenMenu());

    const answerFromKey = (optId: DgtOptionId) => {
      if (this.currentPhase === "question") {
        this.callbacks.onAnswer(optId);
      }
    };

    this.unregisterShortcuts.push(
      registerShortcut("a", () => answerFromKey("A"), {
        description: "Opción A",
        when: () => this.currentPhase === "question",
      }),
      registerShortcut("1", () => answerFromKey("A"), {
        description: "Opción A",
        when: () => this.currentPhase === "question",
      }),
      registerShortcut("b", () => answerFromKey("B"), {
        description: "Opción B",
        when: () => this.currentPhase === "question",
      }),
      registerShortcut("2", () => answerFromKey("B"), {
        description: "Opción B",
        when: () => this.currentPhase === "question",
      }),
      registerShortcut("c", () => answerFromKey("C"), {
        description: "Opción C",
        when: () => this.currentPhase === "question",
      }),
      registerShortcut("3", () => answerFromKey("C"), {
        description: "Opción C",
        when: () => this.currentPhase === "question",
      })
    );
  }
}
