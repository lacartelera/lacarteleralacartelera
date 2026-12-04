import { cycleGroups } from './cycles.js';
export { cycleGroups } from './cycles.js';
export { displayName } from './names.js';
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

// Clave de película: ignora mayúsculas, tildes, signos, "(2026)" y "VOSE" para unir el mismo título entre cines.
const filmKey = title => title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/\((?:19|20)\d{2}\)/g,' ').replace(/\b(?:vose|v\.o\.s\.e)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
// Una tarjeta por película y día; dentro, cada sala con sus horarios.
export function groupFilms(sessions) {
  const films = new Map();
  for (const session of sessions) {
    const key = JSON.stringify([filmKey(session.title), session.date]);
    if (!films.has(key)) films.set(key, { title: session.title, date: session.date, posters: [], venues: new Map(), sessions: [] });
    const film = films.get(key);
    film.sessions.push(session);
    if (session.poster || session.posters) film.posters.push(session);
    if (!film.venues.has(session.venue)) film.venues.set(session.venue, []);
    film.venues.get(session.venue).push(session);
  }
  return [...films.values()].map(film => ({
    ...film,
    poster: film.posters[0]?.poster, posters: [...new Set(film.posters.flatMap(s => [s.poster, ...(s.posters || [])]).filter(Boolean))],
    cycles: [...new Set(film.sessions.flatMap(cycleGroups))],
    venues: [...film.venues.entries()].map(([venue, list]) => ({ venue, screenings: list.sort((a, b) => a.time.localeCompare(b.time)) })).sort((a, b) => a.screenings[0].time.localeCompare(b.screenings[0].time)),
  })).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'));
}
