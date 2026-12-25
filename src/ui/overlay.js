import { buildPoem, pickBlessing, pickGuide, pickConfession } from './poem.js';

// 代码行语法着色：字符串暖金、关键字浅蓝、函数名亮蓝白、其余亮白
function tokenize(line) {
  if (!line.code) return [{ text: line.text, cls: 'poem-comment' }];
  const raw = [];
  const re = /("[^"]*")|(\b(?:const|await|new|return)\b)|(\b[A-Za-z_]\w*(?=\())|(\s+)|([\s\S])/g;
  let m;
  while ((m = re.exec(line.text))) {
    let cls = 'poem-code';
    if (m[1]) cls = 'tok-str';
    else if (m[2]) cls = 'tok-kw';
    else if (m[3]) cls = 'tok-fn';
    raw.push({ text: m[0], cls });
  }
  // 合并相邻同类 token，减少 DOM 节点
  const out = [];
  for (const t of raw) {
    const last = out[out.length - 1];
    if (last && last.cls === t.cls) last.text += t.text;
    else out.push({ ...t });
  }
  return out;
}

// 文字层：代码诗逐行打字 + 光标、标题逐字写出、TO 名字、祝福语、按钮、闪白
export function createOverlay({ onReplay, onToggleSound, onModeChange, mode = 'default' }) {
  const aliveUi = document.getElementById('alive-ui');
  const titleScript = document.getElementById('title-script');
  const titleTo = document.getElementById('title-to');
  const titleName = document.getElementById('title-name');
  const blessing = document.getElementById('blessing');
  const blessingText = document.getElementById('blessing-text');
  const aliveHint = document.getElementById('alive-hint');
  const confession = document.getElementById('confession');
  const poemPanel = document.getElementById('poem-panel');
  const poemLines = document.getElementById('poem-lines');
  const hint = document.getElementById('hint');
  const audioHint = document.getElementById('audio-hint');
  const flash = document.getElementById('flash');
  const btnSound = document.getElementById('btn-sound');
  const btnReplay = document.getElementById('btn-replay');
  const modeDefault = document.getElementById('mode-default');
  const modeAccent = document.getElementById('mode-accent');

  let muted = false;

  function setSoundIcon() {
    btnSound.classList.toggle('muted', muted);
    btnSound.setAttribute('aria-label', muted ? '开启声音' : '关闭声音');
  }
  setSoundIcon();

  btnSound.addEventListener('click', () => {
    muted = !muted;
    setSoundIcon();
    onToggleSound(muted);
  });

  // 音效模式切换：默认音效（合成） ↔ 点缀音效（背景音乐），二选一
  let soundMode = mode === 'accent' ? 'accent' : 'default';
  function setModeUi() {
    if (!modeDefault || !modeAccent) return;
    modeDefault.classList.toggle('active', soundMode === 'default');
    modeAccent.classList.toggle('active', soundMode === 'accent');
    modeDefault.setAttribute('aria-pressed', String(soundMode === 'default'));
    modeAccent.setAttribute('aria-pressed', String(soundMode === 'accent'));
  }
  setModeUi();
  if (modeDefault) {
    modeDefault.addEventListener('click', () => {
      if (soundMode === 'default') return;
      soundMode = 'default';
      setModeUi();
      if (onModeChange) onModeChange('default');
    });
  }
  if (modeAccent) {
    modeAccent.addEventListener('click', () => {
      // 已选中「点缀音效」时再次点击：重试/重播背景音乐
      if (soundMode === 'accent') {
        if (onModeChange) onModeChange('accent');
        return;
      }
      soundMode = 'accent';
      setModeUi();
      if (onModeChange) onModeChange('accent');
    });
  }

  btnReplay.addEventListener('click', () => {
    onReplay();
  });

  // ---------- 代码诗打字 ----------
  const CHARS_PER_SEC = 26;
  let poemData = [];
  let poemRows = [];
  let poemTyped = 0;
  let poemTotal = 0;
  let poemCursor = null;
  let poemCursorLine = -1;
  let poemDone = false;

  function buildPoemDom(name) {
    poemData = buildPoem(name);
    poemLines.textContent = '';
    poemRows = [];
    poemTyped = 0;
    poemTotal = 0;
    poemCursorLine = -1;
    poemDone = false;
    if (poemCursor) {
      poemCursor.remove();
      poemCursor = null;
    }
    poemData.forEach((line, i) => {
      const row = document.createElement('div');
      row.className = 'poem-row';
      const num = document.createElement('span');
      num.className = 'poem-num';
      num.textContent = String(i + 1).padStart(2, '0');
      const code = document.createElement('span');
      code.className = 'poem-line';
      const tokens = tokenize(line).map((t) => {
        const sp = document.createElement('span');
        sp.className = t.cls;
        code.appendChild(sp);
        return { sp, text: t.text, len: t.text.length };
      });
      row.appendChild(num);
      row.appendChild(code);
      poemLines.appendChild(row);
      poemRows.push({ row, tokens, len: line.text.length });
      poemTotal += line.text.length;
    });
  }

  function renderPoem() {
    if (!poemRows.length) return;
    let remain = Math.floor(poemTyped);
    let cur = poemRows.length - 1;
    let found = false;
    for (let i = 0; i < poemRows.length; i++) {
      const r = poemRows[i];
      let lineRemain = remain;
      for (const tk of r.tokens) {
        const n = Math.max(0, Math.min(tk.len, lineRemain));
        if (tk.sp.textContent.length !== n) tk.sp.textContent = tk.text.slice(0, n);
        lineRemain -= tk.len;
      }
      if (!found && remain < r.len) {
        cur = i;
        found = true;
      }
      remain -= r.len;
    }
    if (poemDone) {
      if (poemCursor) {
        poemCursor.remove();
        poemCursor = null;
        poemCursorLine = -1;
      }
      return;
    }
    if (!poemCursor) {
      poemCursor = document.createElement('span');
      poemCursor.className = 'poem-cursor';
    }
    if (poemCursorLine !== cur) {
      poemRows[cur].row.appendChild(poemCursor);
      poemCursorLine = cur;
    }
  }

  // ---------- 标题逐字写出 ----------
  let tchars = [];
  let titleTyped = 0;
  let titleTime = 0;
  let titleStarted = false;
  let titleDone = false;

  function buildTitleDom() {
    titleScript.textContent = '';
    tchars = [];
    const text = 'Merry Christmas';
    for (const ch of text) {
      const s = document.createElement('span');
      s.className = 'tchar';
      s.textContent = ch === ' ' ? '\u00a0' : ch;
      titleScript.appendChild(s);
      tchars.push(s);
    }
    titleTyped = 0;
    titleTime = 0;
    titleStarted = false;
    titleDone = false;
    titleTo.classList.remove('show');
    blessing.classList.remove('show');
  }

  const CHAR_STEP = 0.072;
  const TO_DELAY = 1.45;
  const BLESS_DELAY = 1.95;

  function renderTitle() {
    for (let i = 0; i < tchars.length; i++) {
      tchars[i].classList.toggle('show', i < titleTyped);
    }
  }

  return {
    setName(name) {
      titleName.textContent = name;
      if (blessingText) blessingText.textContent = pickBlessing(name);
    },
    // 每次进入 / 重播时重新随机一句祝福语
    randomBlessing(name) {
      if (blessingText) blessingText.textContent = pickBlessing(name);
    },
    setPoem(name) {
      buildPoemDom(name);
      renderPoem();
      buildTitleDom();
    },
    setMuted(m) {
      muted = m;
      setSoundIcon();
    },
    // 重播时清空所有文字动画状态
    resetText() {
      poemTyped = 0;
      poemDone = false;
      if (poemCursor) {
        poemCursor.remove();
        poemCursor = null;
        poemCursorLine = -1;
      }
      renderPoem();
      buildTitleDom();
      renderTitle();
      aliveUi.classList.remove('visible');
      document.body.classList.remove('alive');
      if (aliveHint) aliveHint.classList.remove('show');
      if (confession) confession.classList.remove('visible');
    },
    // 逐字打出代码诗；active=false 时暂停推进
    updateType(dt, active = true) {
      if (!active || poemDone) return;
      poemTyped = Math.min(poemTotal, poemTyped + dt * CHARS_PER_SEC);
      if (poemTyped >= poemTotal) poemDone = true;
      renderPoem();
    },
    finishType() {
      poemTyped = poemTotal;
      poemDone = true;
      renderPoem();
    },
    // 开始逐字写标题（同时显示右侧/底部文字层）
    startTitle() {
      aliveUi.classList.add('visible');
      document.body.classList.add('alive');
      titleStarted = true;
      titleTime = 0;
      titleTyped = 0;
      titleDone = false;
      titleTo.classList.remove('show');
      blessing.classList.remove('show');
      renderTitle();
    },
    updateTitle(dt) {
      if (!titleStarted || titleDone) return;
      titleTime += dt;
      const target = Math.min(tchars.length, Math.floor(titleTime / CHAR_STEP) + 1);
      if (target !== titleTyped) {
        titleTyped = target;
        renderTitle();
      }
      if (titleTime >= TO_DELAY) titleTo.classList.add('show');
      if (titleTime >= BLESS_DELAY) blessing.classList.add('show');
      if (titleTime >= BLESS_DELAY + 0.9) titleDone = true;
    },
    finishTitle() {
      aliveUi.classList.add('visible');
      document.body.classList.add('alive');
      titleStarted = true;
      titleDone = true;
      titleTyped = tchars.length;
      renderTitle();
      titleTo.classList.add('show');
      blessing.classList.add('show');
    },
    showAlive() {
      aliveUi.classList.add('visible');
      document.body.classList.add('alive');
    },
    hideAlive() {
      aliveUi.classList.remove('visible');
      document.body.classList.remove('alive');
      if (aliveHint) aliveHint.classList.remove('show');
    },
    // 圣诞树长成、祝福词输出完毕后的亲切引导语
    showAliveHint(text) {
      if (!aliveHint) return;
      aliveHint.textContent = text || pickGuide();
      aliveHint.classList.add('show');
    },
    hideAliveHint() {
      if (aliveHint) aliveHint.classList.remove('show');
    },
    // 婉婷专属表白情话：逐行淡入
    showConfession(lines) {
      if (!confession) return;
      const data = lines || pickConfession();
      confession.textContent = '';
      const heart = document.createElement('span');
      heart.className = 'cf-heart';
      heart.textContent = '♡';
      confession.appendChild(heart);
      data.forEach((ln, i) => {
        const el = document.createElement('span');
        el.className = 'cf-line' + (i === 0 ? ' cf-name' : '');
        el.textContent = ln;
        el.style.animationDelay = `${0.35 + i * 0.72}s`;
        confession.appendChild(el);
      });
      confession.classList.add('visible');
    },
    hideConfession() {
      if (!confession) return;
      confession.classList.remove('visible');
    },
    showPoemPanel() {
      poemPanel.classList.add('visible');
    },
    hidePoemPanel() {
      poemPanel.classList.remove('visible');
    },
    showHint(text) {
      if (!hint) return;
      hint.textContent = text;
      hint.classList.add('visible');
    },
    hideHint() {
      if (!hint) return;
      hint.classList.remove('visible');
    },
    // 移动端音频被浏览器拦截时的轻触提示
    showAudioHint() {
      if (audioHint) audioHint.classList.add('visible');
    },
    hideAudioHint() {
      if (audioHint) audioHint.classList.remove('visible');
    },
    setFlash(v) {
      flash.style.opacity = String(Math.max(0, Math.min(1, v)));
    },
  };
}
