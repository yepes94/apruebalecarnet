import * as THREE from "three";
import type { ScenarioConfig } from "../game/types";
import type { RoadSample } from "./RoadScene";

const UP = new THREE.Vector3(0, 1, 0);

export interface VehicleStyleOptions {
  style: "sedan" | "taxi-bcn" | "van" | "compact";
  color: number;
  lightsOn: boolean;
}

export function createProceduralVehicle(options: VehicleStyleOptions): THREE.Group {
  const group = new THREE.Group();
  const isTaxi = options.style === "taxi-bcn";
  const isVan = options.style === "van";

  const bodyColor = isTaxi ? 0x16181d : options.color;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.32,
    metalness: 0.45,
  });
  const doorAccentMat = new THREE.MeshStandardMaterial({
    color: isTaxi ? 0xfacc15 : bodyColor,
    roughness: 0.34,
    metalness: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x182533,
    roughness: 0.12,
    metalness: 0.7,
  });
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x181a1f });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb6bec8, metalness: 0.6, roughness: 0.35 });
  const headMat = new THREE.MeshBasicMaterial({ color: options.lightsOn ? 0xfff8dc : 0xdde5ed });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });

  const width = isVan ? 1.98 : 1.84;
  const length = isVan ? 4.85 : options.style === "compact" ? 3.85 : 4.35;
  const bodyH = isVan ? 1.28 : 0.66;

  // Chasis principal (orientado con frente hacia -Z)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(width, bodyH, length), bodyMat);
  lowerBody.position.y = 0.28 + bodyH * 0.5;
  group.add(lowerBody);

  // Puertas laterales (amarillo icónico si es Taxi de Barcelona)
  if (isTaxi) {
    const doors = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.02, bodyH * 0.85, length * 0.48),
      doorAccentMat
    );
    doors.position.set(0, 0.28 + bodyH * 0.48, 0.05);
    group.add(doors);
  }

  // Habitáculo acristalado
  const cabinLen = isVan ? length * 0.72 : length * 0.52;
  const cabinH = isVan ? 0.58 : 0.52;
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.84, cabinH, cabinLen),
    glassMat
  );
  cabin.position.set(0, 0.28 + bodyH + cabinH * 0.46, isVan ? 0.2 : 0.18);
  group.add(cabin);

  // Techo del habitáculo
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.8, 0.07, cabinLen * 0.94),
    bodyMat
  );
  roof.position.set(0, 0.28 + bodyH + cabinH * 0.94, isVan ? 0.2 : 0.18);
  group.add(roof);

  // Módulo verde superior de Taxi Barcelona
  if (isTaxi) {
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x22e56b })
    );
    taxiSign.position.set(0, 0.28 + bodyH + cabinH + 0.08, -0.1);
    group.add(taxiSign);
  }

  // 4 Ruedas
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.23, 10);
  rimGeo.rotateZ(Math.PI / 2);

  const zAxle = length * 0.31;
  const xWheel = width * 0.49;
  for (const [wx, wz] of [
    [-xWheel, -zAxle],
    [xWheel, -zAxle],
    [-xWheel, zAxle],
    [xWheel, zAxle],
  ]) {
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.position.set(wx, 0.32, wz);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.32, wz);
    group.add(tire, rim);
  }

  // Faros delanteros (-Z) y pilotos traseros (+Z)
  const lightGeo = new THREE.BoxGeometry(0.32, 0.13, 0.04);
  for (const lx of [-width * 0.34, width * 0.34]) {
    const head = new THREE.Mesh(lightGeo, headMat);
    head.position.set(lx, 0.62, -length * 0.5 - 0.01);
    const tail = new THREE.Mesh(lightGeo, tailMat);
    tail.position.set(lx, 0.66, length * 0.5 + 0.01);
    group.add(head, tail);
  }

  return group;
}

