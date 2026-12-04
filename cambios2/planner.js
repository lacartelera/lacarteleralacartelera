// Planificador semanal: página independiente. Lee listings.json y no modifica la cartelera principal.
import { groupFilms } from './lib/presentation.js';
import { unifyTitles, mergeSamePoster } from './lib/names.js';
import { isValenciaSession } from './lib/geography.js';
import { isFilmContent } from './lib/content.js';
import { posterSources } from './lib/posters.js';

const $ = s => document.querySelector(s), DUR = 120, GAP = 30, KEY = 'planner:v1';
const el = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const madridToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monday = d => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
const fmt = (d, o) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'Europe/Madrid' }).format(new Date(`${d}T12:00:00Z`));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const sid = s => `${s.date}|${s.time}|${s.venue}`;

let store = { films: {}, picks: {} };   // films: {título: true}; picks: {título: "fecha|hora|sala"}
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

let data, week = monday(madridToday()), query = '', films = [];

function weekFilms() {
  const end = addDays(week, 6), today = madridToday();
  const sessions = data.sessions.filter(s => s.date >= week && s.date <= end && s.date >= today);
  return groupFilms(sessions, true);
}
function sessionsOf(film) {
  return film.days.flatMap(d => d.venues.flatMap(v => v.screenings.map(s => ({ date: d.date, time: s.time, venue: v.venue, vose: s.vose, url: s.url }))));
}
function chosen() {
  const out = [];
  for (const f of films) { const id = store.picks[f.title]; if (!store.films[f.title] || !id) continue; const s = sessionsOf(f).find(x => sid(x) === id); if (s) out.push({ ...s, film: f }); }
  return out.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}
function conflict(a, b) {
  if (a.date !== b.date) return '';
  const a0 = mins(a.time), b0 = mins(b.time);
  if (a0 < b0 + DUR && b0 < a0 + DUR) return 'overlap';
  const gap = a0 >= b0 + DUR ? a0 - (b0 + DUR) : b0 - (a0 + DUR);
  return gap < GAP && a.venue !== b.venue ? 'tight' : '';
}

