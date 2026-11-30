uniform float uRoadWidth;
uniform float uLaneCount;
uniform float uSolidStart;
uniform float uStopLine;
uniform float uIntersectionEnd;
uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform vec3 uSunTint;
uniform float uSunStrength;
uniform float uFogStart;
uniform float uFogEnd;
uniform float uTime;
uniform float uSlowMoFactor;
uniform float uIsCrossStreet;
uniform float uWetness;
uniform float uHasBusLane;
uniform float uHasZebra;
uniform float uStopStyle;
uniform float uIsTunnel;
uniform float uHasAccelGore;

varying vec2 vUv;
varying vec3 vWorldPos;
varying float vCamDist;

const float PI = 3.14159265358979;
const float TAU = 6.28318530717959;

// Modules from gokayfem/shader-skills (hash, pattern, shading, volume, post - MIT)
uint pcgHash(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

float uintToUnit(uint h) { return float(h >> 8u) * (1.0 / 16777216.0); }
vec2 uintToUnit2(uvec2 h) { return vec2(h >> 8u) * (1.0 / 16777216.0); }

float hash12(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)));
  return uintToUnit(pcgHash(q.x + pcgHash(q.y)));
}

vec2 hash22(vec2 p) {
  ivec2 q = ivec2(floor(p));
  return uintToUnit2(pcg3d(uvec3(q.x, q.y, 0x2545u)).xy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = m * p;
    a *= 0.5;
  }
  return s;
}

float fillAA(float d, float px) {
  return clamp(0.5 - d / max(px, 1e-4), 0.0, 1.0);
}

float filteredDash(float x, float period, float duty, float w) {
  float xNorm = x / period;
  float wNorm = max(w / period, 1e-4);
  float a = xNorm + 0.5 * wNorm;
  float b = xNorm - 0.5 * wNorm;
  float ia = floor(a) * duty + min(fract(a), duty);
  float ib = floor(b) * duty + min(fract(b), duty);
  return clamp((ia - ib) / wNorm, 0.0, 1.0);
}

float sdSpan(float x, float minVal, float maxVal) {
  float center = 0.5 * (minVal + maxVal);
  float halfLen = 0.5 * (maxVal - minVal);
  return abs(x - center) - halfLen;
}

float sdTriangleIsosceles(vec2 p, vec2 q) {
  p.x = abs(p.x);
  vec2 a = p - q * clamp(dot(p, q) / dot(q, q), 0.0, 1.0);
  vec2 b = p - q * vec2(clamp(p.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y);
  vec2 d = min(
    vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)),
    vec2(dot(b, b), s * (p.y - q.y))
  );
  return -sqrt(d.x) * sign(d.y);
}

vec3 fresnelSchlick(float u, vec3 f0) {
  float m = clamp(1.0 - u, 0.0, 1.0);
  float m2 = m * m;
  return f0 + (1.0 - f0) * (m2 * m2 * m);
}

float distributionGGX(float NoH, float alpha) {
  float a2 = alpha * alpha;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

float visibilitySmithGGX(float NoV, float NoL, float alpha) {
  float a2 = alpha * alpha;
  float gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  float gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-6);
}

vec3 specularGGX(vec3 n, vec3 v, vec3 l, float roughness, vec3 f0) {
  vec3 h = normalize(v + l);
  float NoL = clamp(dot(n, l), 0.0, 1.0);
  float NoV = max(dot(n, v), 1e-4);
  float NoH = clamp(dot(n, h), 0.0, 1.0);
  float VoH = clamp(dot(v, h), 0.0, 1.0);
  float alpha = max(roughness, 0.045);
  alpha *= alpha;
  return PI * distributionGGX(NoH, alpha) * visibilitySmithGGX(NoV, NoL, alpha) * fresnelSchlick(VoH, f0) * NoL;
}

