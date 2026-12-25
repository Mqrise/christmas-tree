import * as THREE from 'three';
import './style.css';
import { StageRenderer } from './core/renderer.js';
import { Timeline } from './core/timeline.js';
import { AudioEngine } from './core/audio.js';
import { InputController } from './core/input.js';
import { createSky } from './scene/sky.js';
import { createShootingStars } from './scene/shootingStar.js';
import { createLandscape } from './scene/landscape.js';
import { createBackdrop } from './scene/backdrop.js';
import { createSnow } from './scene/snow.js';
import { createTree, TREE_H } from './scene/tree.js';
import { createGift } from './scene/gift.js';
import { createDust } from './scene/dust.js';
import { createModal } from './ui/modal.js';
import { createOverlay } from './ui/overlay.js';
import { pickGuide, pickConfession } from './ui/poem.js';
import bgmUrl from './assets/audio/xmas-bgm.mp3';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

// 心跳波形：每拍「咚—咚」两下，用于爱心缩放与发光
function heartbeatWave(t) {
  const ph = ((t * 1.1) % 1 + 1) % 1;
  const b1 = Math.exp(-Math.pow((ph - 0.12) / 0.06, 2));
  const b2 = Math.exp(-Math.pow((ph - 0.32) / 0.07, 2)) * 0.6;
  return Math.min(1, b1 + b2);
}

// 最终构图镜头（对齐参考图：树占满画面高度，两侧小屋与雪松入镜）
// dist 会随画面宽高比在 resize() 中自适应，竖屏时拉远镜头保证整棵树与两侧景入镜
const FINAL_CAM = { dist: 12.3, theta: 0, elev: 0.05, targetY: 5.45 };
// 开场礼盒镜头（对齐视频 0.75s：礼盒位于画面中下部，大小适中）
const GIFT_CAM = { dist: 8.6, theta: -0.1, elev: 0.12, targetY: 2.62 };

