import * as THREE from "three";

export interface ClioCockpitRefs {
  cockpitGroup: THREE.Group;
  steeringWheel: THREE.Group;
  leftWiper: THREE.Group;
  rightWiper: THREE.Group;
  clusterTexture: THREE.CanvasTexture;
  gpsTexture: THREE.CanvasTexture;
  disposableTextures: THREE.Texture[];
}

function createCanvasTex(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createGrainBumpTexture(mode: "leather" | "dash" | "alcantara"): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let seed = mode === "leather" ? 101 : mode === "dash" ? 202 : 303;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 128 + (rand() - 0.5) * (mode === "alcantara" ? 72 : 42);
        if (mode === "leather") {
          // Micro-perforación deportiva del volante Esprit Alpine
          const gx = (x % 8) - 4;
          const gy = (y % 8) - 4;
          if (gx * gx + gy * gy < 2.4) v = 45;
        }
        const c = Math.max(0, Math.min(255, Math.round(v)));
        const idx = (y * size + x) * 4;
        img.data[idx] = c;
        img.data[idx + 1] = c;
        img.data[idx + 2] = c;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(mode === "leather" ? 8 : 10, mode === "leather" ? 4 : 6);
  tex.needsUpdate = true;
  return tex;
}

function createIridescentTitaniumTexture(): THREE.CanvasTexture {
  return createCanvasTex(256, 32, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, "#243042");
    grad.addColorStop(0.18, "#22d3ee");
    grad.addColorStop(0.34, "#818cf8");
    grad.addColorStop(0.5, "#d946ef");
    grad.addColorStop(0.68, "#f59e0b");
    grad.addColorStop(0.84, "#cbd5e1");
    grad.addColorStop(1.0, "#38bdf8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (let y = 0; y < h; y += 2) {
      ctx.fillRect(0, y, w, 1);
    }
  });
}

function createSteeringButtonsTexture(side: "left" | "right"): THREE.CanvasTexture {
  return createCanvasTex(160, 80, (ctx, w, h) => {
    ctx.fillStyle = "#0b0d12";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (side === "left") {
      ctx.fillText("RES   +", w * 0.34, h * 0.33);
      ctx.fillText("SET   −", w * 0.34, h * 0.68);
      ctx.fillText("LIM", w * 0.78, h * 0.5);
    } else {
      ctx.fillText("◀   OK   ▶", w * 0.5, h * 0.33);
      ctx.fillText("VIEW   🎙", w * 0.5, h * 0.68);
    }
  });
}

function createMirrorGlassTexture(): THREE.CanvasTexture {
  return createCanvasTex(160, 96, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0.0, "#3b82f6");
    sky.addColorStop(0.45, "#bae6fd");
    sky.addColorStop(0.48, "#475569");
    sky.addColorStop(1.0, "#1e293b");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Reflejo de la aleta trasera gris plata del Clio
    ctx.fillStyle = "rgba(203, 213, 225, 0.65)";
    ctx.beginPath();
    ctx.moveTo(w * 0.72, h);
    ctx.quadraticCurveTo(w * 0.76, h * 0.52, w, h * 0.42);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  s.closePath();
  return s;
}

