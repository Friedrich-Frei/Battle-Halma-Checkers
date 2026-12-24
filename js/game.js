'use strict';

// ---- Настройки ----
const IDLE_LIMIT = 40;      // полуходов подряд без взятия и без шага вперёд
const CHAIN_LIMIT = 18;     // максимальная длина серии взятий (звеньев)

// ---- Доска из hex.svg: feld — контур, holen — лунки, blue/green — лагеря ----
const BOARD = {
  outline: [[56,166],[146,166],[191,88],[146,10],[56,10],[11,88]],
  holes: [
    [65,150.4],[83,150.4],[101,150.4],[119,150.4],[137,150.4],
    [56,134.8],[74,134.8],[92,134.8],[110,134.8],[128,134.8],[146,134.8],
    [47,119.2],[65,119.2],[83,119.2],[101,119.2],[119,119.2],[137,119.2],[155,119.2],
    [38,103.6],[56,103.6],[74,103.6],[92,103.6],[110,103.6],[128,103.6],[146,103.6],[164,103.6],
    [29,88],[47,88],[65,88],[83,88],[101,88],[119,88],[137,88],[155,88],[173,88],
    [38,72.4],[56,72.4],[74,72.4],[92,72.4],[110,72.4],[128,72.4],[146,72.4],[164,72.4],
    [47,56.8],[65,56.8],[83,56.8],[101,56.8],[119,56.8],[137,56.8],[155,56.8],
    [56,41.2],[74,41.2],[92,41.2],[110,41.2],[128,41.2],[146,41.2],
    [65,25.6],[83,25.6],[101,25.6],[119,25.6],[137,25.6]
  ],
  blue: [[65,25.6],[83,25.6],[101,25.6],[119,25.6],[137,25.6],[56,41.2],[74,41.2],[92,41.2],[110,41.2],[128,41.2],[146,41.2],[47,56.8],[65,56.8],[83,56.8],[101,56.8],[119,56.8],[137,56.8],[155,56.8]],
  red: [[65,150.4],[83,150.4],[101,150.4],[119,150.4],[137,150.4],[56,134.8],[74,134.8],[92,134.8],[110,134.8],[128,134.8],[146,134.8],[47,119.2],[65,119.2],[83,119.2],[101,119.2],[119,119.2],[137,119.2],[155,119.2]]
};

// 6 направлений шестиугольной решётки; ключ направления — округлённые (dx/9, dy/15)
const DIRS = { R: [2,0], L: [-2,0], DR: [1,1], DL: [-1,1], UR: [1,-1], UL: [-1,-1] };
const ALL6 = Object.values(DIRS);
// Шаг и прыжок через свою: влево, вправо и две диагонали вперёд
const FWD = {
  blue: [DIRS.R, DIRS.L, DIRS.DR, DIRS.DL],
  red:  [DIRS.R, DIRS.L, DIRS.UR, DIRS.UL]
};

// Знаки записи хода — html-сущности, чтобы не было разночтений
const SIGN = { step: '&minus;', own: '&colon;', capture: '&times;' };

// 'blue' (верх, ходит первым) и 'red' (низ) — только обозначения сторон; цвет камней задают myColor / foeColor
let myColor = 'blue', foeColor = 'red';
const colorOf = side => (side === human ? myColor : foeColor);
const COLOR_NAME = { get blue() { return t('c.' + colorOf('blue')); }, get red() { return t('c.' + colorOf('red')); } };
const COLOR_ICON = { get blue() { return gemIcon(colorOf('blue')); }, get red() { return gemIcon(colorOf('red')); } };
const other = c => (c === 'blue' ? 'red' : 'blue');
const farY = c => (c === 'blue' ? L.maxY : L.minY);   // последний ряд поля соперника

