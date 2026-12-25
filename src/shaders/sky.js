import { NOISE_GLSL } from './common.js';

/** 天空穹顶：深蓝夜空垂直渐变 + 极淡星云（配色取自参考图 #151a33 → #1b2244 → #1f2748） */
export const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDim;
  varying vec3 vDir;
  ${NOISE_GLSL}

  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    // 线性空间配色，对应参考图夜空 #15192e / #1b2144 / #1a2a4e
    vec3 zenith = vec3(0.006, 0.008, 0.026);
    vec3 mid = vec3(0.011, 0.015, 0.052);
    vec3 horizon = vec3(0.014, 0.02, 0.064);
    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
    col = mix(col, zenith, smoothstep(0.18, 0.75, h));
    // 淡紫蓝星云
    float n = fbm2(vDir.xz * 2.6 + vec2(uTime * 0.008, 0.0));
    col += vec3(0.005, 0.006, 0.014) * n * smoothstep(0.05, 0.5, h);
    // 开场（礼盒/光球阶段）压暗到近乎纯黑，贴合参考视频的暗场舞台
    col = mix(col, col * 0.12, uDim);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** 弯月：两圆相减得到月牙 + 外圈暖色光晕（保留给可能的复用） */
export const MOON_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float r = 0.24;
    float disc = smoothstep(r, r - 0.012, length(p));
    float cut = smoothstep(r * 0.92, r * 0.92 - 0.012, length(p - vec2(0.1, 0.05)));
    float crescent = clamp(disc - cut, 0.0, 1.0);
    float halo = exp(-length(p) * 6.5) * 0.38;
    float pulse = 0.94 + 0.06 * sin(uTime * 0.7);
    vec3 moon = vec3(1.0, 0.88, 0.62);
    vec3 col = moon * (crescent * 1.7 + halo) * pulse;
    gl_FragColor = vec4(col, clamp(crescent + halo * 0.5, 0.0, 1.0));
  }
`;

/** 流星拖尾：沿 x 轴从头部向尾部渐隐 */
export const SHOOT_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float head = pow(vUv.x, 2.6);
    float across = pow(max(0.0, 1.0 - abs(vUv.y - 0.5) * 2.0), 2.4);
    float a = head * across;
    vec3 col = mix(vec3(0.55, 0.72, 1.0), vec3(1.0, 0.97, 0.9), head);
    gl_FragColor = vec4(col * a * 2.2 * uOpacity, a * uOpacity);
  }
`;
