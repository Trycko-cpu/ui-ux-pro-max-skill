/* ==================================================================
   MyLizaSwim — orchestration : caméra, défilement, mascotte, panneaux
================================================================== */

import { count, hop, listen, play, slide, split, unfold, watchSlides } from './motion.js';

/* ------------------------------------------------------------------
   À COMPLÉTER AVANT MISE EN LIGNE
------------------------------------------------------------------- */
const CONFIG = {
  // URL d'un service de formulaire (Formspree, Basin, Netlify Forms…).
  // Vide = le formulaire affiche une confirmation « démo » et n'envoie rien.
  formEndpoint: '',
  // Numéro WhatsApp d'Emmy, format international sans « + » (ex. "32470123456").
  // Vide = le lien WhatsApp reste masqué.
  whatsapp: '',
};

// Grille d'Emmy (reprise de l'ancien site). null = formule non proposée.
// PRICES[personnes][durée] = { 1: un cours, 10: forfait de 10 leçons }
const PRICES = {
  1: { 30: { 1: 35, 10: 315 }, 60: { 1: 60, 10: 540 } },
  2: { 30: { 1: 45, 10: 405 }, 60: { 1: 80, 10: 720 } },
  3: { 30: { 1: 55, 10: 496 }, 60: { 1: 100, 10: 900 } }, // 496 € : chiffre d'Emmy, à confirmer (495 € suivrait la règle des -10 %)
};
const GROUP = { 1: 'Solo', 2: 'Duo', 3: 'Trio' };
// photos des cours : visages des enfants floutés avant publication (voir README)
const PHOTOS = [
  { src: 'assets/img/cours/01.webp', w: 1600, h: 900, focus: '100%', alt: 'Emmy dans l\'eau avec une élève, au bord du bassin' },
  { src: 'assets/img/cours/02.webp', w: 720, h: 900, alt: 'Un élève nage le crawl, tracté par un élastique de résistance' },
  { src: 'assets/img/cours/05.webp', w: 506, h: 900, alt: 'Emmy au bord du bassin, une planche sous le bras' },
  { src: 'assets/img/cours/04.webp', w: 337, h: 420, alt: 'Emmy et son groupe d\'enfants en route vers la piscine' },
];
const DUR = { 30: 'de 30 minutes', 60: 'd\'une heure' };
const UNIT = { 30: 'les 30 min*', 60: 'l\'heure*' };

