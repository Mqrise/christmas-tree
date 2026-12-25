import * as THREE from 'three';

// 参考图坐标系 1024×512；移动端 1 倍超采样且跳过 Canvas 模糊滤镜，加快首屏绘制
const REF_W = 1024;
const REF_H = 512;
const COARSE = typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || Math.min(window.screen.width, window.screen.height) <= 480);
const S = COARSE ? 1 : 1.5;

// 统一设置画布模糊滤镜：移动端直接跳过（ctx.filter 在手机上非常耗时）
function setBlur(ctx, px) {
  if (!COARSE) ctx.filter = `blur(${px}px)`;
}

// 最终镜头参数（与 main.js 中 FINAL_CAM 对齐）
const CAM_Y = 6.065;
const CAM_Z = 12.29;
const CAM_PITCH = 0.05;
const TAN_HALF = Math.tan((58 * Math.PI) / 360); // tan(29°)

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

// ---------- 夜空点缀：金色弯月 + 伴星 + 长流星痕 ----------
function drawMoon(ctx) {
  const mx = 818;
  const my = 92;
  const r = 15;
  // 柔和月晕（淡蓝紫，避免变成大亮球）
  const halo = ctx.createRadialGradient(mx, my, r * 0.8, mx, my, r * 2.8);
  halo.addColorStop(0, 'rgba(200,215,255,0.22)');
  halo.addColorStop(0.5, 'rgba(170,190,240,0.08)');
  halo.addColorStop(1, 'rgba(150,170,230,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(mx, my, r * 2.8, 0, Math.PI * 2);
  ctx.fill();

  // 弯月：圆盘减去右上偏移的圆，形成朝右上开口的月牙
  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, Math.PI * 2);
  ctx.clip();
  const grad = ctx.createLinearGradient(mx - r, my + r, mx + r, my - r);
  grad.addColorStop(0, '#f9e9b4');
  grad.addColorStop(0.6, '#ffe6a4');
  grad.addColorStop(1, '#e8c97e');
  ctx.fillStyle = grad;
  ctx.fillRect(mx - r - 1, my - r - 1, r * 2 + 2, r * 2 + 2);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(mx + 5.6, my - 4.8, r * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 月牙边缘一点暖光
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  setBlur(ctx, 2.4);
  ctx.strokeStyle = 'rgba(255,226,160,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mx, my, r - 1.2, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();
  ctx.restore();

  // 四芒星
  const drawSparkle = (sx, sy, size, alpha) => {
    ctx.save();
    ctx.translate(sx, sy);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.6);
    g.addColorStop(0, `rgba(255,250,235,${alpha})`);
    g.addColorStop(0.35, `rgba(230,240,255,${alpha * 0.35})`);
    g.addColorStop(1, 'rgba(220,235,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, size * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, alpha + 0.2)})`;
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(-size * 2.2, 0);
      ctx.quadraticCurveTo(0, -size * 0.28, size * 2.2, 0);
      ctx.quadraticCurveTo(0, size * 0.28, -size * 2.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };
  drawSparkle(836, 85, 4.4, 0.95);
  drawSparkle(946, 70, 2.4, 0.8);
  drawSparkle(902, 112, 1.7, 0.55);
  drawSparkle(330, 62, 1.6, 0.5);
  drawSparkle(120, 130, 1.4, 0.4);

  // 右上角长流星痕
  ctx.save();
  setBlur(ctx, 0.6);
  const sg = ctx.createLinearGradient(864, 62, 1026, 52);
  sg.addColorStop(0, 'rgba(200,220,255,0)');
  sg.addColorStop(0.3, 'rgba(225,238,255,0.5)');
  sg.addColorStop(0.85, 'rgba(255,252,245,0.95)');
  sg.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.strokeStyle = sg;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(864, 62);
  ctx.lineTo(1026, 52);
  ctx.stroke();
  ctx.restore();
}

// ---------- 山脊：平滑山体 + 顶部微光 + 雪沟 ----------
function drawMountain(ctx, pts, opt) {
  const {
    top = '#26315a',
    bottom = '#1a2445',
    baseY = 330,
    ridgeLight = 'rgba(110,132,195,0.32)',
    seed = 1,
  } = opt;
  const rnd = mulberry32(seed);

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], baseY);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.lineTo(last[0], baseY);
    ctx.closePath();
  };

  // 主体渐变
  ctx.save();
  const g = ctx.createLinearGradient(0, 100, 0, baseY);
  g.addColorStop(0, top);
  g.addColorStop(0.55, bottom);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  trace();
  ctx.fill();

  // 山体内部：柔和雪面高光与斜向雪沟
  ctx.clip();
  const minY = Math.min(...pts.map((p) => p[1]));
  const hg = ctx.createLinearGradient(0, minY, 0, minY + 90);
  hg.addColorStop(0, 'rgba(120,145,205,0.3)');
  hg.addColorStop(1, 'rgba(90,115,175,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, minY - 10, REF_W, 110);
  setBlur(ctx, 3);
  for (let i = 0; i < 16; i++) {
    const px = rnd() * REF_W;
    const py = minY + 12 + rnd() * 90;
    const len = 18 + rnd() * 46;
    ctx.strokeStyle = `rgba(110,135,195,${0.08 + rnd() * 0.12})`;
    ctx.lineWidth = 1 + rnd() * 2.2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + len * 0.35, py + len * 0.3, px + len * 0.7, py + len * 0.62);
    ctx.stroke();
  }
  ctx.restore();

  // 山脊线柔光
  ctx.save();
  setBlur(ctx, 1.6);
  ctx.strokeStyle = ridgeLight;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
  ctx.restore();
}

