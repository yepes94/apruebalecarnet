varying vec3 vColor;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vCamDist;

void main() {
  vColor = color;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vCamDist = length(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
