import * as THREE from "three";
import type { DgtSignCode, TrafficLightMode } from "../game/types";

export interface AnimatedTrafficLight {
  readonly group: THREE.Group;
  update: (elapsedSec: number) => void;
}

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    draw(ctx, width, height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createRoundedTriangleShape(
  sideLength: number,
  cornerRadius: number,
  pointDown: boolean
): THREE.Shape {
  const rCirc = sideLength / Math.sqrt(3);
  const sign = pointDown ? 1 : -1;
  const rawPts = [
    new THREE.Vector2(-sideLength * 0.5, sign * (rCirc * 0.5)),
    new THREE.Vector2(sideLength * 0.5, sign * (rCirc * 0.5)),
    new THREE.Vector2(0, -sign * rCirc),
  ];
  const pts = pointDown ? [rawPts[0], rawPts[2], rawPts[1]] : rawPts;
  const shape = new THREE.Shape();

  for (let i = 0; i < 3; i++) {
    const prev = pts[(i + 2) % 3];
    const curr = pts[i];
    const next = pts[(i + 1) % 3];
    const toPrev = prev.clone().sub(curr).normalize();
    const toNext = next.clone().sub(curr).normalize();
    const pStart = curr.clone().addScaledVector(toPrev, cornerRadius);
    const pEnd = curr.clone().addScaledVector(toNext, cornerRadius);
    if (i === 0) shape.moveTo(pStart.x, pStart.y);
    else shape.lineTo(pStart.x, pStart.y);
    shape.quadraticCurveTo(curr.x, curr.y, pEnd.x, pEnd.y);
  }
  shape.closePath();
  return shape;
}

export function createOverheadGantry(
  title: string,
  subtitle: string,
  theme: "blue" | "green" | "white",
  roadWidth: number
): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x7a8592,
    metalness: 0.55,
    roughness: 0.42,
  });

  const halfSpan = roadWidth * 0.5 + 0.85;
  const height = 6.0;

  const postGeo = new THREE.CylinderGeometry(0.14, 0.17, height, 10);
  const leftPost = new THREE.Mesh(postGeo, steelMat);
  leftPost.position.set(-halfSpan, height * 0.5, 0);
  const rightPost = new THREE.Mesh(postGeo, steelMat);
  rightPost.position.set(halfSpan, height * 0.5, 0);
  group.add(leftPost, rightPost);

  const beamWidth = halfSpan * 2 + 0.4;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(beamWidth, 0.24, 0.24), steelMat);
  beam.position.set(0, height - 0.15, 0);
  group.add(beam);

  const boardW = Math.min(6.4, roadWidth * 0.72);
  const boardH = 1.65;

  const palette =
    theme === "blue"
      ? { bg: "#0a4c9c", border: "#f8fafc", text: "#ffffff", sub: "#dbeafe" }
      : theme === "green"
        ? { bg: "#0d6e43", border: "#f8fafc", text: "#ffffff", sub: "#d1fae5" }
        : { bg: "#f8fafc", border: "#1e293b", text: "#0f172a", sub: "#475569" };

  const tex = createCanvasTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = palette.text;
    ctx.font = "800 50px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, w * 0.5, h * 0.30, w - 84);

    ctx.fillStyle = palette.sub;
    ctx.font = "600 30px system-ui, sans-serif";
    ctx.fillText(subtitle, w * 0.5, h * 0.58, w - 210);

    // Flechas viales en los extremos inferiores sin pisar el subtítulo
    ctx.fillStyle = palette.text;
    for (const fx of [w * 0.10, w * 0.90]) {
      ctx.beginPath();
      ctx.moveTo(fx, h - 22);
      ctx.lineTo(fx - 16, h - 50);
      ctx.lineTo(fx - 6, h - 50);
      ctx.lineTo(fx - 6, h - 76);
      ctx.lineTo(fx + 6, h - 76);
      ctx.lineTo(fx + 6, h - 50);
      ctx.lineTo(fx + 16, h - 50);
      ctx.closePath();
      ctx.fill();
    }
  });

  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.08), steelMat);
  boardBack.position.set(0, height - 0.88, 0.14);

  const boardFront = new THREE.Mesh(
    new THREE.PlaneGeometry(boardW, boardH),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  boardFront.position.set(0, height - 0.88, 0.185);
  group.add(boardBack, boardFront);

  return group;
}