// ---------- 雪松：羽状分层下垂枝（细长枝梢 + 枝间上收 + 枝头积雪） ----------
function drawPine(ctx, rnd, x, baseY, h, w, o = {}) {
  const {
    bodyTop = '#24365c',
    bodyBot = '#101c36',
    snow = 0.42,
    snowColor = '168,192,235',
    alpha = 1,
    blur = 0.4,
  } = o;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (blur > 0) setBlur(ctx, blur);
  const tiers = Math.max(8, Math.round(h / 8));
  ctx.lineCap = 'round';

  // 树干
  const trunkW = Math.max(1.4, w * 0.03);
  ctx.fillStyle = bodyBot;
  ctx.beginPath();
  ctx.moveTo(x - trunkW, baseY);
  ctx.lineTo(x - trunkW * 0.5, baseY - h * 0.18);
  ctx.lineTo(x + trunkW * 0.5, baseY - h * 0.18);
  ctx.lineTo(x + trunkW, baseY);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < tiers; i++) {
    const ti = i / tiers;
    const yBot = baseY - h * (0.03 + ti * 0.9);
    const tierH = (h / tiers) * 2.0;
    const yTop = yBot - tierH;
    const halfW = (w / 2) * (1 - ti * 0.9) * (0.84 + rnd() * 0.26);
    if (halfW < 1.2) continue;

    // 底缘波浪状枝梢：枝尖下垂、枝间上收，越靠外越明显
    const nTips = Math.max(2, Math.round(halfW / Math.max(2.2, w * 0.075)));
    const tips = [];
    for (let j = 0; j <= nTips; j++) {
      const u = j / nTips;
      const outer = Math.abs(u - 0.5) * 2;
      tips.push({
        x: x - halfW + halfW * 2 * u,
        y: yBot - tierH * (0.02 + 0.1 * outer + rnd() * 0.05),
      });
    }
    // 底缘控制点：相邻枝尖之间抬高，形成层叠的羽状缺口
    const edge = [];
    for (let j = 0; j <= nTips; j++) {
      edge.push(tips[j]);
      if (j < nTips) {
        edge.push({
          x: (tips[j].x + tips[j + 1].x) / 2,
          y: yBot - tierH * (0.3 + rnd() * 0.08),
        });
      }
    }

    const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
    grad.addColorStop(0, bodyTop);
    grad.addColorStop(0.62, bodyTop);
    grad.addColorStop(1, bodyBot);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.quadraticCurveTo(x - halfW * 0.52, yTop + tierH * 0.44, edge[0].x, edge[0].y);
    for (let j = 1; j < edge.length - 1; j++) {
      const mx = (edge[j].x + edge[j + 1].x) / 2;
      const my = (edge[j].y + edge[j + 1].y) / 2;
      ctx.quadraticCurveTo(edge[j].x, edge[j].y, mx, my);
    }
    const lastE = edge[edge.length - 1];
    ctx.lineTo(lastE.x, lastE.y);
    ctx.quadraticCurveTo(x + halfW * 0.52, yTop + tierH * 0.44, x, yTop);
    ctx.closePath();
    ctx.fill();

    // 羽状枝纹：从树心向各枝梢散开的细亮枝线
    ctx.strokeStyle = `rgba(${snowColor},${0.13 + snow * 0.16})`;
    ctx.lineWidth = Math.max(0.6, w * 0.011);
    for (let j = 0; j <= nTips; j++) {
      const tp = tips[j];
      ctx.beginPath();
      ctx.moveTo(x + (tp.x - x) * 0.12, yTop + tierH * 0.52);
      ctx.quadraticCurveTo(x + (tp.x - x) * 0.58, yTop + tierH * 0.74, tp.x, tp.y - tierH * 0.04);
      ctx.stroke();
    }

    // 枝头积雪：每根枝梢上缘的亮色短弧
    if (snow > 0 && halfW > 3.2) {
      ctx.lineWidth = Math.max(0.8, w * 0.022);
      for (let j = 0; j <= nTips; j++) {
        if (rnd() < 0.22) continue;
        const tp = tips[j];
        const seg = Math.min(halfW * 0.2, tierH * 0.36);
        ctx.strokeStyle = `rgba(${snowColor},${snow * (0.34 + 0.42 * rnd())})`;
        ctx.beginPath();
        ctx.moveTo(tp.x - seg, tp.y - tierH * 0.1);
        ctx.quadraticCurveTo(tp.x, tp.y - tierH * 0.24, tp.x + seg, tp.y - tierH * 0.1);
        ctx.stroke();
      }
      // 枝梢外侧的细针叶（羽状散开）
      if (halfW > 10) {
        ctx.strokeStyle = `rgba(${snowColor},${snow * 0.22})`;
        ctx.lineWidth = Math.max(0.6, w * 0.009);
        for (const sgn of [-1, 1]) {
          const tp = sgn < 0 ? tips[0] : tips[nTips];
          for (let k = 0; k < 3; k++) {
            const len = tierH * (0.16 + rnd() * 0.14);
            ctx.beginPath();
            ctx.moveTo(tp.x - sgn * 2, tp.y - tierH * (0.08 + k * 0.07));
            ctx.lineTo(tp.x + sgn * len * 0.55, tp.y + len * 0.35 - tierH * 0.08);
            ctx.stroke();
          }
        }
      }
    }
  }
  ctx.restore();
}

