/* Survol d'un champ : allume dans le récap la ligne qu'il modifie. Ordinateur seulement (souris ou clavier). */
(function () {
  const side = document.querySelector('.side'), app = document.getElementById('app');
  if (!side || !app) return;
  const souris = matchMedia('(hover:hover) and (pointer:fine)'), large = matchMedia('(min-width:901px)');
  const calme = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const q = s => document.querySelector(s);
  const parent = (id, sel) => { const e = document.getElementById(id); return e ? (sel ? e.closest(sel) : e) : null; };
  const etape = n => q(`#steps [data-st="${n}"]`);
  const cascade = debut => [...document.querySelectorAll('#casc .cr')].find(r => r.firstElementChild && r.firstElementChild.textContent.startsWith(debut));
  const CHEMIN = {
    foyer: () => [parent('k-parts', 'div'), etape(3), cascade('Réfaction')],
    rattachement: () => [parent('ra-out'), parent('k-parts', 'div')],
    revenus: () => [etape(1)],
    foncier: () => [etape(1), parent('r-ps', '.line2'), parent('fo-out')],
    charges: () => [etape(2)],
    pas: () => [parent('pasbox'), parent('pas-out')],
    capitaux: () => [cascade('Impositions'), parent('r-ps', '.line2'), etape(5)],
    pvImmo: () => [parent('pv-out')],
    ifi: () => [parent('i-net', '.slab')]
  };
  const NICHE = { charges: () => [etape(2)], reductions: () => [etape(4), cascade('Réductions')], credits: () => [etape(5), cascade('Crédits')] };
  const ONGLET = {
    foyer: () => [parent('k-parts', 'div')], revenus: () => [etape(1)], charges: () => [etape(2)],
    bareme: () => [etape(3), parent('k-tmi', 'div')], reductions: () => [etape(4)], credits: () => [etape(5)],
    capitaux: () => [cascade('Impositions'), parent('r-ps', '.line2')], ifi: () => []
  };
  const court = t => { t = (t || '').replace(/\s+/g, ' ').trim(); return t.length > 30 ? t.slice(0, 29) + '…' : t; };
  const texte = el => el ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ') : '';
  function lire(el) {
    const tab = el.closest('.tab');
    if (tab) { const id = tab.id.replace(/^t-/, ''); return { cle: 'tab:' + id, nom: court(tab.textContent), cibles: (ONGLET[id] || (() => []))() }; }
    const pnl = el.closest('.pnl'); if (!pnl) return null;
    const nc = el.closest('.nc');
    if (nc) { const ty = pnl.id.replace(/^p-/, ''), h = nc.querySelector('h4'); return { cle: 'n:' + nc.dataset.id, nom: court(h && h.textContent), cibles: (NICHE[ty] || (() => []))() }; }
    const f = el.closest('.f,.chk');
    const champ = f && (f.matches('[data-p]') ? f : f.querySelector('[data-p]'));
    if (!champ) return null;
    const p = champ.dataset.p, racine = p.split('.')[0];
    const nom = f.matches('label.chk') ? texte(f) : texte(f.querySelector(':scope>span')) || champ.getAttribute('aria-label');
    return { cle: 'p:' + p, nom: court(nom), cibles: (CHEMIN[racine] || (() => []))() };
  }
  let cur = null, lit = [], tmo = 0, scr = 0;
  function eteindre() {
    lit.forEach(e => { e.classList.remove('hl'); e.removeAttribute('data-hl'); });
    lit = []; side.classList.remove('hlon');
  }
  function allumer(info) {
    eteindre(); if (!info) return;
    lit = info.cibles.filter(Boolean);
    lit.forEach((e, k) => { e.classList.add('hl'); if (k === 0 && info.nom) e.setAttribute('data-hl', '← ' + info.nom); });
    if (lit.some(e => side.contains(e))) side.classList.add('hlon');
    clearTimeout(scr);
    const t = lit.find(e => side.contains(e));
    if (t) scr = setTimeout(() => {
      const r = t.getBoundingClientRect(), s = side.getBoundingClientRect();
      if (r.top < s.top + 8 || r.bottom > s.bottom - 8) side.scrollBy({ top: r.top - s.top - 60, behavior: calme() ? 'auto' : 'smooth' });
    }, 350);
  }
  function viser(el) {
    if (!large.matches) return;
    const info = el && lire(el);
    const cle = info ? info.cle : null;
    if (cle === cur) return;
    cur = cle; allumer(info);
  }
  app.addEventListener('mouseover', e => { if (!souris.matches) return; clearTimeout(tmo); viser(e.target); });
  app.addEventListener('mouseout', e => { if (!souris.matches || (e.relatedTarget && app.contains(e.relatedTarget))) return; tmo = setTimeout(() => { cur = null; eteindre(); }, 120); });
  app.addEventListener('focusin', e => { if (e.target.matches('input,select,button')) viser(e.target); });
  /* après un recalcul, la cascade peut être reconstruite : on rallume */
  app.addEventListener('input', () => requestAnimationFrame(() => { if (cur) { const c = cur; cur = null; const el = document.activeElement && app.contains(document.activeElement) ? document.activeElement : null; if (el) viser(el); else cur = c; } }));
})();
