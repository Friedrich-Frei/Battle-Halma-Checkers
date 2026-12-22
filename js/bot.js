'use strict';

// ---- Бот ----
const BOT_MS = 700;         // сколько времени бот обдумывает ход, мс
const BOT_MAX_DEPTH = 8;    // предел глубины поиска, полуходов
const MATERIAL = 8;         // цена фишки в оценке позиции
const KING_BONUS = 14;      // бонус за дамку
const CAMP_BONUS = 6;       // бонус за фишку, уже стоящую в лагере соперника

let nodes = 0, deadline = 0, timedOut = false;

function evaluate(me) {
  let s = 0;
  board.forEach((c, id) => {
    const cell = L.cells.get(id);
    const target = c === 'blue' ? L.redCamp : L.blueCamp;
    const v = MATERIAL + progress(c, cell.y) + (target.has(id) ? CAMP_BONUS : 0) + (kings.has(id) ? KING_BONUS : 0);
    s += c === me ? v : -v;
  });
  return s;
}

// Все ходы цвета: шаги, прыжки через своих и взятия (одиночные и любые обрывы серии)
function genMoves(color) {
  const mine = [];
  board.forEach((c, id) => { if (c === color) mine.push(id); });

  const caps = [];
  const walk = (path, mids, taken) => {
    const from = path[path.length - 1];
    if (path.length > CHAIN_LIMIT) return;
    getCaptures(from).forEach((info, to) => {
      const midColor = board.get(info.midId);
      const k = kings.delete(from), mk = kings.delete(info.midId);
      board.delete(from); board.delete(info.midId); board.set(to, color);
      if (k) kings.add(to);
      path.push(to); mids.push(info.midId); taken.push([info.midId, midColor]);
      caps.push({ type: 'capture', path: path.slice(), mids: mids.slice(), taken: taken.slice() });
      walk(path, mids, taken);
      path.pop(); mids.pop(); taken.pop();
      if (k) { kings.delete(to); kings.add(from); }
      if (mk) kings.add(info.midId);
      board.delete(to); board.set(info.midId, midColor); board.set(from, color);
    });
  };
  mine.forEach(id => walk([id], [], []));
  const res = caps;

  mine.forEach(id => {
    const fy = L.cells.get(id).y;
    const add = (type, to, mid) => {
      const gain = progress(color, L.cells.get(to).y) - progress(color, fy);
      res.push({ type, path: [id, to], mids: mid ? [mid] : [], taken: [], gain });
    };
    getSteps(id).forEach((info, to) => add('step', to, null));
    getOwnJumps(id).forEach((info, to) => add('own', to, info.midId));
  });
  return res.sort((a, b) => (b.type === 'capture') - (a.type === 'capture') || b.gain - a.gain);
}

function applyMove(m, color) {
  const dest = m.path[m.path.length - 1];
  m.k = kings.delete(m.path[0]);
  m.tk = m.taken.filter(t => kings.delete(t[0])).map(t => t[0]);
  board.delete(m.path[0]);
  m.taken.forEach(t => board.delete(t[0]));
  board.set(dest, color);
  m.p = !m.k && L.cells.get(dest).y === farY(color);
  if (m.k || m.p) kings.add(dest);
}

function undoMove(m, color) {
  const dest = m.path[m.path.length - 1];
  if (m.k || m.p) kings.delete(dest);
  if (m.k) kings.add(m.path[0]);
  m.tk.forEach(id => kings.add(id));
  board.delete(dest);
  m.taken.forEach(t => board.set(t[0], t[1]));
  board.set(m.path[0], color);
}

// Негамакс с альфа-бета; значение с точки зрения color
function search(color, me, depth, alpha, beta) {
  if ((++nodes & 255) === 0 && Date.now() > deadline) timedOut = true;
  if (timedOut) return 0;
  const moves = depth > 0 ? genMoves(color) : [];
  if (!moves.length) return color === me ? evaluate(me) : -evaluate(me);
  let best = -Infinity;
  for (const m of moves) {
    applyMove(m, color);
    const v = -search(other(color), me, depth - 1, -beta, -alpha);
    undoMove(m, color);
    if (timedOut) return 0;
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function chooseMove(color) {
  const snapshot = new Map(board);
  const kingsSnap = new Set(kings);
  try {
    let moves = genMoves(color);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    let best = moves;
    nodes = 0; timedOut = false; deadline = Date.now() + BOT_MS;
    for (let depth = 1; depth <= BOT_MAX_DEPTH; depth++) {
      const scored = [];
      for (const m of moves) {
        applyMove(m, color);
        const v = -search(other(color), color, depth - 1, -Infinity, Infinity);
        undoMove(m, color);
        if (timedOut) break;
        scored.push([v, m]);
      }
      if (timedOut) break;
      const top = Math.max(...scored.map(s => s[0]));
      best = scored.filter(s => s[0] === top).map(s => s[1]);
      moves = scored.sort((a, b) => b[0] - a[0]).map(s => s[1]);
    }
    return best[Math.floor(Math.random() * best.length)];
  } finally {
    board = snapshot;
    kings = kingsSnap;
  }
}

const after = (ms, fn) => setTimeout(() => whenRunning(fn), ms);

function scheduleBot() {
  busy = true;
  const token = gameToken;
  after(TIMING.ownMoveMs + TIMING.botDelayMs, () => {
    if (token !== gameToken) return;
    const mv = chooseMove(turn);
    if (!mv) { busy = false; render(); return; }
    playBot(mv, 0);
  });
}

function playBot(mv, i) {
  const last = i + 2 >= mv.path.length;
  if (last) busy = false;
  playLink(mv.path[i], mv.path[i + 1], mv.type, !last, last ? null : () => playBot(mv, i + 1));
}

// Одно звено бота или соперника: выделение, пауза, скольжение
function playLink(from, to, type, cont, done) {
  const token = gameToken;
  replaying = true;
  selected = from;
  validMoves = inChain ? getCaptures(from) : allMoves(from);
  render();
  after(TIMING.selectMs, () => {
    if (token !== gameToken) return;
    executeMove(from, to, GETTERS[type](from).get(to), cont);
    after(TIMING.moveMs + TIMING.gapMs, () => {
      if (token !== gameToken) return;
      replaying = false;
      if (done) done();
    });
  });
}
