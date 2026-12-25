import * as THREE from 'three';
import { NOISE_GLSL } from '../shaders/common.js';
import { GLOW_VERT, RADIAL_GLOW_FRAG } from '../shaders/particle.js';

// 雪地平面：远边止于 z=-6.5（对应参考图地平线），山、雪松、小屋由 backdrop 画布层绘制
const GROUND_DEPTH = 70;
const GROUND_CENTER_Z = -6.5 + GROUND_DEPTH / 2;

const GROUND_VERT = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vXZ = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform float uCenterZ;
  uniform float uDepth;
  uniform float uOpacity;
  varying vec2 vXZ;
  ${NOISE_GLSL}

  void main() {
    // 平面绕 X 轴旋转 -90° 后：世界 z = 中心 z - 局部 y
    vec2 wp = vec2(vXZ.x, uCenterZ - vXZ.y);
    float r = length(wp);

    // 参考图雪地：深蓝夜色，树周围略亮，远处偏蓝灰
    vec3 nearCol = vec3(0.017, 0.028, 0.068);
    vec3 midCol = vec3(0.012, 0.02, 0.048);
    vec3 farCol = vec3(0.015, 0.024, 0.054);
    vec3 col = mix(nearCol, midCol, smoothstep(3.0, 12.0, r));
    col = mix(col, farCol, smoothstep(12.0, 24.0, r));

    // 大面积雪坡起伏（低频、低对比，避免规则纹理；两层噪声即可）
    float n = fbm2(wp * 0.11 + vec2(4.0, 1.5));
    col *= 0.84 + 0.32 * n * 1.06;
    float drift = fbm2(vec2(wp.x * 0.055 + 3.0, wp.y * 0.12 + 1.0));
    col += vec3(0.01, 0.015, 0.032) * smoothstep(0.34, 0.74, drift);
    // 细碎雪面闪光
    float fine = noise2(wp * 2.2 + vec2(9.0, 2.0));
    col += vec3(0.05, 0.068, 0.12) * pow(fine, 14.0);

    // 树底暖光反射
    float warm = exp(-r * r * 0.09);
    col += vec3(0.055, 0.033, 0.012) * warm;

    // 远处融入夜雾
    float far = smoothstep(uCenterZ - uDepth, uCenterZ, wp.y);
    col = mix(col, vec3(0.018, 0.028, 0.062), far * 0.55);

    // 不透明材质上用抖动渐显（避免透明排序问题）
    if (hash21(gl_FragCoord.xy) > uOpacity) discard;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createLandscape() {
  const group = new THREE.Group();

  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    uniforms: {
      uCenterZ: { value: GROUND_CENTER_Z },
      uDepth: { value: GROUND_DEPTH },
      uOpacity: { value: 0 },
    },
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, GROUND_DEPTH), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, GROUND_CENTER_Z);
  group.add(ground);

  // 树底暖光池
  const poolMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: RADIAL_GLOW_FRAG,
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.72, 0.42) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 9.5), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.03, 0);
  pool.renderOrder = 1;
  group.add(pool);

  return {
    group,
    setOpacity(v) {
      groundMat.uniforms.uOpacity.value = Math.max(0, Math.min(1, v));
    },
    setPool(v) {
      poolMat.uniforms.uOpacity.value = v * 0.3;
    },
    update() {},
  };
}
