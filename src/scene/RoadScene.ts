import * as THREE from "three";
import type { ScenarioConfig, WeatherPreset } from "../game/types";
import asphaltFrag from "../shaders/asphalt.frag?raw";
import asphaltVert from "../shaders/asphalt.vert?raw";
import buildingFrag from "../shaders/building.frag?raw";
import buildingVert from "../shaders/building.vert?raw";
import skyFrag from "../shaders/sky.frag?raw";
import skyVert from "../shaders/sky.vert?raw";
import {
  createDgtSign,
  createOverheadGantry,
  createTrafficLight,
  type AnimatedTrafficLight,
} from "./SignageFactory";
import { TrafficActorController } from "./TrafficActors";

export const START_DISTANCE = 14;
export const DRIVER_LATERAL_OFFSET = 1.42;

const UP = new THREE.Vector3(0, 1, 0);
const FOG_START = 58.0;
const FOG_END = 205.0;

interface WeatherStyle {
  sunDir: THREE.Vector3;
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
  sunTint: THREE.Color;
  sunStrength: number;
  cloudDensity: number;
  nightFactor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunLightIntensity: number;
}

const WEATHER_PRESETS: Record<WeatherPreset, WeatherStyle> = {
  "mediterranean-day": {
    sunDir: new THREE.Vector3(0.36, 0.34, -0.87).normalize(),
    horizonColor: new THREE.Color().setRGB(0.62, 0.74, 0.88, THREE.LinearSRGBColorSpace),
    zenithColor: new THREE.Color().setRGB(0.11, 0.27, 0.62, THREE.LinearSRGBColorSpace),
    sunTint: new THREE.Color().setRGB(1.0, 0.9, 0.72, THREE.LinearSRGBColorSpace),
    sunStrength: 1.0,
    cloudDensity: 0.32,
    nightFactor: 0.0,
    hemiSky: 0xcbe0f7,
    hemiGround: 0x6b675e,
    hemiIntensity: 0.95,
    sunLightIntensity: 1.85,
  },
  "golden-litoral": {
    sunDir: new THREE.Vector3(0.46, 0.21, -0.86).normalize(),
    horizonColor: new THREE.Color().setRGB(0.76, 0.65, 0.56, THREE.LinearSRGBColorSpace),
    zenithColor: new THREE.Color().setRGB(0.10, 0.20, 0.48, THREE.LinearSRGBColorSpace),
    sunTint: new THREE.Color().setRGB(1.0, 0.76, 0.46, THREE.LinearSRGBColorSpace),
    sunStrength: 1.15,
    cloudDensity: 0.36,
    nightFactor: 0.22,
    hemiSky: 0xf7d2a8,
    hemiGround: 0x5c4f44,
    hemiIntensity: 0.88,
    sunLightIntensity: 1.9,
  },
  "tunnel-day": {
    sunDir: new THREE.Vector3(0.28, 0.38, -0.88).normalize(),
    horizonColor: new THREE.Color().setRGB(0.58, 0.70, 0.84, THREE.LinearSRGBColorSpace),
    zenithColor: new THREE.Color().setRGB(0.11, 0.26, 0.60, THREE.LinearSRGBColorSpace),
    sunTint: new THREE.Color().setRGB(1.0, 0.92, 0.78, THREE.LinearSRGBColorSpace),
    sunStrength: 0.95,
    cloudDensity: 0.25,
    nightFactor: 0.0,
    hemiSky: 0xbad2ec,
    hemiGround: 0x525255,
    hemiIntensity: 0.82,
    sunLightIntensity: 1.45,
  },
  "rainy-dusk": {
    sunDir: new THREE.Vector3(0.32, 0.16, -0.93).normalize(),
    horizonColor: new THREE.Color().setRGB(0.26, 0.32, 0.41, THREE.LinearSRGBColorSpace),
    zenithColor: new THREE.Color().setRGB(0.05, 0.08, 0.16, THREE.LinearSRGBColorSpace),
    sunTint: new THREE.Color().setRGB(0.72, 0.76, 0.86, THREE.LinearSRGBColorSpace),
    sunStrength: 0.46,
    cloudDensity: 0.88,
    nightFactor: 0.78,
    hemiSky: 0x62738a,
    hemiGround: 0x2b2d33,
    hemiIntensity: 0.62,
    sunLightIntensity: 0.65,
  },
  "night-urban": {
    sunDir: new THREE.Vector3(0.14, 0.24, -0.96).normalize(),
    horizonColor: new THREE.Color().setRGB(0.07, 0.10, 0.17, THREE.LinearSRGBColorSpace),
    zenithColor: new THREE.Color().setRGB(0.01, 0.02, 0.05, THREE.LinearSRGBColorSpace),
    sunTint: new THREE.Color().setRGB(0.50, 0.58, 0.78, THREE.LinearSRGBColorSpace),
    sunStrength: 0.25,
    cloudDensity: 0.16,
    nightFactor: 0.96,
    hemiSky: 0x26344a,
    hemiGround: 0x11151d,
    hemiIntensity: 0.45,
    sunLightIntensity: 0.28,
  },
};

export interface RoadSample {
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function disposeGroupResources(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && typeof mat === "object" && "map" in mat && mat.map instanceof THREE.Texture) {
            mat.map.dispose();
          }
          mat?.dispose();
        }
      }
    });
  }
}

const HIGHWAY_ENV_TYPES: ReadonlySet<ScenarioConfig["envType"]> = new Set([
  "ronda-merge",
  "litoral-exit",
  "highway-c58",
  "rain-highway",
  "contraflow-c58",
  "breakdown-v16",
  "auto-road-s3",
  "sharp-curve",
  "steep-narrowing",
]);

function isHighwayEnv(envType: ScenarioConfig["envType"]): boolean {
  return HIGHWAY_ENV_TYPES.has(envType);
}

export class RoadScene {
  public readonly scene: THREE.Scene;
  public totalLength = 270;

  private curve: THREE.CatmullRomCurve3;
  private rightTurnCurve: THREE.CatmullRomCurve3 | null = null;
  private rightTurnLength = 0;
  private readonly scenarioGroup = new THREE.Group();
  private readonly trafficActors: TrafficActorController;
  private readonly basisMatrix = new THREE.Matrix4();

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly mainRoadMaterial: THREE.ShaderMaterial;
  private readonly crossRoadMaterial: THREE.ShaderMaterial;
  private readonly exitRampMaterial: THREE.ShaderMaterial;
  private readonly buildingMaterial: THREE.ShaderMaterial;

  private animatedLights: AnimatedTrafficLight[] = [];
  private staticColliders: Array<{ s: number; lateral: number; halfW: number; halfL: number; label: string }> = [];
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private activeScenario: ScenarioConfig | null = null;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.add(this.scenarioGroup);
    this.trafficActors = new TrafficActorController(this.scene);

    const defaultWeather = WEATHER_PRESETS["mediterranean-day"];
    this.scene.background = defaultWeather.horizonColor.clone();
    this.scene.fog = new THREE.Fog(defaultWeather.horizonColor.clone(), FOG_START, FOG_END);