export function createProceduralCyclist(): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4, metalness: 0.4 });
  const tireMat = new THREE.MeshLambertMaterial({ color: 0x16181d });
  const jerseyMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 }); // Chaleco / maillot alta visibilidad
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xe6baa3 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 });

  const wheelGeo = new THREE.TorusGeometry(0.33, 0.03, 8, 20);
  wheelGeo.rotateY(Math.PI / 2);

  const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
  frontWheel.position.set(0, 0.35, -0.52);
  const rearWheel = new THREE.Mesh(wheelGeo, tireMat);
  rearWheel.position.set(0, 0.35, 0.52);

  const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 8), frameMat);
  topTube.rotation.x = Math.PI / 2;
  topTube.position.set(0, 0.72, 0);

  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 8), frameMat);
  seatPost.position.set(0, 0.62, 0.25);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 8), frameMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.92, -0.45);

  // Ciclista estilizado inclinado hacia adelante
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.55, 0.24), jerseyMat);
  torso.position.set(0, 1.18, 0.02);
  torso.rotation.x = -0.35;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
  head.position.set(0, 1.54, -0.14);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat
  );
  helmet.position.set(0, 1.56, -0.14);

  const tailLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.06, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b })
  );
  tailLight.position.set(0, 0.68, 0.56);

  group.add(frontWheel, rearWheel, topTube, seatPost, handlebar, torso, head, helmet, tailLight);
  return group;
}

interface BeaconSpec {
  mat: THREE.MeshBasicMaterial;
  colorOn: number;
  colorOff: number;
  freq: number;
  phase: number;
}

function createProceduralAmbulance(): { mesh: THREE.Group; beacons: BeaconSpec[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.25 });
  const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x182533, roughness: 0.12, metalness: 0.7 });
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x181a1f });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });

  const width = 2.04;
  const length = 5.1;
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(width, 1.48, length), bodyMat);
  lowerBody.position.y = 1.04;
  group.add(lowerBody);

  // Franja roja perimetral + cruz sanitaria lateral
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.22, length * 0.96), redStripeMat);
  stripe.position.set(0, 0.92, 0);
  group.add(stripe);

  for (const sx of [-width * 0.5 - 0.015, width * 0.5 + 0.015]) {
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.46), redStripeMat);
    crossH.position.set(sx, 1.4, 0.4);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.46, 0.14), redStripeMat);
    crossV.position.set(sx, 1.4, 0.4);
    group.add(crossH, crossV);
  }

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 0.52, 0.9), glassMat);
  windshield.position.set(0, 1.88, -1.65);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.44, length * 0.92), bodyMat);
  roof.position.set(0, 1.98, 0.1);
  group.add(windshield, roof);

  // Puente luminoso superior con dos rotativos azules V-1
  const lightBarBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.1, 0.26),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  lightBarBase.position.set(0, 2.25, -1.35);
  group.add(lightBarBase);

  const leftBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const rightBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const leftBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.24), leftBeaconMat);
  leftBeacon.position.set(-0.38, 2.28, -1.35);
  const rightBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.24), rightBeaconMat);
  rightBeacon.position.set(0.38, 2.28, -1.35);
  group.add(leftBeacon, rightBeacon);

  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-width * 0.49, -1.55],
    [width * 0.49, -1.55],
    [-width * 0.49, 1.55],
    [width * 0.49, 1.55],
  ]) {
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.position.set(wx, 0.34, wz);
    group.add(tire);
  }

  const lightGeo = new THREE.BoxGeometry(0.34, 0.14, 0.04);
  for (const lx of [-width * 0.34, width * 0.34]) {
    const head = new THREE.Mesh(lightGeo, headMat);
    head.position.set(lx, 0.7, -length * 0.5 - 0.01);
    const tail = new THREE.Mesh(lightGeo, tailMat);
    tail.position.set(lx, 0.72, length * 0.5 + 0.01);
    group.add(head, tail);
  }

  return {
    mesh: group,
    beacons: [
      { mat: leftBeaconMat, colorOn: 0x38bdf8, colorOff: 0x0f2744, freq: 14, phase: 0 },
      { mat: rightBeaconMat, colorOn: 0x38bdf8, colorOff: 0x0f2744, freq: 14, phase: Math.PI },
    ],
  };
}

