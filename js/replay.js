'use strict';

// ---- Проигрывание партии: импорт, пуск, пауза, продолжение, экспорт ----
let review = null;            // { list, pos, run } — просмотр; null — обычная игра
let warnAction = null;        // что сделать после «Продолжить» в предупреждении
const RP_COLORS = ['red', 'blue', 'green', 'purple', 'yellow', 'black', 'pink', 'aqua'];
const rpId = label => [...L.cells.values()].find(c => c.label === label)?.id;
const rpCopy = list => list.map(m => ({ side: m.side, type: m.type, path: m.path.slice(), promo: !!m.promo }));

// Одно звено на доске; возвращает снятую фишку (для анимации) или null
function rpLink(from, to, info) {
  const color = board.get(from), king = kings.delete(from);
  let cap = null;
  board.delete(from);
  if (info.type === 'capture') {
    cap = { id: info.midId, color: board.get(info.midId), king: kings.delete(info.midId) };
    board.delete(info.midId);
  }
  board.set(to, color);
  if (king) kings.add(to);
  return cap;
}

// Позиция после n ходов записи (по тем же правилам, что и игра); false — запись неверна
function rpBuild(list, n) {
  board = new Map(); kings = new Set();
  BOARD.blue.forEach(p => board.set(`${p[0]},${p[1]}`, 'blue'));
  BOARD.red.forEach(p => board.set(`${p[0]},${p[1]}`, 'red'));
  turn = first; idleMoves = 0; positions = new Map(); moveNo = 1;
  clearSelection(); inChain = false; chainPath = []; chainType = null;
  gameOver = false; winner = null; endReason = '';
  positions.set(positionKey(), 1);
  for (let i = 0; i < n; i++) {
    const m = list[i];
    if (!m || m.side !== turn || !GETTERS.hasOwnProperty(m.type) || !Array.isArray(m.path)) return false;
    const ids = m.path.map(rpId);
    if (ids.length < 2 || ids.length > CHAIN_LIMIT + 2 || (m.type !== 'capture' && ids.length > 2)) return false;
    const wasKing = kings.has(ids[0]);
    for (let j = 1; j < ids.length; j++) {
      const from = ids[j - 1], to = ids[j];
      if (!from || board.get(from) !== turn) return false;
      const info = GETTERS[m.type](from).get(to);
      if (!info) return false;
      if (j === 1) {
        const forward = m.type === 'step' && !wasKing && L.cells.get(from).y !== L.cells.get(to).y;
        idleMoves = m.type === 'capture' || forward ? 0 : idleMoves + 1;
      }
      rpLink(from, to, info);
    }
    const last = ids[ids.length - 1];
    if (L.cells.get(last).y === farY(turn)) kings.add(last);
    moveNo++; turn = other(turn);
    const key = positionKey();
    positions.set(key, (positions.get(key) || 0) + 1);
  }
  return true;
}

function rpLog() {
  logEl.innerHTML = '';
  moves.forEach((m, i) => {
    addLog(`${i + 1}. ${COLOR_ICON[m.side]} ${COLOR_NAME[m.side]}: ${m.path.join(SIGN[m.type])}`, m.side);
    const e = logEl.lastChild;
    e.dataset.n = i + 1;
    e.tabIndex = 0;
  });
}

function rpMark() {
  logEl.querySelectorAll('.entry[data-n]').forEach(e => {
    const on = !!review && +e.dataset.n === review.pos;
    e.classList.toggle('sel', on);
    if (on) e.scrollIntoView({ block: 'nearest' });
  });
}

// Показать позицию после хода n; проигрывание останавливается
function rpShow(n) {
  gameToken++;
  review.pos = n; review.run = false; busy = false;
  rpBuild(review.list, n);
  clearTimeout(trailTimer); trailUntil = 0;
  trail = [];
  ghostLayer.innerHTML = '';
  rpMark();
  markActive();
  render();
}

