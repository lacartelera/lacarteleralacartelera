import { framePoster, posterSources } from './lib/posters.js';
import { addDays, matches } from './lib/filters.js';
import { venues } from './lib/venues.js';
import { isValenciaSession } from './lib/geography.js';
import { cycleGroups, groupFilms } from './lib/presentation.js';
import { unifyTitles, mergeSamePoster } from './lib/names.js';
import { isFilmContent } from './lib/content.js';
import { hourTable } from './lib/hours.js';
window.__lc = 1;
const $ = selector => document.querySelector(selector);
const state = { period: 'today', day: '', venue: '', vose: false, free: false, rerelease: false, kind: '', cycle: '', query: '', sort: 'popular' };
let data;
const dateLabel = date => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).format(new Date(`${date}T12:00:00Z`));
function element(tag, text, className) { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; }
function toggle(button, active) { button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }
function safeLink(anchor, url) { try { const parsed = new URL(url); if (['https:','http:'].includes(parsed.protocol)) anchor.href = parsed.href; } catch {} anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; }
function reset() { Object.assign(state, {day:'',venue:'',vose:false,free:false,rerelease:false,kind:'',cycle:'',query:''}); $('#search').value = ''; render(); }
function renderVenueOptions() {
  const select=$('#venue-filter');select.replaceChildren(element('option','Todos los espacios'));
  select.firstElementChild.value='';
  const names=[...new Set([...venues.map(v=>v.name),...(data?.sessions || []).map(s=>s.venue)])].sort((a,b)=>a.localeCompare(b,'es'));
  for(const name of names){const option=element('option',name);option.value=name;select.append(option);}
  select.value=state.venue;
}
renderVenueOptions();
// Año junto al título, salvo que el propio título ya lo lleve entre paréntesis.
const yearText = film => film.year && !/\((?:[^)]*,\s*)?(?:19|20)\d{2}\)/.test(film.title) ? `(${film.year})` : '';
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
function trailerBlock(film) {
  if (!film.trailer) {
    const link = element('a','Buscar tráiler en español ↗','trailer-link');
    safeLink(link,`https://www.youtube.com/results?search_query=${encodeURIComponent(`${film.title} tráiler oficial español`)}`);
    return link;
  }
  const wrap = element('div','','trailer'), play = element('button','','trailer-play'); play.type = 'button'; play.setAttribute('aria-label',`Reproducir tráiler de ${film.title}`);
  const thumb = element('img'); thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(film.trailer)}/hqdefault.jpg`; thumb.alt = ''; thumb.loading = 'lazy';
  play.append(thumb, element('span','▶','trailer-icon'));
  play.onclick = () => {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(film.trailer)}?autoplay=1&rel=0&hl=es&cc_lang_pref=es`;
    frame.title = `Tráiler de ${film.title}`; frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; frame.allowFullscreen = true;
    wrap.replaceChildren(frame);
  };
  wrap.append(play); return wrap;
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
  const heading = element('h3',film.title), yearLabel = yearText(film); if (yearLabel) heading.append(element('span',` ${yearLabel}`,'t-year'));
  head.append(heading);
  const cycleLabel = film.cycles.join(' · '); if (cycleLabel) head.append(element('p',cycleLabel,'cycle-name'));
  head.append(trailerBlock(film));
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
          const link = element('a','','session-link'); safeLink(link,screening.url); link.removeAttribute('target');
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
  const main = element('b', cut > 0 ? film.title.slice(0,cut) : film.title, 't-main'), yearLabel = yearText(film); if (yearLabel) main.append(element('span',` ${yearLabel}`,'t-year'));
  title.append(main);
  if (cut > 0) title.append(element('i', film.title.slice(cut + 2), 't-sub'));
  tile.append(buildPoster(film,'tile-poster'), title);
  tile.onclick = () => openFilm(film);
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
    const failed = data.sources.filter(s => !s.available).map(s => s.error ? `${s.name} (${s.error})` : s.name);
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
  themeButton.textContent = theme === 'dark' ? 'Modo claro' : 'Modo oscuro';
  try { localStorage.setItem('theme', theme); } catch {}
}
themeButton.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
applyTheme(document.documentElement.dataset.theme || 'dark');
$('#reset').onclick=reset; $('#refresh').onclick=fetchListings;
fetchListings();

setInterval(()=>{if(!document.hidden) void fetchListings();},5*60*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) void fetchListings();});
window.addEventListener('online',()=>void fetchListings());
