import * as THREE from 'three';

const GLOW_COLUMN_VERT = /* glsl */ `
  varying float vH;
  varying float vAng;
  void main() {
    vH = (position.y + 4.5) / 9.0;
    vAng = atan(position.x, position.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLOW_COLUMN_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;
  uniform vec3 uColor;
  varying float vH;
  varying float vAng;

  void main() {
    float fade = pow(max(0.0, 1.0 - vH), 1.7);
    float streak = 0.7 + 0.3 * sin(vAng * 6.0 + uTime * 3.0);
    float a = fade * streak * uOpacity;
    gl_FragColor = vec4(uColor * a * 1.1, a);
  }
`;

// 树底配礼盒：可配置尺寸、配色与蝴蝶结样式的低模礼盒
function buildExtraGift({ w, h, d, body, bodyEmissive, ribbon, ribbonEmissive, style }) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhongMaterial({
    color: body,
    emissive: bodyEmissive,
    specular: 0xffffff,
    shininess: 55,
  });
  const ribbonMat = new THREE.MeshPhongMaterial({
    color: ribbon,
    emissive: ribbonEmissive,
    specular: 0xfff8e8,
    shininess: 110,
  });

  // 盒身 + 十字丝带
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  box.position.y = h / 2;
  g.add(box);
  const rw = Math.min(w, d) * 0.15;
  const bandA = new THREE.Mesh(new THREE.BoxGeometry(rw, h + 0.015, d + 0.015), ribbonMat);
  bandA.position.y = h / 2;
  g.add(bandA);
  const bandB = new THREE.Mesh(new THREE.BoxGeometry(w + 0.015, h + 0.015, rw), ribbonMat);
  bandB.position.y = h / 2;
  g.add(bandB);

  // 盒盖（略宽于盒身）
  const lidH = h * 0.2;
  const lidW = w * 1.07;
  const lidD = d * 1.07;
  const lidY = h + lidH / 2;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(lidW, lidH, lidD), bodyMat);
  lid.position.y = lidY;
  g.add(lid);
  const lidA = new THREE.Mesh(new THREE.BoxGeometry(rw, lidH + 0.015, lidD + 0.015), ribbonMat);
  lidA.position.y = lidY;
  g.add(lidA);
  const lidB = new THREE.Mesh(new THREE.BoxGeometry(lidW + 0.015, lidH + 0.015, rw), ribbonMat);
  lidB.position.y = lidY;
  g.add(lidB);

  // 蝴蝶结
  const topY = lidY + lidH / 2;
  const bow = new THREE.Group();
  bow.position.y = topY;
  g.add(bow);

  if (style === 'jewel') {
    // 墨绿礼盒：双层金色圆环蝴蝶结 + 垂带 + 顶部金球
    const loopGeo = new THREE.TorusGeometry(w * 0.2, rw * 0.4, 8, 18);
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, ribbonMat);
      loop.position.set(s * w * 0.19, w * 0.14, 0);
      loop.rotation.set(0.18, s * 0.35, s * 0.6);
      bow.add(loop);
      const loop2 = new THREE.Mesh(loopGeo, ribbonMat);
      loop2.scale.setScalar(0.7);
      loop2.position.set(s * w * 0.31, w * 0.27, 0);
      loop2.rotation.set(-0.12, s * 0.5, s * 1.0);
      bow.add(loop2);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.62, w * 0.46, rw * 0.18), ribbonMat);
      tail.position.set(s * w * 0.24, -w * 0.12, d * 0.4);
      tail.rotation.z = s * 0.32;
      bow.add(tail);
    }
    const bead = new THREE.Mesh(new THREE.SphereGeometry(rw * 0.6, 10, 8), ribbonMat);
    bead.position.y = w * 0.1;
    bow.add(bead);
  } else if (style === 'classic') {
    // 圣诞红礼盒：奶油色宽大蝴蝶结 + 飘带 + 前侧金色小挂铃
    const loopGeo = new THREE.TorusGeometry(w * 0.24, rw * 0.42, 8, 20);
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, ribbonMat);
      loop.scale.set(1.15, 0.85, 1);
      loop.position.set(s * w * 0.24, w * 0.15, 0);
      loop.rotation.set(0.3, s * 0.42, s * 0.5);
      bow.add(loop);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.55, w * 0.5, rw * 0.16), ribbonMat);
      tail.position.set(s * w * 0.18, -w * 0.1, d * 0.38);
      tail.rotation.z = s * 0.42;
      bow.add(tail);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(rw * 0.62, 10, 8), ribbonMat);
    knot.position.y = w * 0.1;
    bow.add(knot);
    const bellMat = new THREE.MeshPhongMaterial({
      color: 0xffc85a,
      emissive: 0x6a4408,
      specular: 0xfff4d0,
      shininess: 120,
    });
    const charm = new THREE.Mesh(new THREE.SphereGeometry(rw * 0.5, 10, 8), bellMat);
    charm.position.set(0, h * 0.62, d / 2 + rw * 0.5);
    g.add(charm);
  } else {
    // 宝蓝礼盒（北面）：银白丝带 + 冰晶蝴蝶结 + 顶部雪球与盒盖雪粒
    const loopGeo = new THREE.TorusGeometry(w * 0.19, rw * 0.38, 8, 18);
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, ribbonMat);
      loop.scale.set(1, 0.9, 1);
      loop.position.set(s * w * 0.18, w * 0.16, 0);
      loop.rotation.set(0.24, s * 0.3, s * 0.7);
      bow.add(loop);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.5, w * 0.42, rw * 0.16), ribbonMat);
      tail.position.set(s * w * 0.16, -w * 0.1, d * 0.36);
      tail.rotation.z = s * 0.36;
      bow.add(tail);
    }
    const snowBall = new THREE.Mesh(new THREE.SphereGeometry(rw * 0.58, 12, 10), ribbonMat);
    snowBall.position.y = w * 0.12;
    bow.add(snowBall);
    const snowMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      emissive: 0x6a7a96,
      specular: 0xffffff,
      shininess: 90,
    });
    for (const [sx, sy, sz, sr] of [
      [-w * 0.28, w * 0.02, d * 0.42, rw * 0.3],
      [w * 0.26, w * 0.05, d * 0.4, rw * 0.24],
      [0, w * 0.32, d * 0.18, rw * 0.26],
    ]) {
      const flake = new THREE.Mesh(new THREE.SphereGeometry(sr, 8, 6), snowMat);
      flake.position.set(sx, sy, sz);
      bow.add(flake);
    }
  }
  return g;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// 开场礼盒：红丝绒盒身 + 金色丝带蝴蝶结 + 可分离盒盖 + 开盒光柱
