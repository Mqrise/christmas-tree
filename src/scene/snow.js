import * as THREE from 'three';
import { SNOW_VERT, SNOW_FRAG } from '../shaders/particle.js';

function rand(min, max) {
  return min + Math.random() * (max - min);
}

// 六臂雪花纹理（大雪花与螺旋洒落雪花共用）
export function makeFlakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.translate(32, 32);
  ctx.strokeStyle = 'rgba(255,255,255,0.98)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(210,228,255,0.9)';
  ctx.shadowBlur = 3;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -26);
    ctx.stroke();
    // 分枝
    ctx.lineWidth = 1.8;
    for (const [d, len] of [[-14, 8], [-20, 6]]) {
      ctx.beginPath();
      ctx.moveTo(0, d);
      ctx.lineTo(-len, d - len * 0.85);
      ctx.moveTo(0, d);
      ctx.lineTo(len, d - len * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

// 飞雪：3D 粒子在相机周围循环下落，包含大朵六臂雪花与细雪点
export function createSnow(maxCount = 3200) {
  const pos = new Float32Array(maxCount * 3);
  const base = new Float32Array(maxCount * 3);
  const size = new Float32Array(maxCount);
  const phase = new Float32Array(maxCount);
  const speed = new Float32Array(maxCount);
  const flake = new Float32Array(maxCount);
  for (let i = 0; i < maxCount; i++) {
    const isFlake = i < maxCount * 0.06;
    const x = rand(-24, 24);
    const y = rand(0, 24);
    const z = isFlake ? rand(-6, 11) : rand(-16, 13);
    base[i * 3] = x;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = z;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    flake[i] = isFlake ? 1 : 0;
    size[i] = isFlake ? rand(1.1, 2.0) : rand(0.62, 1.4) * (Math.random() < 0.14 ? 1.45 : 1.0);
    phase[i] = Math.random();
    speed[i] = isFlake ? rand(0.26, 0.6) : rand(0.5, 1.35);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aFlake', new THREE.BufferAttribute(flake, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: SNOW_VERT,
    fragmentShader: SNOW_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 26.0 },
      uMap: { value: makeFlakeTexture() },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;

  return {
    points,
    setCount(n) {
      geo.setDrawRange(0, Math.min(maxCount, n));
    },
    setPixelRatio(pr) {
      mat.uniforms.uPixelRatio.value = pr;
    },
    update(time) {
      mat.uniforms.uTime.value = time;
    },
  };
}
