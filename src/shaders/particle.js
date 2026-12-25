// 粒子着色器：圣诞树（生长 / 爆散）、开盒光球与拖尾、螺旋粒子环、炸散尘埃云、飞雪

/** 圣诞树粒子：position 即树体目标位置；uGrow 驱动针叶从地面光尘螺旋汇聚生长；uBurst 驱动炸散并落回地面；
 *  uHeartA/B/C 为「树 → 地面圆盘 → 心跳爱心 → 回到树」的专属形态变化 */
export const TREE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSeed;
  attribute float aHeight;
  attribute vec3 aDir;
  attribute vec3 aDust;

  uniform float uTime;
  uniform float uGrow;
  uniform float uBurst;
  uniform float uGround;
  uniform float uPixelRatio;
  uniform float uPointScale;
  uniform float uHeartA;
  uniform float uHeartB;
  uniform float uHeartC;
  uniform float uHeartBeat;

  varying vec3 vColor;
  varying float vAlpha;

  const float TAU = 6.2831853;
  const float HEART_CY = 5.45;
  const float HEART_S = 0.168;

  // 心形参数方程填充：seed 决定角度、phase 决定由外向内的填充半径
  vec3 heartPoint(float seed, float phase, float depthSeed) {
    float th = seed * TAU;
    float sn = sin(th);
    float cs = cos(th);
    float r = 0.1 + 0.9 * sqrt(phase);
    float hx = 16.0 * sn * sn * sn * r;
    float hy = (13.0 * cs - 5.0 * cos(2.0 * th) - 2.0 * cos(3.0 * th) - cos(4.0 * th)) * r;
    return vec3(hx * HEART_S, hy * HEART_S + HEART_CY, (depthSeed - 0.5) * 0.42);
  }

  void main() {
    vec3 target = position;

    // 针叶生长：生长前沿扫过所在高度
    float p = clamp((uGrow * 1.16 - aHeight) / 0.14, 0.0, 1.0);
    p = p * p * (3.0 - 2.0 * p);
    float show = p;

    vec3 base = mix(aDust, target, show);
    float swirl = (1.0 - show) * (1.4 + aSeed * 2.4) + aSeed * 6.2831;
    float cs = cos(swirl);
    float sn = sin(swirl);
    base.xz = vec2(cs * base.x - sn * base.z, sn * base.x + cs * base.z);
    base.y += (1.0 - show) * (0.2 + aSeed * 0.45);

    // 存活态轻微呼吸摆动
    base.x += sin(uTime * 0.8 + aPhase) * 0.03 * show;
    base.z += cos(uTime * 0.7 + aPhase * 1.3) * 0.026 * show;

    // 爆散：从树体炸开，再落回雪地光尘
    float burst = uBurst;
    float outE = smoothstep(0.0, 0.6, burst);
    vec3 bpos = target + aDir * (outE * (2.4 + aSeed * 4.6));
    bpos.y -= burst * burst * (2.2 + aSeed * 3.2);
    bpos.x += sin(burst * 9.0 + aPhase) * 0.25 * burst;
    float settle = smoothstep(0.58, 1.0, burst);
    bpos = mix(bpos, aDust, settle);

    float useBurst = step(0.0001, burst);
    vec3 pos = mix(base, bpos, useBurst);

    // ---------- 专属形态：树 → 地面圆盘 → 心跳爱心 → 回到树 ----------
    float heartW = 0.0;
    if (uHeartA > 0.0001) {
      // 地面圆盘落点：以树根为圆心的扁平光碟
      float ang = aPhase * TAU;
      float rr = sqrt(aSeed) * 4.8;
      vec3 disc = vec3(cos(ang) * rr, 0.12 + aHeight * 0.14 + (aSeed - 0.5) * 0.08, sin(ang) * rr);

      // 爱心落点 + 心跳缩放
      vec3 hp = heartPoint(aSeed, aPhase, aDir.x);
      hp.y -= HEART_CY;
      hp *= 1.0 + uHeartBeat * 0.085;
      hp.y += HEART_CY;
      hp.x += sin(uTime * 2.2 + aPhase * TAU) * 0.025;
      hp.y += cos(uTime * 1.9 + aSeed * TAU) * 0.025;

      // A：树体旋转散落成地面圆盘
      float ea = clamp(uHeartA, 0.0, 1.0);
      float fallA = pow(ea, 1.55);
      vec3 fallP = mix(base, disc, fallA);
      float swA = (1.0 - fallA) * 2.4;
      float cA = cos(swA), sA = sin(swA);
      fallP.xz = vec2(cA * fallP.x - sA * fallP.z, sA * fallP.x + cA * fallP.z);
      fallP.y = mix(base.y, disc.y, fallA) + sin(fallA * 3.14159) * (0.45 + aSeed * 0.85);
      vec3 p = fallP;

      // B：圆盘旋转升起汇聚成爱心
      float eb = clamp(uHeartB, 0.0, 1.0);
      float riseB = pow(eb, 1.4);
      vec3 riseP = mix(disc, hp, riseB);
      float swB = (1.0 - riseB) * 2.8;
      float cB = cos(swB), sB = sin(swB);
      float rbx = riseP.x, rbz = riseP.z;
      riseP.x = cB * rbx - sB * rbz;
      riseP.z = sB * rbx + cB * rbz;
      riseP.y += sin(riseB * 3.14159) * 0.75;
      p = mix(p, riseP, step(0.0001, uHeartB));

      // C：爱心散开、旋转回到圣诞树
      float ec = clamp(uHeartC, 0.0, 1.0);
      float backC = pow(ec, 1.5);
      vec3 backP = mix(hp, base, backC);
      float swC = (1.0 - backC) * 2.6;
      float cC = cos(swC), sC = sin(swC);
      float bcx = backP.x, bcz = backP.z;
      backP.x = cC * bcx - sC * bcz;
      backP.z = sC * bcx + cC * bcz;
      backP.y += sin(backC * 3.14159) * (0.3 + aSeed * 0.5);
      p = mix(p, backP, step(0.0001, uHeartC));

      pos = p;
      heartW = smoothstep(0.0, 0.55, uHeartB) * (1.0 - smoothstep(0.0, 0.7, uHeartC));
    }

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.6 + 0.4 * sin(uTime * (1.6 + aSeed * 2.4) + aPhase * 6.2831);
    float growAlpha = max(show, uGround * 0.6 * (1.0 - show));
    float growSize = max(show, uGround * 0.75 * (1.0 - show));
    float alpha = mix(growAlpha, 1.0 - 0.3 * settle, useBurst);
    float sizeMul = mix(growSize, 1.0 - 0.4 * settle, useBurst);

    // 爱心阶段：暖玫瑰色 + 随心跳提亮
    vec3 heartCol = mix(vec3(1.0, 0.24, 0.36), vec3(1.0, 0.78, 0.82), pow(aSeed, 2.4));
    heartCol *= 0.82 + 0.55 * twinkle + uHeartBeat * 0.7;
    vec3 treeCol = aColor * (0.75 + 0.55 * twinkle);
    vColor = mix(treeCol, heartCol, heartW);

    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * sizeMul * (1.0 + heartW * 0.18), 0.0, 40.0);
    if (alpha < 0.001) gl_PointSize = 0.0;

    vAlpha = alpha * (0.7 + 0.3 * twinkle);
  }