// ---- Состояние ----
let L = null;                 // подготовленная доска
let board = new Map();        // id лунки -> 'blue' | 'red'
let first = 'red';            // кто ходит первым ('red' — нижние, 'blue' — верхние)
let turn = 'red';
let human = 'red';            // по умолчанию вы играете нижними
let selected = null;
let validMoves = new Map();   // id цели -> { type, midId }
let inChain = false;
let chainPath = [];
let chainType = null;
let gameOver = false;
let busy = false;             // думает или ходит бот
let idleMoves = 0;
let positions = new Map();
let moveNo = 1;
let gameToken = 0;
let kings = new Set();        // id лунок, где стоят дамки
let winner = null;            // 'blue' | 'red' | 'draw' по окончании партии
let limitSec = 0;             // лимит времени партии, с (0 — без лимита)
let elapsed = 0;              // прошло секунд
let timerId = null;
let minutes = 0;              // время партии по настройкам, мин (0 — без лимита)

// [ФИКС 3.3] Индивидуальные таймеры: лимит стороны в минутах и остаток в секундах
let perSideMin = 0;           // лимит индивидуального таймера, мин (0 — без лимита)
let perSideSec = 0;           // то же в секундах (вычисляется в startGame)
let timeLeft = { blue: 0, red: 0 };   // остаток времени каждой стороны, с

const net = { on: false, host: false, lost: false, error: '', left: 0, timer: null };   // on — идёт партия по сети
let mode = 'bot';             // 'bot' | 'local' (на одной доске)
let tieBreak = false;         // тай-брейк по окончании общего времени
let replaying = false;        // показывается ход бота или соперника
let inbox = [];               // звенья соперника, ждущие показа
const myTurn = () => turn === human || (mode === 'local' && !net.on);
let paused = false;
let started = false;          // первый ход ещё не сделан: таймер стоит
let moves = [];               // ходы партии для PDN: { side, type, path[], promo }
let startedAt = new Date();
let endReason = '';
let anim = null;              // последний ход для анимации (читает render)
let trail = [];               // поля текущего хода: подсвечены все звенья серии
let trailTimer = null, trailUntil = 0;

// Гасит подсветку после окончания всей анимации хода
function trailOff() {
  clearTimeout(trailTimer);
  const ms = Math.max(0, animUntil - performance.now()) + TIMING.hlMs;
  trailUntil = performance.now() + ms;
  trailTimer = setTimeout(() => { trail = []; render(); }, ms);
}
let resumeFn = null;          // отложенное действие бота, пока идёт пауза

// ---- Доска: лунки, соседи, нумерация ----
// Ряды a–i снизу вверх; лунка в ряду — 1..N слева направо (N = число лунок в ряду).
function prepareBoard() {
  const rowsY = [...new Set(BOARD.holes.map(h => h[1]))].sort((a, b) => a - b);
  const cells = new Map();
  BOARD.holes.forEach(([x, y]) => {
    const row = BOARD.holes.filter(h => h[1] === y).sort((a, b) => a[0] - b[0]);
    const i = row.findIndex(h => h[0] === x && h[1] === y);
    const letter = String.fromCharCode(97 + rowsY.length - 1 - rowsY.indexOf(y));
    cells.set(`${x},${y}`, {
      id: `${x},${y}`, x, y, letter, digit: i + 1, label: letter + (i + 1),
      nbrs: new Map()
    });
  });
  cells.forEach(c => cells.forEach(t => {
    if (t === c) return;
    const dx = t.x - c.x, dy = t.y - c.y, d2 = dx * dx + dy * dy;
    if (d2 > 420) return;
    c.nbrs.set(Math.round(dx / 9) + ',' + Math.round(dy / 15), t.id);
  }));
  const toId = p => `${p[0]},${p[1]}`;
  return {
    cells, rowsY,
    minY: rowsY[0], maxY: rowsY[rowsY.length - 1],
    blueCamp: new Set(BOARD.blue.map(toId)),
    redCamp: new Set(BOARD.red.map(toId))
  };
}

const lbl = id => L.cells.get(id).label;

function at(id, d) {
  const c = L.cells.get(id);
  if (!c) return null;
  const t = c.nbrs.get(d[0] + ',' + d[1]);
  return t || null;
}

function progress(color, y) {
  return color === 'blue' ? (y - L.minY) / (L.maxY - L.minY) : (L.maxY - y) / (L.maxY - L.minY);
}

