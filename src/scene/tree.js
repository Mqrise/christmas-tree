import * as THREE from 'three';
import { TREE_VERT, TREE_FRAG, RIBBON_FX_VERT, RIBBON_FX_FRAG } from '../shaders/particle.js';
import { buildStripGeometry, createStripMaterial } from './strip.js';
import { makeFlakeTexture } from './snow.js';

export const TREE_H = 11.3;
const TREE_R = 4.8;
const TIERS = 13;
const BRANCHES = 13;
const TAU = Math.PI * 2;

// 两条螺旋光带参数：光带条带、光带特效、铃铛挂载点与顶星引领路径共用同一套曲线
const RIBBON_A = { turns: 5.8, phase: 0.55, yStart: 0.8, yEnd: 10.4 };
const RIBBON_B = { turns: 5.0, phase: 3.3, yStart: 0.95, yEnd: 10.0 };

// 光带上的采样点（与着色器中 ribbonPoint 保持一致），radialOffset 为沿径向向外的偏移
function ribbonPoint(t, def, out = new THREE.Vector3(), radialOffset = 0) {
  const y = def.yStart + t * (def.yEnd - def.yStart);
  const rad = TREE_R * Math.pow(Math.max(0, 1 - y / TREE_H), 0.9) * 0.72 + 0.2 + radialOffset;
  const ang = def.phase + t * def.turns * TAU;
  return out.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
}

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