/* ------------------------------------------------------------------
   Les étapes. cam / look = position et cible de la caméra, fov = focale,
   camM / lookM / fovM = variantes pour écran vertical,
   dolphin = [x, z] dans l'eau, orbit = ronde sous l'eau.
   light = la régie : où tombe la lumière [x, y, z, rayon] et la pénombre
   du reste du lieu (rouge, vert, bleu ; 1 = pleine lumière).
------------------------------------------------------------------- */
const STATIONS = [
  {
    id: 'accueil', label: 'Accueil', title: 'Accueil', pin: 'Entrer',
    cam: [0, 0.85, 9.5], look: [0, 2.05, 0], fov: 50,
    camM: [0, 0.85, 9.9], lookM: [0, 1.72, 0], fovM: 60,
    light: [0, 1.9, 3.2, 4.6], dusk: [0.34, 0.32, 0.42],
    dolphin: [0, -3.0], low: -0.64, lowM: -0.42,
    line: 'Bienvenue chez MyLizaSwim.',
  },
  {
    // vue axiale, à hauteur d'homme, comme en entrant dans le hall
    id: 'methode', label: 'Ma méthode', title: 'Ma méthode', cta: 'Voir la méthode',
    cam: [0, 1.75, 2.3], look: [0, 1.15, -14], fov: 50,
    camM: [0, 1.85, 1.6], lookM: [0, 1.1, -14], fovM: 70,
    light: [0, 0.4, -7.5, 9], dusk: [0.55, 0.52, 0.66],
    dolphin: [1.0, -6.0], dolphinM: [0, -4.6], low: -0.32,
    line: 'Sensation, Expression, Application. Cliquez pour en savoir plus sur la méthode MyLizaSwim.',
  },
  {
    id: 'coach', label: 'Votre coach', title: 'Votre coach', cta: 'Rencontrer Emmy',
    cam: [1.2, 1.9, -3.0], look: [4.9, 1.85, -7.7], fov: 44,
    camM: [0.8, 2.0, -2.6], lookM: [5.0, 1.7, -7.6], fovM: 56,
    light: [5.0, 1.4, -7.6, 3.4], dusk: [0.3, 0.29, 0.42],
    dolphin: [2.7, -10.2],
    line: 'La place d\'Emmy, quand elle n\'est pas dans l\'eau avec vous.',
  },
  {
    id: 'nageurs', label: 'Pour qui ?', pin: 'Pour qui ?', title: 'Pour qui ?', cta: 'Trouver mon cours',
    cam: [0, 1.35, -6.6], look: [0, 1.95, 3.0], fov: 50,
    camM: [0, 1.6, -11.2], lookM: [0, 1.5, 3.0], fovM: 60,
    light: [0, 0.6, 0.6, 4.6], dusk: [0.36, 0.34, 0.48],
    dolphin: [-2.2, -1.9], dolphinM: [-0.8, -4.4], low: -0.62,
    line: 'Un plot par âge : bébés nageurs, enfants, ados et adultes.',
  },
  {
    // la caméra glisse juste sous la surface, l'échelle à portée de main ; le dauphin fait sa ronde
    id: 'premier-cours', label: 'Le premier cours', title: 'Le premier cours', cta: 'Voir le déroulé',
    cam: [-1.0, -0.5, -6.3], look: [-3.2, -0.5, -3.0], fov: 50,
    camM: [-1.6, -0.5, -6.6], lookM: [-3.3, -0.42, -3.1], fovM: 58,
    light: [-2.8, -0.8, -3.6, 5], dusk: [0.5, 0.55, 0.8],
    orbit: { c: [-2.65, -0.8, -3.55], r: 0.65 },
    line: 'Le premier cours commence ici, à l\'échelle. On entre dans l\'eau à votre rythme.',
  },
  {
    id: 'tarifs', label: 'Tarifs', title: 'Tarifs', cta: 'Voir les tarifs',
    cam: [2.2, 1.9, -8.8], look: [4.5, 0.5, -12.5], fov: 44,
    camM: [2.0, 2.0, -8.6], lookM: [5.0, 0.5, -12.3], fovM: 52,
    light: [5.0, 0.7, -12.2, 3.0], dusk: [0.3, 0.29, 0.42],
    dolphin: [2.3, -13.2],
    line: 'Seul, à deux ou à trois. Dès 35 € les 30 minutes.',
  },
  {
    id: 'avis', label: 'Avis', title: 'Avis des parents', pin: 'Avis des parents', cta: 'Lire les avis',
    cam: [-1.7, 1.75, -14.6], look: [-4.2, 1.85, -19.9], fov: 40,
    camM: [-1.4, 1.85, -13.0], lookM: [-4.3, 1.8, -19.9], fovM: 50,
    light: [-4.4, 1.8, -19.4, 3.6], dusk: [0.32, 0.3, 0.42],
    dolphin: [-2.5, -13.8],
    line: 'Ce que les parents écrivent à Emmy après les cours.',
  },
  {
    id: 'faq', label: 'Questions', pin: 'Questions fréquentes', title: 'Questions fréquentes', cta: 'Lire les réponses',
    cam: [1.4, 1.7, -15.0], look: [4.5, 1.7, -19.9], fov: 44,
    camM: [1.0, 1.8, -14.4], lookM: [4.7, 1.4, -19.9], fovM: 52,
    light: [4.6, 1.5, -19.4, 3.8], dusk: [0.32, 0.3, 0.42],
    dolphin: [2.5, -14.2],
    line: 'Une hésitation ? La\u00a0réponse est sans doute ici.',
  },
  {
    id: 'reserver', label: 'Réserver', title: 'Réserver', cta: 'Choisir mon cours',
    cam: [0.7, 1.7, -23.2], look: [-0.6, 0.7, -31.5], fov: 46,
    camM: [0.3, 1.8, -22.6], lookM: [-0.5, 0.8, -31.5], fovM: 60,
    light: [-0.8, 0.8, -28.4, 9], dusk: [0.62, 0.6, 0.72],
    dolphin: [0, -10.0],
    line: 'La visite se termine au coin du feu. Choisissez votre cours, Emmy vous recontacte pour fixer la date.',
  },
];
const N = STATIONS.length;
const idxOf = (id) => STATIONS.findIndex((s) => s.id === id);