function createBeveledPanelGeo(
  width: number,
  height: number,
  depth: number,
  radius: number,
  bevelSize = 0.008,
  bevelThickness = 0.008
): THREE.ExtrudeGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize,
    bevelThickness,
    bevelSegments: 4,
    curveSegments: 10,
  });
  geo.center();
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const bb = geo.boundingBox;
    const spanX = Math.max(bb.max.x - bb.min.x, 1e-4);
    const spanY = Math.max(bb.max.y - bb.min.y, 1e-4);
    const pos = geo.getAttribute("position");
    const uv = geo.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - bb.min.x) / spanX, (pos.getY(i) - bb.min.y) / spanY);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function createVariableSteeringRimGeometry(pts: THREE.Vector3[]): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.36);
  const segsU = 72;
  const segsV = 16;
  const zAxis = new THREE.Vector3(0, 0, 1);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsU; i++) {
    const u = i / segsU;
    const center = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const outward = new THREE.Vector3().crossVectors(tangent, zAxis).normalize();

    // Abultamientos ergonómicos en las posiciones 10 y 2 para los pulgares
    const upperMask = THREE.MathUtils.smoothstep(center.y, 0.01, 0.09);
    const bolster =
      Math.exp(-Math.pow((Math.abs(center.x) - 0.138) / 0.028, 2)) * upperMask;
    const rx = 0.0155 + bolster * 0.0045;
    const ry = 0.0175 + bolster * 0.003;

    for (let j = 0; j <= segsV; j++) {
      const v = j / segsV;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const vx = center.x + outward.x * cosT * rx;
      const vy = center.y + outward.y * cosT * rx;
      const vz = center.z + sinT * ry;

      positions.push(vx, vy, vz);
      uvs.push(u * 12, v * 2);

      if (i < segsU && j < segsV) {
        const a = i * (segsV + 1) + j;
        const b = (i + 1) * (segsV + 1) + j;
        const c = a + 1;
        const d = b + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRenaultNouvelRGeo(scale: number): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.moveTo(0, 0.032 * scale);
  outer.lineTo(-0.021 * scale, 0);
  outer.lineTo(0, -0.032 * scale);
  outer.lineTo(0.021 * scale, 0);
  outer.closePath();

  const hole = new THREE.Path();
  hole.moveTo(0, 0.023 * scale);
  hole.lineTo(0.015 * scale, 0);
  hole.lineTo(0, -0.023 * scale);
  hole.lineTo(-0.015 * scale, 0);
  hole.closePath();
  outer.holes.push(hole);

  return new THREE.ExtrudeGeometry(outer, {
    depth: 0.0032,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.001,
    bevelSegments: 2,
  });
}

function createSculptedHoodGeo(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.52, 1.24, 30, 18);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position");

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / 0.76;
    const tFront = THREE.MathUtils.clamp((0.62 - z) / 1.24, 0, 1);

    // Bombeo transversal + caída aerodinámica frontal + dos nervaduras convergentes Clio 6
    const camber = -0.024 * nx * nx;
    const noseDrop = -0.068 * Math.pow(tFront, 1.35);
    const ridgeOffset = 0.34 + 0.09 * (z / 0.62);
    const ridge = 0.015 * Math.exp(-Math.pow((Math.abs(x) - ridgeOffset) / 0.085, 2));

    pos.setY(i, camber + noseDrop + ridge);
  }

  geo.computeVertexNormals();
  return geo;
}

export function createAutomotiveEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x1f2a38);

  // Cielo superior diurno suave para reflejos naturales en capó, cromo y vidrio
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x7cb3e8, side: THREE.BackSide })
  );
  studio.add(skyDome);

  // Softbox solar frontal-derecho
  const sunBox = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshBasicMaterial({ color: 0xfff5e0 })
  );
  sunBox.position.set(5, 7, -10);
  sunBox.lookAt(0, 0, 0);
  studio.add(sunBox);

  // Franjas de estudio laterales para delinear el cromo del rombo Renault y molduras
  for (const sx of [-9, 9]) {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe })
    );
    strip.position.set(sx, 3.2, 0);
    strip.lookAt(0, 0, 0);
    studio.add(strip);
  }

  // Suelo oscuro
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ color: 0x151921 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.5;
  studio.add(floor);

  const envRT = pmrem.fromScene(studio, 0.035);
  pmrem.dispose();
  return envRT.texture;
}

