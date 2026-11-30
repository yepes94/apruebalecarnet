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
  const engine = new GameEngine({
    onScenarioChange: (config) => roadScene.loadScenario(config),
    onSlowMoEnter: () => sound.playSlowMoCue(),
    onAnswerResult: (ok) => (ok ? sound.playSuccess() : sound.playError()),
    onMirrorValidated: () => sound.playMirrorCheck(),
    onExamCompleted: (passed) => {
      if (passed) sound.playExamPassed();
    },
  });

  // Cargar el escenario inicial para el fondo vivo del menú
  roadScene.loadScenario(engine.getCurrentScenario());

  const cockpit = new CockpitCamera(roadScene.scene, {
    canvas,
    onFirstDrag: () => hud.hideDragHint(),
    onMirrorGlance: (side) => engine.registerMirrorGlance(side),
  });

  const unlockAudio = (): void => sound.unlock();
  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio, { passive: true });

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