// Текущая партия ставится на паузу и открывается на просмотр
function rpEnter() {
  if (review) return;
  review = { list: rpCopy(moves), pos: moves.length, run: false };
  paused = false; resumeFn = null; replaying = false; inbox = [];
  if (net.on) Net.send({ k: 'pause', p: true });
  rpLog();
  rpShow(review.pos);
}

function rpPlay() {
  rpEnter();
  if (review.run || !review.list.length) return;
  if (review.pos >= review.list.length) rpShow(0);
  paused = false;
  review.run = true; busy = true;
  document.getElementById('langs').hidden = true;
  rpNext(++gameToken);
}

// Следующий ход записи: каждое звено показывается и подсвечивается отдельно
function rpNext(token) {
  if (token !== gameToken) return;
  if (review.pos >= review.list.length) { rpShow(review.pos); return; }
  const m = review.list[review.pos], ids = m.path.map(rpId);
  let j = 1;
  trail = [ids[0]];
  const link = () => {
    if (token !== gameToken) return;
    const from = ids[j - 1], to = ids[j];
    selected = from;
    validMoves = new Map();
    render();
    setTimeout(() => {
      if (token !== gameToken) return;
      const cap = rpLink(from, to, GETTERS[m.type](from).get(to));
      anim = { from, to, type: m.type, big: true, ms: TIMING.moveMs, cap };
      selected = to;
      trail.push(to);
      render();
      setTimeout(() => {
        if (token !== gameToken) return;
        if (++j < ids.length) return link();
        rpBuild(review.list, ++review.pos);
        trail = [];                       // вся серия показана — подсветка гаснет
        rpMark();
        render();
        setTimeout(() => rpNext(token), TIMING.gapMs);
      }, TIMING.moveMs + TIMING.gapMs);
    }, TIMING.selectMs);
  };
  link();
}

function rpPause() {
  if (review) rpShow(review.pos);
  else rpEnter();
}

// Игра идёт дальше с показанной позиции, всё после неё из журнала удаляется
function rpCommit(send) {
  const r = review;
  if (!r) return;
  review = null;
  moves = rpCopy(r.list.slice(0, r.pos));
  rpLog();
  paused = false; resumeFn = null; replaying = false; inbox = []; busy = false;
  started = moves.length > 0;
  trail = [];
  if (perSideSec) for (const s in timeLeft) if (timeLeft[s] <= 0) timeLeft[s] = perSideSec;
  if (limitSec && elapsed >= limitSec) elapsed = 0;
  clearInterval(timerId);
  timerId = setInterval(tick, 1000);
  if (send && net.on && !net.lost && !net.error) Net.send({ k: 'load', first, moves, elapsed, timeLeft });
}

function rpResume() {
  if (!review) { setPause(false); if (net.on) Net.send({ k: 'pause', p: false }); return; }
  if (net.lost || net.error) return;
  rpShow(review.pos);
  rpCommit(true);
  if (!hasAnyMove(turn)) {
    gameOver = true; winner = other(turn);
    logEnd(t('r.nomoves'));
  }
  markActive();
  render();
  if (!gameOver && !myTurn() && !net.on) scheduleBot();
}

// Журнал, присланный соперником
function rpNetLoad(d) {
  if (!Array.isArray(d.moves) || (d.first !== 'blue' && d.first !== 'red')) return netError('ILLEGAL_MOVE', true);
  gameToken++;
  first = d.first;
  if (!rpBuild(d.moves, d.moves.length)) return netError('ILLEGAL_MOVE', true);
  review = { list: rpCopy(d.moves), pos: d.moves.length, run: false };
  elapsed = Math.max(0, parseInt(d.elapsed, 10) || 0);
  for (const s in timeLeft) timeLeft[s] = Math.max(0, parseInt(d.timeLeft && d.timeLeft[s], 10) || 0);
  closeDlg('dlg-warn');
  rpCommit(false);
  addLog(t('rp.netLoaded'), null);
  markActive();
  render();
}