function createProceduralPedestrian(jacketColor: number): THREE.Group {
  const group = new THREE.Group();
  const pantsMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const jacketMat = new THREE.MeshLambertMaterial({ color: jacketColor });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xe6baa3 });
  const hairMat = new THREE.MeshLambertMaterial({ color: 0x2b211b });

  const legGeo = new THREE.BoxGeometry(0.14, 0.78, 0.16);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.1, 0.39, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.1, 0.39, 0);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.24), jacketMat);
  torso.position.set(0, 1.07, 0);

  const armGeo = new THREE.BoxGeometry(0.11, 0.5, 0.13);
  const leftArm = new THREE.Mesh(armGeo, jacketMat);
  leftArm.position.set(-0.27, 1.05, 0);
  const rightArm = new THREE.Mesh(armGeo, jacketMat);
  rightArm.position.set(0.27, 1.05, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skinMat);
  head.position.set(0, 1.52, 0);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 1.54, 0);

  group.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, hair);
  return group;
}

function createProceduralTram(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.25 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x00a896, roughness: 0.32 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x132030, roughness: 0.12, metalness: 0.72 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.4 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });

  const width = 2.35;
  const height = 2.55;
  const length = 13.0;

  const hull = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), bodyMat);
  hull.position.y = 0.24 + height * 0.5;
  group.add(hull);

  // Banda lateral turquesa estilo TRAM Barcelona
  const band = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.42, length + 0.02), tealMat);
  band.position.y = 0.78;
  group.add(band);

  // Ventanales panorámicos continuos
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.96, length * 0.88), glassMat);
  sideGlass.position.y = 1.72;
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 1.15, length + 0.03), glassMat);
  frontGlass.position.y = 1.68;
  group.add(sideGlass, frontGlass);

  // Pantógrafo superior
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 1.4), steelMat);
  pantoBase.position.set(0, 2.86, 0);
  const pantoArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), steelMat);
  pantoArm.position.set(0, 3.12, 0.2);
  pantoArm.rotation.x = 0.5;
  const pantoBow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.1), steelMat);
  pantoBow.position.set(0, 3.36, 0.34);
  group.add(pantoBase, pantoArm, pantoBow);

  // Faros en ambos extremos
  const lightGeo = new THREE.BoxGeometry(0.32, 0.14, 0.04);
  for (const lx of [-0.72, 0.72]) {
    const f = new THREE.Mesh(lightGeo, headMat);
    f.position.set(lx, 0.65, -length * 0.5 - 0.02);
    const r = new THREE.Mesh(lightGeo, headMat);
    r.position.set(lx, 0.65, length * 0.5 + 0.02);
    group.add(f, r);
  }

  return group;
}

function createProceduralBreakdownCar(): { mesh: THREE.Group; beacons: BeaconSpec[] } {
  const car = createProceduralVehicle({ style: "sedan", color: 0x475569, lightsOn: false });
  const beacons: BeaconSpec[] = [];

  // 4 intermitentes de emergencia ámbar en las esquinas
  const cornerGeo = new THREE.BoxGeometry(0.14, 0.11, 0.08);
  const hazardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  for (const [hx, hz] of [
    [-0.84, -2.18],
    [0.84, -2.18],
    [-0.84, 2.18],
    [0.84, 2.18],
  ]) {
    const lamp = new THREE.Mesh(cornerGeo, hazardMat);
    lamp.position.set(hx, 0.68, hz);
    car.add(lamp);
  }
  beacons.push({ mat: hazardMat, colorOn: 0xf59e0b, colorOff: 0x451a03, freq: 8.5, phase: 0 });

  // Baliza V-16 amarilla luminosa en el punto más alto del techo
  const v16Base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.04, 14),
    new THREE.MeshLambertMaterial({ color: 0x0f172a })
  );
  v16Base.position.set(0, 1.49, 0.16);
  const v16Mat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const v16Dome = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.08, 14), v16Mat);
  v16Dome.position.set(0, 1.55, 0.16);
  car.add(v16Base, v16Dome);
  beacons.push({ mat: v16Mat, colorOn: 0xfde047, colorOff: 0x713f12, freq: 16.0, phase: 0.7 });

  return { mesh: car, beacons };
}