function createSignPlate(code: DgtSignCode, steelMat: THREE.Material): THREE.Group {
  const plateGroup = new THREE.Group();

  if (code === "R-1") {
    const redMat = new THREE.MeshLambertMaterial({ color: 0xd62828 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf6f6f2 });
    const outerShape = createRoundedTriangleShape(0.96, 0.06, true);
    const outerMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(outerShape, { depth: 0.024, bevelEnabled: false }),
      redMat
    );
    outerMesh.position.set(0, 0, -0.012);

    const innerShape = createRoundedTriangleShape(0.62, 0.035, true);
    const innerMesh = new THREE.Mesh(new THREE.ShapeGeometry(innerShape), whiteMat);
    innerMesh.position.set(0, 0, 0.015);

    const backMesh = new THREE.Mesh(new THREE.ShapeGeometry(outerShape), steelMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.set(0, 0, -0.015);

    plateGroup.add(outerMesh, innerMesh, backMesh);
    return plateGroup;
  }

  if (code === "R-2") {
    const tex = createCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d62828";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 14;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = w * 0.5 + Math.cos(a) * (w * 0.44);
        const py = h * 0.5 + Math.sin(a) * (h * 0.44);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 72px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("STOP", w * 0.5, h * 0.52);
    });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.026, 8), steelMat);
    plate.rotation.x = Math.PI / 2;
    plate.rotation.y = Math.PI / 8;

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 8),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.rotation.z = Math.PI / 8;
    face.position.set(0, 0, 0.016);
    plateGroup.add(plate, face);
    return plateGroup;
  }

  if (
    code.startsWith("R-301-") ||
    code === "R-402" ||
    code === "R-303" ||
    code === "R-308"
  ) {
    const isSpeed = code.startsWith("R-301-");
    const speedVal = isSpeed ? code.replace("R-301-", "") : "";

    const tex = createCanvasTexture(256, 256, (ctx, w, h) => {
      if (isSpeed) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#d62828";
        ctx.lineWidth = 34;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, w * 0.42, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#0f172a";
        ctx.font =
          speedVal.length >= 3
            ? "900 84px system-ui, sans-serif"
            : "900 108px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(speedVal, w * 0.5, h * 0.52);
      } else if (code === "R-402") {
        // R-402 Intersección de sentido giratorio obligatorio
        ctx.fillStyle = "#0b57d0";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, w * 0.45, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = 18;
        for (let k = 0; k < 3; k++) {
          const base = (k * Math.PI * 2) / 3 - Math.PI * 0.5;
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, 62, base, base + 1.25);
          ctx.stroke();
        }
      } else if (code === "R-303") {
        // R-303 Giro a la izquierda prohibido
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#d62828";
        ctx.lineWidth = 32;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, w * 0.42, 0, Math.PI * 2);
        ctx.stroke();

        // Flecha negra vertical girando 90° a la izquierda
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 20;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(w * 0.62, h * 0.72);
        ctx.lineTo(w * 0.62, h * 0.44);
        ctx.quadraticCurveTo(w * 0.62, h * 0.34, w * 0.50, h * 0.34);
        ctx.lineTo(w * 0.30, h * 0.34);
        ctx.stroke();

        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(w * 0.21, h * 0.34);
        ctx.lineTo(w * 0.36, h * 0.23);
        ctx.lineTo(w * 0.36, h * 0.45);
        ctx.closePath();
        ctx.fill();

        // Barra diagonal roja de prohibición
        ctx.strokeStyle = "#d62828";
        ctx.lineWidth = 24;
        ctx.lineCap = "butt";
        ctx.beginPath();
        ctx.moveTo(w * 0.22, h * 0.22);
        ctx.lineTo(w * 0.78, h * 0.78);
        ctx.stroke();
      } else {
        // R-308 Estacionamiento prohibido (fondo azul, borde rojo y UNA barra diagonal roja)
        ctx.fillStyle = "#0b57d0";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#d62828";
        ctx.lineWidth = 34;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, w * 0.42, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#d62828";
        ctx.lineWidth = 28;
        ctx.beginPath();
        ctx.moveTo(w * 0.21, h * 0.21);
        ctx.lineTo(w * 0.79, h * 0.79);
        ctx.stroke();
      }
    });

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 24), steelMat);
    disc.rotation.x = Math.PI / 2;

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.415, 24),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.set(0, 0, 0.015);
    plateGroup.add(disc, face);
    return plateGroup;
  }

  if (
    code === "S-1" ||
    code === "S-3" ||
    code === "S-5" ||
    code === "S-18" ||
    code === "S-28" ||
    code === "S-500"
  ) {
    const dims =
      code === "S-28"
        ? { w: 0.84, h: 1.06, cw: 256, ch: 320 }
        : code === "S-500"
          ? { w: 1.18, h: 0.56, cw: 384, ch: 184 }
          : { w: 0.84, h: 0.84, cw: 256, ch: 256 };

    const tex = createCanvasTexture(dims.cw, dims.ch, (ctx, w, h) => {
      if (code === "S-500") {
        // S-500 Entrada a poblado
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 14;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.fillStyle = "#0f172a";
        ctx.font = "900 54px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("SABADELL", w * 0.5, h * 0.52);
        return;
      }

      ctx.fillStyle = "#0b57d0";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 12;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#ffffff";

      if (code === "S-1") {
        // S-1 Autopista: dos calzadas blancas convergiendo + puente superior
        ctx.beginPath();
        ctx.moveTo(w * 0.18, h * 0.84);
        ctx.lineTo(w * 0.40, h * 0.24);
        ctx.lineTo(w * 0.47, h * 0.24);
        ctx.lineTo(w * 0.42, h * 0.84);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(w * 0.82, h * 0.84);
        ctx.lineTo(w * 0.60, h * 0.24);
        ctx.lineTo(w * 0.53, h * 0.24);
        ctx.lineTo(w * 0.58, h * 0.84);
        ctx.closePath();
        ctx.fill();

        // Puente transversal superior
        ctx.fillStyle = "#0b57d0";
        ctx.fillRect(w * 0.16, h * 0.43, w * 0.68, h * 0.11);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(w * 0.16, h * 0.45, w * 0.68, h * 0.075);
      } else if (code === "S-3") {
        // S-3 Vía para automóviles: vista frontal blanca de turismo
        // Techo / cabina
        ctx.beginPath();
        ctx.moveTo(w * 0.30, h * 0.48);
        ctx.lineTo(w * 0.36, h * 0.30);
        ctx.lineTo(w * 0.64, h * 0.30);
        ctx.lineTo(w * 0.70, h * 0.48);
        ctx.closePath();
        ctx.fill();

        // Parabrisas recortado en azul
        ctx.fillStyle = "#0b57d0";
        ctx.beginPath();
        ctx.moveTo(w * 0.35, h * 0.46);
        ctx.lineTo(w * 0.39, h * 0.34);
        ctx.lineTo(w * 0.61, h * 0.34);
        ctx.lineTo(w * 0.65, h * 0.46);
        ctx.closePath();
        ctx.fill();

        // Carrocería principal
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(w * 0.22, h * 0.47, w * 0.56, h * 0.21);

        // Ruedas inferiores
        ctx.fillRect(w * 0.24, h * 0.67, w * 0.11, h * 0.11);
        ctx.fillRect(w * 0.65, h * 0.67, w * 0.11, h * 0.11);

        // Faros y parrilla en azul
        ctx.fillStyle = "#0b57d0";
        ctx.beginPath();
        ctx.arc(w * 0.31, h * 0.57, 13, 0, Math.PI * 2);
        ctx.arc(w * 0.69, h * 0.57, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(w * 0.40, h * 0.55, w * 0.20, h * 0.05);
      } else if (code === "S-5") {
        // S-5 Túnel
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.58, 72, Math.PI, 0);
        ctx.lineTo(w * 0.5 + 72, h * 0.82);
        ctx.lineTo(w * 0.5 - 72, h * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#0b57d0";
        ctx.fillRect(w * 0.5 - 42, h * 0.55, 84, 72);
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 34px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("TÚNEL", w * 0.5, 50);
      } else if (code === "S-18") {
        // S-18 Carril BUS-TAXI
        ctx.font = "900 54px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("BUS", w * 0.5, h * 0.36);
        ctx.font = "800 44px system-ui, sans-serif";
        ctx.fillStyle = "#facc15";
        ctx.fillText("TAXI", w * 0.5, h * 0.66);
      } else {
        // S-28 Calle residencial (SIN cifra "20" para no delatar la respuesta del test)
        // Casa a la derecha
        ctx.beginPath();
        ctx.moveTo(w * 0.56, h * 0.34);
        ctx.lineTo(w * 0.72, h * 0.20);
        ctx.lineTo(w * 0.86, h * 0.34);
        ctx.lineTo(w * 0.83, h * 0.34);
        ctx.lineTo(w * 0.83, h * 0.55);
        ctx.lineTo(w * 0.59, h * 0.55);
        ctx.lineTo(w * 0.59, h * 0.34);
        ctx.closePath();
        ctx.fill();

        // Adulto y niño jugando a la pelota a la izquierda
        ctx.beginPath();
        ctx.arc(w * 0.25, h * 0.27, 13, 0, Math.PI * 2);
        ctx.arc(w * 0.43, h * 0.40, 10, 0, Math.PI * 2);
        ctx.arc(w * 0.33, h * 0.51, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        // Adulto
        ctx.moveTo(w * 0.25, h * 0.32);
        ctx.lineTo(w * 0.25, h * 0.47);
        ctx.lineTo(w * 0.19, h * 0.60);
        ctx.moveTo(w * 0.25, h * 0.47);
        ctx.lineTo(w * 0.31, h * 0.60);
        // Niño
        ctx.moveTo(w * 0.43, h * 0.44);
        ctx.lineTo(w * 0.43, h * 0.55);
        ctx.lineTo(w * 0.38, h * 0.64);
        ctx.moveTo(w * 0.43, h * 0.55);
        ctx.lineTo(w * 0.48, h * 0.64);
        ctx.stroke();

        // Turismo en la parte inferior
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(w * 0.34, h * 0.72, w * 0.36, h * 0.08);
        ctx.fillRect(w * 0.26, h * 0.78, w * 0.52, h * 0.09);
        ctx.fillRect(w * 0.29, h * 0.86, w * 0.09, h * 0.05);
        ctx.fillRect(w * 0.66, h * 0.86, w * 0.09, h * 0.05);
      }
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(dims.w, dims.h, 0.025), steelMat);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(dims.w - 0.02, dims.h - 0.02),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.set(0, 0, 0.015);
    plateGroup.add(box, face);
    return plateGroup;
  }

  // Señales de peligro triangulares: P-13a, P-16a, P-18 (amarilla de obras), P-20, P-22
  const tex = createCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = code === "P-18" ? "#facc15" : "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (code === "P-20") {
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.40, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.46);
      ctx.lineTo(w * 0.48, h * 0.64);
      ctx.lineTo(w * 0.40, h * 0.78);
      ctx.moveTo(w * 0.48, h * 0.64);
      ctx.lineTo(w * 0.59, h * 0.78);
      ctx.stroke();
    } else if (code === "P-22") {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w * 0.36, h * 0.66, 21, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.64, h * 0.66, 21, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.66);
      ctx.lineTo(w * 0.50, h * 0.48);
      ctx.lineTo(w * 0.64, h * 0.66);
      ctx.stroke();
    } else if (code === "P-13a") {
      // P-13a Curva peligrosa hacia la derecha
      ctx.lineWidth = 18;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.40, h * 0.76);
      ctx.lineTo(w * 0.40, h * 0.58);
      ctx.quadraticCurveTo(w * 0.40, h * 0.44, w * 0.56, h * 0.44);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.65, h * 0.44);
      ctx.lineTo(w * 0.52, h * 0.35);
      ctx.lineTo(w * 0.52, h * 0.53);
      ctx.closePath();
      ctx.fill();
    } else if (code === "P-16a") {
      // P-16a Bajada con fuerte pendiente (8%)
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.77);
      ctx.lineTo(w * 0.24, h * 0.56);
      ctx.lineTo(w * 0.76, h * 0.77);
      ctx.closePath();
      ctx.fill();

      ctx.font = "900 38px system-ui, sans-serif";
      ctx.fillText("8%", w * 0.53, h * 0.52);
    } else {
      // P-18 Obras: operario con pala y montículo
      ctx.beginPath();
      ctx.arc(w * 0.43, h * 0.41, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.43, h * 0.47);
      ctx.lineTo(w * 0.40, h * 0.63);
      ctx.lineTo(w * 0.33, h * 0.76);
      ctx.moveTo(w * 0.40, h * 0.63);
      ctx.lineTo(w * 0.48, h * 0.76);
      ctx.moveTo(w * 0.42, h * 0.52);
      ctx.lineTo(w * 0.62, h * 0.72);
      ctx.stroke();
      // Montículo de tierra
      ctx.beginPath();
      ctx.moveTo(w * 0.52, h * 0.77);
      ctx.quadraticCurveTo(w * 0.64, h * 0.62, w * 0.75, h * 0.77);
      ctx.closePath();
      ctx.fill();
    }
  });

  const triOuter = createRoundedTriangleShape(0.96, 0.06, false);
  const redMat = new THREE.MeshLambertMaterial({ color: 0xd62828 });
  const triMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(triOuter, { depth: 0.024, bevelEnabled: false }),
    redMat
  );
  triMesh.position.set(0, 0, -0.012);

  const triInner = createRoundedTriangleShape(0.62, 0.035, false);
  const innerFace = new THREE.Mesh(
    new THREE.ShapeGeometry(triInner),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  const uv = innerFace.geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const px = uv.getX(i);
    const py = uv.getY(i);
    uv.setXY(i, px / 0.72 + 0.5, py / 0.72 + 0.42);
  }
  innerFace.position.set(0, 0, 0.015);
  plateGroup.add(triMesh, innerFace);

  return plateGroup;
}