// Разбор PDN этой игры
function rpParse(text) {
  const tags = {};
  for (const [, k, v] of text.matchAll(/\[(\w+) "([^"]*)"\]/g)) tags[k] = v;
  const start = tags.WhiteSide === 'top' ? 'blue' : tags.WhiteSide === 'bottom' ? 'red' : first;
  const list = [];
  const body = text.replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ');
  for (const tk of body.split(/\s+/)) {
    if (!tk || /^(\d+\.|\*|1-0|0-1|1\/2-1\/2)$/.test(tk)) continue;
    const s = tk.replace(/\u00d7/g, 'x').replace(/\u2212/g, '-');
    const mt = /^([a-i][1-9](?:([-:x])[a-i][1-9])+)(=K)?$/.exec(s);
    if (!mt) return null;
    list.push({
      side: list.length % 2 ? other(start) : start,
      type: { '-': 'step', ':': 'own', x: 'capture' }[mt[2]],
      path: mt[1].split(/[-:x]/), promo: !!mt[3]
    });
  }
  return list.length ? { list, start, tags } : null;
}

function rpImport(text) {
  const p = rpParse(text);
  rpEnter();
  const old = first;
  if (p) first = p.start;
  if (!p || !rpBuild(p.list, p.list.length)) {
    first = old;
    rpShow(review.pos);
    addLog(t('rp.bad'), null);
    announce(t('rp.bad'));
    return;
  }
  const mine = p.tags[human === first ? 'WhiteColor' : 'BlackColor'];
  const foe = p.tags[human === first ? 'BlackColor' : 'WhiteColor'];
  if (!net.on && RP_COLORS.includes(mine) && RP_COLORS.includes(foe) && mine !== foe) { myColor = mine; foeColor = foe; }
  review.list = p.list;
  moves = rpCopy(p.list);
  startedAt = new Date();
  elapsed = 0;
  timeLeft = { blue: perSideSec, red: perSideSec };
  rpLog();
  rpShow(0);
}

// Предупреждение, если прерывается незаконченная партия
function rpGuard(action, opener) {
  if (review || gameOver || !moves.length) return action();
  warnAction = action;
  openDlg('dlg-warn', opener);
}

// Состояние кнопок (вызывается из render)
function rpUi() {
  const run = !!(review && review.run);
  const off = (id, v) => { document.getElementById(id).disabled = v; };
  off('rp-import', run);
  off('rp-play', run || !moves.length);
  off('rp-pause', !run && (!!review || !moves.length));
  off('rp-resume', !review && !paused);
  off('rp-export', !moves.length);
  document.querySelectorAll('#icons > button, #lang-btn').forEach(b => {
    b.disabled = run || (b.id === 'reset' && net.on && !net.host && !net.lost && !net.error);
  });
}

const rpFile = document.getElementById('rp-file');
document.getElementById('rp-import').addEventListener('click', e => rpGuard(() => { rpEnter(); rpFile.click(); }, e.currentTarget));
document.getElementById('rp-play').addEventListener('click', e => rpGuard(rpPlay, e.currentTarget));
document.getElementById('rp-pause').addEventListener('click', rpPause);
document.getElementById('rp-resume').addEventListener('click', rpResume);
document.getElementById('rp-export').addEventListener('click', () => savePdn());
document.getElementById('warn-go').addEventListener('click', () => {
  closeDlg('dlg-warn');
  const f = warnAction;
  warnAction = null;
  if (f) f();
});

rpFile.addEventListener('change', () => {
  const f = rpFile.files[0];
  rpFile.value = '';
  if (f && f.size < 200000) f.text().then(rpImport);
});

function rpSelect(e) {
  const d = e.target.closest('.entry[data-n]');
  if (!d || !review || review.run) return false;
  rpShow(+d.dataset.n);
  return true;
}
logEl.addEventListener('click', rpSelect);
logEl.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && rpSelect(e)) e.preventDefault();
});