function countInTarget(color) {
  const target = color === 'blue' ? L.redCamp : L.blueCamp;
  let n = 0;
  board.forEach((c, id) => { if (c === color && target.has(id)) n++; });
  return n;
}

// ---- Возможные ходы ----
// Простая: прыжок через соседнюю чужую. Дамка: через первую чужую на луче, посадка на любую свободную за ней
function getCaptures(id) {
  const res = new Map();
  const me = board.get(id);
  if (!me) return res;
  const king = kings.has(id);
  for (const d of ALL6) {
    let mid = at(id, d);
    if (king) while (mid && !board.has(mid)) mid = at(mid, d);
    if (!mid) continue;
    const mp = board.get(mid);
    if (!mp || mp === me) continue;
    let to = at(mid, d);
    while (to && !board.has(to)) {
      res.set(to, { type: 'capture', midId: mid });
      if (!king) break;
      to = at(to, d);
    }
  }
  return res;
}

function getOwnJumps(id) {
  const res = new Map();
  const me = board.get(id);
  if (!me || kings.has(id)) return res;
  for (const d of FWD[me]) {
    const mid = at(id, d);
    if (!mid || board.get(mid) !== me) continue;
    const to = at(mid, d);
    if (to && !board.has(to)) res.set(to, { type: 'own', midId: mid });
  }
  return res;
}

function getSteps(id) {
  const res = new Map();
  const me = board.get(id);
  if (!me) return res;
  if (kings.has(id)) {
    for (const d of ALL6) for (let t = at(id, d); t && !board.has(t); t = at(t, d)) res.set(t, { type: 'step', midId: null });
    return res;
  }
  for (const d of FWD[me]) {
    const to = at(id, d);
    if (to && !board.has(to)) res.set(to, { type: 'step', midId: null });
  }
  return res;
}

function hasAnyMove(color) {
  for (const [id, c] of board) {
    if (c !== color) continue;
    if (getCaptures(id).size || getOwnJumps(id).size || getSteps(id).size) return true;
  }
  return false;
}

// ---- Ход человека ----
function clearSelection() {
  selected = null;
  validMoves = new Map();
}

const GETTERS = { step: getSteps, own: getOwnJumps, capture: getCaptures };
const allMoves = id => new Map([...getSteps(id), ...getOwnJumps(id), ...getCaptures(id)]);

function finishChain() {
  if (!inChain || !myTurn() || busy || paused || gameOver || net.lost || net.error) return;
  logMove(turn, chainType, chainPath);
  endTurn();
}

function handleClick(id) {
  if (gameOver || busy || paused || net.lost || net.error || !myTurn() || performance.now() < animUntil) return;

  if (inChain) {
    if (validMoves.has(id)) executeMove(selected, id, validMoves.get(id));
    else if (id === selected) finishChain();
    return;
  }

  if (board.get(id) === turn) {
    if (selected === id) { clearSelection(); render(); return; }
    const all = allMoves(id);
    if (!all.size) return;
    selected = id; validMoves = all; render();
    return;
  }

  if (selected && validMoves.has(id)) {
    executeMove(selected, id, validMoves.get(id));
    return;
  }
  if (selected) { clearSelection(); render(); }
}