function backOut(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 参考图式样的羽状杉树：每层 14 条长枝，主枝上生出细短侧枝，枝梢下垂散开；中轴冷白亮核
function buildTreeParticles(maxTotal) {
  const total = maxTotal;
  const position = new Float32Array(total * 3);
  const aColor = new Float32Array(total * 3);
  const aSize = new Float32Array(total);
  const aPhase = new Float32Array(total);
  const aSeed = new Float32Array(total);
  const aHeight = new Float32Array(total);
  const aDir = new Float32Array(total * 3);
  const aDust = new Float32Array(total * 3);

  const rnd = mulberry32(4242);
  let idx = 0;

  function push(px, py, pz, r, g, b, size, height) {
    position[idx * 3] = px;
    position[idx * 3 + 1] = py;
    position[idx * 3 + 2] = pz;
    aColor[idx * 3] = r;
    aColor[idx * 3 + 1] = g;
    aColor[idx * 3 + 2] = b;
    aSize[idx] = size;
    aPhase[idx] = rnd();
    aSeed[idx] = rnd();
    aHeight[idx] = clamp(height, 0, 0.99);

    // 爆散方向：向外、向上为主
    const a = rnd() * TAU;
    const radial = 0.35 + rnd() * 0.9;
    const dx = Math.cos(a) * radial;
    const dy = 0.35 + rnd() * 1.1;
    const dz = Math.sin(a) * radial;
    const len = Math.hypot(dx, dy, dz) || 1;
    const mag = 0.5 + rnd() * 0.9;
    aDir[idx * 3] = (dx / len) * mag;
    aDir[idx * 3 + 1] = (dy / len) * mag;
    aDir[idx * 3 + 2] = (dz / len) * mag;

    // 地面光尘落点：环绕树根的圆环
    const da = rnd() * TAU;
    const dr = 0.35 + Math.pow(rnd(), 0.7) * 4.4;
    aDust[idx * 3] = Math.cos(da) * dr;
    aDust[idx * 3 + 1] = 0.05 + rnd() * 0.2;
    aDust[idx * 3 + 2] = Math.sin(da) * dr;

    idx++;
  }

  // 预生成各层枝条参数
  const stepY = (TREE_H - 0.7) / TIERS;
  const tiers = [];
  const tierWeights = [];
  for (let k = 0; k < TIERS; k++) {
    const y0 = 0.34 + k * stepY;
    const tierR = TREE_R * Math.pow(1 - y0 / TREE_H, 0.92) * (0.9 + rnd() * 0.14);
    const list = [];
    for (let j = 0; j < BRANCHES; j++) {
      list.push({
        ang: (j / BRANCHES) * TAU + k * 0.62 + (rnd() - 0.5) * 0.34,
        len: tierR * (0.78 + rnd() * 0.28),
        lift: 0.08 + rnd() * 0.16,
        droop: 0.34 + rnd() * 0.36,
        sweep: 0.16 + rnd() * 0.2,
        y0,
      });
    }
    tiers.push(list);
    tierWeights.push(Math.pow(1 - k / TIERS, 0.62) + 0.12);
  }
  const weightSum = tierWeights.reduce((a, b) => a + b, 0);

  const coreCount = Math.floor(total * 0.035);
  for (let i = 0; i < total; i++) {
    if (i < coreCount) {
      // 冷白亮核：贴近中轴的明亮粒子柱
      const y = 0.4 + rnd() * (TREE_H - 1.0);
      const f = 0.03 + rnd() * 0.2;
      const rad = TREE_R * Math.pow(1 - y / TREE_H, 0.95) * f + (rnd() - 0.5) * 0.1;
      const ang = rnd() * TAU;
      const kk = 0.72 + rnd() * 0.34;
      push(Math.cos(ang) * rad, y, Math.sin(ang) * rad, 0.86 * kk, 0.93 * kk, 1.0 * kk, rand(0.9, 1.8), y / TREE_H);
      continue;
    }

    // 选层（底部更密）与枝条
    let pick = rnd() * weightSum;
    let k = 0;
    for (; k < TIERS - 1; k++) {
      pick -= tierWeights[k];
      if (pick <= 0) break;
    }
    const b = tiers[k][Math.floor(rnd() * BRANCHES)];
    const s = 0.04 + Math.pow(rnd(), 0.58) * 0.96;

    let ang;
    let r;
    let y;
    if (rnd() < 0.4) {
      // 侧枝：从主枝某处斜向伸出，短而细，末端同样下垂，形成羽状层次
      const sb = 0.12 + Math.pow(rnd(), 0.7) * 0.86;
      const sign = rnd() < 0.5 ? -1 : 1;
      ang = b.ang + sb * b.sweep + sign * (0.32 + rnd() * 0.34);
      const tl = (0.18 + rnd() * 0.34) * b.len * (1 - sb * 0.45);
      const ts = rnd();
      r = b.len * sb + tl * ts;
      const sy = b.y0 + 0.34 + Math.sin(sb * Math.PI) * b.lift - Math.pow(sb, 1.9) * b.droop;
      y = sy + 0.08 - ts * (0.14 + ts * 0.28) + (rnd() - 0.5) * 0.07;
    } else {
      // 主枝：先微扬、再随枝梢下垂
      ang = b.ang + s * b.sweep;
      r = b.len * s + (rnd() - 0.5) * 0.1;
      y = b.y0 + 0.34 + Math.sin(s * Math.PI) * b.lift - Math.pow(s, 1.9) * b.droop + (rnd() - 0.5) * 0.09;
    }
    const px = Math.cos(ang) * r;
    const pz = Math.sin(ang) * r;

    const tone = rnd();
    let cr;
    let cg;
    let cb;
    if (tone < 0.42) {
      cr = 0.8;
      cg = 0.89;
      cb = 1.0;
    } else if (tone < 0.72) {
      cr = 0.52;
      cg = 0.72;
      cb = 1.0;
    } else if (tone < 0.9) {
      cr = 0.34;
      cg = 0.52;
      cb = 0.95;
    } else if (tone < 0.95) {
      cr = 1.0;
      cg = 0.93;
      cb = 0.8;
    } else {
      cr = 1.0;
      cg = 0.82;
      cb = 0.52;
    }
    // 枝梢更亮
    const kk = (0.4 + 0.38 * rnd()) * (0.78 + 0.4 * s) * (s > 0.88 ? 1.18 : 1.0);
    const big = rnd() < 0.05;
    push(
      px,
      Math.max(0.32, y),
      pz,
      cr * kk,
      cg * kk,
      cb * kk,
      big ? rand(1.6, 2.3) : rand(0.72, 1.38),
      y / TREE_H
    );
  }

  return { total, position, aColor, aSize, aPhase, aSeed, aHeight, aDir, aDust };
}

// ---------- 画布纹理：顶端五角星 / 礼盒挂饰 / 雪花挂饰 / 树心光柱 / 爱心光晕 / 铃铛光晕 ----------
function makeStarTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;
  const outer = 162;
  const inner = 64;

  // 金色外晕
  const halo = ctx.createRadialGradient(cx, cy, 18, cx, cy, 212);
  halo.addColorStop(0, 'rgba(255,208,110,0.34)');
  halo.addColorStop(0.38, 'rgba(255,186,84,0.14)');
  halo.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 512, 512);

  const starPts = [];
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    starPts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
  }

  // 立体切面：每个角拆成明暗两半，形成金属折面质感
  for (let i = 0; i < 10; i++) {
    const p1 = starPts[i];
    const p2 = starPts[(i + 1) % 10];
    const bright = i % 2 === 0;
    const g = ctx.createLinearGradient(cx, cy, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
    if (bright) {
      g.addColorStop(0, '#fffbe8');
      g.addColorStop(0.42, '#ffe08a');
      g.addColorStop(1, '#f0a92c');
    } else {
      g.addColorStop(0, '#ffedb4');
      g.addColorStop(0.5, '#f6b942');
      g.addColorStop(1, '#c9801a');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.fill();
  }

  // 折面棱线：从中心向外角辐射的细亮线
  ctx.save();
  ctx.strokeStyle = 'rgba(255,248,214,0.55)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i += 2) {
    const [x, y] = starPts[i];
    ctx.beginPath();
    ctx.moveTo(cx + (x - cx) * 0.16, cy + (y - cy) * 0.16);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.restore();

  const path = new Path2D();
  starPts.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  path.closePath();

  // 内五边形折线
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const [x, y] = starPts[i * 2 + 1];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,244,200,0.9)';
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255,196,90,0.95)';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.restore();

  // 金色发光描边（外发光 + 内层亮金细线）
  ctx.save();
  ctx.shadowColor = 'rgba(255,198,96,0.95)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#fff6d6';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.stroke(path);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,222,140,0.95)';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.restore();

  // 金粉颗粒
  const rnd = mulberry32(77);
  for (let i = 0; i < 52; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.pow(rnd(), 0.6) * outer * 0.74;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const s = 0.8 + rnd() * 2.4;
    ctx.globalAlpha = 0.3 + rnd() * 0.6;
    ctx.fillStyle = rnd() < 0.7 ? 'rgba(255,246,206,0.95)' : 'rgba(255,206,110,0.95)';
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 中心亮核 + 四芒星芒
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 46);
  core.addColorStop(0, 'rgba(255,255,246,0.98)');
  core.addColorStop(0.35, 'rgba(255,236,178,0.72)');
  core.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,250,230,0.98)';
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(-46, 0);
    ctx.quadraticCurveTo(0, -5.5, 46, 0);
    ctx.quadraticCurveTo(0, 5.5, -46, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGiftIconTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(240,246,255,0.95)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(200,220,255,0.9)';
  ctx.shadowBlur = 8;
  // 盒身
  ctx.strokeRect(26, 48, 76, 58);
  // 盒盖
  ctx.strokeRect(20, 34, 88, 16);
  // 丝带
  ctx.beginPath();
  ctx.moveTo(64, 34);
  ctx.lineTo(64, 106);
  ctx.stroke();
  // 蝴蝶结
  ctx.beginPath();
  ctx.ellipse(50, 24, 13, 9, -0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(78, 24, 13, 9, 0.5, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 雪花挂饰：白色六臂雪花（参考图树上的雪花细节）
function makeSnowflakeIconTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);
  ctx.strokeStyle = 'rgba(236,244,255,0.96)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(190,215,255,0.95)';
  ctx.shadowBlur = 6;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -48);
    ctx.stroke();
    ctx.lineWidth = 4;
    for (const [d, len] of [[-24, 14], [-36, 10]]) {
      ctx.beginPath();
      ctx.moveTo(0, d);
      ctx.lineTo(-len, d - len * 0.8);
      ctx.moveTo(0, d);
      ctx.lineTo(len, d - len * 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCoreGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 128, 2, 64, 128, 120);
  g.addColorStop(0, 'rgba(190,215,255,0.75)');
  g.addColorStop(0.4, 'rgba(140,175,255,0.3)');
  g.addColorStop(1, 'rgba(100,140,255,0)');
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(0.42, 1.0);
  ctx.translate(-64, -128);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture(rgb) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},0.9)`);
  g.addColorStop(0.28, `rgba(${rgb},0.42)`);
  g.addColorStop(0.62, `rgba(${rgb},0.12)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 铃铛轮廓：圆顶 + 收腰 + 外翻铃口（Lathe 旋转体）
