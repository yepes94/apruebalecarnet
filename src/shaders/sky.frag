uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform vec3 uSunTint;
uniform float uSunStrength;
uniform float uCloudDensity;
uniform float uTime;
uniform float uSlowMoFactor;

varying vec3 vDir;

const float PI = 3.14159265358979;

// Integer PCG hashes & atmospheric modules from gokayfem/shader-skills (MIT)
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

float phaseRayleigh(float mu) {
  return 3.0 / (16.0 * PI) * (1.0 + mu * mu);
}

float phaseCornetteShanks(float mu, float g) {
  float g2 = g * g;
  return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu)
       / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
}

vec3 sunDisk(vec3 rd, vec3 sunDir, float angularRadius, float pixelAngle) {
  float ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  float edge = 1.0 - smoothstep(angularRadius - pixelAngle, angularRadius + pixelAngle, ang);
  float r = clamp(ang / angularRadius, 0.0, 1.0);
  float muLimb = sqrt(max(1.0 - r * r, 0.0));
  vec3 limb = pow(vec3(muLimb), vec3(0.397, 0.503, 0.652));
  return edge * limb;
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
  vec3 rd = normalize(vDir);
  vec3 sun = normalize(uSunDir);

  float y = max(rd.y, 0.0);
  float mu = max(dot(rd, sun), 0.0);

  vec3 horizon = horizonGlow(rd, sun, uHorizonColor, uSunTint, uSunStrength);
  vec3 sky = mix(horizon, uZenithColor, pow(y, 0.52));

  float rTerm = phaseRayleigh(mu) / max(phaseRayleigh(0.0), 1e-4);
  sky *= mix(1.0, 0.88 + 0.16 * rTerm, smoothstep(0.05, 0.65, y));

  // Halo solar Mie + disco solar con limb darkening
  float halo = (phaseCornetteShanks(mu, 0.78) * 0.16 + pow(mu, 48.0) * 0.28) * uSunStrength;
  sky += uSunTint * halo * smoothstep(-0.04, 0.12, rd.y);
  sky += uSunTint * (4.0 * uSunStrength) * sunDisk(rd, sun, 0.022, 0.004) * smoothstep(-0.02, 0.06, rd.y);

  // Nubes procedurales (cirros ligeros de dia, cobertura densa en lluvia)
  if (rd.y > 0.03) {
    vec2 cloudUv = rd.xz / (rd.y + 0.28) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
    float c1 = fbm(cloudUv);
    float c2 = fbm(cloudUv * 2.15 + vec2(3.7, 1.4));
    float cloudField = c1 * 0.66 + c2 * 0.34;
    float lowThresh = mix(0.56, 0.34, clamp(uCloudDensity - 0.3, 0.0, 1.0));
    float clouds = smoothstep(lowThresh, lowThresh + 0.30, cloudField);
    float fadeHorizon = smoothstep(0.03, 0.30, rd.y);
    vec3 cloudLit = mix(uHorizonColor * 1.12, uSunTint * 0.92, pow(mu, 3.0) * 0.55);
    vec3 cloudDark = uHorizonColor * 0.58;
    vec3 cloudCol = mix(cloudLit, cloudDark, clamp((uCloudDensity - 0.35) * 0.85, 0.0, 0.75) * (1.0 - c1 * 0.5));
    sky = mix(sky, cloudCol, clouds * fadeHorizon * clamp(uCloudDensity, 0.0, 0.92));
  }

  // Hemisferio inferior suave bajo el horizonte
  sky = mix(uHorizonColor * 0.35, sky, smoothstep(-0.10, 0.0, rd.y));

  // Ligera atenuacion en camara lenta
  float luma = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  sky = mix(sky, mix(sky, vec3(luma), 0.16), uSlowMoFactor);

  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb + ditherTPDF(gl_FragCoord.xy), 0.0, 1.0);
}