// ---- Выполнение хода (общее для человека и бота) ----
// cont — продолжение серии бота; человек после взятия может продолжить или остановиться
function executeMove(fromId, toId, info, cont) {
  if (typeof review !== 'undefined' && review) rpCommit(true);   // ход из просмотра: партия идёт отсюда
  const color = board.get(fromId);
  const mine = myTurn();
  if (net.on && turn === human) Net.send({ k: 'link', from: fromId, to: toId, type: info.type });
  if (!inChain) {
    chainPath = [fromId];
    chainType = info.type;

    // [ФИКС 3.1] idleMoves сбрасывается ТОЛЬКО на взятие или небитьевой шаг
    // обычной фишки вперёд. Прыжок через свою, шаги дамки (вперёд/назад),
    // боковые шаги — считаются как простой полуход без прогресса.
    const fc = L.cells.get(fromId), tc = L.cells.get(toId);
    const wasKing0 = kings.has(fromId);
    const isRegularForwardStep = info.type === 'step' && !wasKing0 && fc.y !== tc.y;
    if (info.type === 'capture' || isRegularForwardStep) idleMoves = 0;
    else idleMoves++;
  }
  chainPath.push(toId);

  clearTimeout(trailTimer);
  trailUntil = 0;
  trail = chainPath.slice();

  anim = {
    from: fromId, to: toId, type: info.type, big: selected === fromId || color !== human, ms: mine ? TIMING.ownMoveMs : TIMING.moveMs,
    cap: info.type === 'capture' ? { id: info.midId, color: board.get(info.midId), king: kings.has(info.midId) } : null
  };
  const wasKing = kings.delete(fromId);
  board.delete(fromId);
  if (info.type === 'capture') { board.delete(info.midId); kings.delete(info.midId); }
  board.set(toId, color);
  if (wasKing) kings.add(toId);
  selected = toId;

  if (cont) {
    inChain = true;
    validMoves = info.type === 'capture' ? getCaptures(toId) : new Map();
    render();
    return;
  }
  if (info.type === 'capture' && mine && chainPath.length <= CHAIN_LIMIT) {
    const more = getCaptures(toId);
    if (more.size) {
      inChain = true;
      validMoves = more;
      render();
      return;
    }
  }
  inChain = false;
  logMove(color, chainType, chainPath);
  endTurn();
}

function logMove(color, type, path) {
  moves.push({ side: color, type, path: path.map(lbl) });
  addLog(`${moveNo}. ${COLOR_ICON[color]} ${COLOR_NAME[color]}: ${path.map(lbl).join(SIGN[type])}`, color);
  announce(t('aria.' + type, { who: COLOR_NAME[color], from: lbl(path[0]), to: path.slice(1).map(lbl).join(', ') }));
}

// [ФИКС 3.2] Ключ позиции включает тип фишки (обычная/дамка), иначе позиция
// «дамка на e5» и «обычная на e5» дают одинаковый ключ и ложно срабатывает
// троекратное повторение.
function positionKey() {
  const parts = [];
  board.forEach((c, id) => parts.push(`${id}:${c[0]}${kings.has(id) ? 'K' : ''}`));
  return parts.sort().join(';') + '|' + turn;
}

function endTurn() {
  const mover = turn;
  const firstMove = !started;
  started = true;
  if (firstMove && typeof GameAnalytics !== 'undefined') GameAnalytics.firstMove();
  if (selected && board.get(selected) === turn && !kings.has(selected) && L.cells.get(selected).y === farY(turn)) {
    kings.add(selected);
    if (moves.length) moves[moves.length - 1].promo = true;
  }
  clearSelection();
  inChain = false;
  chainPath = [];
  moveNo++;
  turn = other(turn);
  if (net.on && mover === human) Net.send({ k: 'end', key: positionKey() });

  let reason = null, win = null;
  const pieces = c => { let n = 0; board.forEach(v => { if (v === c) n++; }); return n; };
  if (!pieces(turn)) { reason = t('r.nopieces'); win = other(turn); }
  else if (!hasAnyMove(turn)) { reason = t('r.nomoves'); win = other(turn); }
  else {
    const key = positionKey();
    const n = (positions.get(key) || 0) + 1;
    positions.set(key, n);
    if (idleMoves >= IDLE_LIMIT) reason = t('r.idle', { n: IDLE_LIMIT });
    else if (n >= 3) reason = t('r.repeat');
    if (reason) win = campWinner();
  }
  if (reason) {
    gameOver = true;
    winner = win;
    logEnd(reason, true);
  }
  render();
  trailOff();
  if (!gameOver && !myTurn() && !net.on) scheduleBot();
}

// ---- Время и итог по лагерям ----
function campWinner() {
  const b = countInTarget('blue'), r = countInTarget('red');
  return b > r ? 'blue' : r > b ? 'red' : 'draw';
}