    this.curve = this.createCurveForEnv("urban-cross");
    this.totalLength = this.curve.getLength();

    this.hemiLight = new THREE.HemisphereLight(
      defaultWeather.hemiSky,
      defaultWeather.hemiGround,
      defaultWeather.hemiIntensity
    );
    this.sunLight = new THREE.DirectionalLight(0xfff4df, defaultWeather.sunLightIntensity);
    this.sunLight.position.copy(defaultWeather.sunDir).multiplyScalar(120);
    this.scene.add(this.hemiLight, this.sunLight);

    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      uniforms: {
        uSunDir: { value: defaultWeather.sunDir.clone() },
        uHorizonColor: { value: defaultWeather.horizonColor.clone() },
        uZenithColor: { value: defaultWeather.zenithColor.clone() },
        uSunTint: { value: defaultWeather.sunTint.clone() },
        uSunStrength: { value: defaultWeather.sunStrength },
        uCloudDensity: { value: defaultWeather.cloudDensity },
        uTime: { value: 0 },
        uSlowMoFactor: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });

    this.mainRoadMaterial = this.createAsphaltMaterial(0.0);
    this.crossRoadMaterial = this.createAsphaltMaterial(1.0);
    this.exitRampMaterial = this.createAsphaltMaterial(1.0);

    this.buildingMaterial = new THREE.ShaderMaterial({
      vertexShader: buildingVert,
      fragmentShader: buildingFrag,
      vertexColors: true,
      uniforms: {
        uSunDir: { value: defaultWeather.sunDir.clone() },
        uHorizonColor: { value: defaultWeather.horizonColor.clone() },
        uSunTint: { value: defaultWeather.sunTint.clone() },
        uSunStrength: { value: defaultWeather.sunStrength },
        uFogStart: { value: FOG_START },
        uFogEnd: { value: FOG_END },
        uNightFactor: { value: 0.0 },
      },
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 20), this.skyMaterial);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);
  }

  public loadScenario(config: ScenarioConfig): void {
    this.activeScenario = config;
    disposeGroupResources(this.scenarioGroup);
    this.animatedLights = [];
    this.staticColliders = [];
    this.rainLines = null;
    this.rainPositions = null;

    this.curve = this.createCurveForEnv(config.envType);
    this.totalLength = this.curve.getLength();
    this.rightTurnCurve = null;
    this.rightTurnLength = 0;

    const weather = WEATHER_PRESETS[config.weather];
    this.applyWeatherUniforms(weather, config);

    this.buildUrbanGround(config);
    this.buildRoadMesh(config.roadWidth);

    if (config.hasIntersection) {
      this.buildCrossStreet(config);
    }

    this.buildRightTurnPath(config);

    if (isHighwayEnv(config.envType)) {
      this.buildHighwayEnvironment(config);
    } else if (config.envType === "tunnel") {
      this.buildTunnelEnvironment(config);
    } else if (config.envType === "roundabout") {
      this.buildRoundaboutEnvironment(config);
    } else {
      this.buildUrbanEnvironment(config);
    }

    if (
      config.envType === "workzone-cones" ||
      config.envType === "steep-narrowing" ||
      config.envType === "contraflow-c58"
    ) {
      this.buildTrafficCones(config);
    }

    if (config.envType === "tram-cross") {
      this.buildTramTracks(config);
    }

    this.buildSignage(config);
    this.trafficActors.setupForScenario(config);

    if (config.wetness > 0.4) {
      this.buildRainSystem();
    }
  }

  public sampleRoad(distanceMeters: number, useRightTurnPath = false): RoadSample {
    const activeCurve =
      useRightTurnPath && this.rightTurnCurve ? this.rightTurnCurve : this.curve;
    const activeLength =
      useRightTurnPath && this.rightTurnCurve ? this.rightTurnLength : this.totalLength;
    const clamped = THREE.MathUtils.clamp(distanceMeters, 0, activeLength);
    const u = clamped / activeLength;
    const position = activeCurve.getPointAt(u);
    const tangent = activeCurve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();

    const uPrev = THREE.MathUtils.clamp((clamped - 4) / activeLength, 0, 1);
    const uNext = THREE.MathUtils.clamp((clamped + 4) / activeLength, 0, 1);
    const tPrev = activeCurve.getTangentAt(uPrev);
    const tNext = activeCurve.getTangentAt(uNext);
    const curvature = tNext.clone().sub(tPrev).dot(right);

    return { distance: clamped, position, tangent, right, curvature };
  }

  public update(
    cameraWorldPos: THREE.Vector3,
    elapsedSec: number,
    simDt: number,
    slowMoFactor: number
  ): void {
    this.skyMesh.position.copy(cameraWorldPos);
    this.skyMaterial.uniforms.uTime.value = elapsedSec;
    this.skyMaterial.uniforms.uSlowMoFactor.value = slowMoFactor;
    this.mainRoadMaterial.uniforms.uTime.value = elapsedSec;
    this.mainRoadMaterial.uniforms.uSlowMoFactor.value = slowMoFactor;
    this.crossRoadMaterial.uniforms.uTime.value = elapsedSec;
    this.crossRoadMaterial.uniforms.uSlowMoFactor.value = slowMoFactor;
    this.exitRampMaterial.uniforms.uTime.value = elapsedSec;
    this.exitRampMaterial.uniforms.uSlowMoFactor.value = slowMoFactor;

    for (const light of this.animatedLights) {
      light.update(elapsedSec);
    }

    this.trafficActors.update(simDt, (d) => this.sampleRoad(d), this.totalLength, elapsedSec);

    if (this.rainLines && this.rainPositions) {
      this.rainLines.position.set(cameraWorldPos.x, 0, cameraWorldPos.z);
      const speed = 26 * Math.min(simDt / Math.max(simDt, 0.001), 1) * (simDt > 0 ? 1 : 0.08);
      const stepY = Math.max(0.08, simDt * 34 + speed * 0.01);
      for (let i = 0; i < this.rainPositions.length; i += 6) {
        this.rainPositions[i + 1] -= stepY;
        this.rainPositions[i + 4] -= stepY;
        if (this.rainPositions[i + 1] < 0) {
          const resetY = 12 + Math.random() * 10;
          this.rainPositions[i + 1] = resetY;
          this.rainPositions[i + 4] = resetY - 0.85;
        }
      }
      this.rainLines.geometry.getAttribute("position").needsUpdate = true;
    }
  }

  private createCurveForEnv(envType: ScenarioConfig["envType"]): THREE.CatmullRomCurve3 {
    if (envType === "roundabout") {
      // Trazo curvo amplio rodeando la rotonda del Eix Macià hacia la izquierda
      return new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, -34),
          new THREE.Vector3(-4, 0, -72),
          new THREE.Vector3(-18, 0, -106),
          new THREE.Vector3(-42, 0, -132),
          new THREE.Vector3(-72, 0, -142),
          new THREE.Vector3(-102, 0, -134),
          new THREE.Vector3(-124, 0, -110),
        ],
        false,
        "catmullrom",
        0.5
      );
    }

    if (envType === "sharp-curve") {
      // Curva pronunciada a la derecha en carretera de Matadepera (BV-1248)
      return new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, -38),
          new THREE.Vector3(-2, 0, -78),
          new THREE.Vector3(2, 0, -116),
          new THREE.Vector3(18, 0, -148),
          new THREE.Vector3(44, 0, -172),
          new THREE.Vector3(76, 0, -186),
          new THREE.Vector3(110, 0, -192),
        ],
        false,
        "catmullrom",
        0.5
      );
    }

    if (
      envType === "ronda-merge" ||
      envType === "litoral-exit" ||
      envType === "rain-highway" ||
      envType === "highway-c58" ||
      envType === "contraflow-c58" ||
      envType === "breakdown-v16" ||
      envType === "auto-road-s3" ||
      envType === "steep-narrowing"
    ) {
      return new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(3.5, 0, -38),
          new THREE.Vector3(-4.5, 0, -82),
          new THREE.Vector3(-6.0, 0, -124),
          new THREE.Vector3(-1.5, 0, -168),
          new THREE.Vector3(3.0, 0, -212),
          new THREE.Vector3(2.2, 0, -264),
        ],
        false,
        "catmullrom",
        0.5
      );
    }

    return new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(2.0, 0, -36),
        new THREE.Vector3(-4.8, 0, -78),
        new THREE.Vector3(-3.6, 0, -118),
        new THREE.Vector3(-1.4, 0, -156),
        new THREE.Vector3(-0.8, 0, -196),
        new THREE.Vector3(0.6, 0, -236),
        new THREE.Vector3(1.8, 0, -268),
      ],
      false,
      "catmullrom",
      0.5
    );
  }

  private createAsphaltMaterial(isCrossStreet: number): THREE.ShaderMaterial {
    const w = WEATHER_PRESETS["mediterranean-day"];
    return new THREE.ShaderMaterial({
      vertexShader: asphaltVert,
      fragmentShader: asphaltFrag,
      uniforms: {
        uRoadWidth: { value: 7.4 },
        uLaneCount: { value: 2.0 },
        uSolidStart: { value: 116.0 },
        uStopLine: { value: 136.0 },
        uIntersectionEnd: { value: 150.0 },
        uSunDir: { value: w.sunDir.clone() },
        uHorizonColor: { value: w.horizonColor.clone() },
        uSunTint: { value: w.sunTint.clone() },
        uSunStrength: { value: w.sunStrength },
        uFogStart: { value: FOG_START },
        uFogEnd: { value: FOG_END },
        uTime: { value: 0 },
        uSlowMoFactor: { value: 0 },
        uIsCrossStreet: { value: isCrossStreet },
        uWetness: { value: 0.0 },
        uHasBusLane: { value: 0.0 },
        uHasZebra: { value: 0.0 },
        uStopStyle: { value: 0.0 },
        uIsTunnel: { value: 0.0 },
        uHasAccelGore: { value: 0.0 },
      },
    });
  }

  private applyWeatherUniforms(w: WeatherStyle, config: ScenarioConfig): void {
    this.scene.background = w.horizonColor;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(w.horizonColor);
    }
    this.hemiLight.color.setHex(w.hemiSky);
    this.hemiLight.groundColor.setHex(w.hemiGround);
    this.hemiLight.intensity = w.hemiIntensity;
    this.sunLight.position.copy(w.sunDir).multiplyScalar(120);
    this.sunLight.intensity = w.sunLightIntensity;

    const skyU = this.skyMaterial.uniforms;
    skyU.uSunDir.value.copy(w.sunDir);
    skyU.uHorizonColor.value.copy(w.horizonColor);
    skyU.uZenithColor.value.copy(w.zenithColor);
    skyU.uSunTint.value.copy(w.sunTint);
    skyU.uSunStrength.value = w.sunStrength;
    skyU.uCloudDensity.value = w.cloudDensity;

    const bldU = this.buildingMaterial.uniforms;
    bldU.uSunDir.value.copy(w.sunDir);
    bldU.uHorizonColor.value.copy(w.horizonColor);
    bldU.uSunTint.value.copy(w.sunTint);
    bldU.uSunStrength.value = w.sunStrength;
    bldU.uNightFactor.value = w.nightFactor;

    for (const mat of [this.mainRoadMaterial, this.crossRoadMaterial, this.exitRampMaterial]) {
      const u = mat.uniforms;
      u.uSunDir.value.copy(w.sunDir);
      u.uHorizonColor.value.copy(w.horizonColor);
      u.uSunTint.value.copy(w.sunTint);
      u.uSunStrength.value = w.sunStrength;
      u.uWetness.value = config.wetness;
      u.uIsTunnel.value = config.isTunnel ? 1.0 : 0.0;
    }

    const rU = this.mainRoadMaterial.uniforms;
    rU.uRoadWidth.value = config.roadWidth;
    rU.uLaneCount.value = config.roadLanes;
    rU.uSolidStart.value = config.solidStartDistance;
    rU.uStopLine.value = config.stopDistance;
    rU.uIntersectionEnd.value = config.intersectionEndDistance;
    rU.uHasBusLane.value = config.hasBusLane ? 1.0 : 0.0;
    rU.uHasZebra.value = config.hasZebra ? 1.0 : 0.0;
    rU.uStopStyle.value = config.stopStyle;
    rU.uHasAccelGore.value = config.hasAccelGore ? 1.0 : 0.0;

    this.crossRoadMaterial.uniforms.uRoadWidth.value = 13.6;
    this.exitRampMaterial.uniforms.uRoadWidth.value = 5.6;
  }

  private orientToRoad(object: THREE.Object3D, sample: RoadSample, invertFace = false): void {
    const zAxis = invertFace ? sample.tangent.clone() : sample.tangent.clone().negate();
    const xAxis = invertFace ? sample.right.clone().negate() : sample.right.clone();
    this.basisMatrix.makeBasis(xAxis, UP, zAxis);
    object.quaternion.setFromRotationMatrix(this.basisMatrix);
  }

  private buildUrbanGround(config: ScenarioConfig): void {
    const isLitoral = config.envType === "litoral-exit";
    const isRain = config.wetness > 0.4;
    const isNight = config.weather === "night-urban";
    const groundColor = isNight ? 0x22262e : isRain ? 0x3f434a : isLitoral ? 0xbcae94 : 0x87837a;

    const groundGeo = new THREE.PlaneGeometry(540, 540);
    groundGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ color: groundColor }));
    ground.position.set(-20, -0.06, -135);
    this.scenarioGroup.add(ground);

    if (isLitoral) {
      // Mar Mediterráneo a la derecha en la Ronda Litoral (B-10)
      const seaGeo = new THREE.PlaneGeometry(280, 460);
      seaGeo.rotateX(-Math.PI / 2);
      const seaMat = new THREE.MeshStandardMaterial({
        color: 0x0b4f78,
        roughness: 0.14,
        metalness: 0.35,
      });
      const sea = new THREE.Mesh(seaGeo, seaMat);
      sea.position.set(162, -0.03, -135);
      this.scenarioGroup.add(sea);
    }
  }

  private buildRoadMesh(roadWidth: number): void {
    const segments = 340;
    const halfWidth = roadWidth * 0.5;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const s = (i / segments) * this.totalLength;
      const sample = this.sampleRoad(s);
      const left = sample.position.clone().addScaledVector(sample.right, -halfWidth);
      const right = sample.position.clone().addScaledVector(sample.right, halfWidth);
      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, s, 1, s);

      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    this.scenarioGroup.add(new THREE.Mesh(geometry, this.mainRoadMaterial));
  }

  private buildCrossStreet(config: ScenarioConfig): void {
    const centerS = (config.stopDistance + config.intersectionEndDistance) * 0.5;
    const centerSample = this.sampleRoad(centerS);
    const crossWidth = Math.max(11.5, config.intersectionEndDistance - config.stopDistance - 0.4);
    const wingLength = 88;
    const halfMain = config.roadWidth * 0.5;

    for (const dirSign of [-1, 1] as const) {
      const wingGeo = new THREE.PlaneGeometry(crossWidth, wingLength);
      wingGeo.rotateX(-Math.PI / 2);
      const uvAttr = wingGeo.getAttribute("uv");
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i), uvAttr.getY(i) * wingLength);
      }

      const wing = new THREE.Mesh(wingGeo, this.crossRoadMaterial);
      wing.position
        .copy(centerSample.position)
        .addScaledVector(centerSample.right, dirSign * (halfMain + wingLength * 0.5));
      wing.position.y = 0.0;

      const localZ = centerSample.right.clone().multiplyScalar(dirSign);
      const localX = centerSample.tangent.clone().multiplyScalar(dirSign);
      this.basisMatrix.makeBasis(localX, UP, localZ);
      wing.quaternion.setFromRotationMatrix(this.basisMatrix);
      this.scenarioGroup.add(wing);
    }
  }

  private buildRightTurnPath(config: ScenarioConfig): void {
    if (
      config.maneuver === "turn-right-arrow" ||
      config.maneuver === "yield-right-turn" ||
      config.maneuver === "roundabout-outer"
    ) {
      const centerS = (config.stopDistance + config.intersectionEndDistance) * 0.5;
      const centerSample = this.sampleRoad(centerS);
      const turnRadius = config.maneuver === "roundabout-outer" ? 10.2 : 9.4;
      const branchS = Math.max(122, centerS - turnRadius);

      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < branchS - 2; s += 5) {
        pts.push(this.sampleRoad(s).position.clone());
      }

      const entrySample = this.sampleRoad(branchS);
      const p0 = entrySample.position.clone();
      const t0 = entrySample.tangent.clone();
      const p3 = centerSample.position.clone().addScaledVector(centerSample.right, turnRadius);
      const t3 = centerSample.right.clone();
      const k = turnRadius * 0.55228;
      const p1 = p0.clone().addScaledVector(t0, k);
      const p2 = p3.clone().addScaledVector(t3, -k);

      const bezier = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      for (let i = 0; i <= 6; i++) {
        pts.push(bezier.getPoint(i / 6));
      }

      for (const extraD of [10, 22, 36, 50, 66, 82]) {
        pts.push(
          centerSample.position.clone().addScaledVector(centerSample.right, turnRadius + extraD)
        );
      }

      this.rightTurnCurve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.35);
      this.rightTurnLength = this.rightTurnCurve.getLength();
      return;
    }

    if (config.maneuver === "exit-right") {
      this.buildExitRamp(config);
    }
  }

  private buildExitRamp(config: ScenarioConfig): void {
    const branchS = 124;
    const lateralLane = 3.18;
    const bSample = this.sampleRoad(branchS);

    // Curva del carril de salida (Sortida 22 Ronda Litoral) curvando ~38° a la derecha hacia la Barceloneta
    const rampCenterPts: THREE.Vector3[] = [];
    const curPos = bSample.position.clone().addScaledVector(bSample.right, lateralLane);
    const curDir = bSample.tangent.clone().normalize();
    rampCenterPts.push(curPos.clone());

    const stepLen = 8.6;
    for (let i = 1; i <= 11; i++) {
      // Giro progresivo más suave al principio y más marcado al separarse del tronco
      const turnRate = i <= 2 ? 0.032 : i <= 7 ? 0.068 : 0.055;
      curDir.applyAxisAngle(UP, -turnRate).normalize();
      curPos.addScaledVector(curDir, stepLen);
      rampCenterPts.push(curPos.clone());
    }

    const rampCurve = new THREE.CatmullRomCurve3(rampCenterPts, false, "catmullrom", 0.5);
    const rampLen = rampCurve.getLength();

    // Malla asfáltica procedural de la rampa de salida (anchura 5.6 m)
    const segs = 90;
    const halfW = 2.8;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = rampCurve.getPointAt(u);
      const t = rampCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, UP).normalize();
      const left = p.clone().addScaledVector(r, -halfW);
      const right = p.clone().addScaledVector(r, halfW);
      const yLift = 0.004;
      positions.push(left.x, left.y + yLift, left.z, right.x, right.y + yLift, right.z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, u * rampLen, 1, u * rampLen);
      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const rampGeo = new THREE.BufferGeometry();
    rampGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    rampGeo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    rampGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    rampGeo.setIndex(indices);
    this.scenarioGroup.add(new THREE.Mesh(rampGeo, this.exitRampMaterial));

    // Guardarailes acompañando la rampa curva y palmeras exteriores
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x8b95a2,
      metalness: 0.5,
      roughness: 0.45,
    });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b503c });
    const palmMat = new THREE.MeshLambertMaterial({ color: 0x3d7a3c });
    const tempObj = new THREE.Object3D();

    for (let i = 2; i < 36; i++) {
      const u = i / 36;
      const p = rampCurve.getPointAt(u);
      const t = rampCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, UP).normalize();
      const sample: RoadSample = { distance: u * rampLen, position: p, tangent: t, right: r, curvature: 0 };
      this.orientToRoad(tempObj, sample);

      // Barrera exterior derecha a lo largo de toda la salida
      const outerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 2.45), railMat);
      const op = p.clone().addScaledVector(r, halfW + 0.5);
      outerBlock.position.set(op.x, 0.41, op.z);
      outerBlock.quaternion.copy(tempObj.quaternion);
      this.scenarioGroup.add(outerBlock);

      // Barrera izquierda de la rampa a partir del vértice de divergencia (evita cruzar el tronco principal)
      if (i >= 11) {
        const innerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 2.45), railMat);
        const ip = p.clone().addScaledVector(r, -(halfW + 0.5));
        innerBlock.position.set(ip.x, 0.41, ip.z);
        innerBlock.quaternion.copy(tempObj.quaternion);
        this.scenarioGroup.add(innerBlock);
      }

      if (i % 7 === 0) {
        const pPos = p.clone().addScaledVector(r, halfW + 4.4);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 5.4, 7), trunkMat);
        trunk.position.set(pPos.x, 2.7, pPos.z);
        const leaves = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.4, 7), palmMat);
        leaves.position.set(pPos.x, 5.6, pPos.z);
        leaves.rotation.x = Math.PI;
        this.scenarioGroup.add(trunk, leaves);
      }
    }

    // Construye rightTurnCurve en coordenadas de línea central (-3.18 * r) para que lateralOffset=+3.18 vaya por el centro exacto de la rampa
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < branchS - 3; s += 6) {
      pts.push(this.sampleRoad(s).position.clone());
    }
    const rampSamples = 16;
    for (let i = 0; i <= rampSamples; i++) {
      const u = i / rampSamples;
      const p = rampCurve.getPointAt(u);
      const t = rampCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, UP).normalize();
      pts.push(p.clone().addScaledVector(r, -lateralLane));
    }

    this.rightTurnCurve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.4);
    this.rightTurnLength = this.rightTurnCurve.getLength();
    void config;
  }

  private buildSidewalks(config: ScenarioConfig): void {
    const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0xb7b0a3 });
    const curbMat = new THREE.MeshLambertMaterial({ color: 0x918b80 });

    const spans: Array<[number, number]> = config.hasIntersection
      ? [
          [0, config.stopDistance - 0.3],
          [config.intersectionEndDistance + 0.3, this.totalLength],
        ]
      : [[0, this.totalLength]];

    const innerOffset = config.roadWidth * 0.5;
    const outerOffset = innerOffset + 3.4;
    const curbHeight = 0.16;

    for (const [sStart, sEnd] of spans) {
      const segs = Math.max(12, Math.round((sEnd - sStart) / 1.4));
      for (const side of [-1, 1] as const) {
        const topPos: number[] = [];
        const topIdx: number[] = [];
        const curbPos: number[] = [];
        const curbIdx: number[] = [];

        for (let i = 0; i <= segs; i++) {
          const s = THREE.MathUtils.lerp(sStart, sEnd, i / segs);
          const sample = this.sampleRoad(s);
          const nearOff = side * innerOffset;
          const farOff = side * outerOffset;
          const pL = sample.position.clone().addScaledVector(sample.right, Math.min(nearOff, farOff));
          const pR = sample.position.clone().addScaledVector(sample.right, Math.max(nearOff, farOff));
          topPos.push(pL.x, curbHeight, pL.z, pR.x, curbHeight, pR.z);

          const pCurb = sample.position.clone().addScaledVector(sample.right, nearOff);
          curbPos.push(pCurb.x, 0, pCurb.z, pCurb.x, curbHeight, pCurb.z);

          if (i < segs) {
            const a = i * 2;
            topIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            if (side === -1) curbIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            else curbIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          }
        }

        const topGeo = new THREE.BufferGeometry();
        topGeo.setAttribute("position", new THREE.Float32BufferAttribute(topPos, 3));
        topGeo.setIndex(topIdx);
        topGeo.computeVertexNormals();
        this.scenarioGroup.add(new THREE.Mesh(topGeo, sidewalkMat));

        const curbGeo = new THREE.BufferGeometry();
        curbGeo.setAttribute("position", new THREE.Float32BufferAttribute(curbPos, 3));
        curbGeo.setIndex(curbIdx);
        curbGeo.computeVertexNormals();
        this.scenarioGroup.add(new THREE.Mesh(curbGeo, curbMat));
      }
    }
  }

  private buildBuildingsFromSpec(
    config: ScenarioConfig,
    skipRightSide: boolean,
    lateralExtra: number
  ): void {
    const rand = createSeededRandom(hashString(config.id));
    const palette = [
      new THREE.Color(0xdcb482),
      new THREE.Color(0xc97f61),
      new THREE.Color(0xe5d8c3),
      new THREE.Color(0xd5c4ab),
      new THREE.Color(0x96a1ad),
      new THREE.Color(0xafb49c),
    ];

    const addBox = (
      center: THREE.Vector3,
      quat: THREE.Quaternion,
      width: number,
      height: number,
      depth: number,
      color: THREE.Color
    ): void => {
      const geo = new THREE.BoxGeometry(width, height, depth);
      const count = geo.getAttribute("position").count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const mesh = new THREE.Mesh(geo, this.buildingMaterial);
      mesh.position.set(center.x, height * 0.5, center.z);
      mesh.quaternion.copy(quat);
      this.scenarioGroup.add(mesh);
    };

    const tempObj = new THREE.Object3D();
    const sides: Array<-1 | 1> = skipRightSide ? [-1] : [-1, 1];

    for (const side of sides) {
      let s = 10;
      while (s < this.totalLength - 16) {
        const depth = 9.0 + rand() * 5.5;
        const sCenter = s + depth * 0.5;
        if (
          config.hasIntersection &&
          sCenter > config.stopDistance - 9.5 &&
          sCenter < config.intersectionEndDistance + 9.5
        ) {
          s += 7.5;
          continue;
        }
        const sample = this.sampleRoad(sCenter);
        this.orientToRoad(tempObj, sample);
        const width = 7.5 + rand() * 4.5;
        const height =
          config.envType === "zone-30"
            ? 8.5 + rand() * 7.5
            : 10.5 + rand() * 12.5;
        const lateral =
          side * (config.roadWidth * 0.5 + lateralExtra + width * 0.5 + rand() * 1.1);
        const pos = sample.position.clone().addScaledVector(sample.right, lateral);
        const col = palette[Math.floor(rand() * palette.length)]
          .clone()
          .offsetHSL(0, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05);
        addBox(pos, tempObj.quaternion, width, height, depth, col);
        s += depth + 1.6 + rand() * 2.4;
      }
    }

    if (config.hasIntersection) {
      const centerS = (config.stopDistance + config.intersectionEndDistance) * 0.5;
      const crossSample = this.sampleRoad(centerS);
      this.orientToRoad(tempObj, crossSample);
      const specs = [
        { x: -18, z: -12.5, w: 11, d: 10, h: 15 },
        { x: -32, z: -13.0, w: 12, d: 10, h: 12 },
        { x: 18, z: -13.2, w: 11, d: 10, h: 16 },
        { x: 32, z: -13.5, w: 12, d: 10, h: 11 },
        { x: 46, z: -13.2, w: 11, d: 10, h: 15 },
        { x: 61, z: -13.5, w: 12, d: 10, h: 13 },
        { x: 24, z: 14.2, w: 11, d: 10, h: 14 },
        { x: 38, z: 14.5, w: 12, d: 10, h: 17 },
        { x: 52, z: 14.2, w: 11, d: 10, h: 12 },
        { x: 66, z: 14.5, w: 12, d: 10, h: 15 },
      ];
      for (let i = 0; i < specs.length; i++) {
        const sp = specs[i];
        const pos = crossSample.position
          .clone()
          .addScaledVector(crossSample.right, sp.x)
          .addScaledVector(crossSample.tangent, -sp.z);
        addBox(pos, tempObj.quaternion, sp.w, sp.h, sp.d, palette[(i + 1) % palette.length]);
      }
    }

    if (config.envType === "litoral-exit") {
      // Torres gemelas estilo Vila Olímpica al fondo a la derecha
      const endSample = this.sampleRoad(208);
      this.orientToRoad(tempObj, endSample);
      const towerMatColor = new THREE.Color(0x9aaec2);
      const t1 = endSample.position.clone().addScaledVector(endSample.right, 26);
      const t2 = endSample.position.clone().addScaledVector(endSample.right, 38).addScaledVector(endSample.tangent, -12);
      addBox(t1, tempObj.quaternion, 8.5, 48, 8.5, towerMatColor);
      addBox(t2, tempObj.quaternion, 8.5, 44, 8.5, new THREE.Color(0xcbd5e1));
    }
  }

  private buildUrbanEnvironment(config: ScenarioConfig): void {
    this.buildSidewalks(config);
    this.buildBuildingsFromSpec(config, false, 3.8);

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5d4535 });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x5c7f43 });
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x363d47 });
    const bulbMat = new THREE.MeshBasicMaterial({
      color: config.envType === "night-travesia" ? 0x262d38 : 0xfff3d1,
    });

    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.15, 2.3, 7);
    const crownGeo = new THREE.DodecahedronGeometry(1.18, 0);
    const lampPostGeo = new THREE.CylinderGeometry(0.055, 0.08, 4.9, 7);
    const lampArmGeo = new THREE.BoxGeometry(0.85, 0.06, 0.06);
    const lampHeadGeo = new THREE.BoxGeometry(0.32, 0.08, 0.18);

    const tempObj = new THREE.Object3D();
    for (let s = 22; s < this.totalLength - 18; s += 25) {
      if (
        config.hasIntersection &&
        s > config.stopDistance - 9 &&
        s < config.intersectionEndDistance + 8
      ) {
        continue;
      }
      const sample = this.sampleRoad(s);
      this.orientToRoad(tempObj, sample);

      const treePos = sample.position
        .clone()
        .addScaledVector(sample.right, -(config.roadWidth * 0.5 + 1.35));
      const tree = new THREE.Group();
      tree.position.set(treePos.x, 0.16, treePos.z);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.15;
      const crown = new THREE.Mesh(crownGeo, leafMat);
      crown.position.y = 2.85;
      tree.add(trunk, crown);
      this.scenarioGroup.add(tree);

      const lampPos = sample.position
        .clone()
        .addScaledVector(sample.right, config.roadWidth * 0.5 + 1.35);
      const lamp = new THREE.Group();
      lamp.position.set(lampPos.x, 0.16, lampPos.z);
      lamp.quaternion.copy(tempObj.quaternion);
      const post = new THREE.Mesh(lampPostGeo, poleMat);
      post.position.y = 2.45;
      const arm = new THREE.Mesh(lampArmGeo, poleMat);
      arm.position.set(-0.38, 4.88, 0);
      const head = new THREE.Mesh(lampHeadGeo, bulbMat);
      head.position.set(-0.75, 4.82, 0);
      lamp.add(post, arm, head);
      this.scenarioGroup.add(lamp);
    }
  }

  private buildHighwayEnvironment(config: ScenarioConfig): void {
    const barrierMat = new THREE.MeshLambertMaterial({ color: 0xb6bbc2 });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x8b95a2,
      metalness: 0.5,
      roughness: 0.45,
    });
    const hillMat = new THREE.MeshLambertMaterial({ color: 0x4b634b });

    const segs = 120;
    const halfW = config.roadWidth * 0.5;
    const tempObj = new THREE.Object3D();

    // Guardarailes / New Jersey a ambos lados
    for (let i = 0; i < segs; i++) {
      const s = (i / segs) * (this.totalLength - 10) + 4;
      const sample = this.sampleRoad(s);
      this.orientToRoad(tempObj, sample);

      for (const side of [-1, 1] as const) {
        // En la salida de Ronda Litoral dejamos hueco en el guardarrail derecho para la rampa de salida
        if (config.envType === "litoral-exit" && side === 1 && s >= 121 && s <= 176) {
          continue;
        }
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.85, 2.35),
          side === -1 ? barrierMat : railMat
        );
        const pos = sample.position
          .clone()
          .addScaledVector(sample.right, side * (halfW + 0.55));
        block.position.set(pos.x, 0.42, pos.z);
        block.quaternion.copy(tempObj.quaternion);
        this.scenarioGroup.add(block);
      }
    }

    // Collserola / montañas del Vallès al fondo detrás de los edificios
    const ridgeGeo = new THREE.ConeGeometry(72, 32, 8);
    for (const [rx, rz, sy] of [
      [-150, -330, 1.05],
      [-72, -355, 1.25],
      [82, -345, 0.95],
      [158, -310, 0.85],
    ]) {
      const hill = new THREE.Mesh(ridgeGeo, hillMat);
      hill.position.set(rx, 14 * sy, rz);
      hill.scale.set(1.6, sy, 1.4);
      this.scenarioGroup.add(hill);
    }

    if (config.envType === "litoral-exit") {
      // Palmeras a lo largo del paseo marítimo a la derecha (antes del ramal de salida; después continúan por la rampa)
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b503c });
      const palmMat = new THREE.MeshLambertMaterial({ color: 0x3d7a3c });
      for (let s = 26; s < 118; s += 22) {
        const sample = this.sampleRoad(s);
        const pPos = sample.position.clone().addScaledVector(sample.right, halfW + 4.8);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 5.4, 7), trunkMat);
        trunk.position.set(pPos.x, 2.7, pPos.z);
        const leaves = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.4, 7), palmMat);
        leaves.position.set(pPos.x, 5.6, pPos.z);
        leaves.rotation.x = Math.PI;
        this.scenarioGroup.add(trunk, leaves);
      }
    }

    if (
      config.envType === "sharp-curve" ||
      config.envType === "steep-narrowing" ||
      config.envType === "auto-road-s3"
    ) {
      // Vegetación mediterránea interurbana en lugar de edificios pegados a la carretera
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5d4535 });
      const pineMat = new THREE.MeshLambertMaterial({ color: 0x3b6337 });
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3.2, 7);
      const pineGeo = new THREE.ConeGeometry(1.75, 4.4, 8);
      for (let s = 18; s < this.totalLength - 18; s += 16) {
        const sample = this.sampleRoad(s);
        for (const side of [-1, 1] as const) {
          const tPos = sample.position
            .clone()
            .addScaledVector(sample.right, side * (halfW + 3.6 + (s % 5)));
          const trunk = new THREE.Mesh(trunkGeo, trunkMat);
          trunk.position.set(tPos.x, 1.6, tPos.z);
          const crown = new THREE.Mesh(pineGeo, pineMat);
          crown.position.set(tPos.x, 4.6, tPos.z);
          this.scenarioGroup.add(trunk, crown);
        }
      }
      return;
    }

    this.buildBuildingsFromSpec(config, config.envType === "litoral-exit", 6.5);
  }

  private buildTunnelEnvironment(config: ScenarioConfig): void {
    const concreteMat = new THREE.MeshLambertMaterial({ color: 0x686e78 });
    const vaultMat = new THREE.MeshStandardMaterial({
      color: 0x21252d,
      roughness: 0.85,
      side: THREE.BackSide,
    });
    const ribMat = new THREE.MeshLambertMaterial({ color: 0x3b424f });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xffefd6 });

    const portalSample = this.sampleRoad(76);
    const portalGroup = new THREE.Group();
    portalGroup.position.copy(portalSample.position);
    this.orientToRoad(portalGroup, portalSample);

    // Boca exterior del Túnel de la Rovira
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.8, 1.4), concreteMat);
    leftWall.position.set(-config.roadWidth * 0.5 - 1.5, 3.4, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.8, 1.4), concreteMat);
    rightWall.position.set(config.roadWidth * 0.5 + 1.5, 3.4, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(config.roadWidth + 6.4, 2.4, 1.4), concreteMat);
    lintel.position.set(0, 6.2, 0);
    portalGroup.add(leftWall, rightWall, lintel);
    this.scenarioGroup.add(portalGroup);

    // Bóveda oscura interior y luminarias LED desde s=76 hasta s=234 (rotateX(-PI/2) orienta el arco hacia +Y)
    const tunnelRadius = config.roadWidth * 0.5 + 1.35;
    const archGeo = new THREE.CylinderGeometry(
      tunnelRadius,
      tunnelRadius,
      11.5,
      20,
      1,
      true,
      -Math.PI * 0.56,
      Math.PI * 1.12
    );
    archGeo.rotateX(-Math.PI / 2);

    const tempObj = new THREE.Object3D();
    for (let s = 81; s <= 232; s += 10) {
      const sample = this.sampleRoad(s);
      this.orientToRoad(tempObj, sample);

      const arch = new THREE.Mesh(archGeo, vaultMat);
      arch.position.set(sample.position.x, 0.0, sample.position.z);
      arch.quaternion.copy(tempObj.quaternion);
      this.scenarioGroup.add(arch);

      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(tunnelRadius - 0.08, 0.14, 6, 20, Math.PI),
        ribMat
      );
      rib.position.set(sample.position.x, 0.05, sample.position.z);
      rib.quaternion.copy(tempObj.quaternion);
      this.scenarioGroup.add(rib);

      const led = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 2.8), ledMat);
      led.position.set(sample.position.x, tunnelRadius - 0.18, sample.position.z);
      led.quaternion.copy(tempObj.quaternion);
      this.scenarioGroup.add(led);
    }

    // Cierre oscuro al final de la bóveda para mantener la inmersión subterránea
    const endSample = this.sampleRoad(234);
    const endCap = new THREE.Mesh(
      new THREE.CircleGeometry(tunnelRadius + 0.5, 20),
      new THREE.MeshBasicMaterial({ color: 0x10131a })
    );
    endCap.position.set(endSample.position.x, 0.5, endSample.position.z);
    this.orientToRoad(endCap, endSample);
    this.scenarioGroup.add(endCap);

    // Edificios solo antes de entrar al túnel (antes de s=76)
    const preTunnel = { ...config, totalLength: 70 };
    void preTunnel;
    const rand = createSeededRandom(hashString(config.id));
    const palette = [
      new THREE.Color(0xdcb482),
      new THREE.Color(0xc97f61),
      new THREE.Color(0xe5d8c3),
    ];
    for (const side of [-1, 1] as const) {
      for (let s = 14; s < 64; s += 14) {
        const sample = this.sampleRoad(s);
        this.orientToRoad(tempObj, sample);
        const h = 11 + rand() * 8;
        const w = 8;
        const d = 10;
        const geo = new THREE.BoxGeometry(w, h, d);
        const c = palette[Math.floor(rand() * palette.length)];
        const count = geo.getAttribute("position").count;
        const cols = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          cols[i * 3] = c.r;
          cols[i * 3 + 1] = c.g;
          cols[i * 3 + 2] = c.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
        const mesh = new THREE.Mesh(geo, this.buildingMaterial);
        const p = sample.position.clone().addScaledVector(sample.right, side * (config.roadWidth * 0.5 + 8.5));
        mesh.position.set(p.x, h * 0.5, p.z);
        mesh.quaternion.copy(tempObj.quaternion);
        this.scenarioGroup.add(mesh);
      }
    }
  }

  private buildRoundaboutEnvironment(config: ScenarioConfig): void {
    this.buildSidewalks(config);

    // Isleta central ajardinada a la izquierda de la calzada circular
    const midSample = this.sampleRoad(118);
    const islandCenter = midSample.position.clone().addScaledVector(midSample.right, -16.5);
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(11.8, 12.2, 0.34, 28),
      new THREE.MeshLambertMaterial({ color: 0x4d7c3f })
    );
    grass.position.set(islandCenter.x, 0.17, islandCenter.z);
    this.scenarioGroup.add(grass);

    const curb = new THREE.Mesh(
      new THREE.TorusGeometry(12.0, 0.24, 8, 32),
      new THREE.MeshLambertMaterial({ color: 0x9ca3af })
    );
    curb.rotation.x = Math.PI / 2;
    curb.position.set(islandCenter.x, 0.22, islandCenter.z);
    this.scenarioGroup.add(curb);

    // Escultura urbana minimalista del Eix Macià en el centro de la glorieta
    const monumentMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.55,
      roughness: 0.3,
    });
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 1.1), monumentMat);
    pillar.position.set(islandCenter.x, 3.1, islandCenter.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.24, 10, 24), monumentMat);
    ring.position.set(islandCenter.x, 5.4, islandCenter.z);
    ring.rotation.y = 0.6;
    this.scenarioGroup.add(pillar, ring);

    // Edificios exteriores del Eix Macià alrededor de la plaza
    this.buildBuildingsFromSpec(config, false, 4.8);
  }

  private buildSignage(config: ScenarioConfig): void {
    // Pórtico informativo visible justo por delante al activarse la cámara lenta
    const gantryS =
      config.envType === "tunnel"
        ? 73.5
        : config.hasIntersection
          ? Math.min(config.stopDistance - 13, config.decisionDistance + 16)
          : config.decisionDistance + 19;
    const gantrySample = this.sampleRoad(gantryS);
    const gantry = createOverheadGantry(
      config.gantryText,
      config.gantrySubtext,
      config.gantryTheme,
      config.roadWidth
    );
    gantry.position.copy(gantrySample.position);
    this.orientToRoad(gantry, gantrySample);
    this.scenarioGroup.add(gantry);

    // Señales verticales DGT especificadas por escenario
    const hasSidewalk = !isHighwayEnv(config.envType) && config.envType !== "tunnel";
    for (const spec of config.verticalSigns) {
      const sample = this.sampleRoad(spec.distance);
      const sign = createDgtSign(spec.code, spec.stackedCode);
      const sideFactor = spec.side === "right" ? 1 : -1;
      const rampClearance =
        config.envType === "litoral-exit" && spec.side === "right" && spec.distance >= 122
          ? 1.5
          : 0;
      const offset =
        sideFactor * (config.roadWidth * 0.5 + 0.72 + (spec.extraOffset ?? 0) + rampClearance);
      const pos = sample.position.clone().addScaledVector(sample.right, offset);
      sign.position.set(pos.x, hasSidewalk ? 0.16 : 0.0, pos.z);
      this.orientToRoad(sign, sample);
      this.scenarioGroup.add(sign);
    }

    // Semáforo en el cruce si aplica
    if (config.trafficLight !== "none") {
      const tlSample = this.sampleRoad(config.stopDistance + 0.4);
      const tl = createTrafficLight(config.trafficLight);
      const pos = tlSample.position
        .clone()
        .addScaledVector(tlSample.right, config.roadWidth * 0.5 + 0.85);
      tl.group.position.set(pos.x, 0.16, pos.z);
      this.orientToRoad(tl.group, tlSample);
      this.scenarioGroup.add(tl.group);
      this.animatedLights.push(tl);
    }
  }

  private buildTrafficCones(config: ScenarioConfig): void {
    const orangeMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });

    const baseGeo = new THREE.BoxGeometry(0.38, 0.05, 0.38);
    const bodyGeo = new THREE.ConeGeometry(0.16, 0.62, 12);
    const bandGeo = new THREE.CylinderGeometry(0.085, 0.115, 0.16, 12);

    const addCone = (s: number, lateral: number): void => {
      const sample = this.sampleRoad(s);
      const pos = sample.position.clone().addScaledVector(sample.right, lateral);
      const cone = new THREE.Group();
      cone.position.set(pos.x, 0, pos.z);
      const base = new THREE.Mesh(baseGeo, orangeMat);
      base.position.y = 0.025;
      const body = new THREE.Mesh(bodyGeo, orangeMat);
      body.position.y = 0.34;
      const band = new THREE.Mesh(bandGeo, whiteMat);
      band.position.y = 0.36;
      cone.add(base, body, band);
      this.scenarioGroup.add(cone);
      this.staticColliders.push({ s, lateral, halfW: 0.25, halfL: 0.25, label: "los conos de obra" });
    };

    const addWorkBarrier = (s: number, lateral: number, width: number): void => {
      const sample = this.sampleRoad(s);
      const barrier = new THREE.Group();
      const pos = sample.position.clone().addScaledVector(sample.right, lateral);
      barrier.position.set(pos.x, 0, pos.z);
      this.orientToRoad(barrier, sample);

      const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, 0.08), whiteMat);
      plank.position.y = 0.78;
      barrier.add(plank);
      const stripes = Math.max(3, Math.floor(width / 0.42));
      for (let i = 0; i < stripes; i += 2) {
        const sx = -width * 0.5 + (i + 0.5) * (width / stripes);
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(width / stripes, 0.25, 0.09),
          redMat
        );
        stripe.position.set(sx, 0.78, 0);
        barrier.add(stripe);
      }
      const legGeo = new THREE.BoxGeometry(0.07, 0.9, 0.07);
      for (const lx of [-width * 0.42, width * 0.42]) {
        const leg = new THREE.Mesh(legGeo, orangeMat);
        leg.position.set(lx, 0.45, 0);
        barrier.add(leg);
      }
      this.scenarioGroup.add(barrier);
      this.staticColliders.push({ s, lateral, halfW: width * 0.48, halfL: 0.22, label: "la valla de obra" });
    };

    if (config.envType === "workzone-cones") {
      // Diagonal cerrando el carril derecho (s=114..134) y fila recta hasta s=172
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        addCone(114 + t * 20, THREE.MathUtils.lerp(2.8, 0.25, t));
      }
      for (let s = 138; s <= 172; s += 5.5) {
        addCone(s, 0.25);
      }
      addWorkBarrier(138, 1.95, 2.3);
    } else if (config.envType === "steep-narrowing") {
      for (let s = 128; s <= 162; s += 5.5) {
        addCone(s, 0.75);
      }
      addWorkBarrier(139, 2.15, 2.1);
    } else if (config.envType === "contraflow-c58") {
      for (let s = 22; s <= 230; s += 9) {
        addCone(s, -1.75);
      }
    }
  }

  private buildTramTracks(config: ScenarioConfig): void {
    const centerS = (config.stopDistance + config.intersectionEndDistance) * 0.5;
    const centerSample = this.sampleRoad(centerS);
    const trackLen = 76;

    const ballastMat = new THREE.MeshLambertMaterial({ color: 0x2f3540 });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xb8c2cc,
      metalness: 0.78,
      roughness: 0.26,
    });

    const trackGroup = new THREE.Group();
    trackGroup.position.copy(centerSample.position);
    this.orientToRoad(trackGroup, centerSample);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(trackLen, 0.016, 2.5), ballastMat);
    bed.position.y = 0.008;
    trackGroup.add(bed);

    const railGeo = new THREE.BoxGeometry(trackLen, 0.032, 0.09);
    for (const rz of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.025, rz);
      trackGroup.add(rail);
    }
    this.scenarioGroup.add(trackGroup);
  }

  private buildRainSystem(): void {
    const count = 420;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 38;
      const ry = Math.random() * 18;
      const rz = (Math.random() - 0.5) * 38;
      const idx = i * 6;
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      positions[idx + 3] = rx - 0.08;
      positions[idx + 4] = ry - 0.85;
      positions[idx + 5] = rz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xa5c0de,
      transparent: true,
      opacity: 0.48,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    this.scenarioGroup.add(lines);
    this.rainLines = lines;
    this.rainPositions = positions;
  }

  public getActiveScenario(): ScenarioConfig | null {
    return this.activeScenario;
  }

  public checkCollision(playerS: number, playerLateral: number): { label: string } | null {
    const trafficHit = this.trafficActors.checkCollision(playerS, playerLateral);
    if (trafficHit) return trafficHit;

    const playerHalfW = 0.84;
    const playerHalfL = 2.05;
    for (const c of this.staticColliders) {
      if (
        Math.abs(playerS - c.s) < playerHalfL + c.halfL &&
        Math.abs(playerLateral - c.lateral) < playerHalfW + c.halfW
      ) {
        return { label: c.label };
      }
    }
    return null;
  }

  public spawnPoliceInterceptor(startS: number, lateralOffset: number): void {
    this.trafficActors.spawnPoliceInterceptor(startS, lateralOffset);
  }

  public updatePoliceInterceptor(
    targetS: number,
    targetLateral: number,
    realDt: number
  ): void {
    this.trafficActors.updatePoliceInterceptor(
      targetS,
      targetLateral,
      realDt,
      (d) => this.sampleRoad(d),
      this.totalLength
    );
  }

  public clearPoliceInterceptor(): void {
    this.trafficActors.clearPoliceInterceptor();
  }
}