export function createDgtSign(code: DgtSignCode, stackedCode?: DgtSignCode): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xa2aab3,
    metalness: 0.45,
    roughness: 0.45,
  });

  if (stackedCode) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 3.2, 10), steelMat);
    mast.position.y = 1.6;
    const upperPlate = createSignPlate(code, steelMat);
    upperPlate.position.y = 2.86;
    const lowerPlate = createSignPlate(stackedCode, steelMat);
    lowerPlate.scale.setScalar(0.84);
    lowerPlate.position.y = 1.94;
    group.add(mast, upperPlate, lowerPlate);
    return group;
  }

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 2.55, 10), steelMat);
  mast.position.y = 1.275;
  const plate = createSignPlate(code, steelMat);
  plate.position.y = 2.42;
  group.add(mast, plate);
  return group;
}

export function createTrafficLight(mode: TrafficLightMode): AnimatedTrafficLight {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x20252d,
    metalness: 0.38,
    roughness: 0.58,
  });

  const redMat = new THREE.MeshBasicMaterial({
    color: mode === "red-green-arrow" ? 0xff2b2b : 0x3b1214,
  });
  const amberMat = new THREE.MeshBasicMaterial({
    color: mode === "flashing-amber" || mode === "steady-amber" ? 0xffb319 : 0x3e2d0d,
  });
  const greenMat = new THREE.MeshBasicMaterial({
    color: mode === "green" ? 0x22e86c : 0x0f331c,
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.105, 4.75, 10), darkMetal);
  pole.position.y = 2.375;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.25, 10), darkMetal);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-1.12, 4.65, 0);
  group.add(arm);

  const arrowTex = createCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#08120c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#22e86c";
    ctx.beginPath();
    ctx.moveTo(w * 0.84, h * 0.5);
    ctx.lineTo(w * 0.48, h * 0.22);
    ctx.lineTo(w * 0.48, h * 0.38);
    ctx.lineTo(w * 0.18, h * 0.38);
    ctx.lineTo(w * 0.18, h * 0.62);
    ctx.lineTo(w * 0.48, h * 0.62);
    ctx.lineTo(w * 0.48, h * 0.78);
    ctx.closePath();
    ctx.fill();
  });

  const buildHead = (scale: number): THREE.Group => {
    const head = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.06, 0.32), darkMetal);
    head.add(box);

    const lensGeo = new THREE.CircleGeometry(0.115, 16);
    const visorGeo = new THREE.CylinderGeometry(
      0.125,
      0.125,
      0.14,
      14,
      1,
      true,
      -Math.PI * 0.2,
      Math.PI * 1.4
    );
    visorGeo.rotateX(Math.PI / 2);

    const specs: Array<{ y: number; mat: THREE.Material }> = [
      { y: 0.32, mat: redMat },
      { y: 0.0, mat: amberMat },
      { y: -0.32, mat: greenMat },
    ];
    for (const item of specs) {
      const lens = new THREE.Mesh(lensGeo, item.mat);
      lens.position.set(0, item.y, 0.165);
      const visor = new THREE.Mesh(visorGeo, darkMetal);
      visor.position.set(0, item.y + 0.015, 0.21);
      head.add(lens, visor);
    }

    if (mode === "red-green-arrow") {
      const arrowBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.28), darkMetal);
      arrowBox.position.set(0.4, -0.32, 0);
      const arrowLens = new THREE.Mesh(
        new THREE.CircleGeometry(0.115, 16),
        new THREE.MeshBasicMaterial({ map: arrowTex })
      );
      arrowLens.position.set(0.4, -0.32, 0.145);
      head.add(arrowBox, arrowLens);
    }

    head.scale.setScalar(scale);
    return head;
  };

  const upperHead = buildHead(1.0);
  upperHead.position.set(-1.95, 4.28, 0.05);
  const lowerHead = buildHead(0.84);
  lowerHead.position.set(-0.24, 2.58, 0.08);
  group.add(upperHead, lowerHead);

  return {
    group,
    update: (elapsedSec: number) => {
      if (mode === "flashing-amber") {
        const on = Math.sin(elapsedSec * Math.PI * 2.2) > 0;
        amberMat.color.setHex(on ? 0xffb319 : 0x3e2d0d);
      }
    },
  };
}
