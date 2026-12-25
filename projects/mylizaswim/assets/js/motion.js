/* ==================================================================
   MyLizaSwim : les gestes.
   Une seule idée pour toute l'interface : on touche, l'eau répond.
   - une pression envoie une onde (l'anneau du logo) depuis le doigt ;
   - ce qui est choisi glisse, comme porté par le courant ;
   - ce qui s'ouvre arrive par vagues, dans l'ordre de lecture.
   Tout s'éteint si le visiteur a demandé moins d'animations.
================================================================== */
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(0.22, 0.8, 0.2, 1)';
const SPRING = 'cubic-bezier(0.3, 1.5, 0.5, 1)';
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const play = (el, frames, opts) => (still || !el || !el.animate ? null : el.animate(frames, { easing: EASE, ...opts }));

/* ---------- pression : une onde part du doigt ---------- */
const CLIPPED = '.btn, .chips button, .pin-text, .sheet-nav';           // l'onde reste dans la forme
const OPEN = '.step-btn, .arrow, .bar-btn, .sheet-close, .rail-item, .toggle button, .brand'; // l'onde s'échappe autour
const NUDGE = { prevBtn: -1, nextBtn: 1, sheetPrev: -1, sheetNext: 1 };

function wave(host, x, y, free) {
  if (still || !host) return;
  const b = host.getBoundingClientRect();
  const px = x - b.left, py = y - b.top;
  const reach = free ? 30 : Math.hypot(Math.max(px, b.width - px), Math.max(py, b.height - py)) + 8;
  for (let i = 0; i < 2; i++) {
    const w = document.createElement('i');
    w.className = 'wave';
    w.setAttribute('aria-hidden', 'true');
    w.style.cssText = `left:${free ? b.width / 2 : px}px;top:${free ? b.height / 2 : py}px;--w:${i ? 'var(--orange)' : 'currentColor'}`;
    host.append(w);
    const a = w.animate(
      [{ transform: 'scale(0)', opacity: free ? 0.9 : 0.8 }, { transform: `scale(${reach / 10})`, opacity: 0 }],
      { duration: free ? 620 : 820, delay: i * 110, easing: 'cubic-bezier(0.16, 0.7, 0.3, 1)', fill: 'both' },
    );
    a.onfinish = a.oncancel = () => w.remove();
  }
}

export function press(target, x, y) {
  const el = target.closest?.(`${CLIPPED}, ${OPEN}, .pin, summary`);
  if (!el || el.disabled) return null;
  const host = el.matches('.pin') ? el.querySelector('.pin-text') : el;
  if (!el.matches('summary')) {
    if (x === undefined) { const b = host.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top + b.height / 2; }
    wave(host, x, y, el.matches(OPEN));
  }
  const dir = NUDGE[el.id] || (el.matches('.arrow-prev') ? -1 : el.matches('.arrow-next') ? 1 : 0);
  if (dir) play(el.querySelector('svg'), [{ transform: 'none' }, { transform: `translateX(${dir * 9}px)`, offset: 0.35 }, { transform: 'none' }], { duration: 520 });
  if (el.matches('.pin')) {
    const ring = el.querySelector('.pin-ring');
    play(ring, [{ boxShadow: '0 0 0 0 rgba(249,183,140,.95)' }, { boxShadow: '0 0 0 26px rgba(249,183,140,0)' }], { duration: 900 });
  }
  return el;
}

export function listen({ onPress } = {}) {
  let last = 0;
  addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const el = press(e.target, e.clientX, e.clientY);
    if (el) { last = performance.now(); onPress?.(el); }
  }, { passive: true });
  // clavier et lecteurs d'écran : même réponse, depuis le centre
  addEventListener('click', (e) => {
    if (e.detail !== 0 || performance.now() - last < 600) return;
    const el = press(e.target);
    if (el) onPress?.(el);
  });
}

/* ---------- le choix glisse d'une option à l'autre ---------- */
export function slide(group) {
  const sel = group.querySelector('[aria-pressed="true"]');
  if (!sel || !sel.offsetWidth) return;
  group.style.setProperty('--l', `${sel.offsetLeft}px`);
  group.style.setProperty('--w', `${sel.offsetWidth}px`);
  if (!group.classList.contains('is-set')) requestAnimationFrame(() => group.classList.add('is-set')); // première pose : sans glissement
}
export function watchSlides() {
  const groups = $$('.chips, .toggle');
  const ro = new ResizeObserver(() => groups.forEach(slide));
  groups.forEach((g) => { ro.observe(g); slide(g); });
}