const SUBPINS = {
  methode: [['sensation', 'Sensation'], ['expression', 'Expression'], ['application', 'Application']],
  nageurs: [['aquababy', 'Bébés nageurs'], ['enfants', 'Enfants'], ['adultes', 'Ados et adultes']],
};

const EASTER = [
  'Une vrille, rien que pour vous.',
  'Encore une ? D\'accord.',
];

/* ------------------------------------------------------------------ */
const html = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let classicReady = false; // déclaré tôt : initClassic() peut être appelé dès le chargement
const fmt = (n) => `${n}\u00a0€`;

$('#year').textContent = new Date().getFullYear();

/* ==================================================================
   Composants des fiches (mode 3D et mode classique)
================================================================== */
// --- « Pour qui ? » : la carte du couloir choisi passe au premier plan
function selectTab(key) {
  $$('.lane-card').forEach((c) => c.classList.toggle('is-picked', c.id === `lane-${key}`));
  const card = $(`#lane-${key}`);
  if (card) setTimeout(() => card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' }), 350);
}

// --- carrousels de la fiche Avis (photos, messages) : flèches, glisser au doigt ;
//     avancent seuls tant que personne n'y touche
function carousel(root, items, label, every) {
  const track = $('.track', root), live = $('[aria-live]', root);
  const n = items.length;
  let idx = 0, settle = 0, touched = false;
  const centre = (el) => el.offsetLeft + el.offsetWidth / 2;
  // position réelle visée : les derniers éléments ne peuvent pas toujours être centrés
  const target = (i) => Math.max(0, Math.min(centre(items[i]) - track.clientWidth / 2, track.scrollWidth - track.clientWidth));
  const nearest = () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    return items.reduce((best, el, i) => (Math.abs(centre(el) - mid) < Math.abs(centre(items[best]) - mid) ? i : best), 0);
  };
  // l'élément affiché est retenu (et non déduit pendant l'animation) ; recalé quand le doigt le change
  const go = (i, say) => {
    idx = (i + n) % n;
    track.scrollTo({ left: target(idx), behavior: reduceMotion ? 'auto' : 'smooth' });
    if (say) live.textContent = `${label} ${idx + 1} sur ${n}`;
  };
  $('.arrow-prev', root).addEventListener('click', () => { touched = true; go(idx - 1, true); });
  $('.arrow-next', root).addEventListener('click', () => { touched = true; go(idx + 1, true); });
  ['pointerdown', 'wheel', 'keydown'].forEach((ev) => track.addEventListener(ev, () => { touched = true; }, { passive: true }));
  track.addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(() => { if (Math.abs(track.scrollLeft - target(idx)) > 4) idx = nearest(); }, 180); }, { passive: true });
  if (reduceMotion) return;
  setInterval(() => {
    if (touched || document.hidden || !root.offsetParent) return;
    const box = root.getBoundingClientRect();
    if (box.bottom > 0 && box.top < innerHeight) go(idx + 1);
  }, every);
}
if (PHOTOS.length) {
  const gal = $('#gallery');
  $('.track', gal).innerHTML = PHOTOS.map((p) => `<img src="${p.src}" alt="${p.alt}" width="${p.w}" height="${p.h}"${p.focus ? ` style="object-position:${p.focus} 50%"` : ''} loading="lazy" decoding="async">`).join('');
  gal.hidden = false;
  carousel(gal, $$('img', gal), 'Photo', 6000);
}
carousel($('#quotes'), $$('#quotes figure'), 'Message', 8000);