export function buildClioCockpitGeometry(refs: ClioCockpitRefs): void {
  const { cockpitGroup, steeringWheel, leftWiper, rightWiper, disposableTextures } = refs;

  const leatherBump = createGrainBumpTexture("leather");
  const dashBump = createGrainBumpTexture("dash");
  const alcantaraBump = createGrainBumpTexture("alcantara");
  const iridescentTex = createIridescentTitaniumTexture();
  const leftBtnTex = createSteeringButtonsTexture("left");
  const rightBtnTex = createSteeringButtonsTexture("right");
  const mirrorTex = createMirrorGlassTexture();

  disposableTextures.push(
    leatherBump,
    dashBump,
    alcantaraBump,
    iridescentTex,
    leftBtnTex,
    rightBtnTex,
    mirrorTex
  );

  // Materiales físicos automotrices (responden al PMREM environment map)
  const softTouchMat = new THREE.MeshPhysicalMaterial({
    color: 0x181b23,
    roughness: 0.72,
    metalness: 0.06,
    bumpMap: dashBump,
    bumpScale: 0.0012,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
  });

  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1f28,
    roughness: 0.56,
    metalness: 0.05,
    bumpMap: leatherBump,
    bumpScale: 0.0016,
    sheen: 0.25,
    sheenRoughness: 0.65,
  });

  const alcantaraMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e232d,
    roughness: 0.94,
    metalness: 0.02,
    bumpMap: alcantaraBump,
    bumpScale: 0.0022,
    sheen: 0.45,
    sheenRoughness: 0.85,
  });

  const pianoBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a0c11,
    roughness: 0.10,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.12,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });

  const satinSilverMat = new THREE.MeshStandardMaterial({
    color: 0xa2acb9,
    metalness: 0.82,
    roughness: 0.28,
  });

  const silverHoodMat = new THREE.MeshPhysicalMaterial({
    color: 0xaab4c2,
    metalness: 0.82,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const titaniumTrimMat = new THREE.MeshPhysicalMaterial({
    map: iridescentTex,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    iridescence: 0.85,
    iridescenceIOR: 1.4,
  });

  const alpineBlueMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.45,
    metalness: 0.1,
  });

  const redAmbientMat = new THREE.MeshBasicMaterial({ color: 0xef233c });
  const mirrorGlassMat = new THREE.MeshBasicMaterial({ map: mirrorTex });

  // Luz sutil interior para esculpir los biseles del volante y salpicadero
  const cabinFillLight = new THREE.PointLight(0xdbeafe, 0.75, 2.2);
  cabinFillLight.position.set(0.18, 1.38, -0.15);
  cockpitGroup.add(cabinFillLight);

  // 1. Capó esculpido gris plata metalizado con nervaduras orgánicas
  const hood = new THREE.Mesh(createSculptedHoodGeo(), silverHoodMat);
  hood.position.set(0.28, 0.945, -1.48);
  hood.rotation.x = 0.04;
  cockpitGroup.add(hood);

  // 2. Salpicadero curvo biselado + Alcantara + faldón inferior sellado (altura superior y=0.970, bajo las pantallas OpenR)
  const dashUpper = new THREE.Mesh(
    createBeveledPanelGeo(1.66, 0.044, 0.38, 0.022, 0.014, 0.014),
    softTouchMat
  );
  dashUpper.position.set(0.28, 0.934, -0.68);

  const dashAlcantara = new THREE.Mesh(
    createBeveledPanelGeo(1.64, 0.095, 0.32, 0.025, 0.014, 0.016),
    alcantaraMat
  );
  dashAlcantara.position.set(0.28, 0.842, -0.64);

  const dashLower = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.46, 0.36), softTouchMat);
  dashLower.position.set(0.28, 0.56, -0.58);

  const steeringColumn = new THREE.Mesh(
    createBeveledPanelGeo(0.135, 0.105, 0.20, 0.025, 0.012, 0.012),
    softTouchMat
  );
  steeringColumn.position.set(0, 0.91, -0.58);
  steeringColumn.rotation.x = -0.26;

  cockpitGroup.add(dashUpper, dashAlcantara, dashLower, steeringColumn);

  // 3. Doble pantalla panorámica OpenR sin solapamientos (bisagra exacta en x=0.185, z=-0.635)
  const openRLeftFrame = new THREE.Mesh(
    createBeveledPanelGeo(0.352, 0.140, 0.016, 0.014, 0.005, 0.005),
    pianoBlackMat
  );
  openRLeftFrame.position.set(0.0, 1.052, -0.635);
  const openRLeftScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.338, 0.128),
    new THREE.MeshBasicMaterial({ map: refs.clusterTexture })
  );
  openRLeftScreen.position.set(0, 0, 0.0142);
  openRLeftFrame.add(openRLeftScreen);

  const openRRightPivot = new THREE.Group();
  openRRightPivot.position.set(0.185, 1.054, -0.635);
  openRRightPivot.rotation.y = -0.16;

  const openRRightFrame = new THREE.Mesh(
    createBeveledPanelGeo(0.352, 0.146, 0.016, 0.014, 0.005, 0.005),
    pianoBlackMat
  );
  openRRightFrame.position.set(0.181, 0, 0);
  const openRRightScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.338, 0.134),
    new THREE.MeshBasicMaterial({ map: refs.gpsTexture })
  );
  openRRightScreen.position.set(0, 0, 0.0142);
  openRRightFrame.add(openRRightScreen);
  openRRightPivot.add(openRRightFrame);

  // Pedestal trasero discreto que une el bloque OpenR con el salpicadero
  const openRMount = new THREE.Mesh(
    createBeveledPanelGeo(0.46, 0.032, 0.04, 0.01, 0.004, 0.004),
    softTouchMat
  );
  openRMount.position.set(0.18, 0.976, -0.658);
  cockpitGroup.add(openRLeftFrame, openRRightPivot, openRMount);

  // 4. Molduras tornasoladas Esprit Alpine + luz ambiental roja Multi-Sense (holgura limpia respecto a pantallas OpenR)
  const leftVentTrim = new THREE.Mesh(
    createBeveledPanelGeo(0.155, 0.044, 0.024, 0.012, 0.005, 0.005),
    titaniumTrimMat
  );
  leftVentTrim.position.set(-0.315, 0.962, -0.60);
  leftVentTrim.rotation.y = 0.16;

  const leftVentGrill = new THREE.Mesh(
    createBeveledPanelGeo(0.128, 0.024, 0.008, 0.006, 0.002, 0.002),
    pianoBlackMat
  );
  leftVentGrill.position.set(0, 0, 0.0155);
  leftVentTrim.add(leftVentGrill);

  const passengerTitaniumBar = new THREE.Mesh(
    createBeveledPanelGeo(0.36, 0.034, 0.022, 0.01, 0.005, 0.005),
    titaniumTrimMat
  );
  passengerTitaniumBar.position.set(0.745, 0.986, -0.555);
  passengerTitaniumBar.rotation.y = -0.10;

  const passengerRedLed = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0042, 0.34, 4, 8),
    redAmbientMat
  );
  passengerRedLed.rotation.z = Math.PI / 2;
  passengerRedLed.rotation.y = -0.10;
  passengerRedLed.position.set(0.745, 0.958, -0.545);

  const passengerGlow = new THREE.PointLight(0xef233c, 0.65, 0.95);
  passengerGlow.position.set(0.70, 0.94, -0.46);

  const centerVents = new THREE.Mesh(
    createBeveledPanelGeo(0.30, 0.036, 0.020, 0.01, 0.004, 0.004),
    pianoBlackMat
  );
  centerVents.position.set(0.36, 0.930, -0.560);
  centerVents.rotation.y = -0.16;

  const climateBar = new THREE.Mesh(
    createBeveledPanelGeo(0.28, 0.016, 0.018, 0.005, 0.003, 0.003),
    satinSilverMat
  );
  climateBar.position.set(0.36, 0.888, -0.548);
  climateBar.rotation.y = -0.16;

  // Consola central biselada entre asientos
  const centerConsole = new THREE.Mesh(
    createBeveledPanelGeo(0.24, 0.05, 0.54, 0.03, 0.012, 0.012),
    pianoBlackMat
  );
  centerConsole.position.set(0.34, 0.72, -0.25);
  const consoleTrim = new THREE.Mesh(
    createBeveledPanelGeo(0.27, 0.022, 0.50, 0.025, 0.006, 0.006),
    satinSilverMat
  );
  consoleTrim.position.set(0.34, 0.695, -0.25);

  cockpitGroup.add(
    leftVentTrim,
    passengerTitaniumBar,
    passengerRedLed,
    passengerGlow,
    centerVents,
    climateBar,
    centerConsole,
    consoleTrim
  );

  // 5. Panel de puerta izquierda esculpido + costura azul + lama vertical roja ambiental
  const doorPanel = new THREE.Mesh(
    createBeveledPanelGeo(0.055, 0.34, 0.82, 0.025, 0.014, 0.014),
    alcantaraMat
  );
  doorPanel.position.set(-0.46, 0.86, -0.26);

  const doorStitchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.422, 0.92, 0.08),
    new THREE.Vector3(-0.422, 0.925, -0.26),
    new THREE.Vector3(-0.422, 0.935, -0.56),
  ]);
  const doorStitch = new THREE.Mesh(
    new THREE.TubeGeometry(doorStitchCurve, 20, 0.0032, 6, false),
    alpineBlueMat
  );

  const doorRedBezel = new THREE.Mesh(
    createBeveledPanelGeo(0.024, 0.125, 0.044, 0.01, 0.004, 0.004),
    pianoBlackMat
  );
  doorRedBezel.position.set(-0.426, 0.88, -0.34);

  const doorRedFin = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.088, 4, 8), redAmbientMat);
  doorRedFin.position.set(-0.415, 0.88, -0.34);

  const doorGlow = new THREE.PointLight(0xef233c, 0.55, 0.75);
  doorGlow.position.set(-0.34, 0.88, -0.32);

  cockpitGroup.add(doorPanel, doorStitch, doorRedBezel, doorRedFin, doorGlow);

  // 6. Volante anatómico Clio 6 Esprit Alpine con logo Renault 3D cromado
  steeringWheel.position.set(0, 0.925, -0.43);
  steeringWheel.rotation.x = -0.30;

  const rimPts = [
    new THREE.Vector3(0.075, 0.144, 0),
    new THREE.Vector3(-0.075, 0.144, 0),
    new THREE.Vector3(-0.156, 0.078, 0),
    new THREE.Vector3(-0.162, 0.0, 0),
    new THREE.Vector3(-0.148, -0.088, 0),
    new THREE.Vector3(-0.075, -0.142, 0),
    new THREE.Vector3(0.075, -0.142, 0),
    new THREE.Vector3(0.148, -0.088, 0),
    new THREE.Vector3(0.162, 0.0, 0),
    new THREE.Vector3(0.156, 0.078, 0),
  ];
  const rimMesh = new THREE.Mesh(createVariableSteeringRimGeometry(rimPts), leatherMat);

  const stitchPts = rimPts.map((pt) => pt.clone().multiplyScalar(0.915));
  const stitchCurve = new THREE.CatmullRomCurve3(stitchPts, true, "catmullrom", 0.36);
  const stitchMesh = new THREE.Mesh(
    new THREE.TubeGeometry(stitchCurve, 52, 0.0028, 6, true),
    alpineBlueMat
  );

  // Airbag hexagonal biselado suave
  const hexShape = new THREE.Shape();
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + Math.PI / 6;
    const rx = Math.cos(a) * 0.058;
    const ry = Math.sin(a) * 0.056;
    if (k === 0) hexShape.moveTo(rx, ry);
    else hexShape.lineTo(rx, ry);
  }
  hexShape.closePath();
  const airbagGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.009,
    bevelSegments: 5,
  });
  airbagGeo.center();
  const airbagHub = new THREE.Mesh(airbagGeo, softTouchMat);

  // Emblema Renault Nouvel'R en 3D cromado real
  const outerDiamond = new THREE.Mesh(createRenaultNouvelRGeo(1.0), chromeMat);
  outerDiamond.position.set(0, 0.003, 0.0218);
  const innerDiamond = new THREE.Mesh(createRenaultNouvelRGeo(0.58), satinSilverMat);
  innerDiamond.position.set(0, 0.003, 0.0222);

  // Brazos multifunción biselados negro piano
  const podGeo = createBeveledPanelGeo(0.095, 0.044, 0.016, 0.011, 0.004, 0.004);
  const leftPod = new THREE.Mesh(podGeo, pianoBlackMat);
  leftPod.position.set(-0.098, 0.008, 0.002);
  const leftPodFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.084, 0.034),
    new THREE.MeshBasicMaterial({ map: leftBtnTex })
  );
  leftPodFace.position.set(0, 0, 0.0125);
  leftPod.add(leftPodFace);

  const rightPod = new THREE.Mesh(podGeo, pianoBlackMat);
  rightPod.position.set(0.098, 0.008, 0.002);
  const rightPodFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.084, 0.034),
    new THREE.MeshBasicMaterial({ map: rightBtnTex })
  );
  rightPodFace.position.set(0, 0, 0.0125);
  rightPod.add(rightPodFace);

  const bottomSpoke = new THREE.Mesh(
    createBeveledPanelGeo(0.044, 0.11, 0.016, 0.012, 0.004, 0.004),
    pianoBlackMat
  );
  bottomSpoke.position.set(0, -0.088, 0.001);
  const bottomChrome = new THREE.Mesh(
    createBeveledPanelGeo(0.026, 0.042, 0.018, 0.007, 0.003, 0.003),
    chromeMat
  );
  bottomChrome.position.set(0, -0.11, 0.003);

  // Botón satélite Multi-Sense + levas de cambio metálicas
  const multiSenseBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.016, 0.014, 18),
    pianoBlackMat
  );
  multiSenseBtn.rotation.x = Math.PI / 2;
  multiSenseBtn.position.set(0.072, -0.044, 0.012);

  const paddleGeo = createBeveledPanelGeo(0.028, 0.082, 0.008, 0.008, 0.002, 0.002);
  const leftPaddle = new THREE.Mesh(paddleGeo, satinSilverMat);
  leftPaddle.position.set(-0.115, 0.022, -0.022);
  const rightPaddle = new THREE.Mesh(paddleGeo, satinSilverMat);
  rightPaddle.position.set(0.115, 0.022, -0.022);

  // Palancas detrás del volante (fijas a la columna, no giran con el aro)
  for (const sx of [-0.145, 0.145]) {
    const stalk = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.075, 4, 8), softTouchMat);
    stalk.rotation.z = sx < 0 ? 1.38 : -1.38;
    stalk.position.set(sx, 0.92, -0.50);
    cockpitGroup.add(stalk);
  }

  steeringWheel.add(
    rimMesh,
    stitchMesh,
    airbagHub,
    outerDiamond,
    innerDiamond,
    leftPod,
    rightPod,
    bottomSpoke,
    bottomChrome,
    multiSenseBtn,
    leftPaddle,
    rightPaddle
  );
  cockpitGroup.add(steeringWheel);

  // 7. Limpiaparabrisas
  leftWiper.position.set(-0.24, 0.94, -0.84);
  const leftBlade = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.45, 4, 8), softTouchMat);
  leftBlade.rotation.z = Math.PI / 2;
  leftBlade.position.set(0.23, 0, 0);
  leftWiper.add(leftBlade);

  rightWiper.position.set(0.32, 0.94, -0.84);
  const rightBlade = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.45, 4, 8), softTouchMat);
  rightBlade.rotation.z = Math.PI / 2;
  rightBlade.position.set(0.23, 0, 0);
  rightWiper.add(rightBlade);
  cockpitGroup.add(leftWiper, rightWiper);

  // 8. Pilares A curvos orgánicos, techo biselado, parasol sutil y retrovisor sin marco
  const leftPillarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.52, 0.93, -0.84),
    new THREE.Vector3(-0.46, 1.32, -0.63),
    new THREE.Vector3(-0.37, 1.70, -0.44),
  ]);
  const rightPillarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.04, 0.93, -0.84),
    new THREE.Vector3(0.98, 1.32, -0.63),
    new THREE.Vector3(0.89, 1.70, -0.44),
  ]);
  const leftPillar = new THREE.Mesh(
    new THREE.TubeGeometry(leftPillarCurve, 16, 0.032, 10, false),
    softTouchMat
  );
  const rightPillar = new THREE.Mesh(
    new THREE.TubeGeometry(rightPillarCurve, 16, 0.032, 10, false),
    softTouchMat
  );

  const topBeam = new THREE.Mesh(
    createBeveledPanelGeo(1.48, 0.06, 0.08, 0.02, 0.012, 0.012),
    softTouchMat
  );
  topBeam.position.set(0.26, 1.72, -0.45);

  const mirrorStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0085, 0.011, 0.12, 8),
    pianoBlackMat
  );
  mirrorStem.position.set(0.26, 1.655, -0.49);

  const innerMirror = new THREE.Mesh(
    createBeveledPanelGeo(0.195, 0.052, 0.018, 0.016, 0.004, 0.004),
    pianoBlackMat
  );
  innerMirror.position.set(0.26, 1.575, -0.49);
  innerMirror.rotation.y = -0.14;
  innerMirror.rotation.x = 0.06;

  const innerMirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.178, 0.040), mirrorGlassMat);
  innerMirrorFace.position.set(0, 0, 0.0148);
  innerMirror.add(innerMirrorFace);

  cockpitGroup.add(leftPillar, rightPillar, topBeam, mirrorStem, innerMirror);

  // 9. Retrovisores exteriores aerodinámicos negro brillo (carcasa hemisférica trasera sin solape con el cristal)
  const createRoundedMirrorGlassGeo = (w: number, h: number, r: number): THREE.ShapeGeometry => {
    const geo = new THREE.ShapeGeometry(createRoundedRectShape(w, h, r), 10);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      const bb = geo.boundingBox;
      const spanX = Math.max(bb.max.x - bb.min.x, 1e-4);
      const spanY = Math.max(bb.max.y - bb.min.y, 1e-4);
      const pos = geo.getAttribute("position");
      const uv = geo.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) - bb.min.x) / spanX, (pos.getY(i) - bb.min.y) / spanY);
      }
      uv.needsUpdate = true;
    }
    return geo;
  };

  const sideMirrorGlassGeo = createRoundedMirrorGlassGeo(0.152, 0.078, 0.02);

  const buildSideMirror = (x: number, rotY: number, stalkDir: number): void => {
    const mirrorGrp = new THREE.Group();
    mirrorGrp.position.set(x, 1.045, -0.54);
    mirrorGrp.rotation.y = rotY;

    // Carcasa delantera estrictamente en z <= 0 (phi en [PI, 2*PI] => sin(phi) <= 0)
    const shellGeo = new THREE.SphereGeometry(0.082, 22, 14, Math.PI, Math.PI);
    shellGeo.scale(1.14, 0.63, 0.72);
    const shell = new THREE.Mesh(shellGeo, pianoBlackMat);
    shell.position.set(0, 0, 0);

    // Marco posterior sellado (z en [-0.004, +0.012])
    const glassRim = new THREE.Mesh(
      createBeveledPanelGeo(0.164, 0.088, 0.010, 0.022, 0.003, 0.003),
      pianoBlackMat
    );
    glassRim.position.set(0, 0, 0.004);

    // Cristal reflectante redondeado estrictamente delante del marco (z = +0.0145)
    const glass = new THREE.Mesh(sideMirrorGlassGeo, mirrorGlassMat);
    glass.position.set(0, 0, 0.0145);

    // Soporte aerodinámico anclado desde la parte inferior-trasera hacia el triángulo de puerta
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.145, 10), pianoBlackMat);
    stalk.rotation.z = stalkDir * 1.08;
    stalk.position.set(stalkDir * 0.088, -0.056, -0.024);

    mirrorGrp.add(shell, glassRim, glass, stalk);
    cockpitGroup.add(mirrorGrp);
  };

  buildSideMirror(-0.61, 0.44, 1);
  buildSideMirror(1.12, -0.54, -1);
}