function renderFilms() {
  const box = $('#films'); box.replaceChildren();
  const q = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const f of films) {
    if (q && !f.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q)) continue;
    const b = el('button', '', 'f' + (store.films[f.title] ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', !!store.films[f.title]);
    const img = el('img'); img.alt = ''; img.loading = 'lazy'; const src = posterSources({ venue: '', poster: f.poster, posters: f.posters })[0]; if (src) img.src = src.url; img.onerror = () => img.remove();
    const t = el('span', f.title); if (f.year) t.append(el('i', String(f.year)));
    b.append(img, t);
    b.onclick = () => { if (store.films[f.title]) { delete store.films[f.title]; delete store.picks[f.title]; } else store.films[f.title] = true; save(); render(); };
    box.append(b);
  }
  if (!box.children.length) box.append(el('p', 'Sin películas para esta semana.', 'empty'));
}
function renderPicker() {
  const box = $('#picker'); box.replaceChildren();
  const mine = films.filter(f => store.films[f.title]), picks = chosen();
  if (!mine.length) { box.append(el('p', 'Marca alguna película arriba.', 'empty')); return; }
  for (const f of mine) {
    const card = el('div', '', 'film'); card.append(el('b', f.title + (f.year ? ` (${f.year})` : '')));
    for (const d of f.days) {
      const row = el('div', '', 'day'); row.append(el('span', cap(fmt(d.date, { weekday: 'short', day: 'numeric', month: 'short' })), 'd'));
      for (const v of d.venues) for (const s of v.screenings) {
        const x = { date: d.date, time: s.time, venue: v.venue }, on = store.picks[f.title] === sid(x);
        const others = picks.filter(p => p.film.title !== f.title);
        const bad = !on && others.some(p => conflict(x, p) === 'overlap');
        const btn = el('button', '', 's' + (on ? ' on' : '') + (bad ? ' x' : '')); btn.type = 'button'; btn.setAttribute('aria-pressed', on);
        btn.append(`${s.time} `, el('small', v.venue + (s.vose ? ' · VOSE' : ''))); if (bad) btn.title = 'Se solapa con otra sesión elegida';
        btn.onclick = () => { if (on) delete store.picks[f.title]; else store.picks[f.title] = sid(x); save(); render(); };
        row.append(btn);
      }
      card.append(row);
    }
    box.append(card);
  }
}
function planText() {
  return chosen().map(p => `${cap(fmt(p.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${p.time} · ${p.film.title}${p.film.year ? ` (${p.film.year})` : ''} · ${p.venue}`).join('\n');
}
function renderPlan() {
  const box = $('#plan'); box.replaceChildren();
  const picks = chosen(), pending = films.filter(f => store.films[f.title] && !store.picks[f.title]);
  if (!picks.length) box.append(el('p', 'Aún no has elegido ninguna sesión.', 'empty'));
  picks.forEach((p, i) => {
    const row = el('div', '', 'row'); row.append(el('span', `${cap(fmt(p.date, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${p.time}`, 't'));
    const info = el('div'); info.append(el('b', p.film.title), el('div', p.venue, 'sub'));
    for (const o of picks) if (o !== p) { const c = conflict(p, o); if (c && `${o.date}${o.time}` < `${p.date}${p.time}`) info.append(el('div', c === 'overlap' ? `⚠ Se solapa con «${o.film.title}» (${o.time}).` : `⚠ Justo: poco margen para llegar desde «${o.film.title}».`, 'warn')); }
    if (p.url) { const a = el('a', 'Entradas / web de la sala ↗'); a.href = p.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'sub'; info.append(a); }
    row.append(info); box.append(row);
  });
  for (const f of pending) box.append(el('p', `Falta elegir sesión: ${f.title}`, 'sub'));
}
function render() { renderFilms(); renderPicker(); renderPlan(); }
function renderWeek() {
  $('#week').textContent = `${fmt(week, { day: 'numeric', month: 'long' })} – ${fmt(addDays(week, 6), { day: 'numeric', month: 'long' })}`;
  films = data ? weekFilms() : []; render();
}
$('#prev').onclick = () => { if (addDays(week, -7) >= monday(madridToday())) { week = addDays(week, -7); renderWeek(); } };
$('#next').onclick = () => { week = addDays(week, 7); renderWeek(); };
$('#q').oninput = e => { query = e.target.value; renderFilms(); };
$('#clear').onclick = () => { for (const f of films) { delete store.films[f.title]; delete store.picks[f.title]; } save(); render(); };
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText(planText() || 'Sin sesiones elegidas'); $('#msg').textContent = 'Copiado.'; } catch { $('#msg').textContent = 'No se pudo copiar.'; } };
$('#ics').onclick = () => {
  const stamp = d => d.replace(/-/g, ''), z = t => t.replace(':', '') + '00';
  const end = (d, t) => { const m = mins(t) + DUR; return `${stamp(d)}T${String(Math.floor(m / 60) % 24).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`; };
  const esc = t => t.replace(/[\\;,]/g, m => '\\' + m);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//La cartelera//ES'];
  chosen().forEach((p, i) => lines.push('BEGIN:VEVENT', `UID:cartelera-${stamp(p.date)}-${z(p.time)}-${i}@lacartelera`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;TZID=Europe/Madrid:${stamp(p.date)}T${z(p.time)}`, `DTEND;TZID=Europe/Madrid:${end(p.date, p.time)}`, `SUMMARY:${esc(p.film.title)}`, `LOCATION:${esc(p.venue)}`, 'END:VEVENT'));
  lines.push('END:VCALENDAR');
  const a = el('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })); a.download = 'mi-semana-de-cine.ics'; a.click();
};
(async () => {
  try {
    const r = await fetch('listings.json'); if (!r.ok) throw 0;
    data = await r.json(); const today = madridToday();
    data.sessions = mergeSamePoster(unifyTitles(data.sessions.filter(s => s.date >= today && isValenciaSession(s) && isFilmContent(s))));
    $('#status').textContent = `${data.sessions.length} sesiones.`; renderWeek();
  } catch { $('#status').textContent = 'No se ha podido cargar la programación.'; }
})();