// --- tarifs : bascule 30 minutes / 1 heure
let dur = 60;
function renderPrices(animate = true) {
  const cols = $('#priceCols');
  const before = $$('b[data-v]', cols).map((b) => Number(b.dataset.v));
  cols.innerHTML = [1, 2, 3].map((n) => {
    const p = PRICES[n][dur];
    return `<div class="pcol"><h3>${GROUP[n]}</h3><p class="pwho">${n}&nbsp;personne${n > 1 ? 's' : ''}</p>
      <p class="pbig"><b data-v="${p[1]}">${p[1]}</b><small>€</small></p><p class="punit">${UNIT[dur]}</p>
      <p class="ppack"><span>10&nbsp;leçons</span> <strong><b data-v="${p[10]}">${p[10]}</b>\u00a0€</strong></p></div>`;
  }).join('');
  $$('#tarifs .toggle button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.dur) === dur)));
  slide($('#tarifs .toggle'));
  if (animate) $$('b[data-v]', cols).forEach((b, i) => count(b, Number(b.dataset.v), before[i]));
}
$('#tarifs .toggle').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dur]');
  if (!b) return;
  dur = Number(b.dataset.dur);
  renderPrices();
  setBooking(dur === 30 ? { d: 30, p: 0 } : { d: dur }); // 30 min : seulement à la piscine
});
renderPrices(false);

// --- réservation en trois choix, prix en direct
const booking = { p: 0, n: 1, d: 60, k: 1 }; // p : 0 = piscine, 1 = chez vous
const waLink = $('#waLink');
function bookingSummary() {
  const what = `${GROUP[booking.n]}, ${booking.k === 10 ? '10 leçons' : 'un cours'} ${DUR[booking.d]}, ${booking.p ? 'chez vous' : 'à la piscine'}`;
  return { what, price: PRICES[booking.n][booking.d][booking.k] };
}
function setBooking(patch = {}) {
  Object.assign(booking, patch);
  if (booking.p === 1) booking.d = 60; // chez vous : cours d'une heure uniquement
  $$('#bookForm .chips').forEach((group) => {
    $$('button', group).forEach((b) => {
      const v = Number(b.dataset.v);
      b.setAttribute('aria-pressed', String(booking[group.dataset.name] === v));
      if (group.dataset.name === 'd') b.disabled = booking.p === 1 && v === 30;
    });
  });
  $('#homeHint').hidden = booking.p !== 1;
  $('#communeField').hidden = booking.p !== 1;
  const { what, price } = bookingSummary();
  $('#bookWhat').textContent = what;
  $$('#bookForm .chips').forEach(slide);
  count($('#bookPrice'), price);
  $('#bookLive').textContent = `${what}, ${fmt(price)}`;
  if (CONFIG.whatsapp) {
    const who = $('#f-name').value.trim();
    const commune = booking.p === 1 ? $('#f-commune').value.trim() : '';
    const text = `Bonjour Emmy${who ? `, c'est ${who}` : ''}. J'aimerais réserver : ${what.toLowerCase()}${commune ? ` à ${commune}` : ''} (${fmt(price)}). Quand seriez-vous disponible ?`;
    waLink.href = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;
    waLink.hidden = false;
  }
}
$('#bookForm').addEventListener('click', (e) => {
  const b = e.target.closest('.chips button');
  if (!b || b.disabled) return;
  setBooking({ [b.closest('.chips').dataset.name]: Number(b.dataset.v) });
});
$('#f-name').addEventListener('change', () => setBooking());
$('#f-commune').addEventListener('change', () => setBooking());
setBooking();

// --- envoi de la demande
const form = $('#bookForm');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const checks = [
    ['#f-commune', '#e-commune', (v) => booking.p !== 1 || v.trim().length >= 2],
    ['#f-name', '#e-name', (v) => v.trim().length >= 2],
    ['#f-contact', '#e-contact', (v) => /^\S+@\S+\.\S+$/.test(v.trim()) || v.replace(/\D/g, '').length >= 9],
    ['#f-ok', '#e-ok', (_, el) => el.checked],
  ];
  let firstBad = null;
  checks.forEach(([f, err, ok]) => {
    const el = $(f);
    const good = ok(el.value, el);
    el.setAttribute('aria-invalid', String(!good));
    $(err).hidden = good;
    if (!good) el.setAttribute('aria-describedby', err.slice(1)); else el.removeAttribute('aria-describedby');
    if (!good && !firstBad) firstBad = el;
  });
  if (firstBad) {
    firstBad.focus();
    play(firstBad.closest('.field, .consent'), [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 460, easing: 'ease-out' });
    return;
  }
  const { what, price } = bookingSummary();
  const data = { ...Object.fromEntries(new FormData(form)), cours: what, prix: fmt(price) };
  if (booking.p !== 1) delete data.commune;
  const first = data.name.trim().split(/\s+/)[0];
  let sent = false;
  const sendBtn = $('button[type="submit"]', form);
  sendBtn.classList.add('is-busy'); sendBtn.textContent = 'Envoi en cours'; sendBtn.disabled = true;
  const shown = new Promise((r) => { setTimeout(r, reduceMotion ? 0 : 1100); }); // le bouton se remplit, même si la réponse est immédiate
  if (CONFIG.formEndpoint) {
    try {
      const r = await fetch(CONFIG.formEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      sent = r.ok;
    } catch { sent = false; }
  }
  await shown;
  sendBtn.classList.remove('is-busy'); sendBtn.textContent = 'Envoyer ma demande'; sendBtn.disabled = false;
  const sendErr = $('#e-send');
  if (CONFIG.formEndpoint && !sent) {
    sendErr.textContent = CONFIG.whatsapp
      ? 'Le message n\'est pas parti. Vérifiez votre connexion et réessayez, ou écrivez-moi sur WhatsApp.'
      : 'Le message n\'est pas parti. Vérifiez votre connexion et réessayez.';
    sendErr.hidden = false;
    return;
  }
  sendErr.hidden = true;
  form.hidden = true;
  const done = $('#formDone');
  done.hidden = false;
  $('#formDoneTitle').textContent = `Merci ${first}\u00a0!`;
  $('#reserver .statement').hidden = true;
  const asked = `${what.toLowerCase()}${data.commune ? ` à ${data.commune.trim()}` : ''}`;
  $('#formDoneText').textContent = sent
    ? `J'ai bien reçu votre demande\u00a0: ${asked}. Je vous recontacte très vite pour fixer le jour et l'heure.`
    : `Votre demande\u00a0: ${asked}. Ceci est une démonstration, le formulaire n'est pas encore relié\u00a0: rien n'a été envoyé.`;
  done.focus({ preventScroll: true });
  done.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  Sound.splash?.();
  app?.celebrate?.();
});
['#f-commune', '#f-name', '#f-contact', '#f-ok'].forEach((s) => $(s).addEventListener('input', (e) => {
  if (e.target.getAttribute('aria-invalid') === 'true') { e.target.setAttribute('aria-invalid', 'false'); $(`#e-${s.slice(3)}`).hidden = true; }
}));