function logEnd(reason, track = false) {
  trailOff();
  endReason = reason;
  addLog(t('gameOver', { reason, bn: COLOR_NAME.blue, rn: COLOR_NAME.red, b: countInTarget('blue'), r: countInTarget('red'), w: winner === 'draw' ? t('w.draw') : COLOR_NAME[winner] }), null);
  if (track && typeof GameAnalytics !== 'undefined') {
    const result = winner === 'draw' ? 'draw' : winner === human ? 'win' : 'loss';
    GameAnalytics.gameEnd(result);
  }
}

// [ФИКС 3.3] Индивидуальный таймер: сторона, у которой обнулился счётчик,
// проигрывает немедленно, независимо от общего таймера и числа фишек в лагере.
// Если одновременно обнулились оба — ничья.
function timeOutSide(side) {
  clearInterval(timerId);
  gameToken++;
  gameOver = true; busy = false;
  clearSelection(); inChain = false; chainPath = [];
  winner = side === 'draw' ? 'draw' : other(side);
  const reason = side === 'draw' ? t('r.timeBoth') : t('r.timeOne', { who: COLOR_NAME[side] });
  logEnd(reason, true);
  if (net.on && net.host) Net.send({ k: 'timeout', side });
  render();
}

function tick() {
  if (gameOver) { clearInterval(timerId); return; }
  if (paused || !started || net.lost || net.error || (typeof review !== 'undefined' && review)) return;

  // [ФИКС 3.3] Сначала индивидуальные таймеры — они имеют приоритет.
  // Хозяин объявляет проигрыш по времени; гость ждёт сообщения 'timeout'.
  if (perSideSec > 0 && !replaying) {
    const active = turn;
    if (active === 'blue') timeLeft.blue = Math.max(0, timeLeft.blue - 1);
    else timeLeft.red = Math.max(0, timeLeft.red - 1);

    const bothZero = timeLeft.blue <= 0 && timeLeft.red <= 0;
    const oneZero = timeLeft[active] <= 0;

    if (bothZero || oneZero) {
      if (net.on && !net.host) { renderTimer(); return; }
      return timeOutSide(bothZero ? 'draw' : active);
    }
  }

  elapsed++;
  if (limitSec && elapsed >= limitSec) {
    if (net.on && !net.host) { renderTimer(); return; }   // время объявляет хозяин
    timeUp();
    return;
  }
  renderTimer();
}

function timeUp() {
  clearInterval(timerId);
  gameToken++;                  // отменяет отложенные ходы бота
  gameOver = true; busy = false;
  clearSelection(); inChain = false; chainPath = [];
  winner = campWinner();
  if (winner === 'draw' && tieBreak) winner = tieWinner();
  logEnd(t('r.time'), true);
  if (net.on && net.host) Net.send({ k: 'timeup' });
  render();
}

// Тай-брейк: больше дамок, затем суммарная глубина в лагере соперника (ряды 1–3)
function tieWinner() {
  const score = s => {
    const camp = s === 'blue' ? L.redCamp : L.blueCamp;
    let k = 0, d = 0;
    board.forEach((c, id) => {
      if (c !== s) return;
      if (kings.has(id)) k++;
      if (camp.has(id)) d += Math.round(progress(s, L.cells.get(id).y) * 8) - 5;
    });
    return k * 1000 + d;
  };
  const b = score('blue'), r = score('red');
  return b > r ? 'blue' : r > b ? 'red' : 'draw';
}

// ---- Пауза ----
function whenRunning(fn) {
  if (paused) resumeFn = fn; else fn();
}

function setPause(p) {
  if (gameOver || paused === p) return;
  paused = p;
  if (!paused && resumeFn) { const f = resumeFn; resumeFn = null; f(); }
  render();
}

function togglePause() {
  if (gameOver || (typeof review !== 'undefined' && review && review.run)) return;
  setPause(!paused);
  if (net.on) Net.send({ k: 'pause', p: paused });
}

// ---- Игра по сети (Trystero): создавший — хозяин, он выбирает сторону/время и начинает партии ----
function netInfo(msg) {
  document.getElementById('net-info').textContent = msg;
}

function netOpen(code, host) {
  if (typeof Net === 'undefined') { netInfo(t('net.nolib')); return; }
  clearInterval(net.timer);
  net.on = false; net.lost = false; net.error = ''; net.host = host;
  Net.open(code);
  if (host) {
    history.replaceState(null, '', '#' + code);       // чтобы хозяин мог перезагрузить страницу и вернуться
    showInvite(location.href);
  }
  netInfo(t(host ? 'net.wait' : 'net.joining'));
  markActive();
}

