import * as THREE from "three";
import type { BlinkerSide } from "../game/types";
import { buildClioCockpitGeometry } from "./ClioCockpitModel";
import type { RoadSample } from "./RoadScene";

const UP = new THREE.Vector3(0, 1, 0);
const MAX_YAW_RAD = 0.74;
const DRAG_RETURN_SPEED = 8.5;
const DRAG_FOLLOW_SPEED = 18.0;

export interface CockpitCameraOptions {
  canvas: HTMLCanvasElement;
  onFirstDrag?: () => void;
  onMirrorGlance?: (side: "left" | "right") => void;
}

export interface CockpitUpdateParams {
  realDt: number;
  simDt: number;
  sample: RoadSample;
  lateralOffset: number;
  blinkerSide: BlinkerSide;
  speedKmh: number;
  speedLimitKmh: number;
  gearLabel: string;
  headlightsOn: boolean;
  wipersOn: boolean;
  gpsLabel: string;
  accelG: number;
}

export class CockpitCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly rig: THREE.Group;

  private readonly canvas: HTMLCanvasElement;
  private readonly cockpitGroup: THREE.Group;
  private readonly steeringWheel: THREE.Group;
  private readonly leftWiper: THREE.Group;
  private readonly rightWiper: THREE.Group;
  private readonly headlightBeamLeft: THREE.SpotLight;
  private readonly headlightBeamRight: THREE.SpotLight;

  private readonly clusterCanvas: HTMLCanvasElement;
  private readonly clusterCtx: CanvasRenderingContext2D | null;
  private readonly clusterTexture: THREE.CanvasTexture;
  private lastClusterKey = "";

  private readonly gpsCanvas: HTMLCanvasElement;
  private readonly gpsCtx: CanvasRenderingContext2D | null;
  private readonly gpsTexture: THREE.CanvasTexture;
  private lastGpsKey = "";

  private readonly extraTextures: THREE.Texture[] = [];

  private readonly basisMatrix = new THREE.Matrix4();
  private readonly worldPos = new THREE.Vector3();
  private readonly onFirstDrag?: () => void;
  private readonly onMirrorGlance?: (side: "left" | "right") => void;

  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private isDragging = false;
  private hasNotifiedDrag = false;
  private keyLookDir: -1 | 0 | 1 = 0;
  private baseCameraZ = 0.08;
  private targetYaw = 0;
  private currentYaw = 0;
  private currentSteer = 0;
  private prevLateralOffset = 1.42;
  private currentRoll = 0;
  private currentPitch = 0;
  private shakeIntensity = 0;
  private simClock = 0;
  private wiperClock = 0;
  private blinkerPhase = 0;
  private blinkerLit = false;

  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;

  constructor(scene: THREE.Scene, options: CockpitCameraOptions) {
    this.canvas = options.canvas;
    this.onFirstDrag = options.onFirstDrag;
    this.onMirrorGlance = options.onMirrorGlance;

    this.rig = new THREE.Group();
    scene.add(this.rig);

    this.camera = new THREE.PerspectiveCamera(64, 1, 0.08, 540);
    this.camera.position.set(0, 1.24, 0.08);
    this.rig.add(this.camera);

    this.cockpitGroup = new THREE.Group();
    this.rig.add(this.cockpitGroup);

    this.steeringWheel = new THREE.Group();
    this.leftWiper = new THREE.Group();
    this.rightWiper = new THREE.Group();

    this.clusterCanvas = document.createElement("canvas");
    this.clusterCanvas.width = 512;
    this.clusterCanvas.height = 192;
    this.clusterCtx = this.clusterCanvas.getContext("2d");
    this.clusterTexture = new THREE.CanvasTexture(this.clusterCanvas);
    this.clusterTexture.colorSpace = THREE.SRGBColorSpace;
    this.clusterTexture.anisotropy = 4;

    this.gpsCanvas = document.createElement("canvas");
    this.gpsCanvas.width = 512;
    this.gpsCanvas.height = 224;
    this.gpsCtx = this.gpsCanvas.getContext("2d");
    this.gpsTexture = new THREE.CanvasTexture(this.gpsCanvas);
    this.gpsTexture.colorSpace = THREE.SRGBColorSpace;
    this.gpsTexture.anisotropy = 4;

    // Faros LED proyectados
    this.headlightBeamLeft = new THREE.SpotLight(0xfff4d6, 0, 48, Math.PI * 0.24, 0.55, 1.4);
    this.headlightBeamLeft.position.set(-0.35, 0.72, -1.65);
    this.headlightBeamLeft.target.position.set(-0.45, 0.0, -24);

    this.headlightBeamRight = new THREE.SpotLight(0xfff4d6, 0, 48, Math.PI * 0.24, 0.55, 1.4);
    this.headlightBeamRight.position.set(0.95, 0.72, -1.65);
    this.headlightBeamRight.target.position.set(0.85, 0.0, -24);

    this.cockpitGroup.add(
      this.headlightBeamLeft,
      this.headlightBeamLeft.target,
      this.headlightBeamRight,
      this.headlightBeamRight.target
    );

    buildClioCockpitGeometry({
      cockpitGroup: this.cockpitGroup,
      steeringWheel: this.steeringWheel,
      leftWiper: this.leftWiper,
      rightWiper: this.rightWiper,
      clusterTexture: this.clusterTexture,
      gpsTexture: this.gpsTexture,
      disposableTextures: this.extraTextures,
    });

    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);

    this.canvas.addEventListener("pointerdown", this.handlePointerDownBound);
    this.canvas.addEventListener("pointermove", this.handlePointerMoveBound);
    this.canvas.addEventListener("pointerup", this.handlePointerUpBound);
    this.canvas.addEventListener("pointercancel", this.handlePointerUpBound);
    window.addEventListener("keydown", this.handleKeyDownBound);
    window.addEventListener("keyup", this.handleKeyUpBound);
  }

  public resize(width: number, height: number): void {
    const safeH = Math.max(height, 1);
    const aspect = width / safeH;
    this.camera.aspect = aspect;
    this.camera.fov =
      aspect < 1
        ? THREE.MathUtils.clamp(62 / Math.pow(aspect, 0.34), 64, 82)
        : 62;
    this.baseCameraZ = aspect < 0.78 ? 0.14 : 0.08;
    this.camera.updateProjectionMatrix();
  }

  public update(params: CockpitUpdateParams): void {
    const dt = Math.min(params.realDt, 0.05);
    const safeSimDt = Math.min(params.simDt, 0.05);
    this.simClock += safeSimDt;

    this.rig.position
      .copy(params.sample.position)
      .addScaledVector(params.sample.right, params.lateralOffset);

    const forwardNegZ = params.sample.tangent.clone().negate();
    this.basisMatrix.makeBasis(params.sample.right, UP, forwardNegZ);
    this.rig.quaternion.setFromRotationMatrix(this.basisMatrix);

    if (!this.isDragging) {
      this.targetYaw = this.keyLookDir * 0.56;
    }
    const yawRate = this.isDragging || this.keyLookDir !== 0 ? DRAG_FOLLOW_SPEED : DRAG_RETURN_SPEED;
    const yawAlpha = 1 - Math.exp(-yawRate * dt);
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, yawAlpha);

    if (this.currentYaw > 0.22) this.onMirrorGlance?.("left");
    else if (this.currentYaw < -0.22) this.onMirrorGlance?.("right");

    const lateralVel = dt > 1e-4 ? (params.lateralOffset - this.prevLateralOffset) / dt : 0;
    this.prevLateralOffset = params.lateralOffset;

    const targetRoll = THREE.MathUtils.clamp(
      -params.sample.curvature * 0.14 - lateralVel * 0.012,
      -0.055,
      0.055
    );
    const targetPitch = THREE.MathUtils.clamp(params.accelG * 0.025, -0.028, 0.028);
    const bodyAlpha = 1 - Math.exp(-6.5 * dt);
    this.currentRoll = THREE.MathUtils.lerp(this.currentRoll, targetRoll, bodyAlpha);
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, targetPitch, bodyAlpha);

    const speedFactor = THREE.MathUtils.clamp(params.speedKmh / 65, 0, 1.2);
    const roadBounce = Math.sin(this.simClock * 12.0) * 0.0028 * speedFactor;

    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;
    if (this.shakeIntensity > 0.001) {
      shakeX = (Math.random() * 2 - 1) * 0.045 * this.shakeIntensity;
      shakeY = (Math.random() * 2 - 1) * 0.032 * this.shakeIntensity;
      shakeRoll = (Math.random() * 2 - 1) * 0.05 * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-7.5 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(shakeX, 1.24 + roadBounce + shakeY, this.baseCameraZ);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.y = this.currentYaw;
    this.camera.rotation.x = -0.072 + this.currentPitch + Math.abs(this.currentYaw) * -0.015;
    this.camera.rotation.z = this.currentRoll + shakeRoll;

    const targetSteer = THREE.MathUtils.clamp(
      -params.sample.curvature * 3.2 - lateralVel * 0.12,
      -0.95,
      0.95
    );
    const steerAlpha = 1 - Math.exp(-9.0 * dt);
    this.currentSteer = THREE.MathUtils.lerp(this.currentSteer, targetSteer, steerAlpha);
    this.steeringWheel.rotation.z = this.currentSteer;

    if (params.wipersOn) {
      this.wiperClock += dt * 3.8;
      const sweep = (Math.sin(this.wiperClock) * 0.5 + 0.5) * 0.95;
      this.leftWiper.rotation.z = 0.06 + sweep;
      this.rightWiper.rotation.z = 0.06 + sweep;
    } else {
      this.leftWiper.rotation.z = THREE.MathUtils.lerp(this.leftWiper.rotation.z, 0.03, bodyAlpha);
      this.rightWiper.rotation.z = THREE.MathUtils.lerp(this.rightWiper.rotation.z, 0.03, bodyAlpha);
    }

    const beamIntensity = params.headlightsOn ? 18 : 0;
    this.headlightBeamLeft.intensity = beamIntensity;
    this.headlightBeamRight.intensity = beamIntensity;

    if (params.blinkerSide !== "none") {
      this.blinkerPhase += dt * Math.PI * 2 * 1.85;
      this.blinkerLit = Math.sin(this.blinkerPhase) > 0;
    } else {
      this.blinkerPhase = 0;
      this.blinkerLit = false;
    }

    this.updateOpenRClusterDisplay(params);
    this.updateOpenRLinkDisplay(params);
  }

  public isBlinkerLit(): boolean {
    return this.blinkerLit;
  }

  public triggerShake(intensity = 1.0): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  public getCameraWorldPosition(): THREE.Vector3 {
    this.camera.getWorldPosition(this.worldPos);
    return this.worldPos;
  }

  public dispose(): void {
    this.canvas.removeEventListener("pointerdown", this.handlePointerDownBound);
    this.canvas.removeEventListener("pointermove", this.handlePointerMoveBound);
    this.canvas.removeEventListener("pointerup", this.handlePointerUpBound);
    this.canvas.removeEventListener("pointercancel", this.handlePointerUpBound);
    window.removeEventListener("keydown", this.handleKeyDownBound);
    window.removeEventListener("keyup", this.handleKeyUpBound);
    this.clusterTexture.dispose();
    this.gpsTexture.dispose();
    for (const tex of this.extraTextures) {
      tex.dispose();
    }
  }

  private updateOpenRClusterDisplay(params: CockpitUpdateParams): void {
    const speedInt = Math.round(params.speedKmh);
    const key = `${speedInt}|${params.gearLabel}|${params.blinkerSide}|${this.blinkerLit ? 1 : 0}|${params.headlightsOn ? 1 : 0}|${params.gpsLabel}|${params.speedLimitKmh}`;
    if (key === this.lastClusterKey || !this.clusterCtx) return;
    this.lastClusterKey = key;

    const ctx = this.clusterCtx;
    const w = 512;
    const h = 192;

    // Tercio izquierdo: cuadro oscuro con resplandor Multi-Sense rojo/ámbar
    ctx.fillStyle = "#080b11";
    ctx.fillRect(0, 0, 186, h);

    const redGlow = ctx.createLinearGradient(0, 0, 186, 0);
    redGlow.addColorStop(0, "rgba(239, 35, 60, 0.35)");
    redGlow.addColorStop(0.55, "rgba(239, 35, 60, 0.06)");
    redGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = redGlow;
    ctx.fillRect(0, 0, 186, h);

    // Intermitentes arriba
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = params.blinkerSide === "left" && this.blinkerLit ? "#22f06d" : "#1a2820";
    ctx.fillText("◀", 34, 24);
    ctx.fillStyle = params.blinkerSide === "right" && this.blinkerLit ? "#22f06d" : "#1a2820";
    ctx.fillText("▶", 150, 24);

    // Velocidad digital grande + km/h
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 58px system-ui, sans-serif";
    ctx.fillText(String(speedInt), 86, 78);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText("km/h", 148, 86);

    // Marcha + READY + Luz de cruce
    ctx.fillStyle = "#ef4444";
    ctx.font = "800 18px system-ui, sans-serif";
    ctx.fillText(params.gearLabel, 40, 134);

    ctx.fillStyle = "#22c55e";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText("READY", 94, 134);

    ctx.fillStyle = params.headlightsOn ? "#4ade80" : "#334155";
    ctx.fillText("CRUCE", 148, 134);

    // Mini límite de velocidad en el cuadro
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(42, 168, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "900 13px system-ui, sans-serif";
    ctx.fillText(String(params.speedLimitKmh), 42, 169);

    // Dos tercios derechos (186..512): Mapa Google Maps diurno claro igual que en la foto
    ctx.fillStyle = "#e8edf3";
    ctx.fillRect(186, 0, w - 186, h);

    // Zonas verdes/manzanas urbanas
    ctx.fillStyle = "#d5ecd8";
    ctx.fillRect(202, 46, 86, 56);
    ctx.fillRect(410, 118, 84, 58);

    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(190, 96);
    ctx.lineTo(506, 76);
    ctx.moveTo(260, 32);
    ctx.lineTo(295, 190);
    ctx.moveTo(430, 34);
    ctx.lineTo(405, 190);
    ctx.stroke();

    // Ruta activa azul brillante
    ctx.strokeStyle = "#1d4ed8";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(328, 188);
    ctx.lineTo(342, 92);
    if (params.blinkerSide === "right") ctx.lineTo(470, 78);
    else if (params.blinkerSide === "left") ctx.lineTo(215, 96);
    else ctx.lineTo(356, 36);
    ctx.stroke();

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 7;
    ctx.stroke();

    // Flecha navegación
    ctx.fillStyle = "#1d4ed8";
    ctx.beginPath();
    ctx.moveTo(340, 128);
    ctx.lineTo(328, 154);
    ctx.lineTo(340, 148);
    ctx.lineTo(352, 154);
    ctx.closePath();
    ctx.fill();

    // Barra negra superior de indicación de vía
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(194, 8, w - 202, 28);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`▲  ${params.gpsLabel}`, 204, 22, w - 222);

    this.clusterTexture.needsUpdate = true;
  }

  private updateOpenRLinkDisplay(params: CockpitUpdateParams): void {
    const key = `${params.gpsLabel}|${params.headlightsOn ? 1 : 0}|${params.wipersOn ? 1 : 0}`;
    if (key === this.lastGpsKey || !this.gpsCtx) return;
    this.lastGpsKey = key;

    const ctx = this.gpsCtx;
    const w = 512;
    const h = 224;

    // Fondo negro OpenR Link
    ctx.fillStyle = "#090d14";
    ctx.fillRect(0, 0, w, h);

    // Barra vertical izquierda de accesos rápidos
    ctx.fillStyle = "#0f141e";
    ctx.fillRect(0, 0, 48, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [idx, sym] of ["⌂", "🗺", "🎵", "📞", "⚙"].entries()) {
      ctx.fillStyle = idx === 0 ? "#38bdf8" : "#94a3b8";
      ctx.fillText(sym, 24, 34 + idx * 38);
    }

    // Barra superior de estado
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`OpenR Link · ${params.gpsLabel}`, 64, 18, 290);
    ctx.textAlign = "right";
    ctx.fillText(params.wipersOn ? "🌧 14°C · Auto" : "☀ 22°C · 5G", w - 16, 18);

    // Cuadrícula 2×4 de iconos de apps igual que en la foto
    const apps: Array<{ label: string; color: string; glyph: string }> = [
      { label: "Maps", color: "#2563eb", glyph: "G" },
      { label: "Play", color: "#059669", glyph: "▶" },
      { label: "Música", color: "#e11d48", glyph: "♫" },
      { label: "Radio", color: "#7c3aed", glyph: "FM" },
      { label: "DGT", color: "#0284c7", glyph: "L" },
      { label: "Teléfono", color: "#16a34a", glyph: "☎" },
      { label: "Alpine", color: "#dc2626", glyph: "A" },
      { label: "Ajustes", color: "#475569", glyph: "⚙" },
    ];

    const startX = 76;
    const startY = 44;
    const colStep = 104;
    const rowStep = 68;

    apps.forEach((app, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = startX + col * colStep;
      const y = startY + row * rowStep;

      ctx.fillStyle = app.color;
      ctx.beginPath();
      ctx.roundRect(x, y, 42, 42, 10);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 18px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(app.glyph, x + 21, y + 22);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillText(app.label, x + 21, y + 54);
    });

    // Barra inferior climatización
    ctx.fillStyle = "#111827";
    ctx.fillRect(48, h - 34, w - 48, 34);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("21°C", 68, h - 16);
    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText("A/C  ·  AUTO  ·  Esprit Alpine", w * 0.56, h - 16);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("21°C", w - 18, h - 16);

    this.gpsTexture.needsUpdate = true;
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.isDragging = true;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignorar
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.isDragging || e.pointerId !== this.activePointerId) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;

    if (!this.hasNotifiedDrag && Math.abs(dx) > 2) {
      this.hasNotifiedDrag = true;
      this.onFirstDrag?.();
    }

    const sensitivity = 1.45 / Math.max(this.canvas.clientWidth, 320);
    this.targetYaw = THREE.MathUtils.clamp(
      this.targetYaw + dx * sensitivity,
      -MAX_YAW_RAD,
      MAX_YAW_RAD
    );
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.isDragging = false;
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignorar
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === "ArrowLeft" || e.key === "q" || e.key === "Q") {
      this.keyLookDir = 1;
      this.onFirstDrag?.();
    } else if (e.key === "ArrowRight" || e.key === "e" || e.key === "E") {
      this.keyLookDir = -1;
      this.onFirstDrag?.();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (
      ((e.key === "ArrowLeft" || e.key === "q" || e.key === "Q") && this.keyLookDir === 1) ||
      ((e.key === "ArrowRight" || e.key === "e" || e.key === "E") && this.keyLookDir === -1)
    ) {
      this.keyLookDir = 0;
    }
  }
}