function createProceduralPoliceCar(): { mesh: THREE.Group; beacons: BeaconSpec[] } {
  const group = new THREE.Group();
  const navyMat = new THREE.MeshStandardMaterial({ color: 0x0f1f3d, roughness: 0.28, metalness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.3 });
  const hiVisMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x132030, roughness: 0.12, metalness: 0.72 });
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x181a1f });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.3 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });

  const width = 1.88;
  const length = 4.45;
  const bodyH = 0.68;

  // Chasis azul marino policial
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(width, bodyH, length), navyMat);
  lowerBody.position.y = 0.28 + bodyH * 0.5;
  group.add(lowerBody);

  // Puertas blancas + banda reflectante amarilla estilo Policía
  const doors = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.02, bodyH * 0.86, length * 0.48),
    whiteMat
  );
  doors.position.set(0, 0.28 + bodyH * 0.48, 0.05);
  group.add(doors);

  const hiVisStripe = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.03, 0.12, length * 0.96),
    hiVisMat
  );
  hiVisStripe.position.set(0, 0.64, 0);
  group.add(hiVisStripe);

  // Habitáculo y techo blanco
  const cabinLen = length * 0.52;
  const cabinH = 0.52;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, cabinH, cabinLen), glassMat);
  cabin.position.set(0, 0.28 + bodyH + cabinH * 0.46, 0.18);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 0.07, cabinLen * 0.94), whiteMat);
  roof.position.set(0, 0.28 + bodyH + cabinH * 0.94, 0.18);
  group.add(cabin, roof);

  // Puente luminoso policial (rojo y azul alternantes)
  const barBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.08, 0.24),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  barBase.position.set(0, 0.28 + bodyH + cabinH + 0.05, 0.06);
  group.add(barBase);

  const blueBeaconMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.22), blueBeaconMat);
  blueBeacon.position.set(-0.34, 0.28 + bodyH + cabinH + 0.09, 0.06);
  const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.22), redBeaconMat);
  redBeacon.position.set(0.34, 0.28 + bodyH + cabinH + 0.09, 0.06);
  group.add(blueBeacon, redBeacon);

  // 4 Ruedas
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.23, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const zAxle = length * 0.31;
  const xWheel = width * 0.49;
  for (const [wx, wz] of [
    [-xWheel, -zAxle],
    [xWheel, -zAxle],
    [-xWheel, zAxle],
    [xWheel, zAxle],
  ]) {
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.position.set(wx, 0.32, wz);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.32, wz);
    group.add(tire, rim);
  }

  // Faros y pilotos
  const lightGeo = new THREE.BoxGeometry(0.32, 0.13, 0.04);
  for (const lx of [-width * 0.34, width * 0.34]) {
    const head = new THREE.Mesh(lightGeo, headMat);
    head.position.set(lx, 0.62, -length * 0.5 - 0.01);
    const tail = new THREE.Mesh(lightGeo, tailMat);
    tail.position.set(lx, 0.66, length * 0.5 + 0.01);
    group.add(head, tail);
  }

  return {
    mesh: group,
    beacons: [
      { mat: blueBeaconMat, colorOn: 0x38bdf8, colorOff: 0x0f172a, freq: 18, phase: 0 },
      { mat: redBeaconMat, colorOn: 0xff2b4a, colorOff: 0x2b0910, freq: 18, phase: Math.PI },
    ],
  };
}

interface RoadActorInstance {
  mesh: THREE.Group;
  mode: "along-road" | "cross-street" | "oncoming" | "static-road" | "patrol-road";
  s: number;
  lateralOffset: number;
  speedMps: number;
  crossProgress: number;
  crossDirection: 1 | -1;
  wrapHalfSpan: number;
  patrolMinS: number;
  patrolMaxS: number;
  patrolDir: 1 | -1;
  swayPhase: number;
  halfW: number;
  halfL: number;
  label: string;
  beacons?: BeaconSpec[];
}

export class TrafficActorController {
  private readonly group = new THREE.Group();
  private readonly actors: RoadActorInstance[] = [];
  private readonly basisMatrix = new THREE.Matrix4();
  private policeInterceptor: {
    mesh: THREE.Group;
    beacons: BeaconSpec[];
    s: number;
    lateralOffset: number;
  } | null = null;

  constructor(parentScene: THREE.Scene) {
    parentScene.add(this.group);
  }

  public clear(): void {
    this.actors.length = 0;
    this.policeInterceptor = null;
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
  }