// Новая партия: в сети её начинает только хозяин, гостю уходит 'start'
function newGame() {
  if (net.lost || net.error) {
    clearInterval(net.timer);
    net.on = net.lost = false; net.error = '';
    Net.close();
  }
  if (net.on) {
    if (!net.host) return;
    Net.send({ k: 'start', side: human, first, hc: myColor, gc: foeColor, min: minutes, per: perSideMin, tie: tieBreak });
  }
  startGame();
}

function onNetJoin() {
  clearInterval(net.timer);
  if (net.on) {                       // соперник вернулся: отдаём ему состояние партии
    net.lost = false;
    const push = () => {
      if (replaying || inbox.length) { setTimeout(push, 200); return; }
      Net.send({ k: 'sync', s: snapshot() });
    };
    push();
    addLog(t('net.resumed'), null);
    markActive(); render();
  } else if (net.host) {
    net.on = true;
    netInfo(t('net.joined'));
    newGame();
    closeDlg('dlg-net');
    addLog(t('net.joined'), null);
  } else {
    netInfo(t('net.hostFound'));
  }
}

function onNetLeave() {
  if (!net.on) return;
  if (typeof GameAnalytics !== 'undefined') GameAnalytics.networkEvent('disconnect');
  net.lost = true; net.left = RECONNECT_SEC;
  clearInterval(net.timer);
  addLog(t('net.reconnect', { n: net.left }), null);
  markActive(); render();
  if (gameOver) return;
  net.timer = setInterval(() => {
    if (--net.left > 0) { document.getElementById('st-hint').textContent = t('net.reconnect', { n: net.left }); return; }
    techWin();
  }, 1000);
}

function techWin() {
  clearInterval(net.timer); clearInterval(timerId);
  gameToken++;
  gameOver = true; busy = false; replaying = false;
  clearSelection(); inChain = false; chainPath = [];
  winner = human;
  net.on = net.lost = false;
  Net.close();
  logEnd(t('r.tech') + ' (RECONNECT_TIMEOUT)', true);
  markActive(); render();
}

function netError(code, tell) {
  code = String(code).replace(/[^A-Z_]/g, '');
  gameToken++;
  inbox = []; replaying = false;
  net.error = t('net.desync') + ' (' + code + ')';
  if (typeof GameAnalytics !== 'undefined') GameAnalytics.networkEvent('error');
  if (tell) Net.send({ k: 'error', code });
  addLog(net.error, null);
  markActive(); render();
}

function snapshot() {
  return {
    board: [...board], kings: [...kings], turn, first, side: other(human), host: !net.host,
    hc: myColor, gc: foeColor, min: minutes, per: perSideMin, tie: tieBreak,
    timeLeft, elapsed, idle: idleMoves, pos: [...positions], moveNo, moves, started, paused,
    chain: inChain ? { path: chainPath, type: chainType } : null,
    over: gameOver, winner, reason: endReason
  };
}

function adopt(s) {
  net.on = true; net.lost = false; net.error = ''; net.host = !!s.host;
  human = s.side; myColor = s.gc; foeColor = s.hc; first = s.first;
  minutes = s.min; perSideMin = s.per; tieBreak = !!s.tie;
  startGame(false);
  board = new Map(s.board); kings = new Set(s.kings); turn = s.turn;
  timeLeft = s.timeLeft; elapsed = s.elapsed; idleMoves = s.idle; positions = new Map(s.pos);
  moveNo = s.moveNo; moves = s.moves; started = s.started; paused = s.paused;
  moves.forEach((m, i) => {
    if (!SIGN[m.type] || (m.side !== 'blue' && m.side !== 'red')) return;
    const path = m.path.map(p => String(p).replace(/[^a-i0-9]/g, ''));
    addLog(`${i + 1}. ${COLOR_ICON[m.side]} ${COLOR_NAME[m.side]}: ${path.join(SIGN[m.type])}`, m.side);
  });
  if (s.chain) {
    inChain = true; chainPath = s.chain.path; chainType = s.chain.type;
    selected = chainPath[chainPath.length - 1];
    validMoves = getCaptures(selected);
  }
  if (s.over) { gameOver = true; winner = s.winner; logEnd(String(s.reason).replace(/[<>&]/g, '')); }
  closeDlg('dlg-net');
  addLog(t('net.resumed'), null);
  render();
}

