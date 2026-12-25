import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GRAIN_SHADER } from '../shaders/post.js';

// 画质档位：初始按设备特征选择，运行中帧率过低只降不升
// resScale 固定 1.0（不牺牲清晰度）；降档只降 DPR 上限、粒子数与泛光分辨率
export const TIERS = [
  { name: 'high', dprCap: 1.5, resScale: 1.0, snow: 2400, treeTotal: 14000, grain: 0.015, bloom: 0.36, bloomRadius: 0.42, bloomScale: 0.75 },
  { name: 'mid', dprCap: 1.5, resScale: 1.0, snow: 1400, treeTotal: 9000, grain: 0.0, bloom: 0.3, bloomRadius: 0.36, bloomScale: 0.5 },
  { name: 'low', dprCap: 1.25, resScale: 1.0, snow: 900, treeTotal: 6500, grain: 0.0, bloom: 0.26, bloomRadius: 0.32, bloomScale: 0.4 },
];

export function pickInitialTier() {
  const params = new URLSearchParams(location.search);
  const forced = params.get('quality');
  if (forced) {
    const i = TIERS.findIndex((t) => t.name === forced);
    if (i >= 0) return i;
  }
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  const small = Math.min(window.screen.width, window.screen.height) <= 480;
  let idx = 0;
  if (coarse || small) idx = 1;
  if (mem <= 4 || cores <= 4) idx = Math.max(idx, 1);
  if (coarse && (mem <= 3 || cores <= 4)) idx = 2;
  return idx;
}

export class StageRenderer {
  constructor(canvas, { onTierChange } = {}) {
    this.canvas = canvas;
    this.onTierChange = onTierChange || (() => {});
    this.tierIndex = pickInitialTier();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.42, 0.8);
    // 泛光内部按档位比例降分辨率渲染（模糊效果本身不需要全分辨率），显著降低手机端 GPU 填充开销
    const bloomSetSize = this.bloomPass.setSize.bind(this.bloomPass);
    this.bloomPass.setSize = (w, h) => {
      const s = this.tier.bloomScale;
      bloomSetSize(Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s)));
    };
    this.grainPass = new ShaderPass(GRAIN_SHADER);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.grainPass);

    this._fpsTime = 0;
    this._fpsFrames = 0;
    this._warmup = 0;
    this._lowStreak = 0;
    this._size = new THREE.Vector2(1, 1);
    this._applyTier();
  }

  get tier() {
    return TIERS[this.tierIndex];
  }

  setSize(width, height) {
    this._size.set(width, height);
    const t = this.tier;
    const dpr = Math.min(window.devicePixelRatio || 1, t.dprCap) * t.resScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
  }

  setTier(index) {
    if (index === this.tierIndex || index < 0 || index >= TIERS.length) return;
    this.tierIndex = index;
    this._lowStreak = 0;
    this._applyTier();
    this.setSize(this._size.x, this._size.y);
    this.onTierChange(this.tier);
  }

  _applyTier() {
    const t = this.tier;
    this.bloomPass.strength = t.bloom;
    this.bloomPass.radius = t.bloomRadius;
    this.grainPass.uniforms.uGrain.value = t.grain;
    this.grainPass.enabled = t.grain > 0;
  }

  render(scene, camera, dt, time) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.grainPass.uniforms.uTime.value = time;

    // 帧率监测：跳过首帧编译/加载阶段，连续两个 2 秒窗口低于 38fps 才降档
    this._warmup += dt;
    this._fpsTime += dt;
    this._fpsFrames += 1;
    if (this._fpsTime >= 2.0) {
      const fps = this._fpsFrames / this._fpsTime;
      this._fpsTime = 0;
      this._fpsFrames = 0;
      if (this._warmup >= 2.5) {
        if (fps < 38) this._lowStreak += 1;
        else this._lowStreak = 0;
        if (this._lowStreak >= 2 && this.tierIndex < TIERS.length - 1) {
          this.setTier(this.tierIndex + 1);
        }
      }
    }

    this.composer.render();
  }
}
