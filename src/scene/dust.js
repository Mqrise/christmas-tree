import * as THREE from 'three';
import {
  ORB_VERT,
  ORB_FRAG,
  RING_VERT,
  RING_FRAG,
  DUST_VERT,
  DUST_FRAG,
  GLOW_VERT,
  RADIAL_GLOW_FRAG,
} from '../shaders/particle.js';
import { buildStripGeometry, createStripMaterial } from './strip.js';

const TAU = Math.PI * 2;

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// 开盒光球轨迹（与 HELIX_GLSL 中的 helixPos 保持一致）：从礼盒顶螺旋上升到中轴上方
export function orbPath(t, out = new THREE.Vector3()) {
  const s1 = smoothstep(0, 0.28, t);
  const s2 = smoothstep(0.6, 1, t);
  const r = 1.9 * s1 * (1 - 0.82 * s2);
  const a = -1.9 - t * 2.6 * TAU;
  const y = 1.3 + t * 2.9 + 0.3 * Math.sin(t * Math.PI * 2);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

// 开盒光球与螺旋拖尾（细光线 + 星点簇 + 光球周围粒子团）、螺旋粒子环、亮盘、炸散尘埃云
// 配色对齐参考视频：粉白高光 + 玫粉辉光
export function createDust() {
  const group = new THREE.Group();

  // ---------- 螺旋拖尾细光线（连续亮线，跟随光球头部描出） ----------
  const trailSamples = [];
  const TRAIL_N = 360;
  for (let i = 0; i < TRAIL_N; i++) {
    const t = i / (TRAIL_N - 1);
    trailSamples.push({ p: orbPath(t), t, w: 0.015 * (0.75 + 0.4 * Math.sin(t * Math.PI)) });
  }
  const trailGeo = buildStripGeometry(trailSamples);
  const { mat: trailMat } = createStripMaterial({
    core: [1.0, 0.93, 0.97],
    edge: [1.0, 0.62, 0.84],
    intensity: 1.7,
    width: 1.0,
    sparkle: 0.6,
    headGlow: 1.5,
  });
  const trailLine = new THREE.Mesh(trailGeo, trailMat);
  trailLine.frustumCulled = false;
  trailLine.renderOrder = 4;
  trailLine.visible = false;
  group.add(trailLine);

  // ---------- 开盒光球拖尾星点簇 + 光球周围粒子团 ----------
  const orbCount = 1700;
  const oT = new Float32Array(orbCount);
  const oSeed = new Float32Array(orbCount);
  const oSize = new Float32Array(orbCount);
  const oRad = new Float32Array(orbCount);
  const oColor = new Float32Array(orbCount * 3);
  const clusters = 18;
  for (let i = 0; i < orbCount; i++) {
    const r = Math.random();
    if (r < 0.4) {
      // 光球周围方形粒子团（视频 3.0s 画面）
      oT[i] = 1 - Math.pow(Math.random(), 1.8) * 0.08;
      oRad[i] = 0.1 + Math.pow(Math.random(), 0.7) * 0.42;
    } else if (r < 0.56) {
      oT[i] = Math.random();
      oRad[i] = 0.025 + Math.random() * 0.09;
    } else {
      // 沿轨迹均匀分布的星点簇
      const c = Math.floor(Math.random() * clusters) / (clusters - 1);
      oT[i] = Math.max(0, Math.min(1, c + (Math.random() - 0.5) * 0.02));
      oRad[i] = 0.04 + Math.random() * 0.12;
    }
    oSeed[i] = Math.random();
    oSize[i] = rand(0.9, 2.0);
    const pick = Math.random();
    if (pick < 0.62) {
      oColor[i * 3] = 1.0;
      oColor[i * 3 + 1] = 0.93;
      oColor[i * 3 + 2] = 0.97;
    } else if (pick < 0.88) {
      oColor[i * 3] = 1.0;
      oColor[i * 3 + 1] = 0.76;
      oColor[i * 3 + 2] = 0.88;
    } else {
      oColor[i * 3] = 1.0;
      oColor[i * 3 + 1] = 0.97;
      oColor[i * 3 + 2] = 1.0;
    }
  }
  const oGeo = new THREE.BufferGeometry();
  oGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(orbCount * 3), 3));
  oGeo.setAttribute('aT', new THREE.BufferAttribute(oT, 1));
  oGeo.setAttribute('aSeed', new THREE.BufferAttribute(oSeed, 1));
  oGeo.setAttribute('aSize', new THREE.BufferAttribute(oSize, 1));
  oGeo.setAttribute('aRad', new THREE.BufferAttribute(oRad, 1));
  oGeo.setAttribute('aColor', new THREE.BufferAttribute(oColor, 3));
  const oMat = new THREE.ShaderMaterial({
    vertexShader: ORB_VERT,
    fragmentShader: ORB_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uHead: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 28.0 },
      uIntensity: { value: 1.2 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orbTrail = new THREE.Points(oGeo, oMat);
  orbTrail.frustumCulled = false;
  orbTrail.renderOrder = 4;
  orbTrail.visible = false;
  group.add(orbTrail);

  // 光球头部光晕
  const headMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: RADIAL_GLOW_FRAG,
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.8, 0.9) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orbHead = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), headMat);
  orbHead.renderOrder = 5;
  orbHead.visible = false;
  group.add(orbHead);

  // 水平镜头光斑
  const flareMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: RADIAL_GLOW_FRAG,
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.8, 0.92) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orbFlare = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.66), flareMat);
  orbFlare.renderOrder = 4;
  orbFlare.visible = false;
  group.add(orbFlare);

  // ---------- 螺旋粒子环（两条水平椭圆环） ----------
  const ringCount = 1800;
  const rAng = new Float32Array(ringCount);
  const rRing = new Float32Array(ringCount);
  const rOrder = new Float32Array(ringCount);
  const rSeed = new Float32Array(ringCount);
  const rSize = new Float32Array(ringCount);
  const rColor = new Float32Array(ringCount * 3);
  for (let i = 0; i < ringCount; i++) {
    const ring = i % 2;
    rAng[i] = Math.random() * TAU;
    rRing[i] = ring;
    rOrder[i] = Math.random();
    rSeed[i] = Math.random();
    rSize[i] = rand(0.9, 2.1);
    const k = rand(0.82, 1.15);
    if (ring === 0) {
      rColor[i * 3] = 1.0 * k;
      rColor[i * 3 + 1] = 0.9 * k;
      rColor[i * 3 + 2] = 0.95 * k;
    } else {
      rColor[i * 3] = 1.0 * k;
      rColor[i * 3 + 1] = 0.82 * k;
      rColor[i * 3 + 2] = 0.92 * k;
    }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ringCount * 3), 3));
  rGeo.setAttribute('aAng', new THREE.BufferAttribute(rAng, 1));
  rGeo.setAttribute('aRing', new THREE.BufferAttribute(rRing, 1));
  rGeo.setAttribute('aOrder', new THREE.BufferAttribute(rOrder, 1));
  rGeo.setAttribute('aSeed', new THREE.BufferAttribute(rSeed, 1));
  rGeo.setAttribute('aSize', new THREE.BufferAttribute(rSize, 1));
  rGeo.setAttribute('aColor', new THREE.BufferAttribute(rColor, 3));
  const rMat = new THREE.ShaderMaterial({
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uRing: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 28.0 },
      uIntensity: { value: 1.15 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const rings = new THREE.Points(rGeo, rMat);
  rings.frustumCulled = false;
  rings.renderOrder = 4;
  rings.visible = false;
  group.add(rings);

  // 下方亮盘（水平椭圆光晕）
  const discMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: RADIAL_GLOW_FRAG,
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.86, 0.94) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 4.6), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 2.5;
  disc.renderOrder = 3;
  disc.visible = false;
  group.add(disc);

  // ---------- 炸散尘埃云 ----------
  const cloudCount = 4200;
  const cBase = new Float32Array(cloudCount * 3);
  const cColor = new Float32Array(cloudCount * 3);
  const cSize = new Float32Array(cloudCount);
  const cSeed = new Float32Array(cloudCount);
  const cPhase = new Float32Array(cloudCount);
  for (let i = 0; i < cloudCount; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * TAU;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const rr = Math.pow(Math.random(), 0.46);
    cBase[i * 3] = Math.cos(a) * s * rr;
    cBase[i * 3 + 1] = u * rr * 0.78;
    cBase[i * 3 + 2] = Math.sin(a) * s * rr;
    const pick = Math.random();
    if (pick < 0.62) {
      cColor[i * 3] = 1.0;
      cColor[i * 3 + 1] = 0.9;
      cColor[i * 3 + 2] = 0.95;
    } else if (pick < 0.88) {
      cColor[i * 3] = 1.0;
      cColor[i * 3 + 1] = 0.76;
      cColor[i * 3 + 2] = 0.88;
    } else {
      cColor[i * 3] = 0.92;
      cColor[i * 3 + 1] = 0.93;
      cColor[i * 3 + 2] = 1.0;
    }
    cSize[i] = rand(1.2, 2.7);
    cSeed[i] = Math.random();
    cPhase[i] = Math.random();
  }
  const cGeo = new THREE.BufferGeometry();
  cGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cloudCount * 3), 3));
  cGeo.setAttribute('aBase', new THREE.BufferAttribute(cBase, 3));
  cGeo.setAttribute('aColor', new THREE.BufferAttribute(cColor, 3));
  cGeo.setAttribute('aSize', new THREE.BufferAttribute(cSize, 1));
  cGeo.setAttribute('aSeed', new THREE.BufferAttribute(cSeed, 1));
  cGeo.setAttribute('aPhase', new THREE.BufferAttribute(cPhase, 1));
  const cMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uScatter: { value: 0 },
      uGather: { value: 0 },
      uFade: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 30.0 },
      uIntensity: { value: 1.55 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cloud = new THREE.Points(cGeo, cMat);
  cloud.frustumCulled = false;
  cloud.renderOrder = 2;
  cloud.visible = false;
  group.add(cloud);

  // 尘埃云中心柔光（增强云团体积感）
  const cloudGlowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: RADIAL_GLOW_FRAG,
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.8, 0.9) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cloudGlow = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 2.9), cloudGlowMat);
  cloudGlow.position.set(0, 3.95, 0);
  cloudGlow.renderOrder = 2;
  cloudGlow.visible = false;
  group.add(cloudGlow);

  const tmp = new THREE.Vector3();

  return {
    group,
    setPixelRatio(pr) {
      oMat.uniforms.uPixelRatio.value = pr;
      rMat.uniforms.uPixelRatio.value = pr;
      cMat.uniforms.uPixelRatio.value = pr;
    },
    update({ time, orb, ring, disc: discState, cloud: cloudState }) {
      // 光球、拖尾细线与星点簇
      oMat.uniforms.uTime.value = time;
      oMat.uniforms.uHead.value = orb.head;
      oMat.uniforms.uOpacity.value = orb.opacity;
      orbTrail.visible = orb.opacity > 0.001 && orb.head > 0.002;
      trailMat.uniforms.uTime.value = time;
      trailMat.uniforms.uProgress.value = orb.head;
      trailMat.uniforms.uOpacity.value = orb.opacity;
      trailLine.visible = orb.opacity > 0.001 && orb.head > 0.002;
      orbHead.visible = orb.opacity > 0.001;
      orbFlare.visible = orb.opacity > 0.001;
      if (orb.opacity > 0.001) {
        orbPath(Math.min(1, orb.head), tmp);
        orbHead.position.copy(tmp);
        orbFlare.position.copy(tmp);
        const pulse = 1 + 0.07 * Math.sin(time * 8.0);
        orbHead.scale.setScalar(pulse);
        orbFlare.scale.set(pulse * 1.05, 1, 1);
        headMat.uniforms.uOpacity.value = orb.opacity * (0.98 + 0.12 * Math.sin(time * 9.0));
        flareMat.uniforms.uOpacity.value = orb.opacity * 0.55;
      }

      // 螺旋粒子环与亮盘
      rMat.uniforms.uTime.value = time;
      rMat.uniforms.uRing.value = ring.progress;
      rMat.uniforms.uOpacity.value = ring.opacity;
      rings.visible = ring.opacity > 0.001 && ring.progress > 0.001;
      discMat.uniforms.uOpacity.value = discState * 1.7;
      disc.visible = discState > 0.001;

      // 尘埃云与云心柔光
      cMat.uniforms.uTime.value = time;
      cMat.uniforms.uScatter.value = cloudState.scatter;
      cMat.uniforms.uGather.value = cloudState.gather;
      cMat.uniforms.uFade.value = cloudState.fade;
      cloud.visible = cloudState.scatter > 0.001 && cloudState.fade > 0.001 && cloudState.gather < 0.999;
      const glowA = smoothstep(0.05, 0.6, cloudState.scatter) * (1 - smoothstep(0.05, 0.55, cloudState.gather)) * cloudState.fade;
      cloudGlowMat.uniforms.uOpacity.value = glowA * 0.52;
      cloudGlow.visible = glowA > 0.001;
    },
  };
}