`;

export const TREE_FRAG = /* glsl */ `
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.4);
    float core = smoothstep(0.2, 0.0, d);
    vec3 col = vColor * (glow + core * 0.9) * uIntensity;
    gl_FragColor = vec4(col, (glow * 0.78 + core * 0.6) * vAlpha);
  }
`;

/** 螺旋光带特效粒子：aKind 0=光带上的串灯光珠，1=沿光带实时洒落的六臂雪花，2=洒落的细碎光点 */
export const RIBBON_FX_VERT = /* glsl */ `
  attribute float aKind;
  attribute float aT;
  attribute float aPhase;
  attribute float aSeed;
  attribute float aSize;
  attribute vec3 aColor;
  attribute vec3 aRibbonDef; // x: turns, y: phase, z: yStart
  attribute vec2 aRibbonRange; // x: yEnd, y: radiusScale

  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlake;

  const float TAU = 6.2831853;
  const float TREE_H = 11.3;
  const float TREE_R = 4.8;

  vec3 ribbonPoint(float t, float turns, float phase, float yStart, float yEnd, float rScale) {
    float y = yStart + t * (yEnd - yStart);
    float rad = TREE_R * pow(max(0.0, 1.0 - y / TREE_H), 0.9) * 0.72 * rScale + 0.2;
    float ang = phase + t * turns * TAU;
    return vec3(cos(ang) * rad, y, sin(ang) * rad);
  }

  void main() {
    float t = aT;
    vec3 base = ribbonPoint(t, aRibbonDef.x, aRibbonDef.y, aRibbonDef.z, aRibbonRange.x, aRibbonRange.y);
    float prog = uProgress * 1.14;
    float reveal = 1.0 - smoothstep(prog - 0.02, prog + 0.01, t);

    float alpha = 0.0;
    float sizeMul = 1.0;
    vec3 p = base;

    if (aKind < 0.5) {
      // 光带上的串灯光珠：贴着光带微微游走、呼吸闪烁
      float ang = aPhase * TAU;
      p += vec3(cos(ang) * 0.06, sin(ang) * 0.08, sin(ang * 1.3) * 0.06);
      float tw = pow(0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 3.2) + aPhase * 30.0), 3.0);
      alpha = reveal * uOpacity * (0.34 + 0.62 * tw);
      sizeMul = 0.72 + 0.58 * tw;
    } else {
      // 实时洒落的雪花 / 光点：从光带出生点持续飘落、向外散开，落尽后循环
      float cycle = 1.7 + aSeed * 1.9;
      float fallT = fract(uTime / cycle + aPhase);
      float fallDist = fallT * (2.2 + aSeed * 3.0);
      float drift = fallT * (0.45 + aSeed * 1.0);
      vec2 outDir = normalize(base.xz + vec2(0.001, 0.001));
      p = base;
      p.xz += outDir * drift;
      p.y -= fallDist;
      p.x += sin(uTime * 1.6 + aSeed * 20.0) * 0.18 * fallT;
      p.z += cos(uTime * 1.3 + aSeed * 17.0) * 0.18 * fallT;
      float fadeIn = smoothstep(0.0, 0.07, fallT);
      float fadeOut = 1.0 - smoothstep(0.7, 1.0, fallT);
      float tw = 0.62 + 0.38 * sin(uTime * 5.0 + aSeed * 26.0);
      alpha = reveal * uOpacity * fadeIn * fadeOut * tw * 0.82;
      sizeMul = 0.68 + fallT * 0.52;
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * sizeMul, 0.0, 34.0);
    if (alpha < 0.002) gl_PointSize = 0.0;

    vColor = aColor * (0.95 + 0.35 * aKind);
    vAlpha = alpha;
    vFlake = (aKind > 0.5 && aKind < 1.5) ? 1.0 : 0.0;
  }