export function createGift() {
  const group = new THREE.Group();

  // 参考视频礼盒：珠光粉白盒身 + 亮白丝带蝴蝶结
  const bodyMat = new THREE.MeshPhongMaterial({
    color: 0xe9c4dd,
    emissive: 0x3a2233,
    specular: 0xffffff,
    shininess: 70,
  });
  const goldMat = new THREE.MeshPhongMaterial({
    color: 0xfff5fb,
    emissive: 0x4a3a42,
    specular: 0xffffff,
    shininess: 90,
  });

  // 盒身
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.6), bodyMat);
  body.position.y = 0.55;
  group.add(body);
  const ribbonA = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.12, 1.62), goldMat);
  ribbonA.position.y = 0.55;
  group.add(ribbonA);
  const ribbonB = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.12, 0.26), goldMat);
  ribbonB.position.y = 0.55;
  group.add(ribbonB);

  // 盒盖（独立组，便于掀飞）
  const lid = new THREE.Group();
  lid.position.y = 1.22;
  group.add(lid);
  const lidBox = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 1.72), bodyMat);
  lid.add(lidBox);
  const lidRibbonA = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 1.74), goldMat);
  lid.add(lidRibbonA);
  const lidRibbonB = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.26, 0.26), goldMat);
  lid.add(lidRibbonB);

  // 蝴蝶结
  const bow = new THREE.Group();
  bow.position.set(0.34, 0.13, 0.08);
  lid.add(bow);
  const loopGeo = new THREE.TorusGeometry(0.24, 0.075, 8, 18);
  const loopL = new THREE.Mesh(loopGeo, goldMat);
  loopL.position.set(-0.24, 0.14, 0);
  loopL.rotation.set(0.2, 0.3, 0.5);
  bow.add(loopL);
  const loopR = new THREE.Mesh(loopGeo, goldMat);
  loopR.position.set(0.24, 0.14, 0);
  loopR.rotation.set(0.2, -0.3, -0.5);
  bow.add(loopR);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), goldMat);
  knot.position.y = 0.12;
  bow.add(knot);

  // 开盒光柱
  const glowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_COLUMN_VERT,
    fragmentShader: GLOW_COLUMN_FRAG,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Vector3(1.0, 0.86, 0.82) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.28, 8.2, 18, 1, true), glowMat);
  glow.position.y = 1.1 + 4.1;
  glow.visible = false;
  glow.renderOrder = 3;
  group.add(glow);

  const innerLight = new THREE.PointLight(0xffc46b, 0, 5, 2);
  innerLight.position.set(0, 1.5, 0);
  group.add(innerLight);

  // ---------- 树底配礼盒：墨绿金丝带（右后）+ 圣诞红奶油丝带（左后）+ 宝蓝银白丝带（正北） ----------
  const extras = new THREE.Group();
  const RING_R = 3.5;
  const extraDefs = [
    {
      // 右后
      ang: (Math.PI * 2) / 3,
      w: 1.05,
      h: 1.28,
      d: 1.05,
      body: 0x1c5b46,
      bodyEmissive: 0x0b2a20,
      ribbon: 0xf5c04e,
      ribbonEmissive: 0x6b4a12,
      style: 'jewel',
      scale: 0.44,
    },
    {
      // 左后
      ang: -(Math.PI * 2) / 3,
      w: 1.52,
      h: 0.9,
      d: 1.18,
      body: 0xc2263a,
      bodyEmissive: 0x4a0a14,
      ribbon: 0xfff1d6,
      ribbonEmissive: 0x5a4a38,
      style: 'classic',
      scale: 0.4,
    },
    {
      // 底部圆圈的北面（树后正中）
      ang: Math.PI,
      w: 1.22,
      h: 1.12,
      d: 1.22,
      body: 0x2456a8,
      bodyEmissive: 0x0c2148,
      ribbon: 0xeef4ff,
      ribbonEmissive: 0x4a5568,
      style: 'frost',
      scale: 0.42,
    },
  ];
  const extraGifts = [];
  for (const d of extraDefs) {
    const obj = buildExtraGift(d);
    const x = Math.sin(d.ang) * RING_R;
    const z = Math.cos(d.ang) * RING_R;
    obj.position.set(x, 0, z);
    obj.rotation.y = -Math.sign(Math.round(x)) * 0.22;
    obj.scale.setScalar(0.001);
    obj.visible = false;
    extras.add(obj);
    extraGifts.push({ obj, scale: d.scale });
  }

  return {
    group,
    extras,
    // 随夜景渐显（S.reveal）弹出树底另外两个礼盒
    setExtrasReveal(v) {
      const k = clamp(v, 0, 1);
      for (const e of extraGifts) {
        e.obj.visible = k > 0.02;
        if (e.obj.visible) e.obj.scale.setScalar(e.scale * k);
      }
    },
    reset() {
      group.visible = true;
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      group.scale.set(1, 1, 1);
      lid.position.set(0, 0, 0);
      lid.rotation.set(0, 0, 0);
      lid.visible = true;
      bow.position.set(0.34, 0.13, 0.08);
      bow.rotation.set(0, 0, 0);
      bow.scale.setScalar(1);
      bow.visible = true;
      glow.visible = false;
      glowMat.uniforms.uOpacity.value = 0;
      innerLight.intensity = 0;
    },
    dropIn(t) {
      const e = 1 - clamp(t, 0, 1);
      group.position.y = e * e * 2.4;
      const squash = Math.sin(clamp(t, 0, 1) * Math.PI);
      group.scale.set(1 + 0.07 * squash, 1 - 0.06 * squash, 1 + 0.07 * squash);
      group.rotation.y = -0.5 * e;
    },
    idle(time) {
      group.position.y = 0;
      group.scale.set(1, 1, 1);
      group.rotation.y = Math.sin(time * 0.6) * 0.14;
    },
    open(t) {
      const p = clamp(t, 0, 1);
      const bowP = clamp(p / 0.2, 0, 1);
      bow.position.y = 0.13 + bowP * 1.2;
      bow.position.x = 0.34;
      bow.rotation.z = bowP * 1.5;
      bow.scale.setScalar(Math.max(0.001, 1 - bowP));
      bow.visible = bowP < 1;

      const lidP = clamp((p - 0.06) / 0.52, 0, 1);
      const le = 1 - Math.pow(1 - lidP, 3);
      lid.position.set(le * 0.85, le * 2.5, 0);
      lid.rotation.z = le * 1.25;
      lid.rotation.x = le * 0.5;
      lid.visible = lidP < 0.99;

      const g = smoothstep(0.08, 0.42, p) * (1 - smoothstep(0.82, 1.0, p));
      glow.visible = g > 0.001;
      glowMat.uniforms.uOpacity.value = g * 0.55;
      glowMat.uniforms.uTime.value = t * 8;
      innerLight.intensity = g * 6;
      group.rotation.y = Math.sin(p * 2.2) * 0.12;
    },
  };
}
