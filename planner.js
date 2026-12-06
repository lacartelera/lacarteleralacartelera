// Planificador semanal integrado en la cartelera. app.js solo llama a decorate() por cada cartel y a setData() al cargar.
import { groupFilms } from './lib/presentation.js';
import { addDays } from './lib/filters.js';

const DUR = 120, GAP = 30, KEY = 'planner:v2';
const el = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const fmt = (d, o) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'Europe/Madrid' }).format(new Date(`${d}T12:00:00Z`));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const nowHHMM = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Madrid' }).format(new Date());

let store = { films: {}, picks: {} };   // films: {título:true}; picks: {título:"fecha|hora|sala"}
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };
let data, dialog, fabBtn, rangeAll = false;

const CSS = `
html .film-tile.picked{transform:scale(1.05);z-index:3}
html .film-tile.picked .tile-poster{box-shadow:0 0 0 3px var(--title),0 14px 30px #0005}
html .film-tile.picked .tile-poster img{filter:none;opacity:1}
html .film-tile.picked .tile-poster::after{opacity:0}
html .film-tile.picked .tile-title{opacity:1}
.pl-toggle{position:absolute;top:8px;right:8px;z-index:4;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:700 17px/1 sans-serif;cursor:pointer;background:#000a;color:#fff;border:1.5px solid #fffc;backdrop-filter:blur(4px)}
.pl-toggle:hover,.pl-toggle:focus-visible{background:#000;outline:2px solid #fff}
.picked .pl-toggle{background:var(--title);color:var(--bg,#fff);border-color:var(--title)}
.pl-fab{position:fixed;right:18px;bottom:18px;z-index:20;padding:13px 20px;border-radius:99px;font-weight:650;font-size:15px;cursor:pointer;box-shadow:0 6px 24px #0006;background:var(--title);color:var(--bg,#fff);border:0}
.pl-fab[hidden]{display:none}
.film-dialog .pl-chips{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0}
.film-dialog .pl-chips button{font-size:12px;padding:4px 10px;border-radius:99px}
.film-dialog .pl-day{margin-top:22px}
.film-dialog .pl-s{all:unset;box-sizing:border-box;display:grid;grid-template-columns:54px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;padding:9px 10px;margin-top:6px;border-radius:12px;cursor:pointer;background:var(--line-soft,#8882)}
.film-dialog .pl-s:focus-visible{outline:2px solid var(--title)}
.film-dialog .pl-s .t{font-size:17px;font-weight:650;font-variant-numeric:tabular-nums}
.film-dialog .pl-s .n{font-weight:600;line-height:1.25}.film-dialog .pl-s .n small{display:block;font-weight:400;color:var(--sub)}
.film-dialog .pl-s .tag{font-size:11px;opacity:.7}
.film-dialog .pl-s.sel{background:var(--title);color:var(--bg,#fff)}.film-dialog .pl-s.sel small{color:inherit;opacity:.75}
.film-dialog .pl-s .w{grid-column:2/4;font-size:12px;color:#d93025}.film-dialog .pl-s.sel .w{color:inherit;font-weight:600}
.film-dialog .pl-plan{margin-top:14px}
.film-dialog .pl-row{display:grid;grid-template-columns:128px 1fr;gap:10px;padding:8px 0;border-bottom:1px solid var(--line-soft,#8882)}
.film-dialog .pl-row small{display:block;color:var(--sub)}
.film-dialog .pl-warn{color:#d93025;font-size:13px}
.film-dialog .pl-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}
.pl-note{color:var(--sub);font-size:12px;margin:8px 0 0}
@media(prefers-reduced-motion:reduce){html .film-tile.picked{transform:none}}`;
let styled = false;
const injectStyle = () => { if (styled) return; styled = true; const st = el('style'); st.textContent = CSS; document.head.append(st); };