`;

export const RIBBON_FX_FRAG = /* glsl */ `
  uniform sampler2D uFlakeMap;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlake;

  void main() {
    vec2 pc = gl_PointCoord - 0.5;
    float d = length(pc);
    if (d > 0.5) discard;
    float soft = pow(1.0 - d * 2.0, 2.2);
    float core = smoothstep(0.2, 0.0, d);
    vec4 fl = texture2D(uFlakeMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
    float a = mix(soft * 0.85 + core * 0.5, fl.a, vFlake);
    if (a < 0.01) discard;
    vec3 col = vColor * mix(1.0, 1.15, vFlake);
    gl_FragColor = vec4(col * a * (0.9 + core * 0.6), a * vAlpha);
  }
`;

/** 开盒光球轨迹：从礼盒顶出发，绕轴螺旋上升，末段收拢到中轴上方（与 dust.js 中 orbPath 保持一致） */
export const HELIX_GLSL = /* glsl */ `
  vec3 helixPos(float t) {
    float r = 1.9 * smoothstep(0.0, 0.28, t) * (1.0 - 0.82 * smoothstep(0.6, 1.0, t));
    float a = -1.9 - t * 2.6 * 6.2831853;
    float y = 1.3 + t * 2.9 + 0.3 * sin(t * 3.14159 * 2.0);
    return vec3(cos(a) * r, y, sin(a) * r);
  }
`;

/** 开盒光球拖尾粒子簇：沿螺旋轨迹分布的星点簇 + 光球周围方形粒子团，uHead 控制头部位置与拖尾亮度 */
export const ORB_VERT = /* glsl */ `
  attribute float aT;
  attribute float aSeed;
  attribute float aSize;
  attribute float aRad;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uHead;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;

  ${HELIX_GLSL}

  void main() {
    float t = aT;
    vec3 p = helixPos(t);
    // 点簇抖动 / 光球周围粒子团
    float swirl = aSeed * 6.2831 + t * 52.0;
    p += vec3(cos(swirl), sin(swirl * 1.7) * 0.8, sin(swirl)) * aRad;
    p.y += sin(t * 40.0 + aSeed * 9.0) * 0.03;

    float behind = uHead - t;
    float vis = step(0.0, behind) * (1.0 - smoothstep(0.0, 0.42, behind));
    float near = 1.0 - smoothstep(0.0, 0.2, behind);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float spark = 0.62 + 0.38 * sin(uTime * 9.0 + aSeed * 24.0);
    float alpha = uOpacity * vis * (0.35 + 0.65 * near) * spark;
    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * (0.7 + near * 0.8), 0.0, 32.0);
    if (alpha < 0.001) gl_PointSize = 0.0;

    vColor = aColor * (0.8 + near * 1.3);
    vAlpha = alpha;
  }
