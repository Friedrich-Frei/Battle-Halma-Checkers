'use strict';

// Окно «Настройки»: изменения идут в черновик draft, «Применить» переносит их в игру.
// «Закрыть», крестик и Esc отбрасывают черновик.
const clampMin = v => { const n = parseInt(v, 10); return n ? Math.max(1, Math.min(60, n)) : 0; };

function syncDraft() {
  draft = { mode, tie: tieBreak ? 'on' : 'off', minutes, per: perSideMin, first, side: human, my: myColor, foe: foeColor, theme: document.body.dataset.theme || 'sand' };
  document.getElementById('minutes').value = minutes || '';
  document.getElementById('per-side').value = perSideMin || '';
  markActive();
}

function pick(id, field, attr) {
  document.getElementById(id).addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    draft[field] = b.dataset[attr];
    markActive();
  });
}
pick('firsts', 'first', 'first');
pick('sides', 'side', 'side');
pick('my-colors', 'my', 'color');
pick('foe-colors', 'foe', 'color');
pick('themes', 'theme', 'theme');
pick('modes', 'mode', 'mode');
pick('ties', 'tie', 'tie');
document.getElementById('minutes').addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
  draft.minutes = clampMin(e.target.value);
});
document.getElementById('per-side').addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
  draft.per = clampMin(e.target.value);
});

document.getElementById('settings').addEventListener('click', e => {
  syncDraft();
  openDlg('dlg-set', e.currentTarget);
});

// Время, сторона и первый ход начинают новую партию; цвета и тема применяются сразу.
// Гость в сетевой партии меняет только свой цвет и тему.
document.getElementById('set-apply').addEventListener('click', () => {
  const d = draft, guest = net.on && !net.host;
  const mins = guest ? minutes : clampMin(d.minutes);
  const per = guest ? perSideMin : clampMin(d.per);
  const restart = !guest && (d.mode !== mode || (d.tie === 'on') !== tieBreak || mins !== minutes || per !== perSideMin || d.first !== first || d.side !== human);
  const myChanged = d.my !== myColor;
  document.body.dataset.theme = d.theme;
  try { localStorage.setItem('bhc-theme', d.theme); } catch (err) {}
  myColor = d.my;
  if (!net.on) foeColor = d.foe;
  if (myChanged && net.on) Net.send({ k: 'color', c: myColor });
  if (!guest) { minutes = mins; perSideMin = per; first = d.first; human = d.side; tieBreak = d.tie === 'on'; mode = d.mode; }
  closeDlg('dlg-set');
  if (restart) newGame(); else { markActive(); render(); }
  if (typeof GameAnalytics !== 'undefined') GameAnalytics.settingsApplied();
});