// ---------- 雪顶小屋：厚雪板屋顶 + 暖棕木墙 + 发光十字格窗 ----------
function drawHouse(ctx, rnd, x, baseY, w, opt = {}) {
  const { lit = 1 } = opt;
  const halfW = w * 0.5;
  const wallH = w * 0.46;
  const roofH = w * 0.42;
  const eaveY = baseY - wallH;
  const apexY = eaveY - roofH;
  const over = w * 0.1;
  const slab = Math.max(3.0, w * 0.085);
  ctx.save();

  // 雪堆底座
  const mound = ctx.createRadialGradient(x, baseY + 1, 1, x, baseY + 1, w * 0.78);
  mound.addColorStop(0, 'rgba(70,92,136,0.95)');
  mound.addColorStop(0.65, 'rgba(42,58,98,0.85)');
  mound.addColorStop(1, 'rgba(28,40,72,0)');
  ctx.fillStyle = mound;
  ctx.beginPath();
  ctx.ellipse(x, baseY + 2, w * 0.78, Math.max(3.5, w * 0.11), 0, 0, Math.PI * 2);
  ctx.fill();

  // 暖光晕
  const glowR = w * 1.15;
  const gy = eaveY + wallH * 0.35;
  const glow = ctx.createRadialGradient(x, gy, 1, x, gy, glowR);
  glow.addColorStop(0, `rgba(255,176,92,${0.42 * lit})`);
  glow.addColorStop(0.45, `rgba(255,150,70,${0.15 * lit})`);
  glow.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, gy, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 墙体
  const wallGrad = ctx.createLinearGradient(0, eaveY, 0, baseY);
  wallGrad.addColorStop(0, '#6b4837');
  wallGrad.addColorStop(0.55, '#513629');
  wallGrad.addColorStop(1, '#2e2022');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(x - halfW, eaveY, halfW * 2, wallH);
  // 山墙
  ctx.beginPath();
  ctx.moveTo(x - halfW, eaveY + 1);
  ctx.lineTo(x, apexY + roofH * 0.2);
  ctx.lineTo(x + halfW, eaveY + 1);
  ctx.closePath();
  ctx.fill();
  // 木板竖纹
  ctx.strokeStyle = 'rgba(26,16,16,0.3)';
  ctx.lineWidth = 0.6;
  for (let lx = x - halfW + 3; lx < x + halfW; lx += 3.4) {
    ctx.beginPath();
    ctx.moveTo(lx, eaveY + 1.5);
    ctx.lineTo(lx, baseY - 0.5);
    ctx.stroke();
  }
  // 屋檐阴影
  ctx.fillStyle = 'rgba(12,12,24,0.55)';
  ctx.fillRect(x - halfW, eaveY + 1, halfW * 2, wallH * 0.12);

  // 窗
  const drawWin = (wx, wy, ww, wh) => {
    const wg = ctx.createRadialGradient(wx, wy, 0.3, wx, wy, Math.max(ww, wh) * 3.4);
    wg.addColorStop(0, `rgba(255,204,120,${0.68 * lit})`);
    wg.addColorStop(0.5, `rgba(255,168,80,${0.22 * lit})`);
    wg.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(ww, wh) * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd98e';
    ctx.fillRect(wx - ww / 2, wy - wh / 2, ww, wh);
    const lg = ctx.createLinearGradient(0, wy - wh / 2, 0, wy + wh / 2);
    lg.addColorStop(0, '#fff0b8');
    lg.addColorStop(1, '#ffb85e');
    ctx.fillStyle = lg;
    ctx.fillRect(wx - ww / 2 + 0.5, wy - wh / 2 + 0.5, ww - 1, wh - 1);
    ctx.strokeStyle = 'rgba(90,52,28,0.85)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(wx, wy - wh / 2);
    ctx.lineTo(wx, wy + wh / 2);
    ctx.moveTo(wx - ww / 2, wy);
    ctx.lineTo(wx + ww / 2, wy);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(70,40,24,0.9)';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(wx - ww / 2, wy - wh / 2, ww, wh);
  };

  // 主墙窗
  const nWin = w > 64 ? 4 : w > 44 ? 3 : 2;
  const winW = Math.max(3.2, w * 0.082);
  const winH = winW * 1.25;
  const winY = eaveY + wallH * 0.52;
  const span = halfW * 1.5;
  for (let i = 0; i < nWin; i++) {
    const dx = -span / 2 + (span * i) / (nWin - 1);
    if (Math.abs(dx) < w * 0.085) continue;
    drawWin(x + dx, winY, winW, winH);
  }
  // 门
  if (w > 40) {
    ctx.fillStyle = '#1d1315';
    ctx.fillRect(x - w * 0.05, baseY - wallH * 0.72, w * 0.1, wallH * 0.72);
    ctx.fillStyle = 'rgba(255,190,110,0.5)';
    ctx.fillRect(x - w * 0.02, baseY - wallH * 0.6, w * 0.04, wallH * 0.24);
  }
  // 山墙阁楼窗
  if (w > 38) {
    drawWin(x, apexY + roofH * 0.56, winW * 0.78, winW * 0.86);
  }

  // 屋顶两片厚雪板：沿两坡的「Λ」形厚雪带，露出山墙与阁楼窗
  const drawSlope = (side, light) => {
    const ex = x + side * (halfW + over);
    const ey = eaveY + 2.2;
    const grad = ctx.createLinearGradient(x, apexY, ex, ey);
    if (side < 0) {
      grad.addColorStop(0, light ? '#e9effc' : '#d7e1f6');
      grad.addColorStop(0.55, '#bccbe8');
      grad.addColorStop(1, '#93a5cd');
    } else {
      grad.addColorStop(0, '#ccd8f1');
      grad.addColorStop(0.55, '#a7b7d9');
      grad.addColorStop(1, '#7e91ba');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    // 外缘（上沿）
    ctx.moveTo(x, apexY - slab * 0.9);
    ctx.quadraticCurveTo(x + side * halfW * 0.5, apexY + roofH * 0.44, ex, ey - slab * 0.5);
    // 檐口雪头
    ctx.quadraticCurveTo(ex + side * 1.6, ey + slab * 0.8, ex - side * 2.4, ey + slab);
    // 内缘（下沿）
    ctx.lineTo(x + side * halfW * 0.1, apexY + slab * 0.95);
    ctx.closePath();
    ctx.fill();
    // 雪板底缘阴影
    ctx.strokeStyle = 'rgba(16,20,40,0.78)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + side * halfW * 0.1, apexY + slab * 0.95);
    ctx.lineTo(ex - side * 2.4, ey + slab);
    ctx.stroke();
  };
  drawSlope(-1, true);
  drawSlope(1, false);
  // 屋脊高光
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(x - 0.5, apexY - slab * 0.8);
  ctx.quadraticCurveTo(x - halfW * 0.5, apexY + roofH * 0.44, x - halfW - over * 0.75, eaveY - slab * 0.2);
  ctx.stroke();

  // 烟囱
  if (w > 44) {
    const cx = x + halfW * 0.5;
    const cy = apexY + roofH * 0.52;
    ctx.fillStyle = '#3a2b2c';
    ctx.fillRect(cx, cy - w * 0.13, Math.max(3, w * 0.065), w * 0.14);
    ctx.fillStyle = '#e4ecfb';
    ctx.fillRect(cx - 1, cy - w * 0.15, Math.max(3, w * 0.065) + 2, w * 0.05);
  }
  ctx.restore();
}

// ---------- 圣诞树右下方：一对戴围巾、依偎看雪的情侣 ----------
function drawCouple(ctx, x, baseY, s = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(s, s);

  // 脚下雪堆与柔和暖光
  const mound = ctx.createRadialGradient(0, -1, 1, 0, -1, 34);
  mound.addColorStop(0, 'rgba(64,84,128,0.85)');
  mound.addColorStop(0.6, 'rgba(40,56,96,0.5)');
  mound.addColorStop(1, 'rgba(28,42,74,0)');
  ctx.fillStyle = mound;
  ctx.beginPath();
  ctx.ellipse(0, -1, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const glow = ctx.createRadialGradient(0, -22, 2, 0, -22, 34);
  glow.addColorStop(0, 'rgba(255,196,168,0.2)');
  glow.addColorStop(0.5, 'rgba(255,170,150,0.07)');
  glow.addColorStop(1, 'rgba(255,160,140,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -22, 34, 0, Math.PI * 2);
  ctx.fill();

  // ---- 左侧：深蓝大衣 + 白围巾（稍高一点，头向右倾） ----
  // 大衣
  const coatL = ctx.createLinearGradient(-16, -32, 2, 0);
  coatL.addColorStop(0, '#33477c');
  coatL.addColorStop(0.55, '#243563');
  coatL.addColorStop(1, '#16234a');
  ctx.fillStyle = coatL;
  ctx.beginPath();
  ctx.moveTo(-15.5, -1);
  ctx.quadraticCurveTo(-16.5, -20, -12.5, -27);
  ctx.quadraticCurveTo(-8, -31, -3.5, -27);
  ctx.quadraticCurveTo(0.5, -20, 0, -1);
  ctx.closePath();
  ctx.fill();
  // 大衣上的雪点高光
  ctx.fillStyle = 'rgba(196,216,255,0.5)';
  for (const [px, py, r] of [[-11, -21, 0.9], [-6, -13, 1.1], [-12, -8, 0.8], [-4, -24, 0.8], [-8.5, -3, 0.9]]) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 白围巾（绕颈一圈 + 垂下的围巾尾）
  ctx.strokeStyle = '#eef2ff';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-13, -27.5);
  ctx.quadraticCurveTo(-7.5, -24.6, -2.6, -28.4);
  ctx.stroke();
  ctx.strokeStyle = '#dbe4fa';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(-12.6, -27);
  ctx.quadraticCurveTo(-14.4, -19, -12.2, -12.5);
  ctx.stroke();
  // 头（微微向右靠）
  ctx.save();
  ctx.translate(-7.4, -36.6);
  ctx.rotate(0.16);
  ctx.fillStyle = '#ecc8b2';
  ctx.beginPath();
  ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  // 深色头发 / 毛线帽
  ctx.fillStyle = '#1b2748';
  ctx.beginPath();
  ctx.arc(0, -1.4, 5.7, Math.PI * 0.98, Math.PI * 2.02);
  ctx.quadraticCurveTo(2.4, -3.2, -0.6, -2.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4f6ff';
  ctx.beginPath();
  ctx.ellipse(-0.2, -5.4, 5.2, 2.2, 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.6, -8.6, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ---- 右侧：浅粉大衣 + 粉围巾（头向左靠，贴着对方） ----
  const coatR = ctx.createLinearGradient(0, -31, 17, 0);
  coatR.addColorStop(0, '#f6d9de');
  coatR.addColorStop(0.5, '#e7b9c6');
  coatR.addColorStop(1, '#b98ea6');
  ctx.fillStyle = coatR;
  ctx.beginPath();
  ctx.moveTo(1, -1);
  ctx.quadraticCurveTo(0.2, -19, 4, -26);
  ctx.quadraticCurveTo(8.4, -30.5, 12.8, -26);
  ctx.quadraticCurveTo(17, -19, 16.2, -1);
  ctx.closePath();
  ctx.fill();
  // 大衣高光
  ctx.fillStyle = 'rgba(255,244,240,0.55)';
  for (const [px, py, r] of [[5.2, -20, 1.0], [10.6, -12, 1.1], [13.2, -6, 0.8], [7.6, -23, 0.8]]) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 粉围巾
  ctx.strokeStyle = '#f6a9bc';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(3.6, -27.4);
  ctx.quadraticCurveTo(8.6, -24.4, 13.4, -28.2);
  ctx.stroke();
  ctx.strokeStyle = '#ef94ad';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(4.4, -26.8);
  ctx.quadraticCurveTo(2.2, -20, 3.8, -13.6);
  ctx.stroke();
  // 头（向左靠）
  ctx.save();
  ctx.translate(8.4, -35.4);
  ctx.rotate(-0.16);
  ctx.fillStyle = '#f2d0ba';
  ctx.beginPath();
  ctx.arc(0, 0, 5.1, 0, Math.PI * 2);
  ctx.fill();
  // 栗色头发
  ctx.fillStyle = '#5a3a3a';
  ctx.beginPath();
  ctx.arc(0.4, -1.2, 5.5, Math.PI * 0.95, Math.PI * 2.06);
  ctx.quadraticCurveTo(2.8, -2.4, 0.4, -2.2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5.0, 1.4, 2.2, 4.2, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 相依的肩头小暖光
  ctx.fillStyle = 'rgba(255,226,214,0.7)';
  ctx.beginPath();
  ctx.arc(0.8, -29.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- 远景层：月亮 + 两层山脉 + 远处雪坡与远景小松树 ----------
function drawFar(ctx) {
  const rnd = mulberry32(20241225);
  drawMoon(ctx);

  // 远山（左）
  drawMountain(
    ctx,
    [
      [-10, 228], [30, 206], [70, 186], [110, 166], [150, 142], [186, 132], [215, 140], [240, 152],
      [270, 150], [300, 136], [330, 120], [355, 124], [385, 142], [420, 162], [460, 180], [500, 192],
      [540, 200], [580, 206],
    ],
    { top: '#232e56', bottom: '#161f3d', baseY: 330, ridgeLight: 'rgba(118,140,205,0.36)', seed: 3 }
  );
  // 远山（右）
  drawMountain(
    ctx,
    [
      [540, 206], [580, 196], [620, 180], [660, 158], [700, 140], [730, 132], [760, 138], [790, 126],
      [820, 112], [850, 104], [875, 112], [905, 128], [935, 142], [965, 146], [1000, 140], [1034, 132],
    ],
    { top: '#232e56', bottom: '#161f3d', baseY: 330, ridgeLight: 'rgba(118,140,205,0.34)', seed: 7 }
  );
  // 近山（左、右）：更暗更近
  drawMountain(
    ctx,
    [[-10, 264], [40, 240], [90, 222], [140, 210], [190, 204], [240, 210], [290, 222], [340, 232], [390, 236], [440, 240], [480, 244]],
    { top: '#1b2544', bottom: '#121a32', baseY: 345, ridgeLight: 'rgba(84,108,172,0.24)', seed: 11 }
  );
  drawMountain(
    ctx,
    [[560, 242], [610, 232], [660, 220], [720, 212], [780, 208], [840, 212], [900, 214], [960, 206], [1034, 196]],
    { top: '#1b2544', bottom: '#121a32', baseY: 345, ridgeLight: 'rgba(84,108,172,0.22)', seed: 13 }
  );

  // 山脚夜雾 + 远处雪坡带
  const band = ctx.createLinearGradient(0, 316, 0, 396);
  band.addColorStop(0, 'rgba(34,50,90,0)');
  band.addColorStop(0.35, 'rgba(40,58,102,0.72)');
  band.addColorStop(0.62, 'rgba(38,54,96,0.94)');
  band.addColorStop(1, 'rgba(26,38,72,1)');
  ctx.fillStyle = band;
  ctx.fillRect(-10, 316, REF_W + 20, 84);

  // 远景小松树（沿地平线两侧）
  const farPines = [
    [20, 384, 66, 26], [46, 384, 88, 32], [76, 386, 54, 22], [106, 386, 44, 18],
    [138, 386, 38, 16], [174, 386, 44, 18], [212, 386, 36, 15], [248, 386, 42, 17],
    [284, 386, 34, 14], [320, 386, 38, 16], [352, 386, 32, 13],
    [674, 386, 36, 15], [708, 386, 42, 17], [746, 386, 34, 14], [782, 386, 40, 16],
    [820, 386, 48, 19], [858, 386, 42, 17], [896, 386, 54, 21], [934, 384, 66, 25],
    [970, 384, 80, 30], [1004, 382, 88, 32],
  ];
  for (const [x, by, h, w] of farPines) {
    drawPine(ctx, rnd, x, by, h, w, {
      bodyTop: '#1a2947',
      bodyBot: '#0e1830',
      snow: 0.26,
      snowColor: '120,148,200',
      alpha: 0.92,
      blur: 0.6,
    });
  }
}

// ---------- 中景层：雪坡 + 中景雪松 + 两簇小屋 ----------
function drawMid(ctx) {
  const rnd = mulberry32(77231);

  // 中景雪坡（左右两片，底缘渐隐融入雪地）
  const drawHill = (pts) => {
    ctx.save();
    const g = ctx.createLinearGradient(0, 396, 0, 462);
    g.addColorStop(0, 'rgba(58,80,124,0.92)');
    g.addColorStop(0.35, 'rgba(42,60,100,0.96)');
    g.addColorStop(0.72, 'rgba(30,44,78,0.9)');
    g.addColorStop(1, 'rgba(22,34,62,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], 464);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.lineTo(last[0], 464);
    ctx.closePath();
    ctx.fill();
    // 坡顶高光
    setBlur(ctx, 1.6);
    ctx.strokeStyle = 'rgba(130,158,214,0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    ctx.restore();
  };
  // 中景雪松（房屋后方，枝形更羽状，底部被雪坡自然遮住）
  const pines = [
    // 左
    [14, 448, 240, 100], [50, 448, 184, 78], [88, 446, 130, 54], [130, 446, 100, 42],
    [186, 446, 94, 38], [222, 446, 118, 48], [268, 446, 84, 34], [306, 446, 66, 28],
    [344, 446, 56, 23],
    // 右
    [674, 446, 64, 26], [712, 446, 88, 36], [750, 446, 74, 30], [792, 446, 92, 38],
    [838, 446, 110, 46], [878, 446, 150, 60], [918, 446, 184, 74], [958, 446, 208, 86],
    [998, 446, 162, 66],
  ];
  for (const [x, by, h, w] of pines) {
    drawPine(ctx, rnd, x, by, h, w, {
      bodyTop: '#2a3e68',
      bodyBot: '#152340',
      snow: 0.58,
      snowColor: '160,186,232',
      alpha: 1,
      blur: 0.35,
    });
  }

  // 中景雪坡（左右两片，坡顶贴合小屋地基，底缘渐隐融入雪地）
  drawHill([
    [-10, 448], [30, 436], [66, 426], [103, 417], [130, 414], [152, 413], [178, 406],
    [200, 400], [224, 406], [256, 408], [300, 416], [350, 428], [400, 440], [452, 448],
  ]);
  drawHill([
    [588, 448], [650, 438], [690, 426], [712, 418], [723, 414], [752, 417], [776, 411],
    [804, 414], [823, 426], [852, 420], [875, 414], [930, 414], [986, 408], [1034, 402],
  ]);

  // 小屋（按参考图排布：左簇 5 栋沿坡错落、右簇 5 栋）
  const houses = [
    // 左簇
    { x: 103, base: 417, w: 28 },
    { x: 152, base: 416, w: 68 },
    { x: 200, base: 400, w: 26 },
    { x: 207, base: 431, w: 38 },
    { x: 256, base: 408, w: 25 },
    // 右簇
    { x: 723, base: 414, w: 27 },
    { x: 776, base: 412, w: 23 },
    { x: 770, base: 434, w: 35 },
    { x: 823, base: 428, w: 64 },
    { x: 875, base: 415, w: 35 },
  ];
  houses.sort((a, b) => a.base - b.base);
  for (const hs of houses) {
    drawHouse(ctx, rnd, hs.x, hs.base, hs.w, { lit: 1 });
  }
}

// ---------- 近景层：两侧大松树 + 底边小松树 + 底角雪堆 + 树底右侧情侣 ----------
function drawNear(ctx) {
  const rnd = mulberry32(99881);

  // 前景两侧大松树
  const pines = [
    [8, 502, 230, 152, 1], [46, 500, 172, 112, 1], [86, 498, 116, 72, 1], [130, 498, 56, 32, 1],
    [1016, 502, 226, 148, 1], [980, 500, 174, 112, 1], [942, 498, 122, 74, 1], [898, 498, 58, 32, 1],
  ];
  for (const [x, by, h, w] of pines) {
    drawPine(ctx, rnd, x, by, h, w, {
      bodyTop: '#1d2f52',
      bodyBot: '#0b162c',
      snow: 0.46,
      snowColor: '150,178,224',
      alpha: 1,
      blur: 0.35,
    });
  }
  // 底边小松树剪影
  const small = [
    [160, 498, 46, 19], [236, 498, 42, 17], [320, 498, 46, 19], [344, 496, 36, 15],
    [700, 498, 42, 17], [738, 498, 48, 19], [888, 498, 48, 19], [920, 498, 42, 17],
  ];
  for (const [x, by, h, w] of small) {
    drawPine(ctx, rnd, x, by, h, w, {
      bodyTop: '#16264a',
      bodyBot: '#0a1428',
      snow: 0.34,
      snowColor: '130,158,205',
      alpha: 1,
      blur: 0.35,
    });
  }

  // 底角雪堆
  for (const [cx, cy, rx, ry] of [[36, 486, 96, 18], [988, 486, 96, 18]]) {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    g.addColorStop(0, 'rgba(72,96,142,0.7)');
    g.addColorStop(0.55, 'rgba(48,68,110,0.4)');
    g.addColorStop(1, 'rgba(30,44,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 圣诞树右下方一对戴围巾的情侣（底部礼盒右侧雪地上）
  drawCouple(ctx, 684, 504, 0.86);
}

function makeLayer(z, renderOrder, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = REF_W * S;
  canvas.height = REF_H * S;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;

  let drawn = false;
  const draw = () => {
    if (drawn) return;
    drawn = true;
    const ctx = canvas.getContext('2d');
    ctx.scale(S, S);
    drawFn(ctx);
    tex.needsUpdate = true;
  };

  // 让平面在最终镜头下恰好铺满屏幕，参考图坐标可直接映射为屏幕坐标
  const depth = CAM_Z - z;
  const H = 2 * TAN_HALF * depth;
  const W = H * (REF_W / REF_H);
  const yc = CAM_Y - CAM_PITCH * depth;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  mesh.position.set(0, yc, z);
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = false;
  return { mesh, mat, draw };
}

// 绘制参考图三层背景（远景山月 / 中景雪松小屋 / 近景框景松树与右下角情侣）
export function createBackdrop() {
  const group = new THREE.Group();
  const layers = [
    makeLayer(-6.5, -6, drawFar),
    makeLayer(-2.0, -5, drawMid),
    makeLayer(1.2, -4, drawNear),
  ];
  for (const l of layers) {
    l.mesh.visible = false;
    group.add(l.mesh);
  }

  // 首屏绘制完成后再利用空闲时间逐层绘制，避免阻塞弹窗出现（树长成前必然已画完）
  let next = 0;
  const schedule = (fn) => {
    if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 600 });
    else setTimeout(fn, 80);
  };
  const paintNext = () => {
    if (next >= layers.length) return;
    layers[next++].draw();
    if (next < layers.length) schedule(paintNext);
  };
  schedule(paintNext);

  return {
    group,
    setOpacity(v) {
      const o = Math.max(0, Math.min(1, v));
      if (o > 0.004) {
        // 兜底：若背景开始显现时仍有层未绘制，立即补齐
        while (next < layers.length) layers[next++].draw();
      }
      for (const l of layers) {
        l.mat.opacity = o;
        l.mesh.visible = o > 0.004;
      }
    },
  };
}