// --- menu
const menu = $('#menu');
const menuBtn = $('#menuBtn');
$('#menuList').innerHTML = STATIONS.map((st, i) => `<li style="animation-delay:${60 + i * 45}ms"><button type="button" data-menu="${i}">${i ? st.title : 'Accueil'}</button></li>`).join('');
let menuOpen = false;
let menuTimer = 0;
let menuReturn = null;
function openMenu() {
  menuOpen = true; clearTimeout(menuTimer); menu.hidden = false; html.classList.add('menu-open');
  // l'onde part du bouton et couvre l'écran
  const b = menuBtn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  html.style.setProperty('--mx', `${x}px`); html.style.setProperty('--my', `${y}px`);
  html.style.setProperty('--mr', `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))}px`);
  void menu.offsetWidth; html.classList.add('menu-in');
  menuBtn.setAttribute('aria-expanded', 'true'); menuBtn.setAttribute('aria-label', 'Fermer le menu');
  menuReturn = document.activeElement;
  // le menu montre où l'on se trouve (en version simple : la fiche la plus proche du haut de l'écran)
  const items = $$('#menuList button');
  const here = app ? app.station() : STATIONS.reduce((k, st, i) => { const el = document.getElementById(st.id); return i && el && el.getBoundingClientRect().top < innerHeight * 0.4 ? i : k; }, 0);
  items.forEach((el, i) => { if (i === here) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); });
  (items[here] || items[0])?.focus();
  app?.chrome();
}
function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false; html.classList.remove('menu-open', 'menu-in');
  menuTimer = setTimeout(() => { menu.hidden = true; }, reduceMotion ? 0 : 700);
  menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.setAttribute('aria-label', 'Menu');
  menuReturn?.focus?.();
  app?.chrome();
}
menuBtn.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));
menu.addEventListener('click', (e) => { if (e.target === menu) closeMenu(); });