const selected = () => data ? groupFilms(data.sessions, true).filter(f => Object.keys(store.films).some(k => f.title === k || f.sessions.some(s => s.title === k))) : [];
const keyOf = f => Object.keys(store.films).find(k => f.title === k || f.sessions.some(s => s.title === k)) || f.title;
const clash = (a, b) => {
  if (a.date !== b.date || !a.time || !b.time) return '';
  const a0 = mins(a.time), b0 = mins(b.time);
  if (a0 < b0 + DUR && b0 < a0 + DUR) return 'overlap';
  const gap = a0 >= b0 + DUR ? a0 - (b0 + DUR) : b0 - (a0 + DUR);
  return gap < GAP && a.venue !== b.venue ? 'tight' : '';
};
const byTime = (a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`);

function updateFab() {
  injectStyle();
  if (!fabBtn) { fabBtn = el('button', '', 'pl-fab'); fabBtn.type = 'button'; fabBtn.onclick = openCalendar; document.body.append(fabBtn); }
  const n = Object.keys(store.films).length; fabBtn.hidden = !n; fabBtn.textContent = `📅 Mi calendario (${n})`;
}
export function setData(d) { data = d; updateFab(); if (dialog?.open) paint(); }
export function decorate(tile, film) {
  injectStyle();
  const key = film.title, box = tile.querySelector('.tile-poster'); if (!box) return;
  const on = () => !!store.films[key];
  const t = el('span', '+', 'pl-toggle'); t.setAttribute('role', 'checkbox'); t.tabIndex = 0;
  const sync = () => { tile.classList.toggle('picked', on()); t.textContent = on() ? '✓' : '+'; t.setAttribute('aria-checked', String(on())); t.setAttribute('aria-label', `${on() ? 'Quitar de' : 'Añadir a'} mi calendario: ${film.title}`); };
  const flip = e => { e.preventDefault(); e.stopPropagation(); if (on()) { delete store.films[key]; delete store.picks[key]; } else store.films[key] = true; save(); sync(); updateFab(); };
  t.onclick = flip; t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') flip(e); };
  box.append(t); sync();
}

// Sesiones de una película dentro del rango visible (hoy: solo las que no han empezado).
function sessionsOf(f, today, last, now) {
  const out = [];
  for (const day of f.days) {
    if (day.date < today || (!rangeAll && day.date > last)) continue;
    for (const v of day.venues) for (const s of v.screenings) {
      if (day.date === today && s.time && s.time < now) continue;
      out.push({ date: day.date, time: s.time || '', venue: v.venue, vose: s.vose, free: s.free === true, film: f, id: `${day.date}|${s.time}|${v.venue}` });
    }
  }
  return out.sort(byTime);
}
// Elección efectiva: la marcada; si no hay marca y la película solo tiene una sesión, esa; 'none' = descartada.
function pick(a) {
  const v = store.picks[a.k];
  if (v === 'none') return null;
  return a.ss.find(s => s.id === v) || (v === undefined && a.ss.length === 1 && a.ss[0].time ? a.ss[0] : null);
}
function suggest(all) {
  const items = all.filter(a => a.ss.some(s => s.time)).sort((a, b) => a.ss.length - b.ss.length);
  let best = [], bestN = 0, nodes = 0; const cur = [];
  const count = () => cur.filter(Boolean).length;
  const rec = i => {
    if (nodes++ > 20000 || count() + items.length - i <= bestN) return;
    if (i === items.length) { bestN = count(); best = [...cur]; return; }
    for (const s of items[i].ss) if (s.time && cur.every(c => !c || clash(c, s) !== 'overlap')) { cur.push(s); rec(i + 1); cur.pop(); }
    cur.push(null); rec(i + 1); cur.pop();
  };
  rec(0);
  items.forEach((a, i) => { store.picks[a.k] = best[i] ? best[i].id : 'none'; });
  save();
}

const planText = plan => plan.map(p => `${cap(fmt(p.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${p.time} · ${p.film.title} · ${p.venue}`).join('\n');
function download(plan) {
  const d = s => s.replace(/-/g, ''), z = t => t.replace(':', '') + '00', stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const end = (date, t) => { const m = mins(t) + DUR; return `${d(date)}T${String(Math.floor(m / 60) % 24).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`; };
  const esc = t => t.replace(/[\\;,]/g, m => '\\' + m);
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//La cartelera//ES'];
  plan.forEach((p, i) => L.push('BEGIN:VEVENT', `UID:cartelera-${d(p.date)}-${z(p.time)}-${i}@lacartelera`, `DTSTAMP:${stamp}`, `DTSTART:${d(p.date)}T${z(p.time)}`, `DTEND:${end(p.date, p.time)}`, `SUMMARY:${esc(p.film.title)}`, `LOCATION:${esc(p.venue)}`, 'END:VEVENT'));
  L.push('END:VCALENDAR');
  const a = el('a'); a.href = URL.createObjectURL(new Blob([L.join('\r\n')], { type: 'text/calendar' })); a.download = 'mi-semana-de-cine.ics'; a.click();
}

function openCalendar() {
  if (!dialog) {
    dialog = el('dialog', '', 'film-dialog'); dialog.setAttribute('aria-label', 'Mi calendario de cine');
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => document.body.classList.remove('dialog-open'));
    document.body.append(dialog);
  }
  paint(); document.body.classList.add('dialog-open'); dialog.showModal(); dialog.scrollTop = 0;
}
function removeFilm(k) {
  delete store.films[k]; delete store.picks[k]; save(); updateFab();
  document.querySelectorAll('.film-tile.picked').forEach(t => { const g = t.querySelector('.pl-toggle'); if (g?.getAttribute('aria-label')?.endsWith(k)) { t.classList.remove('picked'); g.textContent = '+'; g.setAttribute('aria-checked', 'false'); } });
}
function paint() {
  const keep = dialog.scrollTop, today = data.today, last = addDays(today, 6), now = nowHHMM();
  const all = selected().map(f => ({ f, k: keyOf(f), ss: sessionsOf(f, today, last, now) }));
  const plan = all.map(pick).filter(p => p && p.time).sort(byTime), chosenIds = new Set(plan.map(p => p.id + p.film.title));
  dialog.replaceChildren();
  const x = el('button', '×', 'dialog-close'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = () => dialog.close();
  const head = el('div', '', 'dialog-head'); head.append(el('h3', 'Mi calendario'), el('p', rangeAll ? 'Todos los días con sesiones.' : 'Próximos 7 días.', 'cycle-name'));
  const chips = el('div', '', 'pl-chips');
  const range = el('button', rangeAll ? 'Ver solo 7 días' : 'Ver todo el mes'); range.type = 'button'; range.onclick = () => { rangeAll = !rangeAll; paint(); }; chips.append(range);
  for (const a of all) { const c = el('button', `${a.f.title} ×`); c.type = 'button'; c.title = 'Quitar de mi calendario'; c.onclick = () => { removeFilm(a.k); Object.keys(store.films).length ? paint() : dialog.close(); }; chips.append(c); }
  head.append(chips); dialog.append(x, head);

  // Plan
  const pl = el('div', '', 'pl-plan'); pl.append(el('h4', 'Mi plan', 'day-label'));
  if (!plan.length) pl.append(el('p', 'Toca las sesiones de abajo que quieras ir. Puedes ver todas las opciones antes de decidir; los avisos son solo orientativos.', 'pl-note'));
  for (const p of plan) {
    const row = el('div', '', 'pl-row'), info = el('div');
    row.append(el('span', `${cap(fmt(p.date, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${p.time}`));
    info.append(el('b', p.film.title), el('small', p.venue));
    for (const o of plan) if (o !== p && byTime(o, p) < 0) { const c = clash(p, o); if (c) info.append(el('div', c === 'overlap' ? `⚠ Se solapa con «${o.film.title}» (${o.time}).` : `⚠ Poco margen para llegar desde «${o.film.title}».`, 'pl-warn')); }
    row.append(info); pl.append(row);
  }
  const pend = all.filter(a => !pick(a)).map(a => a.f.title);
  if (pend.length) pl.append(el('p', `Sin sesión elegida: ${pend.join(', ')}`, 'pl-note'));
  const acts = el('div', '', 'pl-actions'), msg = el('span', '', 'pl-note');
  const mk = (t, fn) => { const b = el('button', t); b.type = 'button'; b.onclick = fn; acts.append(b); };
  mk('Sugerir plan sin solapes', () => { suggest(all); paint(); });
  if (plan.length) {
    mk('Copiar plan', async () => { try { await navigator.clipboard.writeText(planText(plan)); msg.textContent = 'Copiado.'; } catch { msg.textContent = 'No se pudo copiar.'; } });
    mk('Añadir a mi calendario (.ics)', () => download(plan));
    mk('Vaciar elección', () => { for (const a of all) store.picks[a.k] = 'none'; save(); paint(); });
  }
  acts.append(msg); pl.append(acts); dialog.append(pl);

  // Todas las sesiones, día a día
  const days = [...new Set(all.flatMap(a => a.ss.map(s => s.date)))].sort();
  if (!days.length) dialog.append(el('p', rangeAll ? 'Sin sesiones próximas de estas películas.' : 'Sin sesiones de estas películas en los próximos 7 días.', 'pl-note'));
  for (const date of days) {
    const sec = el('section', '', 'pl-day'), lab = el('h4', cap(fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })), 'day-label');
    if (date === today) lab.append(el('small', 'Hoy', 'day-rel')); sec.append(lab);
    const list = all.flatMap(a => a.ss.filter(s => s.date === date).map(s => ({ ...s, a }))).sort((p, q) => (p.time || '99').localeCompare(q.time || '99') || p.film.title.localeCompare(q.film.title, 'es'));
    for (const s of list) {
      const on = chosenIds.has(s.id + s.film.title), b = el('button', '', 'pl-s' + (on ? ' sel' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
      const n = el('span', s.film.title, 'n'); n.append(el('small', s.venue + (s.vose ? ' · VOSE' : '') + (s.free ? ' · Gratis' : '')));
      b.append(el('span', s.time || '—', 't'), n, el('span', s.a.ss.length === 1 ? 'Única sesión' : on ? '✓ Voy' : '', 'tag'));
      const bad = !on && plan.find(p => p.film !== s.film && clash(s, p) === 'overlap');
      if (bad) b.append(el('span', `⚠ Choca con «${bad.film.title}» (${bad.time})`, 'w'));
      b.onclick = () => { store.picks[s.a.k] = on ? 'none' : s.id; save(); paint(); };
      sec.append(b);
    }
    dialog.append(sec);
  }
  dialog.append(el('p', 'La web no publica la duración: los solapes se calculan suponiendo 2 horas por sesión. Las películas con una sola sesión se apuntan solas; toca la sesión para quitarla.', 'pl-note'));
  dialog.style.width = 'min(640px, calc(100vw - 24px))';
  dialog.scrollTop = keep;
}
