'use strict';

// Исследование доски с клавиатуры (для слепых и всех, кто не пользуется мышью).
// Фокус на доске: стрелки двигают курсор, Enter — выбор/ход, P — пауза, S — статус.
const boardEl = document.getElementById('board-app');

function describeCell(id) {
  const c = board.get(id);
  const what = [c ? t(kings.has(id) ? 'aria.king' : 'aria.piece', { c: t('c.' + colorOf(c)) }) : t('aria.empty')];
  if (id === selected) what.push(t('aria.selected'));
  const mv = validMoves.get(id);
  if (mv) what.push(t('aria.t.' + mv.type));
  return t('aria.cell', { cell: lbl(id), what: what.join(', ') });
}

function statusText() {
  const g = i => document.getElementById(i).textContent;
  return [g('st-turn'), g('st-hint'), g('st-score')].filter(Boolean).join('. ');
}

function moveCursor(d) {
  const n = cur && at(cur, d);
  if (!n) { announce(t('aria.edge')); return; }
  cur = n;
  render();
  announce(describeCell(n));
}

boardEl.addEventListener('focus', () => {
  kbd = true;
  if (!cur) {
    const own = [...board].find(([, c]) => c === human);
    cur = own ? own[0] : [...L.cells.keys()][0];
  }
  render();
  announce(t('aria.help') + ' ' + describeCell(cur));
});

boardEl.addEventListener('blur', () => { kbd = false; render(); });

boardEl.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key;
  let d = null;
  if (k === 'ArrowLeft') d = DIRS.L;
  else if (k === 'ArrowRight') d = DIRS.R;
  else if (k === 'ArrowUp') d = e.shiftKey ? DIRS.UR : DIRS.UL;
  else if (k === 'ArrowDown') d = e.shiftKey ? DIRS.DR : DIRS.DL;
  if (d) { e.preventDefault(); moveCursor(d); return; }

  if (k === 'Enter' || k === ' ') {
    e.preventDefault();
    if (!cur) return;
    if (explore) { announce(exploreText(cur)); return; }
    if (gameOver || busy || paused || !myTurn()) { announce(statusText()); return; }
    handleClick(cur);
  } else if (k === 'Escape') {
    if (selected && !inChain) { clearSelection(); render(); announce(t('aria.cancel')); }
  } else if ((k === 'p' || k === 'P') && !explore) {
    togglePause();
  } else if (k === 's' || k === 'S') {
    announce(statusText());
  }
});

// ---- Режим исследования (клавиша X): игра на паузе, Enter зачитывает ходы фишки ----
let explorePaused = false;

function listMoves(id) {
  const by = { step: [], own: [], capture: [] };
  [getSteps(id), getOwnJumps(id), getCaptures(id)].forEach(m => m.forEach((v, k) => by[v.type].push(lbl(k))));
  return ['step', 'own', 'capture'].filter(k => by[k].length)
    .map(k => t('aria.l.' + k, { list: by[k].join(', ') })).join('. ') || t('aria.nomoves');
}

function exploreText(id) {
  return describeCell(id) + (board.get(id) ? '. ' + listMoves(id) : '');
}

function toggleExplore() {
  explore = !explore;
  if (explore) {
    explorePaused = !paused && !gameOver;
    if (explorePaused) togglePause();
    boardEl.focus();
    if (!cur) {
      const own = [...board].find(([, c]) => c === human);
      cur = own ? own[0] : [...L.cells.keys()][0];
    }
    announce(t('aria.exploreOn') + ' ' + describeCell(cur));
  } else {
    if (explorePaused) { explorePaused = false; togglePause(); }
    announce(t('aria.exploreOff'));
  }
  render();
}

document.addEventListener('keydown', e => {
  if (e.key !== 'x' && e.key !== 'X') return;
  if (e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.closest('dialog')) return;
  e.preventDefault();
  toggleExplore();
});