function makeBellGeometry() {
  const pts = [
    new THREE.Vector2(0.05, 0.56),
    new THREE.Vector2(0.17, 0.54),
    new THREE.Vector2(0.26, 0.46),
    new THREE.Vector2(0.31, 0.34),
    new THREE.Vector2(0.33, 0.18),
    new THREE.Vector2(0.36, 0.04),
    new THREE.Vector2(0.41, -0.1),
    new THREE.Vector2(0.45, -0.18),
    new THREE.Vector2(0.43, -0.22),
  ];
  return new THREE.LatheGeometry(pts, 22);
}

function buildRibbon({ turns, phase, yStart, yEnd, core, edge, width, intensity }) {
  const N = 440;
  const samples = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    samples.push({
      p: ribbonPoint(t, { turns, phase, yStart, yEnd }),
      t,
      w: width * (0.78 + 0.44 * Math.sin(t * Math.PI)),
    });
  }
  const geo = buildStripGeometry(samples);
  const { mat } = createStripMaterial({ core, edge, intensity, width: 1.0, sparkle: 1.0, headGlow: 1.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, mat, def: { turns, phase, yStart, yEnd } };
}

// 螺旋光带特效粒子：串灯光珠 + 沿光带实时洒落的雪花与光点
function buildRibbonFX(ribbonDefs, flakeTex) {
  const counts = [
    { beads: 520, flakes: 340, sparkles: 300 },
    { beads: 300, flakes: 200, sparkles: 180 },
  ];
  const total = counts.reduce((a, c) => a + c.beads + c.flakes + c.sparkles, 0);
  const pos = new Float32Array(total * 3);
  const aKind = new Float32Array(total);
  const aT = new Float32Array(total);
  const aPhase = new Float32Array(total);
  const aSeed = new Float32Array(total);
  const aSize = new Float32Array(total);
  const aColor = new Float32Array(total * 3);
  const aRibbonDef = new Float32Array(total * 3);
  const aRibbonRange = new Float32Array(total * 2);

  let i = 0;
  const put = (kind, t, phase, seed, size, r, g, b, def) => {
    aKind[i] = kind;
    aT[i] = t;
    aPhase[i] = phase;
    aSeed[i] = seed;
    aSize[i] = size;
    aColor[i * 3] = r;
    aColor[i * 3 + 1] = g;
    aColor[i * 3 + 2] = b;
    aRibbonDef[i * 3] = def.turns;
    aRibbonDef[i * 3 + 1] = def.phase;
    aRibbonDef[i * 3 + 2] = def.yStart;
    aRibbonRange[i * 2] = def.yEnd;
    aRibbonRange[i * 2 + 1] = 1.0;
    i++;
  };

  ribbonDefs.forEach((def, ri) => {
    const c = counts[ri];
    // 0：光带上的串灯光珠（暖金与亮白混合）
    for (let k = 0; k < c.beads; k++) {
      const warm = Math.random() < 0.72;
      const big = Math.random() < 0.15;
      put(
        0,
        Math.random(),
        Math.random(),
        Math.random(),
        big ? rand(1.05, 1.5) : rand(0.58, 0.98),
        warm ? 1.0 : 1.0,
        warm ? 0.84 : 0.96,
        warm ? 0.52 : 0.86,
        def
      );
    }
    // 1：实时洒落的六臂雪花（冰白为主，少量暖金）
    for (let k = 0; k < c.flakes; k++) {
      const warm = Math.random() < 0.22;
      put(
        1,
        Math.random(),
        Math.random(),
        Math.random(),
        rand(1.3, 2.3),
        warm ? 1.0 : 0.84,
        warm ? 0.88 : 0.93,
        warm ? 0.68 : 1.0,
        def
      );
    }
    // 2：洒落的细碎光点
    for (let k = 0; k < c.sparkles; k++) {
      const warm = Math.random() < 0.65;
      put(
        2,
        Math.random(),
        Math.random(),
        Math.random(),
        rand(0.45, 0.86),
        warm ? 1.0 : 0.86,
        warm ? 0.84 : 0.94,
        warm ? 0.52 : 1.0,
        def
      );
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
  geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
  geo.setAttribute('aRibbonDef', new THREE.BufferAttribute(aRibbonDef, 3));
  geo.setAttribute('aRibbonRange', new THREE.BufferAttribute(aRibbonRange, 2));

  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_FX_VERT,
    fragmentShader: RIBBON_FX_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 40.0 },
      uFlakeMap: { value: flakeTex },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3.5;
  return { points, mat };
}

export function createTree(maxTotal = 15000) {
  const group = new THREE.Group();
  // 自旋组：粒子树体、光带、挂饰、顶星绕树轴整体缓慢旋转；树心光柱、灯光、爱心光晕不随自旋
  const spin = new THREE.Group();
  group.add(spin);

  // ---------- 粒子树体 ----------
  const data = buildTreeParticles(maxTotal);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(data.aColor, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(data.aSize, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(data.aPhase, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(data.aSeed, 1));
  geo.setAttribute('aHeight', new THREE.BufferAttribute(data.aHeight, 1));
  geo.setAttribute('aDir', new THREE.BufferAttribute(data.aDir, 3));
  geo.setAttribute('aDust', new THREE.BufferAttribute(data.aDust, 3));

  const treeMat = new THREE.ShaderMaterial({
    vertexShader: TREE_VERT,
    fragmentShader: TREE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uGrow: { value: 0 },
      uBurst: { value: 0 },
      uGround: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 40.0 },
      uIntensity: { value: 0.86 },
      uHeartA: { value: 0 },
      uHeartB: { value: 0 },
      uHeartC: { value: 0 },
      uHeartBeat: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(geo, treeMat);
  particles.frustumCulled = false;
  particles.renderOrder = 2;
  spin.add(particles);

  // 树心柔光柱（增强通透感）
  const coreMat = new THREE.MeshBasicMaterial({
    map: makeCoreGlowTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const coreGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 12.2), coreMat);
  coreGlow.position.set(0, 5.65, -0.7);
  coreGlow.renderOrder = 1;
  group.add(coreGlow);

  // ---------- 金色螺旋光带（连续发光细条带，自下而上描出） ----------
  const ribbonA = buildRibbon({
    turns: 5.8,
    phase: 0.55,
    yStart: 0.8,
    yEnd: 10.4,
    core: [1.0, 0.88, 0.62],
    edge: [1.0, 0.56, 0.22],
    width: 0.034,
    intensity: 1.15,
  });
  const ribbonB = buildRibbon({
    turns: 5.0,
    phase: 3.3,
    yStart: 0.95,
    yEnd: 10.0,
    core: [1.0, 0.92, 0.74],
    edge: [1.0, 0.68, 0.36],
    width: 0.027,
    intensity: 0.82,
  });
  spin.add(ribbonA.mesh, ribbonB.mesh);

  // 螺旋光带特效：串灯光珠 + 实时洒落的雪花与光点
  const ribbonFX = buildRibbonFX([ribbonA.def, ribbonB.def], makeFlakeTexture());
  spin.add(ribbonFX.points);

  // ---------- 多色铃铛挂饰（红 / 金 / 银混合，各自呼吸发光闪烁） ----------
  const ornaments = [];
  const bellGeo = makeBellGeometry();
  const clapperGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const capGeo = new THREE.TorusGeometry(0.11, 0.045, 8, 14);
  const clapperMat = new THREE.MeshPhongMaterial({ color: 0xd9a441, emissive: 0x3a2408, specular: 0xfff0c0, shininess: 100 });
  const bellGlowTex = makeGlowTexture('255,255,255');

  // 三种铃铛配色：红（热烈）、金（暖亮）、银（清冷）
  const BELL_TYPES = [
    { color: 0xd6222f, emissive: 0x6a0810, specular: 0xffe9e9, glow: 0xff6a72 },
    { color: 0xf2a92e, emissive: 0x6e3c06, specular: 0xfff6d6, glow: 0xffcf7a },
    { color: 0xe2ebf8, emissive: 0x36466a, specular: 0xffffff, glow: 0xd8e6ff },
  ];
  // 红 / 金 / 银交错分布，让螺旋环上多种颜色混合
  const typeSeq = [0, 1, 0, 2, 0, 1, 0, 0, 1, 0, 2, 1, 0, 0, 1, 0];
  const bellCount = typeSeq.length;
  for (let i = 0; i < bellCount; i++) {
    // 铃铛挂在两条螺旋光带上：随光带自下而上描出时被光环带着升起
    const def = i % 2 === 0 ? RIBBON_A : RIBBON_B;
    const k = Math.floor(i / 2);
    const t = 0.07 + (k / 7) * 0.86;
    const base = ribbonPoint(t, def, new THREE.Vector3(), 0.22);
    const type = BELL_TYPES[typeSeq[i]];
    const g = new THREE.Group();

    const mat = new THREE.MeshPhongMaterial({
      color: type.color,
      emissive: type.emissive,
      emissiveIntensity: 0.5,
      specular: type.specular,
      shininess: 120,
    });
    const bell = new THREE.Mesh(bellGeo, mat);
    g.add(bell);

    const clapper = new THREE.Mesh(clapperGeo, clapperMat);
    clapper.position.y = -0.27;
    g.add(clapper);

    const cap = new THREE.Mesh(capGeo, clapperMat);
    cap.position.y = 0.56;
    g.add(cap);

    // 铃铛周围的柔光晕（随闪烁呼吸）
    const glowMat = new THREE.SpriteMaterial({
      map: bellGlowTex,
      color: type.glow,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(1.9);
    g.add(glow);

    g.position.copy(base);
    g.scale.setScalar(0.001);
    g.visible = false;
    spin.add(g);

    const a = Math.random() * TAU;
    ornaments.push({
      obj: g,
      base,
      radius: rand(0.36, 0.48),
      dir: new THREE.Vector3(Math.cos(a) * 0.8, 0.7 + Math.random() * 0.6, Math.sin(a) * 0.8).normalize(),
      th: base.y / TREE_H,
      t,
      phase: Math.random() * TAU,
      seed: Math.random(),
      speed: rand(1.4, 2.6),
      isBell: true,
      isSprite: false,
      mat,
      glowMat,
      glow,
    });
  }

  // 白色线框礼盒小挂饰（参考图树上细节）
  const giftIconMat = new THREE.SpriteMaterial({
    map: makeGiftIconTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const iconDefs = [
    { ang: 2.15, y: 3.35 },
    { ang: 4.95, y: 5.5 },
    { ang: 0.55, y: 6.9 },
  ];
  for (const d of iconDefs) {
    const radius = TREE_R * Math.pow(1 - d.y / TREE_H, 0.9) * 0.98 + 0.3;
    const base = new THREE.Vector3(Math.cos(d.ang) * radius, d.y, Math.sin(d.ang) * radius);
    const sp = new THREE.Sprite(giftIconMat);
    sp.position.copy(base);
    sp.scale.setScalar(0.001);
    sp.visible = false;
    spin.add(sp);
    const a = Math.random() * TAU;
    ornaments.push({
      obj: sp,
      base,
      radius: 0.46,
      dir: new THREE.Vector3(Math.cos(a) * 0.8, 0.7 + Math.random() * 0.5, Math.sin(a) * 0.8).normalize(),
      th: d.y / TREE_H,
      phase: Math.random() * TAU,
      seed: Math.random(),
      isSprite: true,
    });
  }

  // 雪花挂饰（白色六臂雪花）
  const snowflakeMat = new THREE.SpriteMaterial({
    map: makeSnowflakeIconTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const flakeDefs = [
    { ang: 0.34, y: 8.85, size: 0.62 },
    { ang: 2.95, y: 6.65, size: 0.68 },
    { ang: 4.35, y: 4.75, size: 0.6 },
    { ang: 1.15, y: 3.25, size: 0.54 },
  ];
  for (const d of flakeDefs) {
    const radius = TREE_R * Math.pow(1 - d.y / TREE_H, 0.9) * 0.98 + 0.36;
    const base = new THREE.Vector3(Math.cos(d.ang) * radius, d.y, Math.sin(d.ang) * radius);
    const sp = new THREE.Sprite(snowflakeMat);
    sp.position.copy(base);
    sp.scale.setScalar(0.001);
    sp.visible = false;
    spin.add(sp);
    const a = Math.random() * TAU;
    ornaments.push({
      obj: sp,
      base,
      radius: d.size,
      dir: new THREE.Vector3(Math.cos(a) * 0.8, 0.7 + Math.random() * 0.5, Math.sin(a) * 0.8).normalize(),
      th: d.y / TREE_H,
      phase: Math.random() * TAU,
      seed: Math.random(),
      isSprite: true,
    });
  }

  // 挂饰光照（场景其余材质均不受光）
  group.add(new THREE.AmbientLight(0x8899cc, 1.5));
  const dirLight = new THREE.DirectionalLight(0xfff4e0, 1.8);
  dirLight.position.set(3, 8, 8);
  group.add(dirLight);
  const pointLight = new THREE.PointLight(0xffd9a0, 7, 16, 2);
  pointLight.position.set(0, 4.5, 3);
  group.add(pointLight);

  // ---------- 顶端金色五角星（立体折面 + 金色发光描边 + 内五边形折线 + 金粉 + 亮核星芒） ----------
  const starMat = new THREE.SpriteMaterial({
    map: makeStarTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const starSprite = new THREE.Sprite(starMat);
  const STAR_TOP = new THREE.Vector3(0, TREE_H - 0.3, 0);
  const starRide = new THREE.Vector3();
  starSprite.position.copy(STAR_TOP);
  starSprite.scale.setScalar(0.001);
  starSprite.visible = false;
  starSprite.renderOrder = 4;
  spin.add(starSprite);
  const STAR_BASE = 2.15;

  // ---------- 爱心光晕（心跳阶段显现） ----------
  const heartGlowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture('255,96,132'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const heartGlow = new THREE.Sprite(heartGlowMat);
  heartGlow.position.set(0, 5.45, -1.4);
  heartGlow.scale.setScalar(10);
  heartGlow.visible = false;
  heartGlow.renderOrder = 1;
  group.add(heartGlow);

  // 铃铛被光带头部依次带起的进度阈值（ribbon 进度 0..1），用于同步播放铃音
  const bellThresholds = ornaments
    .filter((o) => o.isBell)
    .map((o) => o.t / 1.14)
    .sort((a, b) => a - b);

  return {
    group,
    particles,
    bellThresholds,
    setParticleCount(n) {
      geo.setDrawRange(0, Math.min(data.total, Math.max(500, n)));
    },
    setPixelRatio(pr) {
      treeMat.uniforms.uPixelRatio.value = pr;
      ribbonFX.mat.uniforms.uPixelRatio.value = pr;
    },
    update({
      time,
      grow,
      burst,
      ground = 0,
      ribbon = 0,
      ribbonOn = 0,
      star = 0,
      orn = 0,
      heartA = 0,
      heartB = 0,
      heartC = 0,
      heartBeat = 0,
      spinAngle = 0,
    }) {
      spin.rotation.y = spinAngle;
      treeMat.uniforms.uTime.value = time;
      treeMat.uniforms.uGrow.value = grow;
      treeMat.uniforms.uBurst.value = burst;
      treeMat.uniforms.uGround.value = ground;
      treeMat.uniforms.uHeartA.value = heartA;
      treeMat.uniforms.uHeartB.value = heartB;
      treeMat.uniforms.uHeartC.value = heartC;
      treeMat.uniforms.uHeartBeat.value = heartBeat;

      // 树心柔光柱：等树接近长成后再显现，避免生长中段在暗场露出光柱；爱心阶段隐藏
      const heartK = smoothstep(0.0, 0.4, heartA) * (1 - smoothstep(0.6, 1.0, heartC));
      coreMat.opacity =
        0.15 * smoothstep(0.55, 0.98, grow) * (1 - smoothstep(0.5, 1, burst)) * (1 - heartK);

      // 光带与光带特效（串灯光珠 + 实时洒落雪花）
      for (const rb of [ribbonA, ribbonB]) {
        rb.mat.uniforms.uTime.value = time;
        rb.mat.uniforms.uProgress.value = ribbon;
        rb.mat.uniforms.uOpacity.value = ribbonOn;
        rb.mesh.visible = ribbonOn > 0.001;
      }
      ribbonFX.mat.uniforms.uTime.value = time;
      ribbonFX.mat.uniforms.uProgress.value = ribbon;
      ribbonFX.mat.uniforms.uOpacity.value = ribbonOn;
      ribbonFX.points.visible = ribbonOn > 0.001;

      // 雪花挂饰缓慢旋转
      snowflakeMat.rotation = time * 0.14;

      // 挂饰：铃铛随光带升起并呼吸闪烁 / 线框礼盒与雪花挂饰随后弹出
      const ribbonOnK = clamp(ribbonOn, 0, 1);
      for (const o of ornaments) {
        if (burst > 0.0001) {
          const outE = smoothstep(0, 0.6, burst);
          o.obj.position.copy(o.base).addScaledVector(o.dir, outE * (2.5 + o.seed * 3.6));
          o.obj.position.y -= burst * burst * (2.0 + o.seed * 2.6);
          const s = 1 - smoothstep(0.45, 0.95, burst);
          o.obj.visible = s > 0.001;
          o.obj.scale.setScalar(o.radius * s);
        } else if (o.isBell) {
          // 铃铛挂在螺旋光带上：光带头部经过时被光环带着升起，不单独闪现
          const reveal = clamp((ribbon * 1.14 - o.t) / 0.045, 0, 1);
          const vis = reveal * ribbonOnK;
          o.obj.visible = vis > 0.001;
          if (o.obj.visible) {
            o.obj.position.copy(o.base);
            o.obj.position.y += Math.sin(time * 1.3 + o.phase) * 0.035;
            const pop = backOut(reveal);
            o.obj.scale.setScalar(o.radius * pop * ribbonOnK * (1 + 0.05 * Math.sin(time * 2.2 + o.phase)));
            const tw = Math.pow(0.5 + 0.5 * Math.sin(time * o.speed + o.phase), 3);
            const tw2 = 0.5 + 0.5 * Math.sin(time * o.speed * 2.3 + o.phase * 1.7);
            o.mat.emissiveIntensity = 0.3 + 1.25 * tw + 0.25 * tw2;
            o.glowMat.opacity = vis * (0.07 + 0.38 * tw);
            o.glow.scale.setScalar(1.15 + 0.65 * tw);
          }
        } else {
          const p = clamp((orn * 1.12 - o.th * 1.02) / 0.07, 0, 1);
          o.obj.visible = p > 0.001;
          o.obj.position.copy(o.base);
          if (p > 0.001) {
            const pop = backOut(p);
            o.obj.scale.setScalar(o.radius * pop);
          }
        }
      }

      // 顶星：光带螺旋上升时位于光带头部引领上升，到达树顶后常亮
      let starScale = 0;
      let starPos = null;
      if (burst > 0.0001) {
        starScale = 1 - smoothstep(0, 0.22, burst);
      } else if (star > 0.001) {
        starScale = backOut(clamp(star, 0, 1));
      } else if (ribbonOn > 0.001 && ribbon > 0.0001 && ribbon < 0.999) {
        const t = clamp(ribbon * 1.14, 0, 1);
        ribbonPoint(t, RIBBON_A, starRide, 0.04);
        starRide.y += 0.16;
        // 光带描完时平滑过渡到树顶最终位置
        starRide.lerp(STAR_TOP, smoothstep(0.88, 1.0, ribbon));
        starPos = starRide;
        starScale = smoothstep(0.0, 0.07, ribbon) * (0.76 + 0.24 * smoothstep(0.45, 1.0, ribbon));
      }
      starSprite.visible = starScale > 0.001;
      if (starSprite.visible) {
        starSprite.position.copy(starPos || STAR_TOP);
        const breathe = 1 + 0.05 * Math.sin(time * 2.4);
        starSprite.scale.setScalar(STAR_BASE * starScale * breathe);
      }

      // 爱心光晕：随心跳脉动
      const glowK = smoothstep(0.0, 0.6, heartB) * (1 - smoothstep(0.0, 0.75, heartC));
      heartGlow.visible = glowK > 0.002;
      if (heartGlow.visible) {
        heartGlowMat.opacity = glowK * (0.2 + 0.34 * heartBeat);
        heartGlow.scale.setScalar(10.5 * (0.55 + 0.45 * glowK) * (1 + 0.07 * heartBeat));
      }
    },
  };
}
