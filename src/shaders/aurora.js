import { NOISE_GLSL } from './common.js';

/** 极光幕帘：沿弧线弯曲的青绿色光带，下沿清晰发亮、向上柔和拖尾，带细密竖向光柱 */
export const AURORA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const AURORA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform float uBaseY;
  uniform float uCurveAmp;
  uniform float uCurveFreq;
  uniform float uTilt;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  varying vec2 vUv;
  ${NOISE_GLSL}

  void main() {
    float x = vUv.x;
    float t = uTime * uSpeed + uSeed;
    float wob = fbm2(vec2(x * 2.2 + t, uSeed * 2.0 + uTime * 0.015));
    float curve = uBaseY + uTilt * (x - 0.5) + sin(x * uCurveFreq + uSeed * 1.9) * uCurveAmp + (wob - 0.5) * 0.07;
    float y = vUv.y - curve;

    // 幕帘：下沿清晰、上方柔和拖尾
    float lower = smoothstep(-0.05, 0.015, y);
    float upper = exp(-max(y, 0.0) * 6.8);
    float band = lower * upper;

    // 竖向光柱：细密、柔和、缓慢摆动
    float rays = 0.7 + 0.3 * sin(x * 82.0 + wob * 22.0 + uTime * 0.22 + uSeed * 4.0);
    rays = pow(max(rays, 0.0), 1.9);
    float streak = fbm2(vec2(x * 26.0 + t * 1.1, uSeed * 3.0 + y * 1.4));
    // 沿弧线的亮度起伏（形成明亮的极光团）
    float pulse = 0.16 + 0.84 * smoothstep(0.32, 0.7, fbm2(vec2(x * 2.4 - t * 0.35, uSeed * 2.3)));
    // 两端淡出，避免平面边缘硬切
    float xfade = smoothstep(0.0, 0.3, x) * smoothstep(1.0, 0.7, x);
    float yfade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
    float a = band * (0.55 + 0.45 * rays) * (0.55 + 0.45 * streak) * pulse * xfade * yfade;
    a = min(a, 0.85);

    float g = clamp(y * 3.2, 0.0, 1.0);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.5, g));
    col = mix(col, uColorC, smoothstep(0.45, 1.0, g) * 0.65);

    gl_FragColor = vec4(col * a * uIntensity, a * uIntensity);
  }
`;
