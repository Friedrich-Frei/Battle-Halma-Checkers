'use strict';

// Окна на <dialog>: фокус остаётся внутри окна, Esc и крестик закрывают,
// после закрытия фокус возвращается на кнопку, открывшую окно.
const dlgOpener = new Map();

function openDlg(id, opener) {
  const d = document.getElementById(id);
  if (!d || d.open) return;
  dlgOpener.set(id, opener || document.activeElement);
  d.showModal();
  const f = d.querySelector('iframe[data-doc]');
  if (!f) return;
  // документ из папки текущего языка; Esc внутри iframe тоже закрывает окно
  f.onload = () => f.contentWindow.addEventListener('keydown', e => { if (e.key === 'Escape') d.close(); });
  f.contentWindow.location.replace(new URL(PACKS[lang].replace(/[^/]+$/, '') + f.dataset.doc, document.baseURI));
}

function closeDlg(id) {
  const d = document.getElementById(id);
  if (d && d.open) d.close();
}

document.querySelectorAll('dialog.dlg').forEach(d => {
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  d.addEventListener('close', () => {
    const o = dlgOpener.get(d.id);
    if (o && o.focus) o.focus();
  });
});

// ---- Окно «Пригласить / Принять» ----
const linkEl = document.getElementById('net-link');

function showInvite(link) {
  document.getElementById('net-out').hidden = false;
  linkEl.value = link;
  linkEl.focus();
  linkEl.select();
}

// Копирование: Clipboard API, а если он недоступен (http, старый браузер) — выделение и execCommand
async function copyInvite() {
  const text = linkEl.value;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {}
  if (!ok) {
    linkEl.focus(); linkEl.select(); linkEl.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch (e) {}
  }
  if (ok) netInfo(t('net.copied'));
}

['focus', 'click'].forEach(ev => linkEl.addEventListener(ev, () => linkEl.select()));
document.getElementById('net-copy').addEventListener('click', copyInvite);
document.getElementById('invite').addEventListener('click', e => openDlg('dlg-net', e.currentTarget));
document.getElementById('rules').addEventListener('click', e => openDlg('dlg-rules', e.currentTarget));
document.getElementById('about').addEventListener('click', e => openDlg('dlg-about', e.currentTarget));
document.getElementById('net-code').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); document.getElementById('net-join').click(); }
});
