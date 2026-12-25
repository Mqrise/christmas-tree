import * as THREE from 'three';
import { SKY_VERT, SKY_FRAG } from '../shaders/sky.js';
import { AURORA_VERT, AURORA_FRAG } from '../shaders/aurora.js';

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.55 + 0.45 * sin(uTime * (0.5 + aPhase * 1.6) + aPhase * 40.0);
    gl_PointSize = aSize * uPixelRatio * (1.0 + tw * 0.45);
    vColor = aColor * (0.55 + 0.85 * tw);
    vAlpha = 0.45 + 0.55 * tw;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float a = pow(1.0 - d * 2.0, 2.4);
    float core = smoothstep(0.2, 0.0, d);
    gl_FragColor = vec4(vColor * (a + core * 0.8), (a * 0.8 + core * 0.4) * vAlpha);
  }
`;

function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function createSky() {
  const group = new THREE.Group();

  // 天空穹顶
  const domeMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: { uTime: { value: 0 }, uDim: { value: 1 } },
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), domeMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  // 星空
  const starCount = 1700;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  const starColor = new Float32Array(starCount * 3);
  const c = new THREE.Color();
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const y = 0.05 + Math.pow(Math.random(), 0.72) * 0.95;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const radius = 290;
    starPos[i * 3] = Math.cos(theta) * r * radius;
    starPos[i * 3 + 1] = y * radius;
    starPos[i * 3 + 2] = Math.sin(theta) * r * radius;
    starSize[i] = rand(0.9, 2.4) * (Math.random() < 0.09 ? 1.6 : 1.0);
    starPhase[i] = Math.random();
    const tint = Math.random();
    if (tint < 0.6) c.setRGB(0.85, 0.92, 1.0);
    else if (tint < 0.85) c.setRGB(0.65, 0.8, 1.0);
    else c.setRGB(1.0, 0.92, 0.78);
    const b = rand(0.5, 0.95);
    starColor[i * 3] = c.r * b;
    starColor[i * 3 + 1] = c.g * b;
    starColor[i * 3 + 2] = c.b * b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColor, 3));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  // 极光幕帘：两条主弧（左弧向右上抬升、右弧近水平横跨）+ 顶部淡拱
  const auroraDefs = [
    {
      // 左弧：x 120..430，y 95→45
      x: -84, y: 89, z: -170, w: 250, h: 112,
      baseY: 0.38, tilt: 0.3, amp: 0.1, freq: 4.2, seed: 1.7, speed: 0.05, intensity: 1.0,
      a: [0.14, 0.84, 0.74], b: [0.08, 0.52, 0.68], c: [0.2, 0.24, 0.8],
    },
    {
      // 右弧：x 640..1000，y 65→35
      x: 124, y: 86, z: -172, w: 260, h: 112,
      baseY: 0.44, tilt: 0.1, amp: 0.09, freq: 3.0, seed: 5.2, speed: -0.045, intensity: 0.95,
      a: [0.14, 0.86, 0.76], b: [0.08, 0.54, 0.72], c: [0.22, 0.26, 0.84],
    },
    {
      // 顶部淡拱
      x: 0, y: 98, z: -182, w: 420, h: 100,
      baseY: 0.48, tilt: 0.04, amp: 0.08, freq: 2.4, seed: 9.4, speed: 0.03, intensity: 0.14,
      a: [0.14, 0.8, 0.7], b: [0.08, 0.52, 0.68], c: [0.2, 0.26, 0.8],
    },
  ];
  const auroras = auroraDefs.map((d) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: d.seed },
        uSpeed: { value: d.speed },
        uIntensity: { value: d.intensity },
        uBaseY: { value: d.baseY },
        uTilt: { value: d.tilt },
        uCurveAmp: { value: d.amp },
        uCurveFreq: { value: d.freq },
        uColorA: { value: new THREE.Vector3(...d.a) },
        uColorB: { value: new THREE.Vector3(...d.b) },
        uColorC: { value: new THREE.Vector3(...d.c) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h, 1, 1), mat);
    mesh.position.set(d.x, d.y, d.z);
    mesh.renderOrder = -7;
    group.add(mesh);
    return { mesh, mat, baseIntensity: d.intensity };
  });

  return {
    group,
    setPixelRatio(pr) {
      starMat.uniforms.uPixelRatio.value = pr;
    },
    setAuroraIntensity(k) {
      for (const a of auroras) a.mat.uniforms.uIntensity.value = a.baseIntensity * k;
    },
    setDim(v) {
      domeMat.uniforms.uDim.value = v;
    },
    update(time) {
      domeMat.uniforms.uTime.value = time;
      starMat.uniforms.uTime.value = time;
      for (const a of auroras) a.mat.uniforms.uTime.value = time;
    },
  };
}