function onNetMsg(d) {
  if (d.k === 'load') return rpNetLoad(d);
  if (review && ['pause', 'timeup', 'timeout'].includes(d.k)) return;
  if (d.k === 'start') {
    if (net.host) return;
    net.on = true; net.lost = false; net.error = '';
    human = other(d.side); first = d.first; foeColor = d.hc; myColor = d.gc;
    minutes = Math.max(0, Math.min(60, parseInt(d.min, 10) || 0));
    perSideMin = Math.max(0, Math.min(60, parseInt(d.per, 10) || 0));
    tieBreak = !!d.tie;
    netInfo(t('net.joined'));
    startGame();
    closeDlg('dlg-net');
    addLog(t('net.joined'), null);
  } else if (d.k === 'sync') {
    if (net.on && net.host) return;   // при обоюдном обрыве верно состояние хозяина
    adopt(d.s);
  } else if (d.k === 'color') {
    if (d.c !== myColor) { foeColor = d.c; markActive(); render(); }
  } else if (d.k === 'link' || d.k === 'end') {
    inbox.push(d);
    pump();
  } else if (d.k === 'error') {
    netError(d.code, false);
  } else if (d.k === 'pause') {
    setPause(!!d.p);
  } else if (d.k === 'timeup') {
    if (!gameOver) timeUp();
  } else if (d.k === 'timeout') {
    if (!gameOver) timeOutSide(d.side === 'draw' ? 'draw' : d.side);
  }
}

// Звенья соперника показываются по очереди и проверяются теми же правилами
function pump() {
  if (replaying || !inbox.length || net.error || review) return;
  const d = inbox.shift();
  if (gameOver) { inbox = []; return; }
  if (turn === human) { netError('NOT_YOUR_TURN', true); return; }
  if (d.k === 'end') {
    if (!inChain) { netError('ILLEGAL_MOVE', true); return; }
    logMove(turn, chainType, chainPath);
    endTurn();
    if (!gameOver && d.key !== positionKey()) { netError('ILLEGAL_MOVE', true); return; }
    pump();
    return;
  }
  if (inChain && chainPath.length > CHAIN_LIMIT) { netError('CAPTURE_CHAIN_LIMIT_REACHED', true); return; }
  const ok = board.get(d.from) === turn && ['step', 'own', 'capture'].includes(d.type) &&
    (!inChain || (d.from === selected && d.type === 'capture' && chainType === 'capture')) &&
    GETTERS[d.type](d.from).has(d.to);
  if (!ok) { netError('ILLEGAL_MOVE', true); return; }
  replaying = true;
  const token = gameToken;
  setTimeout(() => {                    // сначала гаснет подсветка прошлого хода
    if (token === gameToken) whenRunning(() => playLink(d.from, d.to, d.type, true, pump));
  }, inChain ? 0 : Math.max(0, trailUntil - performance.now()));
}

