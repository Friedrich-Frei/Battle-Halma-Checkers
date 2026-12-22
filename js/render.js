'use strict';

const SVG_NS = 'http://www.w3.org/2000/svg';

const svg = document.getElementById('board');
const coordEl = document.getElementById('coord');
const logEl = document.getElementById('log');
let cellElements, pieceGroup, highlightGroup, hoverGroup;
const liveEl = document.getElementById('live');
let lastHint = '';
let lastSel = null;
let animUntil = 0;            // до этого момента (мс) идёт скольжение: клики игнорируются, звуки не накладываются
let draft = {};               // черновик настроек: показывается в окне «Настройки»
let cur = null;               // курсор клавиатуры (id лунки)
let explore = false;          // режим исследования (клавиша X)
let kbd = false;              // фокус на доске
let ghostLayer;               // тающие фишки (render этот слой не очищает)
const GEM = STYLE.pieceSize;
const SELECT_MS = STYLE.liftMs;
const PIECE_SCALE = STYLE.pieceSelectedScale;

document.documentElement.style.setProperty('--focus', STYLE.focus);
document.documentElement.style.setProperty('--focus-width', STYLE.focusWidth);

// Рамки фокуса только при обходе клавиатурой: класс kbd на body
document.addEventListener('keydown', e => {
  if (e.key === 'Tab' || (e.key.startsWith('Arrow') && e.target === boardEl)) document.body.classList.add('kbd');
}, true);
document.addEventListener('pointerdown', () => document.body.classList.remove('kbd'), true);

const gemIcon = c => `<svg class="sw sm" viewBox="-5 -4.5 10 9"><use href="#pc-${c}" /></svg>`;

// Озвучивание для экранных дикторов (aria-live)
function announce(msg) {
  liveEl.textContent = '';
  setTimeout(() => { liveEl.textContent = msg; }, 50);
}