// --- bascule 3D / classique
const classicBtn = $('#classicBtn');
if (html.classList.contains('classic')) classicBtn.textContent = 'Version 3D';
classicBtn.addEventListener('click', () => {
  closeMenu();
  if (html.classList.contains('classic')) to3D(); else toClassic();
});
function toClassic() {
  app?.destroy?.();
  app = null;
  html.classList.add('classic');
  classicBtn.textContent = 'Version 3D';
  initClassic();
  scrollTo(0, 0);
}
function to3D() {
  if (!webglOK()) return;
  html.classList.remove('classic');
  classicBtn.textContent = 'Version simple, sans 3D';
  const old = $('#scene');
  old.replaceWith(old.cloneNode(false)); // contexte WebGL neuf
  boot3D();
}
// liens « à compléter » : ne pas sauter en haut de page
document.addEventListener('click', (e) => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });

/* ==================================================================
   Son (désactivé par défaut, synthétisé : aucun fichier audio)
================================================================== */
const Sound = (() => {
  let ctx, master, lp, on = false;
  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
    const lfoG = ctx.createGain(); lfoG.gain.value = 220;
    lfo.connect(lfoG).connect(lp.frequency);
    const g = ctx.createGain(); g.gain.value = 0.32;
    src.connect(lp).connect(g).connect(master);
    src.start(); lfo.start();
  }
  function toggle() {
    if (!ctx) init();
    on = !on;
    if (ctx.state === 'suspended') ctx.resume();
    master.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.25);
    return on;
  }
  function bloop(p = 1) {
    if (!on) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(300 * p, t); o.frequency.exponentialRampToValueAtTime(780 * p, t + 0.11);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.22);
  }
  function splash(p = 1) {
    if (!on) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.4);
    const g = ctx.createGain(); g.gain.value = 0.35 * p;
    s.connect(bp).connect(g).connect(master); s.start(t);
  }
  // le souffle du dauphin quand il fait surface
  function blow() {
    if (!on) return;
    const t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.55), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const k = i / len; d[i] = (Math.random() * 2 - 1) * Math.min(1, k * 14) * Math.pow(1 - k, 2.4); }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf;
    f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(1700, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.5); g.gain.value = 0.10;
    s.connect(f).connect(g).connect(master); s.start(t);
  }
  function setUnderwater(u) {
    if (!ctx || !lp) return;
    lp.frequency.setTargetAtTime(u ? 180 : 520, ctx.currentTime, 0.15);
  }
  // une goutte, à chaque pression
  function drop() {
    if (!on) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1250, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.05); o.frequency.exponentialRampToValueAtTime(980, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.18);
  }
  return { toggle, bloop, splash, blow, drop, setUnderwater };
})();
const soundBtn = $('#soundBtn');
soundBtn.addEventListener('click', () => {
  const on = Sound.toggle();
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.setAttribute('aria-label', on ? 'Couper le son de l\'eau' : 'Activer le son de l\'eau');
});

/* ==================================================================
   Gestes (voir motion.js)
================================================================== */
$$('.words h3').forEach(split);
$$('.faq details').forEach(unfold);
watchSlides();
listen({
  onPress: (el) => {
    Sound.drop();
    if (el.matches('.brand')) hop($('.brand-mark'));
  },
});

/* ==================================================================
   Démarrage
================================================================== */
let app = null;
function webglOK() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

if (html.classList.contains('classic') || !webglOK()) {
  html.classList.add('classic');
  classicBtn.textContent = 'Version 3D';
  initClassic();
} else {
  boot3D();
}

function boot3D() {
  import('./scene-app.js')
    .then((m) => { app = m.start({ STATIONS, SUBPINS, EASTER, Sound, selectTab, closeMenu, openMenu, isMenuOpen: () => menuOpen, toClassic }); })
    .catch((err) => {
      console.error(err);
      toClassic();
    });
}

function initClassic() {
  $('#loader')?.classList.add('is-done');
  if (classicReady) return;
  classicReady = true;
  document.addEventListener('click', (e) => {
    if (!html.classList.contains('classic')) return;
    const a = e.target.closest('[data-go]');
    if (a) {
      closeMenu();
      return; // lien d'ancre natif
    }
    const m = e.target.closest('[data-menu]');
    if (m) {
      closeMenu();
      const id = STATIONS[+m.dataset.menu].id;
      document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && html.classList.contains('classic')) closeMenu(); });
}