vec3 shadePBR(vec3 n, vec3 v, vec3 l, vec3 albedo, float roughness, float metallic) {
  vec3 f0 = mix(vec3(0.04), albedo, metallic);
  float NoL = clamp(dot(n, l), 0.0, 1.0);
  vec3 F = fresnelSchlick(max(dot(n, v), 0.0), f0);
  vec3 diffuse = albedo * (1.0 - metallic) * (1.0 - F) * NoL;
  return diffuse + specularGGX(n, v, l, roughness, f0);
}

vec3 envBRDFApprox(vec3 f0, float NoV, float roughness) {
  vec4 r = roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + ab.y;
}

vec3 hemisphereLight(vec3 n, vec3 skyColor, vec3 groundColor) {
  return mix(groundColor, skyColor, 0.5 + 0.5 * n.y);
}

float phaseCornetteShanks(float mu, float g) {
  float g2 = g * g;
  return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu)
       / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
}

vec3 horizonGlow(vec3 rd, vec3 sun, vec3 baseHorizon, vec3 sunTint, float sunStrength) {
  float mu = max(dot(rd, sun), 0.0);
  float rayleigh = 0.90 + 0.14 * (mu * mu);
  float mie = (phaseCornetteShanks(mu, 0.76) * 0.22 + pow(mu, 8.0) * 0.18) * sunStrength;
  return baseHorizon * rayleigh + sunTint * mie;
}

vec3 ditherTPDF(vec2 fragCoord) {
  vec2 r = hash22(floor(fragCoord));
  return vec3((r.x + r.y - 1.0) / 255.0);
}