`;

export const ORB_FRAG = TREE_FRAG;

/** 光球周围的螺旋粒子环：两条交叉椭圆环，uRing 控制描出进度 */
export const RING_VERT = /* glsl */ `
  attribute float aAng;
  attribute float aRing;
  attribute float aOrder;
  attribute float aSeed;
  attribute float aSize;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uRing;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dir = aRing > 0.5 ? -1.0 : 1.0;
    float ang = aAng + uTime * (0.5 + aSeed * 0.25) * dir;
    vec3 p;
    if (aRing < 0.5) {
      // 内圈水平椭圆环
      p = vec3(cos(ang) * 4.1, sin(ang * 2.0) * 0.12, sin(ang) * 2.25);
    } else {
      // 外圈水平椭圆环（略倾斜）
      p = vec3(cos(ang) * 4.9, sin(ang * 2.0 + 1.2) * 0.2, sin(ang) * 2.65);
    }
    p.x += -0.1;
    p.y += 4.2;
    p += vec3(sin(aSeed * 40.0), cos(aSeed * 31.0), sin(aSeed * 27.0)) * 0.08;

    float reveal = smoothstep(aOrder, aOrder + 0.16, uRing);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float spark = 0.6 + 0.4 * sin(uTime * 7.0 + aSeed * 30.0);
    float alpha = uOpacity * reveal * (0.55 + 0.45 * spark);
    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * reveal, 0.0, 30.0);
    if (alpha < 0.001) gl_PointSize = 0.0;

    vColor = aColor * (0.85 + 0.5 * spark);
    vAlpha = alpha;
  }
