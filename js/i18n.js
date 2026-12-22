'use strict';

// Словари лежат в lang/<код>.json, список доступных языков — в lang.json.
// По умолчанию английский; если ключа нет в выбранном языке, берётся английский.
const I18N = {};
let PACKS = {};
let DEF = 'en';
let lang = 'en';

async function loadPack(code) {
  if (I18N[code]) return true;
  if (!PACKS[code]) return false;
  try {
    const r = await fetch(PACKS[code], { cache: 'no-cache' });
    if (!r.ok) return false;
    I18N[code] = await r.json();
    return true;
  } catch (err) { return false; }
}

// Игра стартует после этого промиса (см. game.js)
const langReady = (async () => {
  try {
    const m = await (await fetch('lang/lang.json', { cache: 'no-cache' })).json();
    PACKS = m.packs || {};
    DEF = m.default || 'en';
  } catch (err) { PACKS = { en: 'lang/en/en.json' }; }
  await loadPack(DEF);
  lang = DEF;
  let saved = null;
  try { saved = localStorage.getItem('bhc-lang'); } catch (err) {}
  if (saved && saved !== DEF && await loadPack(saved)) lang = saved;
})();


function t(key, vars) {
  let s = I18N[lang] && I18N[lang][key];
  if (s === undefined) s = I18N[DEF] && I18N[DEF][key];
  if (s === undefined) return key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}

// Перевод статичных элементов: data-i18n — текст, data-i18n-aria — aria-label
function applyLang() {
  document.documentElement.lang = lang;
  document.body.dataset.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach(e => {
    e.setAttribute('aria-label', t(e.dataset.i18nAria));
    if (e.tagName === 'BUTTON') e.title = t(e.dataset.i18nAria);
  });
  document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = t(e.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-ph]').forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
  document.querySelectorAll('#langs button').forEach(b => {
    b.classList.toggle('active', b.dataset.setLang === lang);
    b.disabled = !PACKS[b.dataset.setLang];            // язык без файла в lang.json недоступен
  });
  const sel = document.querySelector(`#langs button[data-set-lang="${lang}"]`);
  if (sel) {
    document.getElementById('lang-flag').setAttribute('href', sel.querySelector('use').getAttribute('href'));
    document.getElementById('lang-code').textContent = sel.querySelector('span').textContent;
  }
}

document.getElementById('langs').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const code = b.dataset.setLang;
  if (!(await loadPack(code))) return;
  lang = code;
  try { localStorage.setItem('bhc-lang', lang); } catch (err) {}
  applyLang();
  document.getElementById('langs').hidden = true;
  if (typeof L !== 'undefined' && L) { markActive(); render(); }
});

document.getElementById('lang-btn').addEventListener('click', () => {
  const m = document.getElementById('langs');
  m.hidden = !m.hidden;
});
document.addEventListener('click', e => {
  if (!e.target.closest('#lang-wrap')) document.getElementById('langs').hidden = true;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.getElementById('langs').hidden = true;
});