function el(name, attrs, parent) {
  const e = document.createElementNS(SVG_NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

// Доска целиком лежит в index.html; здесь только привязка событий
function initBoard() {
  pieceGroup = document.getElementById('pieces');
  highlightGroup = document.getElementById('marks');
  hoverGroup = document.getElementById('hover');
  ghostLayer = document.getElementById('ghosts');
  cellElements = new Map();
  svg.querySelectorAll('.cell').forEach(g => {
    const id = g.dataset.id;
    g.addEventListener('click', () => handleClick(id));
    g.addEventListener('mouseenter', () => handleHover(id));
    g.addEventListener('mouseleave', handleHoverLeave);
    cellElements.set(id, g);
  });
}

// Фишка: выбранная чуть крупнее; при ходе (from) плавно скользит из прежней лунки
function drawPiece(id, from, fromBig, ms) {
  const c = L.cells.get(id), color = board.get(id);
  const big = id === selected;
  const tf = (x, y, b) => `translate(${x}px, ${y}px) scale(${GEM * (b ? PIECE_SCALE : 1)})`;
  const u = el('use', {
    href: (kings.has(id) ? '#pk-' : '#pc-') + colorOf(color),
    transform: `translate(${c.x} ${c.y}) scale(${GEM * (big ? PIECE_SCALE : 1)})`,
    'pointer-events': 'none'
  }, pieceGroup);
  if (from) {
    const f = L.cells.get(from);
    u.animate([{ transform: tf(f.x, f.y, fromBig) }, { transform: tf(c.x, c.y, big) }], { duration: ms, delay: syncDelay(), fill: 'backwards', easing: 'ease-in-out' });
  } else if (big && lastSel !== id) {
    u.animate([{ transform: tf(c.x, c.y, false) }, { transform: tf(c.x, c.y, true) }], { duration: SELECT_MS, delay: syncDelay(), fill: 'backwards', easing: 'ease-out' });
    sndSelect(SELECT_MS / 1000);
  }
}

function hexRing(id, size, stroke, width, dash, parent) {
  const c = L.cells.get(id);
  el('use', { href: '#stone-hexagon', transform: `translate(${c.x} ${c.y}) scale(${size}) translate(-15 -13)`,
    fill: 'none', stroke, 'stroke-width': width, 'stroke-dasharray': dash, 'stroke-linejoin': 'round' }, parent);
}

// ---- Отрисовка ----
function render() {
  pieceGroup.innerHTML = '';
  highlightGroup.innerHTML = '';
  hoverGroup.innerHTML = '';

  const a = anim;
  anim = null;
  board.forEach((color, id) => { if (!a || id !== a.to) drawPiece(id); });
  if (a) {
    if (a.cap) {                // сбитая фишка тает на месте
      const g = L.cells.get(a.cap.id);
      const ghost = el('use', {
        href: (a.cap.king ? '#pk-' : '#pc-') + colorOf(a.cap.color),
        transform: `translate(${g.x} ${g.y}) scale(${GEM})`, 'pointer-events': 'none'
      }, ghostLayer);
      const at0 = s => `translate(${g.x}px, ${g.y}px) scale(${s})`;
      ghost.animate([
        { opacity: 1, transform: at0(GEM) },
        { opacity: 1, transform: at0(GEM * STYLE.ghostGrow), offset: 0.35 },
        { opacity: 0, transform: at0(GEM * STYLE.ghostShrink) }
      ], { duration: TIMING.fadeMs, delay: syncDelay() + a.ms / 2, fill: 'both' }).onfinish = () => ghost.remove();
    }
    drawPiece(a.to, a.from, a.big, a.ms);   // последней, чтобы шла поверх остальных
    sndMove(a.type, a.ms / 1000);
    animUntil = performance.now() + a.ms + syncDelay();
  }
  lastSel = selected;

  trail.forEach(id => {   // путь хода соперника/бота
    if (id !== selected) hexRing(id, STYLE.selSize, STYLE.selColor, STYLE.selWidth, 'none', highlightGroup);
  });

  if (selected) {   // шестиугольник с каймой вокруг выбранной шашки
    const g = el('g', { 'pointer-events': 'none', class: 'pulse' }, highlightGroup);
    hexRing(selected, STYLE.selSize, STYLE.selBorder, STYLE.selBorderWidth, 'none', g);
    hexRing(selected, STYLE.selSize, STYLE.selColor, STYLE.selWidth, 'none', g);
  }

  validMoves.forEach((info, id) => {
    const c = L.cells.get(id);
    const { fill, stroke } = STYLE.dot[info.type];
    el('circle', {
      cx: c.x, cy: c.y, r: STYLE.dotRadius, fill, stroke,
      'stroke-width': STYLE.dotStrokeWidth, 'pointer-events': 'none'
    }, highlightGroup);
  });

  if (cur && (explore || document.activeElement === boardEl)) {   // курсор клавиатуры
    const g = el('g', { 'pointer-events': 'none', class: explore ? '' : 'kcur' }, highlightGroup);
    hexRing(cur, STYLE.curSize, STYLE.curBorder, STYLE.curBorderWidth, 'none', g);
    hexRing(cur, STYLE.curSize, STYLE.curColor, STYLE.curWidth, STYLE.curDash, g);
  }

  const mine = !busy && !gameOver && !paused && !net.lost && !net.error && myTurn();
  cellElements.forEach((g, id) => {
    g.classList.remove('selectable', 'target');
    if (!mine) return;
    if (board.get(id) === turn) {
      if (inChain) { if (id === selected) g.classList.add('selectable'); }
      else g.classList.add('selectable');
    } else if (validMoves.has(id)) {
      g.classList.add('target');
    }
  });

  const blueIn = countInTarget('blue'), redIn = countInTarget('red');
  const total = L.blueCamp.size;
  let hint = '';
  if (gameOver) {
    hint = `<strong>${t('over', { w: winner === 'draw' ? t('win.draw') : t('win', { c: COLOR_NAME[winner] }) })}${winner === human && (net.on || mode === 'bot') ? t('you') : ''}</strong>`;
  } else if (net.error) {
    hint = net.error;
  } else if (net.lost) {
    hint = t('net.reconnect', { n: net.left });
  } else if (typeof review !== 'undefined' && review) {
    hint = t(review.run ? 'rp.playing' : 'rp.hint');
  } else if (explore) {
    hint = t('exploring');
  } else if (paused) {
    hint = t('paused');
  } else if (busy || !myTurn()) {
    hint = t(net.on ? 'oppMoves' : 'botThinks');
  } else if (selected) {
    hint = inChain ? t('chain')
      : validMoves.size ? t('options', { prefix: t('move'), n: validMoves.size })
      : t('nomoves', { cell: lbl(selected) });
  } else if (!started) {
    hint = t('ready');
  }
  const who = mode === 'local' && !net.on ? '' : ` (${t(turn === human ? 'whoYou' : net.on ? 'whoOpp' : 'whoBot')})`;
  document.getElementById('st-turn').innerHTML =
    `${t('turn')} <span>${COLOR_ICON[turn]} ${COLOR_NAME[turn]}</span>${who}`;
  const hintEl = document.getElementById('st-hint');
  hintEl.innerHTML = hint;
  hintEl.title = hintEl.textContent;
  if (hintEl.textContent && hintEl.textContent !== lastHint) announce(hintEl.textContent);
  lastHint = hintEl.textContent;
  const pair = f => [human, other(human)].map(c => `${COLOR_ICON[c]} ${f(c)}`).join(', ');
  const cnt = c => { let n = 0; board.forEach(v => { if (v === c) n++; }); return n; };
  document.getElementById('st-count').innerHTML = `${t('pieces')} ${pair(cnt)}`;
  document.getElementById('st-score').innerHTML =
    `${t('score')} ${pair(c => (c === 'blue' ? blueIn : redIn) + '/' + total)}`;
  const pb = document.getElementById('pause');
  pb.querySelector('use').setAttribute('href', paused ? 'svg/icons.svg#sym-play' : 'svg/icons.svg#sym-pause');
  pb.title = t(paused ? 'resume' : 'pause');
  pb.setAttribute('aria-label', pb.title);
  document.getElementById('end-turn').hidden = !(inChain && mine);
  updFs();
  updSnd();
  if (typeof rpUi === 'function') rpUi();
  renderTimer();
}

// [ФИКС 3.3] Таймер: если заданы индивидуальные — два счётчика с подсветкой
// активного; если задан общий — он ниже отдельной строкой; если ничего не
// задано — секундомер как раньше.
function renderTimer() {
  const timerEl = document.getElementById('timer');
  const fmt = s => {
    const v = Math.max(0, Math.floor(s));
    const m = Math.floor(v / 60), ss = v % 60;
    return String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  };

  if (perSideSec > 0) {
    timerEl.classList.add('has-side');
    const blueActive = started && !gameOver && !paused && turn === 'blue';
    const redActive  = started && !gameOver && !paused && turn === 'red';
    const cls = a => 'tm' + (a ? ' tm-active' : '');
    let html =
      `<span class="${cls(blueActive)} tm-blue">${COLOR_ICON.blue} ${fmt(timeLeft.blue)}</span>` +
      `<span class="${cls(redActive)} tm-red">${COLOR_ICON.red} ${fmt(timeLeft.red)}</span>`;
    html += `<span class="tm-total">${fmt(elapsed)}</span>`;
    timerEl.innerHTML = html;
    return;
  }

  timerEl.classList.remove('has-side');
  timerEl.textContent = fmt(limitSec ? limitSec - elapsed : elapsed);
}

function handleHover(id) {
  hoverGroup.innerHTML = '';
  coordEl.textContent = t('hole', { cell: lbl(id) });
  if (busy || gameOver || paused || !myTurn()) return;
  if (id === selected) return;
  if (board.get(id) !== turn && !validMoves.has(id)) return;
  const c = L.cells.get(id);
  el('circle', { cx: c.x, cy: c.y, r: STYLE.hoverRadius, fill: STYLE.hoverFill, 'pointer-events': 'none' }, hoverGroup);
}

function handleHoverLeave() {
  hoverGroup.innerHTML = '';
  coordEl.textContent = '';
}

function addLog(html, color) {
  const div = document.createElement('div');
  div.className = 'entry';
  div.innerHTML = html;
  logEl.appendChild(div);
  logEl.scrollTop = logEl.scrollHeight;
}

function markActive() {
  const guest = net.on && !net.host && !net.lost && !net.error;
  document.querySelectorAll('#sides button').forEach(b => {
    b.classList.toggle('active', b.dataset.side === draft.side);
    b.disabled = guest;
  });
  document.getElementById('reset').disabled = guest;
  document.getElementById('minutes').disabled = guest;
  document.getElementById('per-side').disabled = guest;
  document.querySelectorAll('#firsts button').forEach(b => {
    b.classList.toggle('active', b.dataset.first === draft.first);
    b.disabled = guest;
  });
  document.querySelectorAll('#my-colors button').forEach(b => {
    b.classList.toggle('active', b.dataset.color === draft.my);
    b.disabled = b.dataset.color === draft.foe;
  });
  document.querySelectorAll('#foe-colors button').forEach(b => {
    b.classList.toggle('active', b.dataset.color === draft.foe);
    b.disabled = net.on || b.dataset.color === draft.my;
  });
  document.querySelectorAll('#themes button').forEach(b => b.classList.toggle('active', b.dataset.theme === draft.theme));
  document.querySelectorAll('#modes button').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === draft.mode);
    b.disabled = net.on;
  });
  document.querySelectorAll('#ties button').forEach(b => {
    b.classList.toggle('active', b.dataset.tie === draft.tie);
    b.disabled = guest;
  });
  document.querySelectorAll('#dlg-set .row button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('active')));
}