void main() {
  // Coordenadas en metros y derivadas fuera de ramas condicionales (regla shader-skills)
  vec2 p = vec2((vUv.x - 0.5) * uRoadWidth, vUv.y);
  vec2 fw = max(fwidth(p), vec2(0.002));
  float fwMax = max(fw.x, fw.y);

  // Grano multi-escala del asfalto con hashes PCG
  float broad = fbm(p * 0.52);
  float medium = vnoise(p * 13.5);
  float fine = vnoise(p * 54.0);
  float grit = hash12(floor(p * 90.0));

  float microH = 0.030 * medium + 0.015 * fine;
  float fwP = max(length(fw), 0.001);
  vec2 grad = vec2(dFdx(microH), dFdy(microH)) / fwP;
  vec3 microN = normalize(vec3(-grad.x * 0.42, 1.0, -grad.y * 0.42));

  // Charcos procedurales en escenarios de lluvia
  float puddleNoise = fbm(p * 0.34 + vec2(2.3, 7.1)) + 0.16 * broad;
  float puddleMask = smoothstep(0.45, 0.70, puddleNoise) * uWetness;
  microN = normalize(mix(microN, vec3(0.0, 1.0, 0.0), puddleMask * 0.88));

  // Albedo lineal base del asfalto + destellos minerales + huella de rodadura
  vec3 asphaltAlbedo = vec3(0.052, 0.056, 0.064);
  asphaltAlbedo += (broad - 0.5) * 0.018;
  asphaltAlbedo += (medium - 0.5) * 0.014;
  asphaltAlbedo += (fine - 0.5) * 0.012;
  asphaltAlbedo += (grit - 0.5) * 0.008;

  float mineral = vnoise(p * 42.0) + 0.28 * vnoise(p * 96.0);
  asphaltAlbedo += vec3(0.032, 0.030, 0.028) * smoothstep(0.84, 1.05, mineral);

  float laneSpacing = uLaneCount > 2.5 ? 3.5 : (uRoadWidth * 0.24);
  float laneCenterDist = abs(mod(p.x + laneSpacing * 0.5, laneSpacing) - laneSpacing * 0.5);
  float wheelWear = exp(-pow(abs(laneCenterDist - 0.72) * 2.5, 2.0));
  asphaltAlbedo *= 1.0 - 0.14 * wheelWear;

  // Oscurecimiento realista por humedad en lluvia
  asphaltAlbedo *= mix(1.0, 0.46, clamp(uWetness * 0.8 + puddleMask * 0.35, 0.0, 0.92));

  float roadMask = 1.0 - step(0.5, uIsCrossStreet);
  float isThreeLane = step(2.5, uLaneCount);
  float halfW = uRoadWidth * 0.5;
  float outsideIntersection = 1.0 - fillAA(sdSpan(p.y, uStopLine, uIntersectionEnd), fw.y);

  // Bordes exteriores continuos
  float edgeMask = fillAA(abs(abs(p.x) - (halfW - 0.24)) - 0.065, fw.x) * outsideIntersection;

  // Lineas longitudinales segun configuracion de 2 o 3 carriles
  float beforeSolid = 1.0 - smoothstep(uSolidStart - fw.y, uSolidStart + fw.y, p.y);
  float afterIntersection = smoothstep(uIntersectionEnd + 0.6 - fw.y, uIntersectionEnd + 0.6 + fw.y, p.y);
  float solidSpan = fillAA(sdSpan(p.y, uSolidStart, uStopLine - 0.25), fw.y);

  // 2 carriles: linea central (discontinua -> continua 20m antes del cruce)
  float twoLaneWidth = fillAA(abs(p.x) - 0.07, fw.x);
  float twoLaneDash = filteredDash(p.y, 6.0, 0.45, fw.y) * (beforeSolid + afterIntersection);
  float twoLaneCenter = twoLaneWidth * clamp(twoLaneDash + solidSpan, 0.0, 1.0);

  // 3 carriles: separadores en x = -1.75 y x = +1.75
  float leftDiv = fillAA(abs(p.x + 1.75) - 0.068, fw.x) * filteredDash(p.y, 7.2, 0.42, fw.y) * outsideIntersection;
  float rightDivWidth = fillAA(abs(p.x - 1.75) - mix(0.068, 0.13, max(uHasBusLane, uHasAccelGore)), fw.x);
  float rightDivStandard = filteredDash(p.y, 7.2, 0.42, fw.y);
  float rightDivGore = filteredDash(p.y, 3.2, 0.52, fw.y);
  float rightDivBus = clamp(solidSpan + (1.0 - outsideIntersection) * 0.0, 0.0, 1.0);
  float rightDivPattern = mix(rightDivStandard, rightDivGore, uHasAccelGore);
  rightDivPattern = mix(rightDivPattern, clamp(rightDivBus + beforeSolid * 0.9, 0.0, 1.0), uHasBusLane);
  float threeLaneDivs = clamp(leftDiv + rightDivWidth * rightDivPattern * outsideIntersection, 0.0, 1.0);

  float laneDivMask = mix(twoLaneCenter, threeLaneDivs, isThreeLane);

  // Tintado rojizo sutil en el carril Bus-Taxi (Barcelona C/ d'Arago)
  float busLaneArea = fillAA(sdSpan(p.x, 1.88, halfW - 0.34), fw.x) * outsideIntersection * uHasBusLane * roadMask;
  asphaltAlbedo = mix(asphaltAlbedo, vec3(0.145, 0.042, 0.038) * (0.9 + 0.1 * medium), busLaneArea * 0.72);

  // Paso de peatones (bandas cebra) justo antes de la interseccion
  float zebraSpanY = fillAA(sdSpan(p.y, uStopLine - 3.1, uStopLine - 0.55), fw.y);
  float zebraLaneX = fillAA(sdSpan(p.x, -(halfW - 0.45), halfW - 0.45), fw.x);
  float zebraStripes = filteredDash(p.x, 0.92, 0.50, fw.x);
  float zebraMask = zebraSpanY * zebraLaneX * zebraStripes * uHasZebra;

  // Linea de detencion y triangulo pintado de Ceda el Paso
  float stopLineY = mix(uStopLine - 0.5, uStopLine - 3.65, uHasZebra);
  float stopBandY = fillAA(abs(p.y - stopLineY) - 0.21, fw.y);
  float stopLaneX = fillAA(sdSpan(p.x, 0.18, halfW - 0.36), fw.x);
  float stopYieldBlocks = filteredDash(p.x - 0.18, 0.72, 0.528, fw.x);
  float stopYieldMask = stopBandY * stopLaneX * stopYieldBlocks * step(0.5, uStopStyle) * (1.0 - step(1.5, uStopStyle));
  float stopSolidMask = stopBandY * stopLaneX * step(1.5, uStopStyle);

  float triOffsetY = mix(uStopLine - 3.6, uStopLine - 6.6, uHasZebra);
  vec2 triLocal = vec2(p.x - 1.75, p.y - triOffsetY + 1.45);
  float dOuter = sdTriangleIsosceles(triLocal, vec2(0.76, 2.85));
  float dHollow = max(dOuter, -(dOuter + 0.23));
  float yieldTriMask = fillAA(dHollow, fwMax) * step(0.5, uStopStyle) * (1.0 - step(1.5, uStopStyle));

  float paintMask = clamp(
    edgeMask + laneDivMask + zebraMask + stopYieldMask + stopSolidMask + yieldTriMask,
    0.0,
    1.0
  ) * roadMask;

  float paintWear = 0.88 + 0.12 * fine;
  vec3 paintAlbedo = vec3(0.68, 0.67, 0.63) * paintWear * mix(1.0, 0.78, uWetness * 0.5);

  // Realce educativo sutil en camara lenta sobre marcas criticas
  float pulse = 0.5 + 0.5 * sin(uTime * 3.8);
  float slowHighlight = laneDivMask * solidSpan * roadMask * uSlowMoFactor * (0.20 + 0.14 * pulse);
  paintAlbedo = mix(paintAlbedo, vec3(0.95, 0.72, 0.18), slowHighlight);

  vec3 albedo = mix(asphaltAlbedo, paintAlbedo, paintMask);
  float dryRoughness = mix(mix(0.84, 0.62, wheelWear), 0.86, paintMask);
  float roughness = mix(dryRoughness, 0.09, puddleMask);

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 sun = normalize(uSunDir);
  float NoV = max(dot(microN, viewDir), 1e-4);

  // Oscurecer luz solar directa dentro del tunel y proyectar focos LED periodicos
  float tunnelSection = smoothstep(74.0, 84.0, p.y) * (1.0 - smoothstep(218.0, 232.0, p.y)) * uIsTunnel;
  float tunnelLampPool = (0.55 + 0.45 * cos(p.y * TAU / 12.0)) * exp(-abs(p.x) * 0.16);
  vec3 sunRadiance = uSunTint * (2.25 * uSunStrength) * (1.0 - tunnelSection * 0.94);

  vec3 direct = shadePBR(microN, viewDir, sun, albedo, roughness, 0.0) * sunRadiance;
  vec3 tunnelLight = albedo * vec3(1.05, 0.92, 0.74) * (0.45 + 0.65 * tunnelLampPool) * tunnelSection;

  vec3 ambientSky = hemisphereLight(microN, uHorizonColor * 0.62, vec3(0.10, 0.09, 0.08));
  ambientSky *= 1.0 - tunnelSection * 0.72;

  vec3 reflDir = reflect(-viewDir, microN);
  vec3 skyRefl = horizonGlow(reflDir, sun, uHorizonColor, uSunTint, uSunStrength) * (1.0 - tunnelSection * 0.88);
  float specBoost = mix(0.75, 1.45, puddleMask + uWetness * 0.35);
  vec3 envSpec = envBRDFApprox(vec3(0.04), NoV, roughness) * skyRefl * specBoost;

  vec3 col = albedo * ambientSky + direct + tunnelLight + envSpec;

  // Perspectiva aerea alineada con el horizonte direccional del cielo
  vec3 viewRay = normalize(vWorldPos - cameraPosition);
  vec3 aerialColor = horizonGlow(viewRay, sun, uHorizonColor, uSunTint, uSunStrength);
  float fog = smoothstep(uFogStart, uFogEnd, vCamDist) * (1.0 - tunnelSection * 0.65);
  col = mix(col, aerialColor, fog);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb + ditherTPDF(gl_FragCoord.xy), 0.0, 1.0);
}
