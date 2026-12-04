import { cycleGroups } from './cycles.js';
export { cycleGroups } from './cycles.js';
export { displayName, baseTitle } from './names.js';
import { baseTitle } from './names.js';
export function cycleGroup(session) { return cycleGroups(session)[0] || ''; }

export function groupScreenings(sessions) {
  const groups = new Map();
  for (const session of sessions) {
    const key = JSON.stringify([session.title, session.venue, session.date]);
    if (!groups.has(key)) groups.set(key, { ...session, screenings: [] });
    groups.get(key).screenings.push(session);
  }
  return [...groups.values()].map(group => ({ ...group, cycles:[...new Set(group.screenings.flatMap(cycleGroups))], screenings:group.screenings.sort((a,b)=>a.time.localeCompare(b.time)) }));
}

// Clave de película: ignora mayúsculas, tildes, signos, "(2026)", "VOSE", artículos y palabras repetidas
// ("Brand New Brand New Day" == "Brand New Day"), y no depende del orden. Une el mismo título entre cines.
const STOP = new Set(['la','el','los','las','de','del','a','y','en','un','una','the','of','and']);
const filmKey = title => {
  const text = baseTitle(title).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/\((?:19|20)\d{2}\)/g,' ').replace(/\b(?:vose|v\.o\.s\.e)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
  const tokens = [...new Set(text.split(' ').filter(t => t && !STOP.has(t)))].sort();
  return tokens.length ? tokens.join(' ') : text;
};
// Año: el de TMDB (session.year) o, si el título lo trae, "(1951)" / "(Director, 1951)".
const yearOf = session => session.year || Number((/\((?:[^)]*?,\s*)?((?:19|20)\d{2})\)/.exec(session.title || '') || [])[1]) || undefined;
// Una tarjeta por película. Con merge=true agrupa todos los días del periodo en una sola tarjeta.
// Cada tarjeta lleva days -> venues -> screenings para el desplegable.
export function groupFilms(sessions, merge = false) {
  const films = new Map();
  // Si dos títulos distintos resuelven a la misma película de Letterboxd (filmId), son la misma película.
  const idByKey = new Map();
  for (const session of sessions) if (session.filmId) idByKey.set(filmKey(session.title), session.filmId);
  const identity = session => { const k = filmKey(session.title); return idByKey.has(k) ? `id:${idByKey.get(k)}` : `t:${k}`; };
  for (const session of sessions) {
    const key = JSON.stringify(merge ? [identity(session)] : [identity(session), session.date]);
    if (!films.has(key)) films.set(key, { title: session.title, date: session.date, posterSessions: [], days: new Map(), sessions: [] });
    const film = films.get(key);
    if (session.date < film.date) film.date = session.date;
    film.sessions.push(session);
    if (session.poster || session.posters?.length) film.posterSessions.push(session);
    film.posterSessions.sort((a, b) => a.title.length - b.title.length);
    if (!film.days.has(session.date)) film.days.set(session.date, new Map());
    const venues = film.days.get(session.date);
    if (!venues.has(session.venue)) venues.set(session.venue, []);
    venues.get(session.venue).push(session);
  }
  const out = [...films.values()].map(film => {
    const days = [...film.days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, venues]) => ({
      date,
      venues: [...venues.entries()].map(([venue, list]) => ({ venue, screenings: list.sort((a, b) => a.time.localeCompare(b.time)) }))
        .sort((a, b) => a.screenings[0].time.localeCompare(b.screenings[0].time)),
    }));
    return {
      title: pickTitle(film.sessions), year: film.sessions.map(yearOf).find(Boolean), date: film.date, sessions: film.sessions, days,
      venueNames: [...new Set(film.sessions.map(s => s.venue))],
      poster: film.posterSessions[0]?.poster, trailer: film.sessions.find(s => s.trailer)?.trailer,
      posters: [...new Set(film.posterSessions.flatMap(s => [s.poster, ...(s.posters || [])]).filter(Boolean))],
      cycles: [...new Set(film.sessions.flatMap(cycleGroups))],
    };
  });
  return out.sort((a, b) => merge ? a.title.localeCompare(b.title, 'es') : a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'));
}

// Si varios títulos son la misma película (mismo filmId), se usa el oficial de TMDB; si no, el más corto.
function pickTitle(sessions) {
  const titles = [...new Set(sessions.map(s => s.title))], official = sessions.find(s => s.officialTitle)?.officialTitle;
  return titles.length > 1 && official ? official : titles.reduce((a, b) => b.length < a.length ? b : a);
}
