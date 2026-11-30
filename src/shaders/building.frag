uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform vec3 uSunTint;
uniform float uSunStrength;
uniform float uFogStart;
uniform float uFogEnd;
uniform float uNightFactor;

varying vec3 vColor;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vCamDist;

const float PI = 3.14159265358979;

// Modules from gokayfem/shader-skills (hash, architecture, shading, volume, post - MIT)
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

float facadeWindowMask(vec2 uv, vec2 fill, vec2 footprint) {
  fill = clamp(fill, 0.0, 1.0);
  vec2 w = max(footprint, vec2(0.0001));
  vec2 a = uv + 0.5 * fill + 0.5 * w;
  vec2 b = uv + 0.5 * fill - 0.5 * w;
  vec2 ia = floor(a) * fill + min(fract(a), fill);
  vec2 ib = floor(b) * fill + min(fract(b), fill);
  vec2 coverage = clamp((ia - ib) / w, 0.0, 1.0);
  return coverage.x * coverage.y;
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
  vec3 n = normalize(vWorldNormal);
  vec3 sun = normalize(uSunDir);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);

  // Coordenadas y derivadas fuera de condicionales
  float horizCoord = abs(n.x) > abs(n.z) ? vWorldPos.z : vWorldPos.x;
  vec2 wallUv = vec2(horizCoord, vWorldPos.y);
  vec2 wallFootprint = max(fwidth(wallUv), vec2(0.002));

  float isRoof = step(0.65, n.y);
  float plaster = (vnoise(wallUv * 1.45) - 0.5) * 0.045;
  vec3 wallAlbedo = vColor * 0.72 + plaster * (1.0 - isRoof);

  // Zocalo comercial en planta baja
  float groundBand = 1.0 - smoothstep(3.2, 3.55, vWorldPos.y);
  wallAlbedo = mix(wallAlbedo, wallAlbedo * 0.64, groundBand);

  // Ventanas filtradas por caja (architecture.glsl)
  vec2 winSpacing = vec2(2.6, 3.1);
  vec2 winGrid = vec2(wallUv.x / winSpacing.x, (wallUv.y - 3.6) / winSpacing.y);
  float upperMask = smoothstep(3.5, 4.1, vWorldPos.y);
  float winMask = facadeWindowMask(winGrid, vec2(0.50, 0.54), wallFootprint / winSpacing) * upperMask * (1.0 - isRoof);

  // Ocupacion por ventana atenuada con la distancia
  float occFade = 1.0 - smoothstep(45.0, 125.0, vCamDist);
  float litRand = mix(0.45, hash12(floor(winGrid) + floor(vWorldPos.xz * 0.1)), occFade);
  vec3 glassAlbedo = mix(vec3(0.035, 0.055, 0.085), vec3(0.085, 0.135, 0.19), litRand);

  vec3 roofAlbedo = mix(vColor * 0.52, vec3(0.28, 0.27, 0.26), 0.6);
  vec3 baseAlbedo = mix(wallAlbedo, roofAlbedo, isRoof);
  vec3 albedo = mix(baseAlbedo, glassAlbedo, winMask);
  float roughness = mix(0.88, 0.14, winMask);

  vec3 sunRadiance = uSunTint * (2.15 * uSunStrength);
  vec3 direct = shadePBR(n, viewDir, sun, albedo, roughness, 0.0) * sunRadiance;
  vec3 ambientSky = hemisphereLight(n, uHorizonColor * 0.68, vec3(0.13, 0.12, 0.11));

  vec3 reflDir = reflect(-viewDir, n);
  vec3 skyRefl = horizonGlow(reflDir, sun, uHorizonColor, uSunTint, uSunStrength);
  float NoV = max(dot(n, viewDir), 1e-4);
  vec3 envSpec = envBRDFApprox(vec3(0.04), NoV, roughness) * skyRefl;

  // Iluminacion calida en ventanas interiores al anochecer / lluvia
  float isRoomLit = smoothstep(0.42, 0.78, litRand);
  vec3 interiorGlow = vec3(1.15, 0.76, 0.34) * winMask * isRoomLit * uNightFactor * 0.95;

  vec3 lit = albedo * ambientSky + direct + envSpec + interiorGlow;

  vec3 viewRay = normalize(vWorldPos - cameraPosition);
  vec3 aerialColor = horizonGlow(viewRay, sun, uHorizonColor, uSunTint, uSunStrength);
  float fog = smoothstep(uFogStart, uFogEnd, vCamDist);
  lit = mix(lit, aerialColor, fog);

  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb + ditherTPDF(gl_FragCoord.xy), 0.0, 1.0);
}