// ---- Новая партия ----
function startGame(track = true) {
  gameToken++;
  L = prepareBoard();
  board = new Map();
  BOARD.blue.forEach(p => board.set(`${p[0]},${p[1]}`, 'blue'));
  BOARD.red.forEach(p => board.set(`${p[0]},${p[1]}`, 'red'));
  turn = first;
  clearSelection();
  inChain = false; chainPath = [];
  gameOver = false; busy = false;
  idleMoves = 0; positions = new Map(); moveNo = 1;
  kings = new Set(); winner = null;
  moves = []; startedAt = new Date(); endReason = '';
  limitSec = perSideMin ? 0 : minutes * 60;     // при «времени на сторону» общий лимит не действует
  elapsed = 0;

  // [ФИКС 3.3] Сброс индивидуальных таймеров
  perSideSec = perSideMin * 60;
  timeLeft = { blue: perSideSec, red: perSideSec };

  paused = false; resumeFn = null; started = false;
  if (typeof review !== 'undefined') review = null;
  replaying = false; inbox = [];
  ghostLayer.innerHTML = '';
  clearTimeout(trailTimer); trailUntil = 0;
  trail = [];
  positions.set(positionKey(), 1);
  clearInterval(timerId);
  timerId = setInterval(tick, 1000);
  logEl.innerHTML = '';
  addLog(t('started', { first: COLOR_NAME[first], side: COLOR_NAME[human] }), null);
  markActive();
  render();
  if (typeof GameAnalytics !== 'undefined') GameAnalytics.gameStart(track);
  if (!myTurn() && !net.on) scheduleBot();
}

document.getElementById('reset').addEventListener('click', newGame);
document.getElementById('net-create').addEventListener('click', () => {
  netOpen(Math.random().toString(36).slice(2, 10), true);
});
document.getElementById('net-join').addEventListener('click', () => {
  const c = document.getElementById('net-code').value.trim().split('#').pop();
  if (c) netOpen(c, false);
});
document.getElementById('pause').addEventListener('click', togglePause);
document.getElementById('end-turn').addEventListener('click', finishChain);

// ---- Ввод хода координатами: "-" шаг, ":" прыжок или взятие (можно серией c3:e5:g5) ----
const moveIn = document.getElementById('move-in');
const moveMsg = document.getElementById('move-msg');

function moveSay(text) {
  moveMsg.textContent = text;
  moveIn.setAttribute('aria-invalid', String(!!text));
  if (text) announce(text);
}

// Проверяет всю запись на копии доски; возвращает список звеньев или null
function parseMove(text) {
  if (!new RegExp('^(?:' + moveIn.pattern + ')$').test(text)) return null;
  const jump = text.includes(':');
  if (jump && text.includes('-')) return null;
  const ids = text.split(/[-:]/).map(s => [...L.cells.values()].find(c => c.label === s)?.id);
  if (ids.includes(undefined) || board.get(ids[0]) !== turn) return null;
  if (inChain && (!jump || ids[0] !== selected)) return null;
  if (!jump && ids.length > 2) return null;
  const saved = [new Map(board), new Set(kings)];
  const links = [];
  for (let i = 1; i < ids.length; i++) {
    const from = ids[i - 1], to = ids[i];
    const info = (inChain ? getCaptures(from) : allMoves(from)).get(to);
    if (!info || (info.type === 'step') === jump || (i > 1 && (info.type !== 'capture' || links[0].info.type !== 'capture'))) break;
    links.push({ from, to, info });
    if (kings.delete(from)) kings.add(to);
    board.set(to, board.get(from));
    board.delete(from);
    if (info.type === 'capture') { board.delete(info.midId); kings.delete(info.midId); }
  }
  [board, kings] = saved;
  const count = (inChain ? chainPath.length - 1 : 0) + links.length;
  return links.length === ids.length - 1 && count <= CHAIN_LIMIT + 1 ? links : null;
}

function playTyped(links, i, token) {
  const k = links[i];
  if (token !== gameToken || gameOver || paused || !myTurn() || (i && (!inChain || selected !== k.from))) return;
  selected = k.from;
  executeMove(k.from, k.to, k.info);
  if (i + 1 < links.length) setTimeout(() => playTyped(links, i + 1, token), Math.max(0, animUntil - performance.now()) + 50);
}

moveIn.addEventListener('input', () => {
  moveIn.value = moveIn.value.toLowerCase();
  moveSay('');
});
moveIn.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (gameOver || busy || paused || net.lost || net.error || !myTurn() || performance.now() < animUntil) return moveSay(t('moveWait'));
  const text = moveIn.value.trim();
  if (!text) return finishChain();
  const links = parseMove(text);
  if (!links) return moveSay(t('moveBad'));
  moveIn.value = '';
  moveSay('');
  playTyped(links, 0, gameToken);
});

const gameReady = langReady.then(() => {
  initBoard();
  applyLang();
  startGame();
});