/* ---------- un prix passe à l'autre en comptant ---------- */
const counts = new WeakMap();
export function count(el, to, from = null) {
  const start = from ?? counts.get(el)?.now ?? to;
  cancelAnimationFrame(counts.get(el)?.raf);
  const st = { now: start, raf: 0 };
  counts.set(el, st);
  if (still || start === to || document.hidden) { st.now = to; el.textContent = to; return; }
  const t0 = performance.now(), D = 620;
  const tick = (t) => {
    const k = Math.min(Math.max((t - t0) / D, 0), 1);
    st.now = Math.round(start + (to - start) * (1 - (1 - k) ** 3));
    el.textContent = st.now;
    if (k < 1) st.raf = requestAnimationFrame(tick);
  };
  st.raf = requestAnimationFrame(tick);
  // si l'onglet s'endort pendant le compte, le bon prix s'affiche quand même
  setTimeout(() => { if (counts.get(el) === st) { cancelAnimationFrame(st.raf); st.now = to; el.textContent = to; } }, D + 260);
}

/* ---------- une question se déplie ---------- */
export function unfold(details) {
  const sum = details.querySelector('summary');
  let anim = null;
  sum.addEventListener('click', (e) => {
    if (still || !details.animate) return;
    e.preventDefault();
    const from = details.offsetHeight;
    const opening = !details.open || details.classList.contains('is-closing');
    anim?.cancel();
    if (opening) details.open = true;
    details.classList.toggle('is-closing', !opening);
    const to = opening ? details.scrollHeight : sum.offsetHeight + 1;
    details.style.overflow = 'hidden';
    anim = details.animate({ height: [`${from}px`, `${to}px`] }, { duration: 480, easing: EASE });
    if (opening) play(details.querySelector('p'), [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 90, fill: 'backwards' });
    anim.onfinish = () => { details.style.overflow = ''; if (!opening) { details.open = false; details.classList.remove('is-closing'); } anim = null; };
  });
}

/* ---------- lettres séparées pour les trois mots de la méthode ---------- */
export function split(el) {
  const word = el.textContent;
  el.innerHTML = `<span class="sr-only">${word}</span><span aria-hidden="true">${[...word].map((c) => `<b>${c}</b>`).join('')}</span>`;
}
export function surge(el, delay = 0) {
  $$('b', el).forEach((b, i) => play(b, [{ transform: 'translateY(0.5em) rotate(5deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 900, delay: delay + i * 32, easing: SPRING, fill: 'backwards' }));
}

/* ---------- une fiche arrive par vagues ; dir : 1 = suivante, -1 = précédente, 0 = ouverture ---------- */
const PARTS = '.words > li, .lanes > li, .rows > div, .pcols > .pcol, .faq > details, .opts > .opt, .prose > p';
export function reveal(panel, dir = 0) {
  if (still) return;
  const items = [...panel.children].filter((c) => !c.hidden).flatMap((c) => {
    const inner = $$(PARTS, c.parentElement).filter((p) => c.contains(p) && p !== c);
    return inner.length ? inner : [c];
  });
  const from = dir ? `translateX(${dir * 46}px)` : 'translateY(26px)';
  items.slice(0, 16).forEach((el, i) => {
    if (el.matches('.portrait')) { play(el.querySelector('img'), [{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 2200 }); return; }
    play(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 950, delay: (dir ? 40 : 240) + i * 60, fill: 'backwards' });
  });
  $$('.words h3', panel).forEach((h, i) => surge(h, (dir ? 80 : 300) + i * 150));
  $$('.pbig b', panel).forEach((b) => count(b, Number(b.dataset.v), Math.round(Number(b.dataset.v) * 0.4)));
}

/* ---------- la ligne d'eau : une vague part de l'endroit touché ---------- */
export function ropeWave(floats, at, power = 1) {
  if (still) return;
  floats.forEach((f, i) => {
    const d = Math.abs(i - at);
    if (d > 34) return;
    const h = 7 * power * Math.exp(-d / 13);
    f.animate([{ transform: 'none' }, { transform: `translateY(${-h}px)` }, { transform: `translateY(${h * 0.45}px)` }, { transform: 'none' }], { duration: 760, delay: d * 17, easing: 'ease-in-out' });
  });
}
export const hop = (el, dir = 1) => play(el, [
  { transform: 'none' },
  { transform: `translateY(-17px) rotate(${-16 * dir}deg)`, offset: 0.38 },
  { transform: `translateY(2px) rotate(${10 * dir}deg)`, offset: 0.78 },
  { transform: 'none' },
], { duration: 820, easing: 'ease-in-out' });

export { play, still };
