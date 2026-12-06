import { framePoster, posterSources } from './lib/posters.js';
import { addDays, matches } from './lib/filters.js';
import { venues } from './lib/venues.js';
import { isValenciaSession } from './lib/geography.js';
import { cycleGroups, groupFilms } from './lib/presentation.js';
import { unifyTitles, mergeSamePoster } from './lib/names.js';
import { isFilmContent } from './lib/content.js';
import { hourTable } from './lib/hours.js';
window.__lc = 1;
// Planificador semanal (integrado). Si algo fallara, la cartelera sigue funcionando.
const planner = (() => {
// Planificador semanal integrado en la cartelera.

const DUR = 120, GAP = 30, KEY = 'planner:v2';
const el = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const fmt = (d, o) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'Europe/Madrid' }).format(new Date(`${d}T12:00:00Z`));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const nowHHMM = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Madrid' }).format(new Date());

let store = { films: {}, picks: {}, off: {}, selV: {} };   // films:{título:true}; picks:{título:"fecha|hora|sala"|"none"}; off:{fecha:true} días no disponibles; selV:{cine:true} cines elegidos
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };
let data, dialog, fabBtn, active = null, selDay = '';

const CSS = `
html .film-tile.picked{transform:scale(1.05);z-index:3}
html .film-tile.picked .tile-poster{box-shadow:0 0 0 3px var(--title),0 14px 30px #0005}
html .film-tile.picked .tile-poster img{filter:none;opacity:1}
html .film-tile.picked .tile-poster::after{opacity:0}
html .film-tile.picked .tile-title{opacity:1}
.pl-toggle{position:absolute;top:8px;right:8px;z-index:4;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:700 19px/1 sans-serif;cursor:pointer;background:#fff;color:#000;border:0;box-shadow:none;outline:0}
.picked .pl-toggle{width:auto;height:auto;min-height:30px;max-width:calc(100% - 16px);padding:6px 12px;border-radius:16px;font:650 11.5px/1.2 sans-serif;text-align:left}
.pl-toggle:hover,.pl-toggle:focus,.pl-toggle:focus-visible{background:#fff;color:#000;border:0;outline:0;box-shadow:none}
.pl-cal,html[data-theme] .pl-cal{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:60;width:52px;height:60px;padding:0 2px 0 6px;border-radius:20px 0 0 20px;display:grid;place-items:center;cursor:pointer;background:#fffffff0;color:#1d1d1f;border:0;box-shadow:0 0 0 .5px #0002,-6px 8px 28px #0000004d;backdrop-filter:blur(20px) saturate(1.8);-webkit-backdrop-filter:blur(20px) saturate(1.8);transition:transform .35s cubic-bezier(.32,.72,0,1),width .35s cubic-bezier(.32,.72,0,1)}
.pl-cal:hover{width:56px}.pl-cal:active{transform:translateY(-50%) scale(.94)}
@media(max-width:700px){.pl-cal,html[data-theme] .pl-cal{top:auto;bottom:calc(18px + env(safe-area-inset-bottom));transform:none;width:44px;height:54px}.pl-cal:hover{width:44px}.pl-cal:active{transform:scale(.94)}body{padding-bottom:84px}}
.pl-cal .pl-n{position:absolute;top:-8px;left:-8px;min-width:24px;height:24px;padding:0 7px;border-radius:12px;background:#ff3b30;color:#fff;font:600 14px/24px -apple-system,BlinkMacSystemFont,sans-serif;text-align:center;box-shadow:0 2px 6px #0005;pointer-events:none}
.pl-cal .pl-n.bump{animation:plbadge .45s cubic-bezier(.32,.72,0,1.4)}
@keyframes plbadge{0%{transform:scale(.4)}100%{transform:scale(1)}}
.pl-dialog::backdrop{background:#0006;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.film-dialog .pl-sec{margin-top:22px}
.film-dialog .pl-sec>h4{margin:0 0 4px;font-size:17px;font-weight:650}
.film-dialog .pl-days{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.film-dialog .pl-days button{flex:1;min-width:62px;padding:8px 4px;border-radius:12px;text-align:center;line-height:1.25;cursor:pointer}
.film-dialog .pl-days button small{display:block;font-size:11px;opacity:.7}
.film-dialog .pl-days button.off{opacity:.4;text-decoration:line-through}
.film-dialog .pl-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.film-dialog .pl-tools{display:flex;gap:6px;margin-top:8px}
.film-dialog .pl-mini{font-size:12px;padding:4px 11px}
.film-dialog .pl-row{display:flex;align-items:center;gap:12px;width:100%;padding:9px 14px;border-radius:12px;text-align:left;cursor:pointer;line-height:1.25}
.film-dialog .pl-row .nm{flex:1;white-space:normal}
.film-dialog .pl-row small{opacity:.7;font-size:11px}
.film-dialog .pl-row.off{opacity:.4;text-decoration:line-through}
.film-dialog .pl-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.film-dialog .pl-mob{display:none}
.film-dialog .pl-strip{display:flex;gap:6px;margin-top:8px}
.film-dialog .pl-strip button{flex:1;min-width:0;padding:7px 0;border-radius:12px;text-align:center;line-height:1.2;cursor:pointer}
.film-dialog .pl-strip button small,.film-dialog .pl-strip button b{display:block}
.film-dialog .pl-strip button small{font-size:10px;opacity:.7}
.film-dialog .pl-strip button i{display:block;font-style:normal;font-size:10px;min-height:12px;opacity:.7}
.film-dialog .pl-strip button.sel{background:var(--title);color:var(--bg,#fff);border-color:var(--title)}
.film-dialog .pl-dl{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.film-dialog .pl-r{all:unset;box-sizing:border-box;display:grid;grid-template-columns:54px minmax(0,1fr);gap:10px;align-items:center;padding:10px 12px;border-radius:12px;cursor:pointer;background:var(--title);color:var(--bg,#fff)}
.film-dialog .pl-r b{font-size:17px;font-variant-numeric:tabular-nums}
.film-dialog .pl-r .n{font-weight:600;line-height:1.25}.film-dialog .pl-r .n small{display:block;font-weight:400;opacity:.75}
.film-dialog .pl-r.cand{background:repeating-linear-gradient(135deg,#8883 0 5px,transparent 5px 10px);color:var(--title);outline:1px dashed var(--title);outline-offset:-1px}
.film-dialog .pl-r.warn{outline:2px solid #d93025;outline-offset:-2px}
.film-dialog .pl-desk{margin-top:8px}
.film-dialog .pl-ag-h,.film-dialog .pl-ag-b{display:grid;grid-template-columns:42px repeat(7,minmax(0,1fr))}
.film-dialog .pl-ag-h span{font-size:12px;font-weight:600;color:var(--sub);text-align:center;padding:4px 0 6px}
.film-dialog .pl-ag-h span.off{opacity:.4;text-decoration:line-through}
.film-dialog .pl-ag-g{position:relative}
.film-dialog .pl-ag-g span{position:absolute;right:6px;transform:translateY(-6px);font-size:10px;color:var(--sub);font-variant-numeric:tabular-nums}
.film-dialog .pl-ag-c{position:relative;border-left:1px solid var(--line-soft,#8883);background:repeating-linear-gradient(to bottom,var(--line-soft,#8883) 0 1px,transparent 1px 42px)}
.film-dialog .pl-ag-c.off{opacity:.35}
.film-dialog .pl-ag-c .pl-blk{padding:4px 5px;margin:0;font-size:11px}
.film-dialog .pl-ag-c .pl-blk b{font-size:12px}
@media(max-width:700px){.film-dialog .pl-mob{display:block}.film-dialog .pl-desk{display:none}}
.film-dialog .pl-scroll{overflow-x:auto;margin-top:8px}
.film-dialog .pl-week{display:grid;grid-template-columns:repeat(7,minmax(104px,1fr));gap:6px;min-width:760px}
.film-dialog .pl-col{border:1px solid var(--line-soft,#8883);border-radius:10px;padding:6px;min-height:92px}
.film-dialog .pl-col.off{opacity:.35}
.film-dialog .pl-col h5{margin:0 0 4px;font-size:12px;font-weight:600;color:var(--sub)}
.film-dialog .pl-blk{all:unset;display:block;width:100%;box-sizing:border-box;padding:5px 7px;margin-top:4px;border-radius:8px;background:var(--title);color:var(--bg,#fff);font-size:12px;line-height:1.25;cursor:pointer}
.film-dialog .pl-blk b{display:block;font-size:13px;font-variant-numeric:tabular-nums}
.film-dialog .pl-blk small{display:block;opacity:.75}
.film-dialog .pl-blk.warn{outline:2px solid #d93025}
.film-dialog .pl-blk.cand{background:repeating-linear-gradient(135deg,#8883 0 5px,transparent 5px 10px);color:var(--title);outline:1px dashed var(--title);outline-offset:-1px}
.film-dialog .pl-blk.cand:hover{background:repeating-linear-gradient(135deg,#8886 0 5px,transparent 5px 10px)}
.film-dialog .pl-warn{color:#d93025;font-size:13px;margin-top:6px}
.film-dialog .pl-item{margin-top:8px;border:1px solid var(--line-soft,#8883);border-radius:12px;padding:6px 10px}
.film-dialog .pl-item.act{border-color:var(--title)}
.film-dialog .pl-item .hd{display:flex;gap:8px;align-items:center;justify-content:space-between}
.film-dialog .pl-item .hd>button:first-child{all:unset;flex:1;cursor:pointer;padding:6px 0;font-weight:650;line-height:1.25}
.film-dialog .pl-item .hd small{display:block;font-weight:400;color:var(--sub)}
.film-dialog .pl-item .hd>button:last-child{font-size:12px;padding:3px 9px;border-radius:99px;cursor:pointer}
.film-dialog .pl-od{margin:8px 0 4px;font-size:13px;font-weight:600;color:var(--sub)}
.film-dialog .pl-opts{display:flex;flex-wrap:wrap;gap:6px}
.film-dialog .pl-opt{padding:7px 12px;border-radius:12px;cursor:pointer;font-size:14px;line-height:1.2;text-align:left}
.film-dialog .pl-opt b{font-variant-numeric:tabular-nums}
.film-dialog .pl-opt small{display:block;font-size:11px;opacity:.7}
.film-dialog .pl-opt.sel{background:var(--title);color:var(--bg,#fff)}
.film-dialog .pl-opt.clash{border-color:#d93025}
.film-dialog .pl-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;align-items:center}
.pl-note{color:var(--sub);font-size:12px;margin:8px 0 0}
.pl-toggle{transition:opacity .25s ease,background .2s}
@media(hover:hover){html .film-tile:not(.picked) .pl-toggle{opacity:0}html .film-tile:hover .pl-toggle,html .film-tile .pl-toggle:focus-visible{opacity:1}}
@media(hover:none){html .film-tile:not(.picked) .pl-toggle{width:24px;height:24px;top:7px;right:7px;font-size:16px;background:#ffffffb8;color:#000;backdrop-filter:blur(6px)}}
@keyframes plpop{0%{transform:scale(.9);opacity:.55}100%{transform:scale(1);opacity:1}}
.pl-toggle.pop{animation:plpop .32s cubic-bezier(.32,.72,0,1)}
html .film-tile{transition:transform .45s cubic-bezier(.32,.72,0,1)}
html .film-tile .tile-poster{transition:transform .45s cubic-bezier(.32,.72,0,1),box-shadow .35s ease}
@media(prefers-reduced-motion:reduce){html .film-tile.picked{transform:none}.pl-toggle.pop{animation:none}}`;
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
  if (!fabBtn) {
    fabBtn = el('button', '', 'pl-cal'); fabBtn.type = 'button'; fabBtn.onclick = openCalendar;
    fabBtn.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v3.5M16 3v3.5"/></svg><span class="pl-n"></span>';
    document.body.append(fabBtn);
  }
  const n = Object.keys(store.films).length; const nb = fabBtn.querySelector('.pl-n'); if (nb.textContent !== String(n)) { nb.textContent = n; nb.classList.remove('bump'); void nb.offsetWidth; nb.classList.add('bump'); } nb.hidden = !n; fabBtn.setAttribute('aria-label', `Mi calendario (${n} películas)`);
}
function setData(d) { data = d; updateFab(); if (dialog?.open) paint(); }
function decorate(tile, film) {
  injectStyle();
  const key = film.title, box = tile.querySelector('.tile-poster'); if (!box) return;
  const on = () => !!store.films[key];
  const t = el('span', '+', 'pl-toggle'); t.setAttribute('role', 'checkbox'); t.tabIndex = 0;
  const sync = () => { tile.classList.toggle('picked', on()); t.textContent = on() ? 'Añadida a mi calendario' : '+'; t.setAttribute('aria-checked', String(on())); t.setAttribute('aria-label', `${on() ? 'Quitar de' : 'Añadir a'} mi calendario: ${film.title}`); };
  const flip = e => { e.preventDefault(); e.stopPropagation(); if (on()) { delete store.films[key]; delete store.picks[key]; } else store.films[key] = true; save(); sync(); updateFab(); t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop'); };
  t.onclick = flip; t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') flip(e); };
  box.append(t); sync();
}

// Sesiones de una película en los 7 días (hoy: solo las que no han empezado).
function sessionsOf(f, dates, now) {
  f.total = f.days.reduce((c, d) => c + (d.date < dates[0] ? 0 : d.venues.reduce((n, v) => n + v.screenings.length, 0)), 0);
  const out = [], today = dates[0];
  for (const day of f.days) {
    if (!dates.includes(day.date)) continue;
    for (const v of day.venues) for (const s of v.screenings) {
      if (day.date === today && s.time && s.time < now) continue;
      out.push({ date: day.date, time: s.time || '', venue: v.venue, vose: s.vose, free: s.free === true, film: f, id: `${day.date}|${s.time}|${v.venue}` });
    }
  }
  return out.sort(byTime);
}
// Elegida: la marcada. Una película con una sola sesión en los 7 días se mantiene siempre colocada.
function pick(a) {
  if (a.solo) return a.ss[0];
  const v = store.picks[a.k];
  return v === 'none' ? null : a.ss.find(s => s.id === v) || null;
}
function suggest(all) {
  const fixed = all.filter(a => a.solo).map(a => a.ss[0]);
  const items = all.filter(a => !a.solo && a.ss.some(s => s.time)).sort((a, b) => a.ss.length - b.ss.length);
  let best = [], bestN = 0, nodes = 0; const cur = [];
  const count = () => cur.filter(Boolean).length;
  const rec = i => {
    if (nodes++ > 20000 || count() + items.length - i <= bestN) return;
    if (i === items.length) { bestN = count(); best = [...cur]; return; }
    for (const s of items[i].ss) if (s.time && fixed.every(f => f.date !== s.date) && cur.every(c => !c || c.date !== s.date)) { cur.push(s); rec(i + 1); cur.pop(); }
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

let closing = false;
const originDelta = () => { const r = dialog.getBoundingClientRect(), f = fabBtn.getBoundingClientRect(); return { dx: f.left + f.width / 2 - (r.left + r.width / 2), dy: f.top + f.height / 2 - (r.top + r.height / 2) }; };
function closeCal() {
  if (!dialog?.open || closing) return; closing = true;
  const done = () => { closing = false; dialog.close(); dialog.getAnimations().forEach(a => a.cancel()); };
  if (!dialog.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return done();
  const o = originDelta(); dialog.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${o.dx}px,${o.dy}px) scale(.12)`, opacity: 0 }], { duration: 360, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' }).onfinish = done;
}
function openCalendar() {
  if (!data) return;
  if (!dialog) {
    dialog = el('dialog', '', 'film-dialog pl-dialog'); dialog.setAttribute('aria-label', 'Mi calendario de cine');
    dialog.addEventListener('click', e => { if (e.target === dialog) closeCal(); });
    dialog.addEventListener('cancel', e => { e.preventDefault(); closeCal(); });
    dialog.addEventListener('close', () => { document.body.classList.remove('dialog-open'); clearAll(); });
    document.body.append(dialog);
  }
  active = null; paint(); document.body.classList.add('dialog-open'); dialog.showModal(); dialog.scrollTop = 0;
  if (dialog.animate && !matchMedia('(prefers-reduced-motion:reduce)').matches) { const o = originDelta(); dialog.animate([{ transform: `translate(${o.dx}px,${o.dy}px) scale(.12)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.32,.72,0,1)' }); }
}
function clearAll() {
  store = { films: {}, picks: {}, off: {}, selV: {} }; save(); updateFab();
  document.querySelectorAll('.film-tile.picked').forEach(t => { t.classList.remove('picked'); const g = t.querySelector('.pl-toggle'); if (g) { g.textContent = '+'; g.setAttribute('aria-checked', 'false'); g.setAttribute('aria-label', (g.getAttribute('aria-label') || '').replace('Quitar de', 'Añadir a')); } });
}
function removeFilm(k) {
  delete store.films[k]; delete store.picks[k]; save(); updateFab();
  document.querySelectorAll('.film-tile.picked').forEach(t => { const g = t.querySelector('.pl-toggle'); if (g?.getAttribute('aria-label')?.endsWith(k)) { t.classList.remove('picked'); g.textContent = '+'; g.setAttribute('aria-checked', 'false'); g.setAttribute('aria-label', `Añadir a mi calendario: ${k}`); } });
}
function paint() {
  const keep = dialog.scrollTop, now = nowHHMM(), dates = Array.from({ length: 7 }, (_, i) => addDays(data.today, i));
  const all = selected().map(f => { const k = keyOf(f), every = sessionsOf(f, dates, now), solo = f.total === 1 && every.length === 1; return { f, k, every, solo, ss: solo ? every : every.filter(s => !store.off[s.date] && store.selV[s.venue]) }; });
  const picks = new Map(all.map(a => [a.k, pick(a)])), placed = [...picks.values()].filter(Boolean), plan = placed.filter(p => p.time).sort(byTime);
  const pending = all.filter(a => a.ss.length && !picks.get(a.k)).sort((a, b) => a.ss.length - b.ss.length);
  if (active !== '__none' && (!active || !all.some(a => a.k === active))) active = pending[0]?.k || null;
  dialog.replaceChildren();
  const x = el('button', '×', 'dialog-close'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = closeCal;
  const head = el('div', '', 'dialog-head'); head.append(el('h3', 'Mi calendario'), el('p', 'Próximos 7 días', 'cycle-name')); dialog.append(x, head);

  // 1. Días disponibles
  const s1 = el('section', '', 'pl-sec'); s1.append(el('h4', '1 · ¿Qué días puedes ir?'), el('p', 'Toca para activar o quitar.', 'pl-note'));
  const days = el('div', '', 'pl-days');
  for (const d of dates) {
    const n = all.reduce((c, a) => c + a.every.filter(s => s.date === d).length, 0);
    const b = el('button', `${cap(fmt(d, { weekday: 'short' }))} ${fmt(d, { day: 'numeric' })}`, store.off[d] ? 'off' : ''); b.type = 'button'; b.setAttribute('aria-pressed', String(!store.off[d]));
    b.append(el('small', `${n} ${n === 1 ? 'sesión' : 'sesiones'}`));
    b.onclick = () => { if (store.off[d]) delete store.off[d]; else store.off[d] = true; save(); paint(); };
    days.append(b);
  }
  s1.append(days); dialog.append(s1);

  // 2. Cines (selección explícita)
  const venues = [...new Set(all.flatMap(a => a.every.map(s => s.venue)))].sort((x, y) => x.localeCompare(y, 'es'));
  const sv = el('section', '', 'pl-sec'); sv.append(el('h4', '2 · ¿En qué cines?'), el('p', 'Toca para elegir o quitar.', 'pl-note'));
  const vrow = el('div', '', 'pl-list');
  const allB = el('button', 'Todos', 'pl-mini'); allB.type = 'button'; allB.onclick = () => { for (const v of venues) store.selV[v] = true; save(); paint(); };
  const noB = el('button', 'Ninguno', 'pl-mini'); noB.type = 'button'; noB.onclick = () => { store.selV = {}; save(); paint(); };
  const tools = el('div', '', 'pl-tools'); tools.append(allB, noB); sv.append(tools);
  for (const v of venues) {
    const n = all.reduce((c, a) => c + a.every.filter(s => s.venue === v).length, 0), on = !!store.selV[v];
    const b = el('button', '', 'pl-row' + (on ? '' : ' off')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
    b.append(el('span', v, 'nm'), el('small', `${n} ${n === 1 ? 'sesión' : 'sesiones'}`));
    b.onclick = () => { if (store.selV[v]) delete store.selV[v]; else store.selV[v] = true; save(); paint(); };
    vrow.append(b);
  }
  sv.append(vrow); dialog.append(sv);

  // 3. Semana (sesiones elegidas + candidatas rayadas)
  const s2 = el('section', '', 'pl-sec'); const hd2 = el('div', '', 'pl-hd'); hd2.append(el('h4', '3 · Mi semana'));
  if (plan.length) { const dl = el('button', 'Añadir a mi calendario (.ics)'); dl.type = 'button'; dl.onclick = () => download(plan); hd2.append(dl); }
  s2.append(hd2, el('p', 'Rayadas = posibles. Toca para mantener o quitar.', 'pl-note'));
  const itemsOn = d => [...placed.filter(q => q.date === d), ...pending.flatMap(a => a.ss.filter(s => s.date === d).map(s => ({ ...s, a })))];
  const toggleP = p => () => { if (p.a) store.picks[p.a.k] = p.id; else if (!all.find(q => q.k === keyOf(p.film)).solo) store.picks[keyOf(p.film)] = 'none'; save(); active = null; paint(); };
  const isBad = p => !p.a && placed.some(o => o !== p && clash(p, o) === 'overlap');
  if (!selDay || !dates.includes(selDay)) selDay = dates.find(d => itemsOn(d).length) || dates[0];
  // Móvil: tira de días + lista de un día
  const mob = el('div', '', 'pl-mob'), strip = el('div', '', 'pl-strip');
  for (const d of dates) {
    const n = itemsOn(d).length, b = el('button', '', d === selDay ? 'sel' : ''); b.type = 'button'; b.setAttribute('aria-pressed', String(d === selDay));
    b.append(el('small', cap(fmt(d, { weekday: 'short' }))), el('b', fmt(d, { day: 'numeric' })), el('i', n ? String(n) : '', 'dot'));
    b.onclick = () => { selDay = d; paint(); }; strip.append(b);
  }
  mob.append(strip);
  const list = el('div', '', 'pl-dl'), dayItems = itemsOn(selDay).sort(byTime);
  if (!dayItems.length) list.append(el('p', 'Sin sesiones este día.', 'pl-note'));
  for (const p of dayItems) {
    const r = el('button', '', 'pl-r' + (p.a ? ' cand' : '') + (isBad(p) ? ' warn' : '')); r.type = 'button'; r.onclick = toggleP(p);
    const n = el('span', p.film.title, 'n'); n.append(el('small', p.venue));
    r.append(el('b', p.time || '—'), n); list.append(r);
  }
  mob.append(list);
  // Escritorio: horas en vertical, días en horizontal
  const desk = el('div', '', 'pl-desk'), PX = 0.7, all7 = dates.flatMap(itemsOn), timed = all7.filter(p => p.time);
  const minH = timed.length ? Math.floor(Math.min(...timed.map(p => mins(p.time))) / 60) : 10, maxH = timed.length ? Math.min(24, Math.ceil((Math.max(...timed.map(p => mins(p.time))) + DUR) / 60)) : 22, H = (maxH - minH) * 60 * PX;
  const g = el('div', '', 'pl-ag'), agh = el('div', '', 'pl-ag-h'); agh.append(el('span'));
  for (const d of dates) agh.append(el('span', `${cap(fmt(d, { weekday: 'short' }))} ${fmt(d, { day: 'numeric' })}${d === data.today ? ' · hoy' : ''}`, store.off[d] ? 'off' : ''));
  g.append(agh);
  const body = el('div', '', 'pl-ag-b'), gut = el('div', '', 'pl-ag-g'); gut.style.height = H + 'px';
  for (let h = minH; h < maxH; h++) { const t = el('span', `${String(h).padStart(2, '0')}:00`); t.style.top = (h - minH) * 60 * PX + 'px'; gut.append(t); }
  body.append(gut);
  for (const d of dates) {
    const col = el('div', '', 'pl-ag-c' + (store.off[d] ? ' off' : '')); col.style.height = H + 'px';
    const its = itemsOn(d).sort(byTime).map(p => ({ p, st: p.time ? mins(p.time) : minH * 60, l: 0, n: 1 })); let cl = [], end = -1;
    const flush = () => { const lanes = []; for (const it of cl) { let l = lanes.findIndex(e => e <= it.st); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = it.st + DUR; it.l = l; } cl.forEach(it => it.n = lanes.length); cl = []; end = -1; };
    for (const it of its) { if (cl.length && it.st >= end) flush(); cl.push(it); end = Math.max(end, it.st + DUR); } if (cl.length) flush();
    for (const { p, st, l, n } of its) {
      const b = el('button', '', 'pl-blk' + (p.a ? ' cand' : '') + (isBad(p) ? ' warn' : '')); b.type = 'button'; b.title = p.a ? 'Mantener esta sesión' : 'Quitar';
      b.style.cssText = `position:absolute;top:${(st - minH * 60) * PX}px;height:${DUR * PX - 2}px;left:calc(${l / n * 100}% + 1px);width:calc(${100 / n}% - 2px);overflow:hidden`;
      b.append(el('b', p.time || 'Consultar'), document.createTextNode(p.film.title), el('small', p.venue)); b.onclick = toggleP(p); col.append(b);
    }
    body.append(col);
  }
  g.append(body); desk.append(g);
  s2.append(mob, desk);
  for (const p of plan) for (const o of plan) if (o !== p && byTime(o, p) < 0) { const c = clash(p, o); if (c) s2.append(el('div', c === 'overlap' ? `⚠ «${p.film.title}» (${p.time}) se solapa con «${o.film.title}» (${o.time}).` : `⚠ Poco margen entre «${o.film.title}» y «${p.film.title}» (${p.date.slice(8)}/${p.date.slice(5, 7)}).`, 'pl-warn')); }
  dialog.append(s2);

  dialog.style.width = 'min(920px, calc(100vw - 24px))';
  dialog.scrollTop = keep;
}

return { decorate, setData };
})();
const $ = selector => document.querySelector(selector);
const state = { period: 'today', day: '', venue: '', vose: false, free: false, rerelease: false, kind: '', cycle: '', query: '', sort: 'popular' };
let data;
const dateLabel = date => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).format(new Date(`${date}T12:00:00Z`));
function element(tag, text, className) { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; }
function toggle(button, active) { button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }
function safeLink(anchor, url, venue) { const base = (venues.find(v => v.name === venue) || {}).url; let parsed; for (const make of [() => new URL(url), () => new URL(url, base)]) { try { const p = make(); if (['https:','http:'].includes(p.protocol)) { parsed = p; break; } } catch {} } if (!parsed && base) { try { parsed = new URL(base); } catch {} } if (parsed) anchor.href = parsed.href; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; }
function reset() { Object.assign(state, {day:'',venue:'',vose:false,free:false,rerelease:false,kind:'',cycle:'',query:''}); $('#search').value = ''; render(); $('#srch')?.classList.remove('open'); }
function renderVenueOptions() {
  const select=$('#venue-filter');select.replaceChildren(element('option','Todos los espacios'));
  select.firstElementChild.value='';
  const names=[...new Set([...venues.map(v=>v.name),...(data?.sessions || []).map(s=>s.venue)])].sort((a,b)=>a.localeCompare(b,'es'));
  for(const name of names){const option=element('option',name);option.value=name;select.append(option);}
  select.value=state.venue;
}
renderVenueOptions();
// Año junto al título, salvo que el propio título ya lo lleve entre paréntesis.
const yearText = film => film.year && !/\((?:[^)]*,\s*)?(?:19|20)\d{2}\)/.test(film.title) ? String(film.year) : '';
const cap = text => text.charAt(0).toUpperCase() + text.slice(1);
const longDate = date => cap(new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Madrid'}).format(new Date(`${date}T12:00:00Z`)));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Primera sesión que aún no ha empezado (hoy) o la más temprana del primer día.
function nextTime(film) {
  const first = film.days[0], times = first.venues.flatMap(v => v.screenings.map(x => x.time)).filter(Boolean).sort();
  if (!times.length) return '';
  if (first.date !== data?.today) return times[0];
  const now = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Europe/Madrid'}).format(new Date());
  return times.find(t => t >= now) || '';
}
function buildPoster(film, className) {
  const box = element('span','',className);
  const fallback = element('span','Sin imagen','poster-fallback'); fallback.hidden = true; box.append(fallback);
  const showFallback = () => { fallback.hidden = false; box.classList.add('no-image'); };
  const sources = posterSources({venue:film.venueNames[0],poster:film.poster,posters:film.posters}) || [];
  if (!sources.length) showFallback();
  else {
    const image = element('img'); image.loading = 'lazy'; image.decoding = 'async'; image.alt = `Cartel de ${film.title}`;
    let index = 0;
    const load = () => { image.src = sources[index].url; };
    image.onerror = () => { if (++index < sources.length) load(); else { image.remove(); showFallback(); } };
    image.onload = () => { fallback.hidden = true; void framePoster(image); };
    load(); box.append(image);
  }
  return box;
}
let dialog;
function openFilm(film) {
  if (!dialog) {
    dialog = document.createElement('dialog'); dialog.className = 'film-dialog'; dialog.setAttribute('aria-label','Cines y horarios');
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { document.body.classList.remove('dialog-open'); dialog.replaceChildren(); });
    document.body.append(dialog);
  }
  dialog.replaceChildren();
  const close = element('button','×','dialog-close'); close.type = 'button'; close.setAttribute('aria-label','Cerrar'); close.onclick = () => dialog.close();
  const head = element('div','','dialog-head');
  const heading = element('h3',film.title), yearLabel = yearText(film);
  head.append(heading); if (yearLabel) head.append(element('i',yearLabel,'t-year'));
  const cycleLabel = film.cycles.join(' · '); if (cycleLabel) head.append(element('p',cycleLabel,'cycle-name'));
  dialog.append(close, head);
  let maxCols = 0;
  for (const day of film.days) {
    const block = element('section','','dialog-day');
    const label = element('h4',longDate(day.date),'day-label'), rel = day.date === data.today ? 'Hoy' : day.date === addDays(data.today,1) ? 'Mañana' : '';
    if (rel) label.append(element('small',rel,'day-rel'));
    block.append(label);
    // Tabla cine × hora: una fila por cine y una columna por hora de inicio. Las sesiones de la misma hora
    // quedan en la misma columna, una debajo de otra, para compararlas de un vistazo.
    const { hours, rows } = hourTable(day.venues);
    maxCols = Math.max(maxCols, hours.length);
    const table = element('div','','hour-table');
    table.style.setProperty('--cols', hours.length);
    table.append(element('span','','ht-corner'));
    for (const hour of hours) table.append(element('span', hour === '' ? 'Sin hora' : `${hour} h`,'ht-hour'));
    for (const row of rows) {
      table.append(element('span',row.venue,'ht-venue'));
      for (const cell of row.cells) {
        const box = element('div','','ht-cell');
        for (const screening of cell) {
          const link = element('a','','session-link'); safeLink(link,screening.url,screening.venue); link.removeAttribute('target');
          link.append(element('b',screening.time || 'Consultar','s-time'));
          if (screening.free === true) link.append(element('span','Gratis','language'));
          if (screening.vose) link.append(element('span','VOSE','language'));
          link.setAttribute('aria-label',`Ver sesión de ${screening.title}, ${screening.venue}, ${dateLabel(screening.date)}, ${screening.time || 'consultar hora'}${screening.vose ? ', VOSE' : ''}`);
          box.append(link);
        }
        table.append(box);
      }
    }
    const scroller = element('div','','hour-scroll'); scroller.append(table); block.append(scroller);
    dialog.append(block);
  }
  // Ancho de la ficha = columna de cines + una columna por hora (sin deslizar); en pantallas estrechas se limita al ancho disponible.
  dialog.style.width = `min(${60 + 128 + Math.max(maxCols, 3) * 98}px, calc(100vw - 24px))`;
  document.body.classList.add('dialog-open');
  dialog.showModal();
  dialog.scrollTop = 0;
}
function filmTile(film) {
  const tile = element('button','','film-tile'); tile.type = 'button';
  const cines = film.venueNames.length, time = nextTime(film);
  tile.setAttribute('aria-label',`${film.title}: ${plural(cines,'cine','cines')}${time ? `, desde las ${time}` : ''}. Ver horarios`);
  const cut = film.title.indexOf(': '), title = element('span','','tile-title');
  const main = element('b', cut > 0 ? film.title.slice(0,cut) : film.title, 't-main'), yearLabel = yearText(film);
  title.append(main);
  if (cut > 0) title.append(element('i', film.title.slice(cut + 2), 't-sub'));
  if (yearLabel) title.append(element('i', yearLabel, 't-year'));
  tile.append(buildPoster(film,'tile-poster'), title);
  tile.onclick = () => openFilm(film);
  planner.decorate(tile, film);
  return tile;
}
function render() {
  document.querySelectorAll('[data-period]').forEach(b => toggle(b, b.dataset.period === state.period));
  document.querySelectorAll('[data-filter]').forEach(button => toggle(button, button.dataset.filter === 'all' ? !state.vose && !state.free && !state.rerelease : button.dataset.filter === 'vose' ? state.vose : button.dataset.filter === 'free' ? state.free : state.rerelease));
  $('#venue-filter').value=state.venue;$('#venue-filter').classList.toggle('active',Boolean(state.venue));
  if (!data) return;
  data.today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  $('#agenda-title').textContent = { today:'Agenda de hoy',week:'Próximos 7 días',month:'Agenda de este mes' }[state.period];
  const days = $('#days'); days.replaceChildren();
  if (state.period !== 'today') {
    const dates = [];
    for (let day = data.today; state.period === 'week' ? day <= addDays(data.today,6) : day.slice(0,7) === data.today.slice(0,7); day = addDays(day,1)) dates.push(day);
    for (const day of ['', ...dates]) {
      const b = element('button', day ? dateLabel(day) : 'Todos los días');
      if (day) b.append(element('small', new Intl.DateTimeFormat('es-ES',{weekday:'short',timeZone:'Europe/Madrid'}).format(new Date(`${day}T12:00:00Z`))));
      toggle(b, state.day === day); b.onclick = () => { state.day = day; render(); }; days.append(b);
    }
  }
  const sessions = data.sessions.filter(s => matches(s,state,data.today));
  const merged = state.period !== 'today' && !state.day;
  const groups = groupFilms(sessions, merged);
  document.querySelectorAll('[data-sort]').forEach(b => toggle(b, b.dataset.sort === state.sort));
  if (state.sort === 'popular') {
    const bySessions = (a, b) => b.sessions.length - a.sessions.length || a.title.localeCompare(b.title, 'es');
    groups.sort(merged ? bySessions : (a, b) => a.date.localeCompare(b.date) || bySessions(a, b));
  }
  $('#count').textContent = `${new Set(sessions.map(s=>s.title)).size} películas · ${sessions.length} sesiones${state.cycle ? ` · ${state.cycle}` : ''}`;
  const list = $('#listings'); list.replaceChildren();
  if (!sessions.length) { const empty = element('div', '', 'empty'); empty.append(element('h3','No hay sesiones publicadas con estos filtros.'),element('p',(()=>{const src=data.sources.find(s=>s.name===state.venue);return state.venue && src && !src.available ? `No hemos podido leer la web de esta sala${src.error?` (${src.error})`:''}. Consulta su cartelera oficial.` : state.venue && !src ? 'Los horarios de esta sala todavía no están integrados. Consulta su cartelera oficial.' : 'Prueba otro día o limpia los filtros. Las salas pueden publicar su programación más adelante.';})())); if(state.venue) { const venue=venues.find(v=>v.name===state.venue) || {url:data.sources.find(s=>s.name===state.venue)?.url}; const link=element('a','Consultar cartelera oficial ↗');safeLink(link,venue.url);empty.append(link); } list.append(empty); }
  let currentDate, grid;
  const newSection = heading => { const section = element('section','','day-group'); if (heading) section.append(element('h3',heading,'date-heading')); grid = element('div','','film-grid'); section.append(grid); list.append(section); };
  for (const film of groups) {
    if (merged) { if (!grid) newSection(''); }
    else if (film.date !== currentDate) { currentDate = film.date; newSection(state.period !== 'today' ? longDate(film.date) : ''); }
    grid.append(filmTile(film));
  }
  const cycles = $('#cycle-filter');
  cycles.replaceChildren(element('option','Todos los ciclos'));
  cycles.firstElementChild.value='';
  for (const cycle of [...new Set(data.sessions.flatMap(cycleGroups).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'))) {
    const option=element('option',cycle);option.value=cycle;cycles.append(option);
  }
  cycles.value=state.cycle;
  cycles.classList.toggle('active', Boolean(state.cycle));
  cycles.disabled=cycles.options.length===1;

}
let fetching = false;
async function fetchListings() {
  if(fetching) return; fetching=true;
  $('#refresh').disabled = true; $('#listings').setAttribute('aria-busy','true'); $('#status').textContent = 'Consultando las webs oficiales…';
  try {
    const response = await fetch('listings.json');
    if(!response.ok) throw new Error('No listings');
    const next = await response.json(); if(!Array.isArray(next.sessions)) throw new Error('Invalid response'); data = next;
    data.today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    // Las sesiones de Yelmo guardadas antes del cambio apuntan a un dominio que ya no existe.
    data.sessions = data.sessions.filter(s=>s.date>=data.today && isValenciaSession(s) && isFilmContent(s)).map(s=>/inetvis\.yelmocines\.es/.test(s.url||'') ? {...s,url:'https://www.yelmocines.es/cartelera/valencia/mercado-de-campanar'} : s);
    data.sessions = mergeSamePoster(unifyTitles(data.sessions));
    planner.setData(data);
    const failed = data.sources.filter(s => !s.available && !s.cached).map(s => s.error ? `${s.name} (${s.error})` : s.name);
    const quiet = data.sources.filter(s => s.available && s.sessionCount === 0).map(s => s.name);
    const tm = data.tmdb, tmdbNote = !tm ? '' : !tm.enabled ? ' TMDB: sin clave (falta el secreto TMDB_API_KEY).' : tm.error ? ` TMDB: ${tm.error}.` : ` TMDB: ${tm.found} de ${tm.total} películas con cartel.`;
    $('#status').textContent = `Consultado el ${dateLabel(data.today)} a las ${new Intl.DateTimeFormat('es-ES',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'}).format(new Date(data.fetchedAt))} (Valencia).${failed.length ? ` Sin datos de: ${failed.join(', ')}.` : ''}${quiet.length ? ` Leídas sin sesiones: ${quiet.join(', ')}.` : ''}${tmdbNote}`;
    renderVenueOptions();
        render();
  } catch {
    $('#status').textContent = data ? 'No se ha podido actualizar. Se mantiene la última consulta; comprueba las webs oficiales.' : 'No se ha podido cargar la programación. Pulsa «Actualizar cartelera» para reintentar.';
    if(data) render();
    if(!data) { $('#listings').replaceChildren(element('p','Las fuentes no están disponibles en este momento. No se muestran horarios sin verificar.','empty')); }
  } finally { fetching=false; $('#refresh').disabled=false; $('#listings').setAttribute('aria-busy','false'); }
}
$('#search').oninput = e => { state.query=e.target.value; render(); };
const srch = $('#srch'), setSearch = open => { srch.classList.toggle('open', open); $('#search-btn').setAttribute('aria-expanded', String(open)); if (open) $('#search').focus(); };
$('#search-btn').onclick = () => setSearch(true);
$('#search').addEventListener('blur', () => { if (!$('#search').value) setSearch(false); });
$('#search').addEventListener('keydown', e => { if (e.key === 'Escape') { $('#search').value = ''; state.query = ''; render(); setSearch(false); $('#search-btn').focus(); } });
document.querySelectorAll('[data-period]').forEach(b => b.onclick = () => {state.period=b.dataset.period;state.day='';render();});
document.querySelectorAll('[data-filter]').forEach(button => button.onclick = () => {
  if(button.dataset.filter==='all') Object.assign(state,{vose:false,free:false,rerelease:false});
  else if(button.dataset.filter==='free') state.free=!state.free;
  else if(button.dataset.filter==='vose') state.vose=!state.vose;
  else state.rerelease=!state.rerelease;
  render();
});
$('#cycle-filter').onchange=event=>{
  state.cycle=event.target.value;state.kind='';
  if(state.cycle){state.period='month';state.day='';}
  render();
};
$('#venue-filter').onchange=event=>{state.venue=event.target.value;render();};
document.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { state.sort = b.dataset.sort; render(); });
const themeButton = $('#theme');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.innerHTML = theme === 'dark'
    ? '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>'
    : '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
  themeButton.setAttribute('aria-label', theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  try { localStorage.setItem('theme', theme); } catch {}
}
themeButton.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
applyTheme(document.documentElement.dataset.theme || 'dark');
$('#reset').onclick=reset; $('#refresh').onclick=fetchListings;
fetchListings();

setInterval(()=>{if(!document.hidden) void fetchListings();},5*60*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) void fetchListings();});
window.addEventListener('online',()=>void fetchListings());