function main() {
  const canvas = document.getElementById('stage');
  const audio = new AudioEngine();
  audio.preloadMusic(bgmUrl);

  // 移动端音频解锁：任意触摸/点击/按键都尝试恢复音频（浏览器要求必须在用户手势内）
  const tryUnlockAudio = () => audio.unlock();
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, tryUnlockAudio, { passive: true });
  });
  // 微信内置浏览器：JSBridge 就绪后再尝试恢复一次
  const onWeChatReady = () => audio.resume();
  if (window.WeixinJSBridge) onWeChatReady();
  else document.addEventListener('WeixinJSBridgeReady', onWeChatReady, false);

  let startShow = null;
  let pendingName = null;
  createModal({
    onStart: (name) => {
      audio.unlock();
      // 点击开始即播放背景音乐（默认即「点缀音效」模式）
      audio.startMusic();
      if (startShow) startShow(name);
      else pendingName = name;
    },
  });

  // 延后到首屏绘制后再初始化 3D 场景，让姓名弹窗立即可见、可输入
  const boot = () => {
    let stageRenderer;
    try {
      stageRenderer = new StageRenderer(canvas, { onTierChange: applyTier });
    } catch (err) {
      document.getElementById('fallback').hidden = false;
      document.getElementById('modal').style.display = 'none';
      return;
    }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900);

  const sky = createSky();
  const shootingStars = createShootingStars();
  const landscape = createLandscape();
  const backdrop = createBackdrop();
  // 按初始画质档位分配粒子上限，移动端减少启动时的粒子构建耗时
  const snow = createSnow(stageRenderer.tier.snow);
  const tree = createTree(stageRenderer.tier.treeTotal);
  const gift = createGift();
  const dust = createDust();
  scene.add(
    sky.group,
    shootingStars.group,
    landscape.group,
    backdrop.group,
    snow.points,
    tree.group,
    gift.group,
    gift.extras,
    dust.group
  );

  // ---------- 全局状态 ----------
  const S = {
    name: '',
    heart: false,
    heartA: 0,
    heartB: 0,
    heartC: 0,
    heartPulse: 0,
    heartBeat: 0,
    grow: 0,
    burst: 0,
    ground: 0,
    ribbon: 0,
    ribbonOn: 0,
    star: 0,
    orn: 0,
    orbHead: 0,
    orbOpacity: 0,
    ringProgress: 0,
    ringOpacity: 0,
    disc: 0,
    scatter: 0,
    gather: 0,
    dustFade: 0,
    bloomBoost: 0,
    flash: 0,
    shake: 0,
    poolGlow: 0,
    auroraK: 1,
    reveal: 0,
  };

  const camTarget = { ...GIFT_CAM };
  const camCur = { ...camTarget };
  let time = 0;
  // 圣诞树自旋角（弧度）：TITLE 起缓慢右转，ALIVE 保持慢速自转；爱心流程中回正
  let spinAngle = 0;
  let paused = false;
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let ornFired = 0;
  let aliveHintT = 0;
  let aliveHintShown = false;
  let beatTick = -1;

  const overlay = createOverlay({
    onReplay: () => replay(),
    onToggleSound: (muted) => {
      audio.setMuted(muted);
      if (muted) overlay.hideAudioHint();
    },
    onModeChange: (mode) => audio.setMode(mode),
    mode: audio.mode,
  });
  overlay.setMuted(audio.muted);
  audio.onRunning = () => overlay.hideAudioHint();

  const input = new InputController(canvas, {
    onTap: (x, y) => {
      const st = timeline.currentName;
      if (st === 'ALIVE' && tapOnTree(x, y)) {
        timeline.go('BURST');
      }
    },
  });

  // ---------- 画质档位 ----------
  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    camera.aspect = viewW / viewH;
    camera.updateProjectionMatrix();
    // 宽高比越窄，镜头越远，保证树宽占画面约 80% 以内且留出标题空间
    FINAL_CAM.dist = 12.3 * clamp(1.6 / camera.aspect, 1, 1.5);
    stageRenderer.setSize(viewW, viewH);
    const pr = stageRenderer.renderer.getPixelRatio();
    sky.setPixelRatio(pr);
    snow.setPixelRatio(pr);
    tree.setPixelRatio(pr);
    dust.setPixelRatio(pr);
  }

  function applyTier(tier) {
    snow.setCount(tier.snow);
    tree.setParticleCount(tier.treeTotal);
    resize();
  }

  // ---------- 镜头 ----------
  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 3.0);
    camCur.dist += (camTarget.dist - camCur.dist) * k;
    camCur.theta += (camTarget.theta - camCur.theta) * k;
    camCur.elev += (camTarget.elev - camCur.elev) * k;
    camCur.targetY += (camTarget.targetY - camCur.targetY) * k;

    const theta = camCur.theta + input.theta;
    const elev = clamp(camCur.elev + input.phi, 0.03, 0.78);
    const d = camCur.dist;
    camera.position.set(
      Math.sin(theta) * Math.cos(elev) * d,
      camCur.targetY + Math.sin(elev) * d,
      Math.cos(theta) * Math.cos(elev) * d
    );
    if (S.shake > 0.001) {
      camera.position.x += Math.sin(time * 71) * 0.14 * S.shake;
      camera.position.y += Math.cos(time * 63) * 0.12 * S.shake;
    }
    camera.lookAt(0, camCur.targetY, 0);
  }

  function tapOnTree(x, y) {
    const v = new THREE.Vector3();
    v.set(0, 0.3, 0).project(camera);
    const bx = (v.x * 0.5 + 0.5) * viewW;
    const by = (-v.y * 0.5 + 0.5) * viewH;
    v.set(0, TREE_H + 1.4, 0).project(camera);
    const tx = (v.x * 0.5 + 0.5) * viewW;
    const ty = (-v.y * 0.5 + 0.5) * viewH;
    const halfW = Math.min(viewW, viewH) * 0.3;
    const cx = (bx + tx) / 2;
    return x > cx - halfW && x < cx + halfW && y > ty - 24 && y < by + 32;
  }

  function resetShowState() {
    S.grow = 0;
    S.burst = 0;
    S.ground = 0;
    S.ribbon = 0;
    S.ribbonOn = 0;
    S.star = 0;
    S.orn = 0;
    S.orbHead = 0;
    S.orbOpacity = 0;
    S.ringProgress = 0;
    S.ringOpacity = 0;
    S.disc = 0;
    S.scatter = 0;
    S.gather = 0;
    S.dustFade = 0;
    S.bloomBoost = 0;
    S.flash = 0;
    S.shake = 0;
    S.poolGlow = 0;
    S.auroraK = 1;
    S.reveal = 0;
    S.heartA = 0;
    S.heartB = 0;
    S.heartC = 0;
    S.heartPulse = 0;
    S.heartBeat = 0;
    spinAngle = 0;
    aliveHintT = 0;
    aliveHintShown = false;
    backdrop.setOpacity(0);
    landscape.setOpacity(0);
    sky.setDim(1);
  }

  function camGift() {
    camTarget.dist = GIFT_CAM.dist;
    camTarget.theta = GIFT_CAM.theta;
    camTarget.elev = GIFT_CAM.elev;
    camTarget.targetY = GIFT_CAM.targetY;
  }

  // ---------- 时间线（节拍对齐参考视频，礼盒自动开启） ----------
  const timeline = new Timeline();
  // heart：仅当输入的名字为「婉婷」时为 true，进入专属的圆盘 → 心跳爱心 → 回归圣诞树流程
  const ctx = { audio, overlay, tree, S, timeline, regrow: false, heart: false };

  timeline.add('MODAL', {
    enter(c) {
      c.overlay.hideAlive();
      c.overlay.hideHint();
      c.overlay.hidePoemPanel();
      c.overlay.resetText();
      resetShowState();
      c.regrow = false;
      gift.reset();
    },
    update() {
      gift.idle(time);
      camGift();
    },
  });

  timeline.add('GIFT_CLOSED', {
    duration: 1.2,
    next: 'GIFT_OPENING',
    enter(c) {
      c.overlay.hideHint();
      c.overlay.resetText();
      c.overlay.showPoemPanel();
      c.audio.giftLand();
      c.regrow = false;
      gift.reset();
      resetShowState();
    },
    update(t, dt) {
      const p = clamp(t / 0.38, 0, 1);
      if (p < 1) gift.dropIn(easeOutCubic(p));
      else gift.idle(time);
      // 礼盒顶部的光球轻轻脉动（视频 0.75s 画面）
      S.orbHead = 0;
      S.orbOpacity = 0.78 + 0.2 * Math.sin(time * 5.5);
      S.reveal = 0;
      camGift();
      overlay.updateType(dt, true);
    },
  });

  timeline.add('GIFT_OPENING', {
    duration: 1.7,
    next: 'SPIRAL',
    enter(c) {
      c.overlay.hideHint();
      c.audio.openBox();
      S.flash = 0.55;
      S.bloomBoost = 0.2;
    },
    update(t, dt) {
      const p = clamp(t / 1.7, 0, 1);
      gift.open(clamp(p / 0.34, 0, 1));
      // 开盒后礼盒缩小留在树根处（视频结尾树底仍有小礼盒）
      if (p > 0.16) gift.group.scale.setScalar(0.42);
      // 光球沿螺旋轨迹升起，拖尾细线与星点簇跟随
      S.orbHead = easeOutCubic(clamp(p / 0.88, 0, 1));
      S.orbOpacity = 1;
      S.flash *= Math.exp(-dt * 4.5);
      S.poolGlow = p * 0.35;
      S.reveal = 0;
      S.bloomBoost = 0.2 * Math.sin(p * Math.PI);
      camTarget.dist = GIFT_CAM.dist + p * 2.2;
      camTarget.theta = GIFT_CAM.theta + p * 0.08;
      camTarget.elev = GIFT_CAM.elev + p * 0.02;
      camTarget.targetY = GIFT_CAM.targetY + p * 0.75;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('SPIRAL', {
    duration: 1.7,
    next: 'SCATTER',
    enter(c) {
      c.audio.streamRise();
    },
    update(t, dt) {
      const p = clamp(t / 1.7, 0, 1);
      S.orbHead = 1;
      S.orbOpacity = 1;
      S.ringProgress = clamp(p / 0.55, 0, 1);
      S.ringOpacity = smoothstep(0, 0.14, p);
      S.disc = smoothstep(0.02, 0.42, p);
      S.poolGlow = 0.35 + p * 0.2;
      S.reveal = 0;
      S.bloomBoost = 0.26 * Math.sin(p * Math.PI);
      camTarget.dist = 10.4 + p * 0.6;
      camTarget.theta = -0.02;
      camTarget.elev = 0.14 + p * 0.14;
      camTarget.targetY = 3.32 + p * 0.42;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('SCATTER', {
    duration: 1.8,
    next: 'GROW',
    enter(c) {
      c.audio.scatterFall();
      c.regrow = false;
    },
    update(t, dt) {
      const p = clamp(t / 1.8, 0, 1);
      S.orbOpacity = 1 - smoothstep(0, 0.28, p);
      S.ringOpacity = 1 - smoothstep(0, 0.32, p);
      S.disc = 1 - smoothstep(0, 0.28, p);
      S.scatter = clamp(p / 0.72, 0, 1);
      S.gather = 0;
      S.dustFade = 1;
      S.grow = 0;
      S.burst = 0;
      S.poolGlow = 0.55 + p * 0.12;
      S.reveal = 0;
      camTarget.dist = 11.0 + p * 0.6;
      camTarget.theta = 0;
      camTarget.elev = 0.28 - p * 0.2;
      camTarget.targetY = 3.74 + p * 0.7;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('GROW', {
    duration: 4.4,
    next: 'RIBBON',
    enter(c) {
      c.audio.growStart(c.regrow);
      c.overlay.hideAlive();
      gift.group.visible = true;
      gift.group.scale.setScalar(0.42);
      ornFired = 0;
      S.burst = 0;
      S.orbOpacity = 0;
      S.ringOpacity = 0;
      S.disc = 0;
      S.ribbon = 0;
      S.ribbonOn = 0;
      S.star = 0;
      S.orn = 0;
      S.gather = 0;
      S.reveal = c.regrow ? 1 : 0;
      if (c.regrow) {
        S.grow = 0;
        S.ground = 1;
        S.scatter = 0;
        S.dustFade = 0;
      } else {
        S.scatter = 1;
        S.dustFade = 1;
        S.ground = 0;
        S.grow = 0;
      }
    },
    update(t, dt, c) {
      const growT = c.regrow ? 3.0 : 3.7;
      S.grow = clamp(t / growT, 0, 1);
      S.ground = c.regrow ? 1 : 0;
      if (!c.regrow) {
        // 尘埃云被吸向树根，螺旋消失
        S.gather = clamp(t / 3.6, 0, 1);
        S.dustFade = 1;
      }
      const p = clamp(t / 4.4, 0, 1);
      camTarget.dist = 11.6 + p * (FINAL_CAM.dist - 11.6);
      camTarget.theta = 0;
      camTarget.elev = 0.08 - p * 0.03;
      camTarget.targetY = 4.44 + p * (FINAL_CAM.targetY - 4.44);
      // 树长成后段（镜头接近最终机位时）淡入夜景：极光、雪山、小屋与雪地
      S.reveal = c.regrow ? 1 : smoothstep(0.72, 1.0, p);
      S.bloomBoost = 0.32 * Math.sin(clamp((S.grow - 0.8) / 0.2, 0, 1) * Math.PI);
      S.poolGlow = 0.55 + S.grow * 0.45;
      S.auroraK = 1.05 + S.grow * 0.1;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('RIBBON', {
    duration: 2.0,
    next: 'STAR',
    enter() {
      S.ribbonOn = 1;
      S.ribbon = 0;
      S.grow = 1;
      S.gather = 1;
      S.dustFade = 0;
      S.star = 0;
      ornFired = 0;
    },
    update(t, dt) {
      const p = clamp(t / 2.0, 0, 1);
      S.grow = 1;
      S.ribbon = p;
      S.star = 0;
      S.reveal = 1;
      // 光带头部依次带起铃铛时同步播放铃音
      while (ornFired < tree.bellThresholds.length && p >= tree.bellThresholds[ornFired]) {
        if (ornFired % 2 === 0) audio.ornamentBell(ornFired);
        ornFired++;
      }
      S.bloomBoost = 0.16 * Math.sin(p * Math.PI);
      S.poolGlow = 1;
      camTarget.dist = FINAL_CAM.dist;
      camTarget.theta = FINAL_CAM.theta;
      camTarget.elev = FINAL_CAM.elev;
      camTarget.targetY = FINAL_CAM.targetY;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('STAR', {
    duration: 1.2,
    next: (c) => (c.regrow ? 'ALIVE' : 'TITLE'),
    enter(c) {
      c.audio.starIgnite();
      // 顶星已随螺旋光带升到树顶，这里直接常亮并爆闪一次
      S.star = 1;
      S.ribbon = 1;
      if (c.regrow) S.orn = 1;
    },
    update(t, dt, c) {
      const p = clamp(t / 1.2, 0, 1);
      S.star = 1;
      S.reveal = 1;
      S.bloomBoost = 0.5 * Math.sin(clamp(p / 0.72, 0, 1) * Math.PI);
      S.poolGlow = 1;
      S.auroraK = 1.15;
      camTarget.dist = FINAL_CAM.dist;
      camTarget.theta = FINAL_CAM.theta;
      camTarget.elev = FINAL_CAM.elev;
      camTarget.targetY = FINAL_CAM.targetY;
      overlay.updateType(dt, true);
      if (!c.regrow) S.orn = 0;
    },
  });

  timeline.add('TITLE', {
    duration: 3.8,
    // 婉婷：标题与祝福词输出完毕后进入专属心跳爱心流程；其他名字直接进入长成态
    next: (c) => (c.heart ? 'HEART_FALL' : 'ALIVE'),
    enter(c) {
      S.orn = 0;
      c.overlay.startTitle();
    },
    update(t, dt) {
      const p = clamp(t / 3.8, 0, 1);
      // 线框礼盒与雪花挂饰自下而上依次弹出（铃铛已随光带升上来）
      S.orn = clamp(t / 2.4, 0, 1);
      S.reveal = 1;
      S.bloomBoost *= Math.exp(-dt * 2.5);
      S.poolGlow = 1;
      S.auroraK = 1.15 + p * 0.04;
      // 树长成后开始缓慢自旋
      spinAngle += dt * 0.09;
      camTarget.dist = FINAL_CAM.dist + Math.sin(t * 0.5) * 0.06;
      camTarget.theta = Math.sin(t * 0.35) * 0.02;
      camTarget.elev = FINAL_CAM.elev;
      camTarget.targetY = FINAL_CAM.targetY;
      overlay.updateTitle(dt);
      overlay.updateType(dt, true);
    },
  });

  timeline.add('ALIVE', {
    enter(c) {
      c.overlay.hideConfession();
      c.overlay.showPoemPanel();
      c.overlay.finishType();
      c.overlay.finishTitle();
      c.audio.melody();
      c.audio.ambientStart();
      S.grow = 1;
      S.burst = 0;
      S.ground = 0;
      S.ribbon = 1;
      S.ribbonOn = 1;
      S.star = 1;
      S.orn = 1;
      S.orbOpacity = 0;
      S.ringOpacity = 0;
      S.disc = 0;
      S.scatter = 0;
      S.gather = 1;
      S.dustFade = 0;
      S.poolGlow = 1;
      S.auroraK = 1.18;
      S.reveal = 1;
      S.bloomBoost = 0;
      S.heartA = 0;
      S.heartB = 0;
      S.heartC = 0;
      S.heartPulse = 0;
      S.heartBeat = 0;
      c.regrow = false;
      ornFired = 999;
      aliveHintT = 0;
      aliveHintShown = false;
      c.overlay.hideAliveHint();
    },
    update(t, dt) {
      S.grow = 1;
      S.burst = 0;
      S.ground = 0;
      S.ribbon = 1;
      S.ribbonOn = 1;
      S.star = 1;
      S.orn = 1;
      S.reveal = 1;
      // 圣诞树绕轴缓慢自转（约 42 秒一圈），背景与礼盒保持静止
      spinAngle += dt * 0.15;
      // 镜头缓慢呼吸漂移，保持参考图构图
      camTarget.dist = FINAL_CAM.dist + Math.sin(time * 0.14) * 0.12;
      camTarget.theta = Math.sin(time * 0.07) * 0.05;
      camTarget.elev = FINAL_CAM.elev + Math.sin(time * 0.11) * 0.01;
      camTarget.targetY = FINAL_CAM.targetY;
      S.bloomBoost *= Math.exp(-dt * 2);
      // 祝福词输出完毕后，淡入亲切引导语：轻点圣诞树可再次洒落、重新长成
      aliveHintT += dt;
      if (!aliveHintShown && aliveHintT > 1.9) {
        overlay.showAliveHint(pickGuide());
        aliveHintShown = true;
      }
      overlay.updateType(dt, true);
    },
  });

  // ---------- 「婉婷」专属：树散落成地面圆盘 → 升起汇聚成心跳爱心 → 表白情话 → 回到圣诞树 ----------
  timeline.add('HEART_FALL', {
    duration: 2.9,
    next: 'HEART_RISE',
    enter(c) {
      c.overlay.hideConfession();
      c.audio.scatterFall();
      S.heartA = 0;
      S.heartB = 0;
      S.heartC = 0;
      S.heartPulse = 0;
      S.grow = 1;
      S.burst = 0;
      S.ground = 0;
      S.ribbon = 1;
      S.gather = 1;
      S.dustFade = 0;
      S.reveal = 1;
      S.auroraK = 1.12;
    },
    update(t, dt) {
      // 前 0.9s 保持圣诞树与祝福词，让文字停留片刻；随后树体旋转散落成地面圆盘
      const p = clamp((t - 0.9) / 1.8, 0, 1);
      // 爱心形态以正面呈现：散落前把自旋角平滑回正
      spinAngle += (0 - spinAngle) * (1 - Math.exp(-dt * 4));
      S.heartA = smoothstep(0, 1, p);
      S.heartB = 0;
      S.heartC = 0;
      S.heartPulse = 0;
      if (t > 0.95) {
        overlay.hideAlive();
        overlay.hidePoemPanel();
      }
      // 光带、顶星、铃铛随散落逐渐熄灭
      const fade = 1 - smoothstep(0.9, 1.25, t);
      S.orn = fade;
      S.ribbonOn = fade;
      S.star = 1 - smoothstep(0.9, 1.12, t);
      S.poolGlow = 0.9;
      S.bloomBoost = 0.22 * Math.sin(p * Math.PI);
      camTarget.dist = FINAL_CAM.dist + 1.6;
      camTarget.theta = 0;
      camTarget.elev = 0.3;
      camTarget.targetY = 3.1;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('HEART_RISE', {
    duration: 2.7,
    next: 'HEART_BEAT',
    enter(c) {
      c.audio.heartRise();
      S.heartA = 1;
      S.heartB = 0;
      S.heartC = 0;
      S.heartPulse = 0;
      S.orn = 0;
      S.ribbonOn = 0;
      S.star = 0;
    },
    update(t, dt) {
      const p = clamp(t / 2.4, 0, 1);
      S.heartA = 1;
      S.heartB = smoothstep(0, 1, p);
      S.heartC = 0;
      // 爱心成形后开始心跳
      S.heartPulse = smoothstep(0.72, 1.0, p);
      S.orn = 0;
      S.ribbonOn = 0;
      S.star = 0;
      S.bloomBoost = 0.22 * Math.sin(p * Math.PI) + 0.16 * S.heartPulse;
      S.poolGlow = 0.9;
      S.auroraK = 1.12;
      camTarget.dist = FINAL_CAM.dist + 1.6 - p * (FINAL_CAM.dist * 0.06 + 1.6);
      camTarget.elev = 0.3 - p * 0.23;
      camTarget.targetY = 3.1 + p * 2.4;
      camTarget.theta = 0;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('HEART_BEAT', {
    duration: 7.4,
    next: 'HEART_BACK',
    enter(c) {
      c.audio.confessionChime();
      S.heartA = 1;
      S.heartB = 1;
      S.heartC = 0;
      S.heartPulse = 1;
      c.overlay.showConfession(pickConfession());
      beatTick = -1;
    },
    update(t, dt) {
      S.heartA = 1;
      S.heartB = 1;
      S.heartC = 0;
      S.heartPulse = 1;
      // 随心跳波形播放低频「咚—咚」搏动声
      const tick = Math.floor(t * 1.1);
      if (tick !== beatTick) {
        beatTick = tick;
        audio.heartbeat(0.7);
      }
      S.bloomBoost = 0.16 + 0.24 * S.heartBeat;
      S.poolGlow = 0.9;
      S.auroraK = 1.12;
      camTarget.dist = FINAL_CAM.dist * 0.94 + Math.sin(time * 0.5) * 0.08;
      camTarget.theta = Math.sin(time * 0.24) * 0.04;
      camTarget.elev = 0.07 + Math.sin(time * 0.4) * 0.012;
      camTarget.targetY = 5.5;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('HEART_BACK', {
    duration: 2.6,
    next: 'ALIVE',
    enter(c) {
      c.overlay.hideConfession();
      c.audio.heartbeat(0.85);
      S.heartA = 1;
      S.heartB = 1;
      S.heartC = 0;
      S.heartPulse = 0.7;
    },
    update(t, dt) {
      const p = clamp(t / 2.2, 0, 1);
      S.heartA = 1;
      S.heartB = 1;
      S.heartC = smoothstep(0, 1, p);
      S.heartPulse = 0.7 * (1 - p);
      // 爱心回到树形的同时，光带、顶星与铃铛依次重新亮起
      S.ribbon = 1;
      S.ribbonOn = smoothstep(0.55, 1, p);
      S.star = smoothstep(0.62, 1, p);
      S.orn = smoothstep(0.5, 1, p);
      S.reveal = 1;
      S.bloomBoost = 0.2 * Math.sin(p * Math.PI);
      S.poolGlow = 0.9 + p * 0.1;
      camTarget.dist = FINAL_CAM.dist;
      camTarget.theta = 0;
      camTarget.elev = FINAL_CAM.elev;
      camTarget.targetY = FINAL_CAM.targetY;
      overlay.updateType(dt, true);
    },
  });

  timeline.add('BURST', {
    duration: 1.9,
    next: 'GROW',
    enter(c) {
      c.overlay.hideAlive();
      c.audio.burst();
      // 点击整树爆散重生时，背景音乐从头重播（仅「点缀音效」模式生效）
      c.audio.startMusic();
      c.regrow = true;
      S.shake = 1;
    },
    update(t) {
      const p = clamp(t / 1.9, 0, 1);
      S.grow = 0;
      S.burst = Math.max(0.0001, p);
      S.ground = 0;
      S.ribbon = 0;
      S.ribbonOn = 0;
      S.star = 0;
      S.orn = 1;
      S.flash = (1 - clamp(p / 0.3, 0, 1)) * 0.7;
      S.shake = (1 - p) * 0.85;
      S.bloomBoost = 0.25 * (1 - p);
      S.poolGlow = 0.8;
      S.reveal = 1;
      camTarget.dist = FINAL_CAM.dist + p * 0.8;
      camTarget.theta = 0;
      camTarget.elev = FINAL_CAM.elev;
      camTarget.targetY = FINAL_CAM.targetY;
    },
    exit() {
      S.flash = 0;
      S.shake = 0;
    },
  });

  function replay() {
    audio.ambientStop();
    audio.startMusic();
    overlay.hideAlive();
    overlay.hideConfession();
    overlay.resetText();
    overlay.randomBlessing(S.name);
    gift.reset();
    input.reset();
    ctx.heart = S.name === '婉婷';
    Object.assign(camTarget, GIFT_CAM);
    Object.assign(camCur, camTarget);
    timeline.go('GIFT_CLOSED');
  }

  // 姓名确认后启动整场演出（场景尚未初始化完成时会暂存名字，初始化完自动开始）
  startShow = (name) => {
    S.name = name;
    // 仅「婉婷」触发专属的圆盘 → 心跳爱心 → 表白 → 回归圣诞树流程
    S.heart = name === '婉婷';
    ctx.heart = S.heart;
    overlay.setName(name);
    overlay.setPoem(name);
    // 若音频仍被浏览器拦截（AudioContext 处于 suspended），提示轻触屏幕开启声音
    setTimeout(() => {
      if (!audio.muted && audio.ctx && audio.ctx.state !== 'running') overlay.showAudioHint();
    }, 700);
    timeline.go('GIFT_CLOSED');
  };

  // ---------- 主循环 ----------
  function applyScene() {
    sky.update(time);
    shootingStars.update(1 / 60, 1);
    landscape.update(time);
    landscape.setOpacity(S.reveal);
    landscape.setPool(S.poolGlow * clamp(S.reveal + S.grow * 0.85, 0, 1));
    backdrop.setOpacity(S.reveal);
    gift.setExtrasReveal(S.reveal);
    sky.setDim(1 - smoothstep(0, 0.35, S.reveal));
    sky.setAuroraIntensity(S.auroraK * S.reveal);
    snow.update(time);
    S.heartBeat = S.heartPulse * heartbeatWave(time);
    tree.update({
      time,
      grow: S.grow,
      burst: S.burst,
      ground: S.ground,
      ribbon: S.ribbon,
      ribbonOn: S.ribbonOn,
      star: S.star,
      orn: S.orn,
      heartA: S.heartA,
      heartB: S.heartB,
      heartC: S.heartC,
      heartBeat: S.heartBeat,
      spinAngle,
    });
    dust.update({
      time,
      orb: { head: S.orbHead, opacity: S.orbOpacity },
      ring: { progress: S.ringProgress, opacity: S.ringOpacity },
      disc: S.disc,
      cloud: { scatter: S.scatter, gather: S.gather, fade: S.dustFade },
    });
    stageRenderer.bloomPass.strength = stageRenderer.tier.bloom + S.bloomBoost * 0.5;
    overlay.setFlash(S.flash);
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (paused) return;
    time += dt;
    input.update(dt);
    timeline.update(dt, ctx);
    updateCamera(dt);
    applyScene(dt);
    stageRenderer.render(scene, camera, dt, time);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      paused = true;
      audio.suspend();
    } else {
      paused = false;
      last = performance.now();
      audio.resume();
    }
  });

  // 移动端地址栏收起/弹出会频繁触发 resize，防抖避免反复重建渲染目标造成卡顿
  let resizeTimer = 0;
  const scheduleResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  };
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 220));

  resize();
  applyTier(stageRenderer.tier);
  timeline.go('MODAL', ctx);
  requestAnimationFrame(frame);

  // 开发环境下暴露当前阶段，便于自动化验收
  if (import.meta.env.DEV) window.__xmasState = () => timeline.currentName;

  // 若用户在场景初始化完成前就已点击开始，这里补启动
  if (pendingName) {
    const n = pendingName;
    pendingName = null;
    startShow(n);
  }
  };

  // 先让浏览器完成弹窗首帧绘制，再初始化 3D 场景
  if (window.requestAnimationFrame) requestAnimationFrame(() => setTimeout(boot, 0));
  else setTimeout(boot, 0);
}

main();