`;

export const RING_FRAG = TREE_FRAG;

/** 炸散尘埃云：从中心炸开成悬空扁平椭球云，随后被树根吸走 */
export const DUST_VERT = /* glsl */ `
  attribute vec3 aBase;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  attribute float aPhase;

  uniform float uTime;
  uniform float uScatter;
  uniform float uGather;
  uniform float uFade;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float e = clamp(uScatter, 0.0, 1.0);
    float ee = 1.0 - pow(1.0 - e, 2.4);
    vec3 cloud = aBase * vec3(4.7, 0.88, 2.75) * (0.15 + 0.85 * ee);
    float sw = (1.0 - ee) * 4.2 + aPhase * 0.6;
    float cs = cos(sw);
    float sn = sin(sw);
    cloud.xz = vec2(cs * cloud.x - sn * cloud.z, sn * cloud.x + cs * cloud.z);
    vec3 pos = vec3(0.0, 3.95, 0.0) + cloud;
    pos.y += sin(uTime * 0.7 + aPhase * 6.2831) * 0.07;

    // 汇聚：被吸向树根并螺旋消失
    float g = clamp(uGather, 0.0, 1.0);
    float ga = aPhase * 6.2831 + g * 9.0;
    vec3 root = vec3(cos(ga) * 0.5 * (1.0 - g * 0.6), 0.15 + g * 1.5, sin(ga) * 0.5 * (1.0 - g * 0.6));
    pos = mix(pos, root, smoothstep(0.0, 0.8, g));

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.5 + 0.5 * sin(uTime * (1.2 + aSeed * 2.0) + aPhase * 6.2831);
    float appear = smoothstep(0.0, 0.12, uScatter);
    float gone = 1.0 - smoothstep(0.5, 1.0, g);
    float alpha = appear * gone * uFade * (0.35 + 0.65 * twinkle);
    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * (0.7 + 0.5 * ee), 0.0, 30.0);
    if (alpha < 0.001) gl_PointSize = 0.0;

    vColor = aColor;
    vAlpha = alpha;
  }
`;

export const DUST_FRAG = TREE_FRAG;

/** 飞雪：在相机周围的盒状区域内循环下落；大雪花采样六臂雪花纹理，小雪点为柔光圆点 */
export const SNOW_VERT = /* glsl */ `
  attribute vec3 aBase;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aFlake;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying float vAlpha;
  varying float vFlake;

  void main() {
    float fall = mod(aBase.y - uTime * aSpeed, 24.0);
    float x = aBase.x + sin(uTime * 0.45 + aPhase * 6.2831) * 1.3 + sin(uTime * 0.18 + aBase.y * 0.7) * 0.6;
    vec3 pos = vec3(x, fall - 0.8, aBase.z);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float tw = 0.7 + 0.3 * sin(uTime * 1.4 + aPhase * 9.0);
    gl_PointSize = clamp(aSize * uPixelRatio * uPointScale / max(0.1, -mv.z) * (1.0 + aFlake * 1.7), 0.0, 46.0);
    vAlpha = (0.3 + 0.42 * tw) * smoothstep(0.0, 1.2, fall) * mix(1.0, 0.72, aFlake);
    vFlake = aFlake;
  }
`;

export const SNOW_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying float vFlake;

  void main() {
    float isFlake = step(0.5, vFlake);
    vec2 pc = gl_PointCoord - 0.5;
    float d = length(pc);
    if (d > 0.5) discard;

    // 柔光圆点
    float soft = pow(1.0 - d * 2.0, 2.0);
    vec3 softCol = vec3(0.84, 0.91, 1.0);

    // 六臂雪花纹理
    vec4 fl = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
    vec3 flakeCol = vec3(0.9, 0.94, 1.0);

    vec3 col = mix(softCol, flakeCol, isFlake);
    float a = mix(soft, fl.a, isFlake);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * (a + 0.15), a * vAlpha * mix(0.8, 0.95, isFlake));
  }
`;

/** 径向光晕 / 星芒 / 通用片段 */
export const GLOW_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RADIAL_GLOW_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p) * 2.0;
    float glow = pow(max(0.0, 1.0 - d), 2.6);
    float core = smoothstep(0.22, 0.0, d);
    vec3 col = uColor * (glow + core * 1.2);
    gl_FragColor = vec4(col * uOpacity, (glow * 0.85 + core) * uOpacity);
  }
`;

export const STAR_RAYS_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float along = abs(p.x) * 2.0;
    float across = abs(p.y) * 2.0;
    float ray = pow(max(0.0, 1.0 - along), 2.2) * pow(max(0.0, 1.0 - across), 7.0);
    float flicker = 0.8 + 0.2 * sin(uTime * 2.6);
    vec3 col = uColor * ray * flicker;
    gl_FragColor = vec4(col * uOpacity, ray * uOpacity);
  }
`;
