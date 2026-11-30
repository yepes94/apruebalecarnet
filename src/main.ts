import "./styles/main.css";
import "./styles/hud.css";
import * as THREE from "three";
import { SoundEngine } from "./audio/SoundEngine";
import { GameEngine } from "./game/GameEngine";
import { createAutomotiveEnvMap } from "./scene/ClioCockpitModel";
import { CockpitCamera } from "./scene/CockpitCamera";
import { RoadScene } from "./scene/RoadScene";
import { HudOverlay } from "./ui/HudOverlay";

function bootstrap(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#sim-canvas");
  const hudRoot = document.querySelector<HTMLElement>("#hud-root");

  if (!canvas || !hudRoot) {
    throw new Error("No se encontraron los contenedores #sim-canvas o #hud-root.");
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
    alpha: false,
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const sound = new SoundEngine();
  const roadScene = new RoadScene();
  roadScene.scene.environment = createAutomotiveEnvMap(renderer);
  roadScene.scene.environmentIntensity = 0.85;

  let hud: HudOverlay;
  let cockpit: CockpitCamera;
  const engine = new GameEngine({
    onScenarioChange: (config) => roadScene.loadScenario(config),
    onSlowMoEnter: () => sound.playSlowMoCue(),
    onAnswerResult: (ok) => (ok ? sound.playSuccess() : sound.playError()),
    onMirrorValidated: () => sound.playMirrorCheck(),
    onExamCompleted: (passed) => {
      if (passed) sound.playExamPassed();
    },
    onCheckCollision: (s, lateral) => roadScene.checkCollision(s, lateral),
    onPolicePulloverStart: (startS, startLateral, isCollision) => {
      if (isCollision) {
        sound.playCrash();
        cockpit?.triggerShake(1.25);
      }
      sound.playPoliceSiren();
      roadScene.spawnPoliceInterceptor(startS, startLateral);
    },
    onPolicePulloverUpdate: (targetS, targetLateral, realDt) => {
      roadScene.updatePoliceInterceptor(targetS, targetLateral, realDt);
    },
    onPoliceClear: () => roadScene.clearPoliceInterceptor(),
  });

  // Cargar el escenario inicial para el fondo vivo del menú
  roadScene.loadScenario(engine.getCurrentScenario());

  cockpit = new CockpitCamera(roadScene.scene, {
    canvas,
    onFirstDrag: () => hud.hideDragHint(),
    onMirrorGlance: (side) => engine.registerMirrorGlance(side),
  });

  const unlockAudio = (): void => sound.unlock();
  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio, { passive: true });

  // Controles de conducción con teclado (A/D volante, W/S o ↑/↓ acelerador/freno)
  const driveKeys = new Set<string>();
  const syncKeyboardDrive = (): void => {
    const left = driveKeys.has("a") || driveKeys.has("A");
    const right = driveKeys.has("d") || driveKeys.has("D");
    engine.setSteerInput(left && !right ? -1 : right && !left ? 1 : 0);

    const gas = driveKeys.has("w") || driveKeys.has("W") || driveKeys.has("ArrowUp");
    const brake =
      driveKeys.has("s") ||
      driveKeys.has("S") ||
      driveKeys.has("ArrowDown") ||
      driveKeys.has(" ");
    engine.setThrottleInput(gas && !brake ? 1 : brake && !gas ? -1 : 0);
  };
  window.addEventListener("keydown", (e) => {
    if (["a", "A", "d", "D", "w", "W", "s", "S", "ArrowUp", "ArrowDown", " "].includes(e.key)) {
      driveKeys.add(e.key);
      syncKeyboardDrive();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (driveKeys.delete(e.key)) {
      syncKeyboardDrive();
    }
  });
  window.addEventListener("blur", () => {
    driveKeys.clear();
    syncKeyboardDrive();
  });

  hud = new HudOverlay(hudRoot, {
    onStartCampaign: (onlyFailed) => {
      sound.unlock();
      engine.startCampaign(onlyFailed);
    },
    onStartExam: () => {
      sound.unlock();
      engine.startExam();
    },
    onStartScenario: (scenarioId) => {
      sound.unlock();
      engine.startScenario(scenarioId);
    },
    onOpenMenu: () => engine.openMenu(),
    onToggleMute: () => {
      sound.unlock();
      const next = !sound.isMuted();
      sound.setMuted(next);
      engine.setMuted(next);
    },
    onAnswer: (optionId) => {
      sound.unlock();
      engine.submitAnswer(optionId);
    },
    onRetry: (resetPoints) => engine.retrySegment(resetPoints),
    onNext: () => engine.nextScenario(),
    onSteerInput: (dir) => engine.setSteerInput(dir),
    onThrottleInput: (throttle) => engine.setThrottleInput(throttle),
  });

  engine.subscribe((snapshot) => {
    hud.render(snapshot);
  });

  const handleResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    cockpit.resize(width, height);
  };

  handleResize();
  window.addEventListener("resize", handleResize);
  window.addEventListener("orientationchange", handleResize);

  let lastTimeMs = performance.now();
  let elapsedSec = 0;

  const frame = (nowMs: number): void => {
    const realDt = Math.max(0, (nowMs - lastTimeMs) * 0.001);
    lastTimeMs = nowMs;
    elapsedSec += Math.min(realDt, 0.05);

    engine.update(realDt);

    const snapshot = engine.getSnapshot();
    const scenario = snapshot.scenario;
    const sample = roadScene.sampleRoad(
      engine.getDistanceMeters(),
      engine.isUsingRightTurnPath()
    );
    const simDt = realDt * engine.getTimeScale();

    cockpit.update({
      realDt,
      simDt,
      sample,
      lateralOffset: engine.getLateralOffset(),
      blinkerSide: engine.getBlinkerSide(),
      speedKmh: engine.getEffectiveSpeedKmh(),
      speedLimitKmh: scenario.speedLimitKmh,
      gearLabel: snapshot.gearLabel,
      headlightsOn: snapshot.headlightsOn,
      wipersOn: snapshot.wipersOn,
      gpsLabel: scenario.gpsLabel,
      accelG: engine.getAccelG(),
    });

    roadScene.update(
      cockpit.getCameraWorldPosition(),
      elapsedSec,
      simDt,
      engine.getVisualSlowMo()
    );

    sound.updateContinuous(
      engine.getEffectiveSpeedKmh(),
      engine.getTimeScale(),
      scenario.wetness,
      cockpit.isBlinkerLit(),
      engine.getBlinkerSide() !== "none",
      snapshot.phase === "menu"
    );

    renderer.render(roadScene.scene, cockpit.camera);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