// ---- Тема ----
try {
  const savedTheme = localStorage.getItem('bhc-theme');
  if (savedTheme) document.body.dataset.theme = savedTheme;
} catch (err) {}

// ---- Полный экран: доска, статус и журнал ----
function setFs(on) {
  document.body.classList.toggle('fs', on);
  updFs();
}

function updFs() {
  const on = document.body.classList.contains('fs');
  const b = document.getElementById('fs');
  b.querySelector('use').setAttribute('href', on ? 'svg/icons.svg#sym-fullscreen-out' : 'svg/icons.svg#sym-fullscreen');
  b.title = t(on ? 'fs.exit' : 'fs');
  b.setAttribute('aria-label', b.title);
}

document.getElementById('fs').addEventListener('click', () => {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  if (document.body.classList.contains('fs')) { setFs(false); return; }
  const de = document.documentElement;
  if (de.requestFullscreen) de.requestFullscreen().catch(() => setFs(true));
  else setFs(true);                                   // браузер без Fullscreen API
});
document.addEventListener('fullscreenchange', () => setFs(!!document.fullscreenElement));

// ---- Звук вкл/выкл ----
function updSnd() {
  const b = document.getElementById('snd');
  b.querySelector('use').setAttribute('href', soundOn ? 'svg/icons.svg#sym-sound-on' : 'svg/icons.svg#sym-sound-off');
  b.title = t(soundOn ? 'snd.on' : 'snd.off');
  b.setAttribute('aria-label', b.title);
}

document.getElementById('snd').addEventListener('click', () => {
  soundOn = !soundOn;
  try { localStorage.setItem('bhc-snd', soundOn ? '1' : '0'); } catch (e) {}
  updSnd();
  if (soundOn) sndSelect();
});
