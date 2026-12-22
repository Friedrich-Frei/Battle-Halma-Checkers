'use strict';

// Журнал ходов в формате PDN (Portable Draughts Notation) с тегами этой игры.
// Знаки ходов: - шаг, : прыжок через свою, x взятие, =K превращение в дамку.
const PDN_SIGN = { step: '-', own: ':', capture: 'x' };
const p2 = n => String(n).padStart(2, '0');

function buildPdn() {
  const d = startedAt, second = other(first);
  const name = s => (s === human || (mode === 'local' && !net.on) ? 'Player' : net.on ? 'Opponent' : 'Bot');
  const side = s => (s === 'red' ? 'bottom' : 'top');
  const res = !gameOver ? '*' : winner === 'draw' ? '1/2-1/2' : winner === first ? '1-0' : '0-1';
  const tags = [
    ['Event', 'Battle Halma Checkers'],
    ['Site', location.hostname || '-'],
    ['Date', `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`],
    ['Round', '-'],
    ['White', name(first)],
    ['Black', name(second)],
    ['Result', res],
    ['Variant', 'Battle Halma Checkers'],
    ['Board', 'Hex-61, rows a-i bottom to top, holes numbered left to right'],
    ['WhiteSide', side(first)],
    ['WhiteColor', colorOf(first)],
    ['BlackColor', colorOf(second)],
    ['TimeControl', limitSec ? String(limitSec) : perSideSec ? '*' + perSideSec : '-'],
    ['Notation', '- step; : jump over own piece; x capture; =K promotion to king; White moves first']
  ];
  const toks = [];
  moves.forEach((m, i) => {
    if (i % 2 === 0) toks.push((i / 2 + 1) + '.');
    toks.push(m.path.join(PDN_SIGN[m.type]) + (m.promo ? '=K' : ''));
  });
  if (gameOver && endReason) toks.push('{' + String(endReason).replace(/[{}]/g, '') + '}');
  toks.push(res);
  const lines = [];
  let line = '';
  toks.forEach(tk => {
    if (line && (line + ' ' + tk).length > 78) { lines.push(line); line = tk; }
    else line = line ? line + ' ' + tk : tk;
  });
  if (line) lines.push(line);
  return tags.map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n' + lines.join('\n') + '\n';
}

function savePdn() {
  if (!moves.length) return;
  const d = startedAt;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildPdn()], { type: 'text/plain;charset=utf-8' }));
  a.download = `halma_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.pdn`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  announce(t('pdn.saved'));
}