  public setupForScenario(config: ScenarioConfig): void {
    this.clear();

    const lightsOn =
      config.isTunnel ||
      config.wetness > 0.3 ||
      config.headlightsRecommended ||
      config.weather === "night-urban";

    switch (config.envType) {
      case "ronda-merge": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x3b6088, lightsOn }),
          248,
          0.0,
          19.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "van", color: 0xe2e8f0, lightsOn }),
          25,
          -3.5,
          20.5
        );
        break;
      }
      case "litoral-exit": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0xc2410c, lightsOn: true }),
          34,
          -3.5,
          22.8
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x64748b, lightsOn: true }),
          52,
          0.0,
          21.0
        );
        break;
      }
      case "tunnel": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x94a3b8, lightsOn: true }),
          56,
          1.75,
          15.0
        );
        break;
      }
      case "eixample-bus": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "taxi-bcn", color: 0x16181d, lightsOn: true }),
          28,
          3.5,
          13.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0x475569, lightsOn: false }),
          48,
          -3.5,
          13.0
        );
        break;
      }
      case "urban-cross": {
        this.spawnCrossStreet(
          createProceduralVehicle({ style: "taxi-bcn", color: 0x16181d, lightsOn: true }),
          config.stopDistance + 7.0,
          -18,
          1,
          8.2
        );
        break;
      }
      case "zone-30": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0x0f766e, lightsOn: false }),
          68,
          1.55,
          8.2
        );
        break;
      }
      case "highway-c58": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0x64748b, lightsOn: false }),
          68,
          1.85,
          16.0
        );
        break;
      }
      case "roundabout": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0xb91c1c, lightsOn: false }),
          24,
          1.95,
          10.8
        );
        break;
      }
      case "unmarked-right": {
        this.spawnCrossStreet(
          createProceduralVehicle({ style: "sedan", color: 0x2563eb, lightsOn: false }),
          config.stopDistance + 7.0,
          18,
          -1,
          7.6
        );
        break;
      }
      case "cyclist-solid": {
        this.spawnAlongRoad(createProceduralCyclist(), 86, 2.25, 5.2);
        break;
      }
      case "red-arrow": {
        this.spawnCrossStreet(
          createProceduralVehicle({ style: "van", color: 0xdbeafe, lightsOn: true }),
          config.stopDistance + 7.0,
          -20,
          1,
          8.8
        );
        break;
      }
      case "rain-highway": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "van", color: 0x94a3b8, lightsOn: true }),
          55,
          3.5,
          19.0
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x334155, lightsOn: true }),
          38,
          -3.5,
          22.5
        );
        break;
      }
      case "double-stop": {
        // Furgoneta blanca estacionada antes del STOP tapando la visibilidad derecha
        this.spawnStaticRoad(
          createProceduralVehicle({ style: "van", color: 0xf1f5f9, lightsOn: false }),
          129,
          2.85
        );
        this.spawnCrossStreet(
          createProceduralVehicle({ style: "sedan", color: 0x0284c7, lightsOn: false }),
          config.stopDistance + 7.0,
          14,
          -1,
          6.8
        );
        break;
      }
      case "steady-amber-cross": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "taxi-bcn", color: 0x16181d, lightsOn: false }),
          40,
          3.5,
          13.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x475569, lightsOn: false }),
          48,
          -3.5,
          13.0
        );
        break;
      }
      case "ambulance-cross": {
        const amb = createProceduralAmbulance();
        this.spawnCrossStreet(
          amb.mesh,
          config.stopDistance + 7.0,
          -11,
          1,
          8.0,
          28,
          amb.beacons
        );
        break;
      }
      case "pedestrian-turn": {
        this.spawnPatrolRoad(
          createProceduralPedestrian(0xe11d48),
          136.5,
          149.5,
          4.6,
          1.45
        );
        break;
      }
      case "tram-cross": {
        this.spawnCrossStreet(
          createProceduralTram(),
          config.stopDistance + 7.0,
          2,
          1,
          7.5,
          36
        );
        break;
      }
      case "no-parking-r308": {
        this.spawnStaticRoad(
          createProceduralVehicle({ style: "compact", color: 0xb91c1c, lightsOn: false }),
          132,
          2.55
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x64748b, lightsOn: false }),
          46,
          -1.65,
          11.5
        );
        break;
      }
      case "workzone-cones": {
        this.spawnStaticRoad(
          createProceduralVehicle({ style: "van", color: 0xea580c, lightsOn: true }),
          148,
          1.65
        );
        break;
      }
      case "no-left-r303": {
        this.spawnOncoming(
          createProceduralVehicle({ style: "sedan", color: 0x334155, lightsOn: false }),
          210,
          -1.7,
          10.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0x64748b, lightsOn: false }),
          68,
          1.5,
          11.5
        );
        break;
      }
      case "steep-narrowing": {
        this.spawnStaticRoad(
          createProceduralVehicle({ style: "van", color: 0xf59e0b, lightsOn: true }),
          148,
          2.1
        );
        this.spawnOncoming(
          createProceduralVehicle({ style: "sedan", color: 0x2563eb, lightsOn: true }),
          212,
          -0.35,
          8.5
        );
        break;
      }
      case "contraflow-c58": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "van", color: 0xe2e8f0, lightsOn: true }),
          45,
          3.5,
          10.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "compact", color: 0x64748b, lightsOn: true }),
          82,
          3.5,
          10.5
        );
        this.spawnOncoming(
          createProceduralVehicle({ style: "sedan", color: 0x0f766e, lightsOn: true }),
          195,
          -3.5,
          18.0
        );
        this.spawnOncoming(
          createProceduralVehicle({ style: "compact", color: 0x475569, lightsOn: true }),
          250,
          -3.5,
          18.0
        );
        break;
      }
      case "cyclist-peloton": {
        for (const offset of [16.5, 13.9, 11.3]) {
          this.spawnCrossStreet(
            createProceduralCyclist(),
            config.stopDistance + 7.0,
            offset,
            1,
            4.4,
            28
          );
        }
        break;
      }
      case "night-travesia": {
        // Sin vehículos de frente; solo un turismo lejano delante con pilotos traseros encendidos
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x334155, lightsOn: true }),
          105,
          1.5,
          12.0
        );
        break;
      }
      case "sharp-curve": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x94a3b8, lightsOn: false }),
          78,
          1.5,
          13.2
        );
        break;
      }
      case "breakdown-v16": {
        const broken = createProceduralBreakdownCar();
        this.spawnStaticRoad(broken.mesh, 140, 4.15, broken.beacons);
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "van", color: 0xe2e8f0, lightsOn: true }),
          50,
          -3.5,
          25.5
        );
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x1d4ed8, lightsOn: true }),
          74,
          0.0,
          23.0
        );
        break;
      }
      case "residential-s28": {
        this.spawnPatrolRoad(createProceduralPedestrian(0x0284c7), 124, 136, 0.6, 1.1);
        this.spawnPatrolRoad(createProceduralPedestrian(0xd97706), 132, 145, -1.4, 1.1);
        break;
      }
      case "auto-road-s3": {
        this.spawnAlongRoad(
          createProceduralVehicle({ style: "sedan", color: 0x64748b, lightsOn: true }),
          78,
          1.6,
          22.0
        );
        break;
      }
    }
  }

  public update(
    simDt: number,
    sampleRoad: (distanceMeters: number) => RoadSample,
    totalLength: number,
    elapsedSec = 0
  ): void {
    const dt = Math.min(simDt, 0.05);

    for (const actor of this.actors) {
      if (actor.beacons) {
        for (const b of actor.beacons) {
          const on = Math.sin(elapsedSec * b.freq + b.phase) > 0;
          b.mat.color.setHex(on ? b.colorOn : b.colorOff);
        }
      }

      if (actor.mode === "along-road") {
        actor.s = (actor.s + actor.speedMps * dt) % (totalLength - 18);
        const sample = sampleRoad(Math.max(8, actor.s));
        actor.mesh.position
          .copy(sample.position)
          .addScaledVector(sample.right, actor.lateralOffset);

        this.basisMatrix.makeBasis(sample.right, UP, sample.tangent.clone().negate());
        actor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);

        if (actor.speedMps < 6.0) {
          actor.swayPhase += dt * 5.2;
          actor.mesh.rotateZ(Math.sin(actor.swayPhase) * 0.035);
        }
      } else if (actor.mode === "oncoming") {
        actor.s -= actor.speedMps * dt;
        if (actor.s < 8) actor.s = totalLength - 20;
        const sample = sampleRoad(Math.min(totalLength - 8, Math.max(8, actor.s)));
        actor.mesh.position
          .copy(sample.position)
          .addScaledVector(sample.right, actor.lateralOffset);

        this.basisMatrix.makeBasis(sample.right.clone().negate(), UP, sample.tangent);
        actor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);
      } else if (actor.mode === "static-road") {
        const sample = sampleRoad(Math.min(totalLength - 6, Math.max(6, actor.s)));
        actor.mesh.position
          .copy(sample.position)
          .addScaledVector(sample.right, actor.lateralOffset);
        this.basisMatrix.makeBasis(sample.right, UP, sample.tangent.clone().negate());
        actor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);
      } else if (actor.mode === "patrol-road") {
        actor.s += actor.patrolDir * actor.speedMps * dt;
        if (actor.s >= actor.patrolMaxS) {
          actor.s = actor.patrolMaxS;
          actor.patrolDir = -1;
        } else if (actor.s <= actor.patrolMinS) {
          actor.s = actor.patrolMinS;
          actor.patrolDir = 1;
        }
        const sample = sampleRoad(actor.s);
        actor.mesh.position
          .copy(sample.position)
          .addScaledVector(sample.right, actor.lateralOffset);

        const forward = sample.tangent.clone().multiplyScalar(actor.patrolDir);
        const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
        this.basisMatrix.makeBasis(right, UP, forward.clone().negate());
        actor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);

        actor.swayPhase += dt * 7.5;
        actor.mesh.rotateZ(Math.sin(actor.swayPhase) * 0.028);
      } else {
        actor.crossProgress += actor.crossDirection * actor.speedMps * dt;
        if (actor.crossProgress > actor.wrapHalfSpan) actor.crossProgress = -actor.wrapHalfSpan;
        if (actor.crossProgress < -actor.wrapHalfSpan) actor.crossProgress = actor.wrapHalfSpan;

        const centerSample = sampleRoad(actor.s);
        actor.mesh.position
          .copy(centerSample.position)
          .addScaledVector(centerSample.right, actor.crossProgress);

        const forward = centerSample.right.clone().multiplyScalar(actor.crossDirection);
        const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
        this.basisMatrix.makeBasis(right, UP, forward.clone().negate());
        actor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);

        if (actor.speedMps < 5.5) {
          actor.swayPhase += dt * 5.2;
          actor.mesh.rotateZ(Math.sin(actor.swayPhase) * 0.03);
        }
      }
    }

    if (this.policeInterceptor) {
      for (const b of this.policeInterceptor.beacons) {
        const on = Math.sin(elapsedSec * b.freq + b.phase) > 0;
        b.mat.color.setHex(on ? b.colorOn : b.colorOff);
      }
    }
  }

  public spawnPoliceInterceptor(startS: number, lateralOffset: number): void {
    this.clearPoliceInterceptor();
    const { mesh, beacons } = createProceduralPoliceCar();
    this.group.add(mesh);
    this.policeInterceptor = {
      mesh,
      beacons,
      s: startS,
      lateralOffset,
    };
  }

  public updatePoliceInterceptor(
    targetS: number,
    targetLateral: number,
    realDt: number,
    sampleRoad: (distanceMeters: number) => RoadSample,
    totalLength: number
  ): void {
    if (!this.policeInterceptor) return;
    const dt = Math.min(realDt, 0.05);
    const alphaS = 1 - Math.exp(-3.1 * dt);
    const alphaLat = 1 - Math.exp(-3.8 * dt);
    this.policeInterceptor.s += (targetS - this.policeInterceptor.s) * alphaS;
    this.policeInterceptor.lateralOffset +=
      (targetLateral - this.policeInterceptor.lateralOffset) * alphaLat;

    const clampedS = Math.min(totalLength - 4, Math.max(4, this.policeInterceptor.s));
    const sample = sampleRoad(clampedS);
    this.policeInterceptor.mesh.position
      .copy(sample.position)
      .addScaledVector(sample.right, this.policeInterceptor.lateralOffset);

    this.basisMatrix.makeBasis(sample.right, UP, sample.tangent.clone().negate());
    this.policeInterceptor.mesh.quaternion.setFromRotationMatrix(this.basisMatrix);
  }

  public clearPoliceInterceptor(): void {
    if (!this.policeInterceptor) return;
    this.group.remove(this.policeInterceptor.mesh);
    this.policeInterceptor.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.policeInterceptor = null;
  }

  public checkCollision(playerS: number, playerLateral: number): { label: string } | null {
    const playerHalfW = 0.84;
    const playerHalfL = 2.05;

    for (const actor of this.actors) {
      const actorLat = actor.mode === "cross-street" ? actor.crossProgress : actor.lateralOffset;
      const distS = Math.abs(playerS - actor.s);
      const distLat = Math.abs(playerLateral - actorLat);

      if (distS < playerHalfL + actor.halfL && distLat < playerHalfW + actor.halfW) {
        return { label: actor.label };
      }
    }
    return null;
  }

  private spawnAlongRoad(
    mesh: THREE.Group,
    s: number,
    lateralOffset: number,
    speedMps: number
  ): void {
    const isCyclist = speedMps > 0 && speedMps < 7.0;
    this.group.add(mesh);
    this.actors.push({
      mesh,
      mode: "along-road",
      s,
      lateralOffset,
      speedMps,
      crossProgress: 0,
      crossDirection: 1,
      wrapHalfSpan: 28,
      patrolMinS: 0,
      patrolMaxS: 0,
      patrolDir: 1,
      swayPhase: 0,
      halfW: isCyclist ? 0.36 : 0.9,
      halfL: isCyclist ? 0.85 : 2.15,
      label: isCyclist ? "un ciclista" : "un vehículo",
    });
  }

  private spawnOncoming(
    mesh: THREE.Group,
    s: number,
    lateralOffset: number,
    speedMps: number
  ): void {
    this.group.add(mesh);
    this.actors.push({
      mesh,
      mode: "oncoming",
      s,
      lateralOffset,
      speedMps,
      crossProgress: 0,
      crossDirection: 1,
      wrapHalfSpan: 28,
      patrolMinS: 0,
      patrolMaxS: 0,
      patrolDir: 1,
      swayPhase: 0,
      halfW: 0.9,
      halfL: 2.15,
      label: "un vehículo en sentido contrario",
    });
  }

  private spawnStaticRoad(
    mesh: THREE.Group,
    s: number,
    lateralOffset: number,
    beacons?: BeaconSpec[]
  ): void {
    this.group.add(mesh);
    this.actors.push({
      mesh,
      mode: "static-road",
      s,
      lateralOffset,
      speedMps: 0,
      crossProgress: 0,
      crossDirection: 1,
      wrapHalfSpan: 28,
      patrolMinS: 0,
      patrolMaxS: 0,
      patrolDir: 1,
      swayPhase: 0,
      halfW: 0.9,
      halfL: 2.15,
      label: "un vehículo detenido",
      beacons,
    });
  }

  private spawnPatrolRoad(
    mesh: THREE.Group,
    minS: number,
    maxS: number,
    lateralOffset: number,
    speedMps: number
  ): void {
    this.group.add(mesh);
    this.actors.push({
      mesh,
      mode: "patrol-road",
      s: minS,
      lateralOffset,
      speedMps,
      crossProgress: 0,
      crossDirection: 1,
      wrapHalfSpan: 28,
      patrolMinS: minS,
      patrolMaxS: maxS,
      patrolDir: 1,
      swayPhase: 0,
      halfW: 0.36,
      halfL: 0.42,
      label: "un peatón",
    });
  }

  private spawnCrossStreet(
    mesh: THREE.Group,
    intersectionS: number,
    startLateral: number,
    crossDirection: 1 | -1,
    speedMps: number,
    wrapHalfSpan = 28,
    beacons?: BeaconSpec[]
  ): void {
    const isPedestrian = speedMps < 3.4;
    const isTram = wrapHalfSpan > 34 || speedMps >= 9.0;
    this.group.add(mesh);
    this.actors.push({
      mesh,
      mode: "cross-street",
      s: intersectionS,
      lateralOffset: 0,
      speedMps,
      crossProgress: startLateral,
      crossDirection,
      wrapHalfSpan,
      patrolMinS: 0,
      patrolMaxS: 0,
      patrolDir: 1,
      swayPhase: 0,
      halfW: isTram ? 6.4 : isPedestrian ? 0.36 : 2.15,
      halfL: isTram ? 1.18 : isPedestrian ? 0.36 : 0.92,
      label: isTram ? "el tranvía (TRAM)" : isPedestrian ? "un peatón" : beacons ? "una ambulancia" : "un vehículo en el cruce",
      beacons,
    });
  }
}
