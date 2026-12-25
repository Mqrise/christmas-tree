import * as THREE from 'three';
import { SHOOT_FRAG } from '../shaders/sky.js';
import { GLOW_VERT } from '../shaders/particle.js';

// 群星流星：对象池 8 颗，随机时刻从夜空不同位置斜向划过（左右方向皆有）
export function createShootingStars() {
  const group = new THREE.Group();
  const POOL = 8;
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT,
      fragmentShader: SHOOT_FRAG,
      uniforms: { uOpacity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.visible = false;
    // 画在背景层之后（-4..-6），让流星能掠过山脊与夜空，又不遮挡圣诞树
    mesh.renderOrder = -3.5;
    group.add(mesh);
    pool.push({
      mesh,
      mat,
      active: false,
      t: 0,
      dur: 1.0,
      start: new THREE.Vector3(),
      dir: new THREE.Vector2(1, -0.5),
      len: 22,
      speed: 70,
    });
  }
  let nextSpawn = 0.6;

  function spawn() {
    const s = pool.find((p) => !p.active);
    if (!s) return;
    // 约 7 成向右下、3 成向左下，角度与速度随机
    const toLeft = Math.random() < 0.3;
    const slope = -0.24 - Math.random() * 0.62;
    if (toLeft) {
      s.dir.set(-Math.cos(slope), Math.sin(slope)).normalize();
    } else {
      s.dir.set(Math.cos(slope), Math.sin(slope)).normalize();
    }
    const x = -36 + Math.random() * 64;
    const y = 24 + Math.random() * 40;
    s.start.set(x, y, -120);
    s.len = 12 + Math.random() * 26;
    s.dur = 0.7 + Math.random() * 0.75;
    s.speed = 44 + Math.random() * 46;
    s.t = 0;
    s.active = true;
    s.mesh.visible = true;
    s.mesh.rotation.z = Math.atan2(s.dir.y, s.dir.x);
    s.mesh.scale.set(s.len, 0.3 + Math.random() * 0.34, 1);
  }

  return {
    group,
    update(dt, intensity = 1) {
      nextSpawn -= dt;
      if (nextSpawn <= 0) {
        spawn();
        // 偶尔连发，形成流星雨般的层次
        if (Math.random() < 0.38) spawn();
        nextSpawn = 0.62 + Math.random() * 1.45;
      }
      for (const s of pool) {
        if (!s.active) continue;
        s.t += dt;
        const p = s.t / s.dur;
        if (p >= 1) {
          s.active = false;
          s.mesh.visible = false;
          continue;
        }
        const dist = s.speed * s.t;
        s.mesh.position.set(s.start.x + s.dir.x * dist, s.start.y + s.dir.y * dist, s.start.z);
        s.mat.uniforms.uOpacity.value = Math.pow(Math.sin(p * Math.PI), 0.55) * intensity;
      }
    },
  };
}
