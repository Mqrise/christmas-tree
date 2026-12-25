import * as THREE from 'three';

// 面向相机的发光条带：用于金色螺旋光带、开盒光球拖尾细线
// 顶点着色器在视图空间沿切线法向偏移，保证任意角度都是柔和亮带
export const STRIP_VERT = /* glsl */ `
  attribute vec3 aTangent;
  attribute float aSide;
  attribute float aT;
  attribute float aWidth;

  uniform float uWidth;

  varying float vSide;
  varying float vT;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 tv = normalize((modelViewMatrix * vec4(aTangent, 0.0)).xyz);
    vec3 sideDir = normalize(cross(tv, vec3(0.0, 0.0, 1.0)));
    mv.xyz += sideDir * aSide * aWidth * uWidth;
    gl_Position = projectionMatrix * mv;
    vSide = aSide;
    vT = aT;
  }
`;

export const STRIP_FRAG = /* glsl */ `
  uniform vec3 uColorCore;
  uniform vec3 uColorEdge;
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uSparkle;
  uniform float uHeadGlow;

  varying float vSide;
  varying float vT;

  void main() {
    float across = vSide;
    float core = exp(-across * across * 5.5);
    float glow = exp(-across * across * 1.5) * 0.4;

    // 沿条带从下往上描出
    float prog = uProgress * 1.14;
    float reveal = 1.0 - smoothstep(prog - 0.012, prog, vT);
    // 描出头部高亮
    float head = exp(-pow((prog - vT) / 0.035, 2.0)) * step(vT, prog) * (1.0 - step(0.995, uProgress)) * uHeadGlow;

    // 闪烁颗粒感
    float sp = 0.76 + 0.24 * sin(vT * 380.0 + uTime * 5.0 + across * 3.0);
    sp = mix(1.0, sp, uSparkle);

    vec3 col = mix(uColorEdge, uColorCore, core) * (core + glow) * sp;
    col *= (1.0 + head * 2.4);

    float a = (core * 0.95 + glow) * reveal * uOpacity * (1.0 + head * 1.6);
    if (a < 0.002) discard;
    gl_FragColor = vec4(col * uIntensity * reveal, a);
  }
`;

/** 由采样点数组构建条带几何体：samples = [{ p: Vector3, t: number, w: number }] */
export function buildStripGeometry(samples) {
  const n = samples.length;
  const pos = new Float32Array(n * 2 * 3);
  const tan = new Float32Array(n * 2 * 3);
  const side = new Float32Array(n * 2);
  const aT = new Float32Array(n * 2);
  const aW = new Float32Array(n * 2);
  const idx = [];
  const dir = new THREE.Vector3();

  for (let i = 0; i < n; i++) {
    const p = samples[i].p;
    const prev = samples[Math.max(0, i - 1)].p;
    const next = samples[Math.min(n - 1, i + 1)].p;
    dir.copy(next).sub(prev);
    if (dir.lengthSq() < 1e-10) dir.set(0, 1, 0);
    dir.normalize();
    for (let s = 0; s < 2; s++) {
      const k = i * 2 + s;
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = p.y;
      pos[k * 3 + 2] = p.z;
      tan[k * 3] = dir.x;
      tan[k * 3 + 1] = dir.y;
      tan[k * 3 + 2] = dir.z;
      side[k] = s === 0 ? -1 : 1;
      aT[k] = samples[i].t;
      aW[k] = samples[i].w;
    }
    if (i < n - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aTangent', new THREE.BufferAttribute(tan, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  geo.setAttribute('aWidth', new THREE.BufferAttribute(aW, 1));
  geo.setIndex(idx);
  return geo;
}

export function createStripMaterial({
  core = [1.0, 0.93, 0.78],
  edge = [1.0, 0.72, 0.42],
  intensity = 1.2,
  width = 1.0,
  sparkle = 1.0,
  headGlow = 1.0,
  renderOrder = 3,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: STRIP_FRAG,
    uniforms: {
      uColorCore: { value: new THREE.Vector3(...core) },
      uColorEdge: { value: new THREE.Vector3(...edge) },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: intensity },
      uWidth: { value: width },
      uSparkle: { value: sparkle },
      uHeadGlow: { value: headGlow },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  return { mat, renderOrder };
}
