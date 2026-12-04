// Recoge las carteleras de todas las fuentes. Lo usa scripts/generar.mjs (GitHub Actions).
// No depende de ningún servicio externo de alojamiento: solo lee webs públicas con fetch.
import { isValenciaSession } from './geography.js';
import { cinestudioUrl, collectOcine, collectOcineCalendar, collectReserva, collectYelmo, commercialSources, ocineUrl, parseCinestudio, parseCinestudioFlexible } from './commercial.ts';
import { culturalSources, collectCultural, parseStructured, readPage } from './cultural.ts';
import { parsePosterCatalog, unifyPosters } from './poster-catalog.ts';
import { madridDate, mergeSessions, parseBabel, parseFilmoteca, parseLys, parseLysCartelera } from './listings.ts';
import { fillMissingPosters } from './letterboxd-build.ts';
import { enrichTmdb } from './tmdb.ts';
import { isFilmContent } from './content.js';
import type { Session } from './listings.ts';

type Collection = { sessions: Session[]; partial?: boolean };

// Motivo breve del fallo de una fuente; se publica en listings.json y se muestra en la web.
function describeError(error: unknown) {
  const e = error as { name?: string; message?: string; cause?: { code?: string } };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'tiempo agotado';
  return String(e?.cause?.code || e?.message || 'error').slice(0, 160);
}

// `previous` es la última cartelera publicada: si una web falla hoy, se conservan sus sesiones durante 24 h.
export async function getListings(previous: any = null) {
  const today = madridDate();
  const end = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) + 1, 0)).toISOString().slice(0, 10);
  const sources: Array<{ name: string; url: string; coverage: string; parse?: (body: string) => Promise<Session[]>; collect?: () => Promise<Collection> }> = [
    { name: 'Cines Babel', url: 'https://cinesbabel.com/cartelera/', coverage: 'Cartelera semanal publicada por la sala.', parse: async (body: string) => parseBabel(body, today) },
    { name: 'Filmoteca Valenciana', url: 'https://ivc.gva.es/es/audiovisuales/programacion/programacion-dias', coverage: 'Sesiones y ciclos publicados para València.', parse: async (body: string) => parseFilmoteca(body, today) },
    { name: 'Cines Lys · ciclos', url: `https://cineslys.com/wp-json/tribe/events/v1/events?per_page=100&start_date=${today}&end_date=${end}`, coverage: 'Eventos y ciclos, con paginación del calendario oficial.', parse: async (body: string) => {
      let page = JSON.parse(body); const sessions = parseLys(page);
      // The API supplies next_rest_url when another page exists.
      for (let i = 0; page.next_rest_url && i < 9; i++) {
        const next = new URL(page.next_rest_url); if (next.origin !== 'https://cineslys.com') break;
        page = JSON.parse(await readPage(next.href)); sessions.push(...parseLys(page));
      }
      return sessions;
    } },
    { name: 'Cines Lys', url: 'https://www.reservaentradas.com/cine/valencia/cineslys', coverage: 'Cartelera y horarios oficiales.', parse: async (body: string) => parseLysCartelera(body, today) },
    { name: 'Ocine Premium Aqua', url: ocineUrl, coverage: 'Horarios de la plataforma oficial y de SensaCine.', collect: async () => {
      const [official, secondary] = await Promise.all([collectOcine().catch(() => []), collectOcineCalendar(today, ocineUrl).catch(() => [])]);
      if (!official.length && !secondary.length) throw new Error('sin sesiones');
      return { sessions: [...official, ...secondary] };
    } },
    { name: 'Cinestudio d’Or', url: cinestudioUrl, coverage: 'Horarios semanales publicados por la sala; entradas como respaldo.', collect: async () => {
      let official = '';
      try {
        const html = await readPage(cinestudioUrl);
        const direct = parseCinestudio(html, today);
        if (direct.length) return { sessions: direct };
        const flexible = parseCinestudioFlexible(html, today);
        if (flexible.sessions.length) return { sessions: flexible.sessions };
        official = `web oficial sin horarios legibles (${flexible.titles} títulos, ${flexible.ranges} fechas, ${html.length} bytes)`;
      } catch (error) { official = `web oficial: ${describeError(error)}`; }
      const backup = commercialSources.find(source => source.name === 'Cinestudio d’Or')!;
      try { return await collectReserva(await readPage(backup.url), backup.name, backup.url, Date.now() + 16000); }
      catch (error) { throw new Error(`${official}; entradas: ${describeError(error)}`); }
    } },
    ...commercialSources.filter(source => source.name !== 'Cinestudio d’Or').map(source => ({ ...source, coverage: 'Sesiones fechadas publicadas por la sala y su plataforma oficial de entradas.', collect: async () => {
      if (source.kind === 'yelmo') return { sessions: await collectYelmo() };
      const deadline = Date.now() + 16000;
      const body = await readPage(source.url);
      return source.kind === 'reserva' ? collectReserva(body, source.name, source.url, deadline) : { sessions: parseStructured(body, source.url, source.name, true) };
    } })),
    ...culturalSources.map(source => ({ ...source, parse: async (body: string) => source.kind === 'filmoteca' ? parseFilmoteca(body, today).map(s => ({ ...s, venue: 'Filmoteca d’Estiu' })) : collectCultural(source, body) })),
  ];
  const results = await Promise.all(sources.map(async source => {
    try {
      const body = source.collect ? '' : await readPage(source.url);
      const collection: Collection = source.collect ? await source.collect() : { sessions: await source.parse!(body), partial: false };
      const sessions = collection.sessions.filter(s => s.date >= today && isValenciaSession(s));
      return { sessions, posters: source.url.includes('reservaentradas.com/cine/') ? parsePosterCatalog(body) : [], source: { name: source.name, url: source.url, coverage: source.coverage, available: true, partial: collection.partial || false, fetchedAt: new Date().toISOString(), sessionCount: sessions.length } };
    } catch (error) {
      const old = previous?.sources?.find((s: any) => s.name === source.name);
      const recent = old?.fetchedAt && Date.now() - Date.parse(old.fetchedAt) < 86400000;
      return { sessions: recent ? (previous.sessions || []).filter((s: any) => s.sourceName === source.name) : [], posters: [], source: { name: source.name, url: source.url, coverage: source.coverage, available: false, error: describeError(error), fetchedAt: old?.fetchedAt || null, cached: Boolean(recent) } };
    }
  }));
  const sessions = mergeSessions(unifyPosters(results.flatMap(r => r.sessions.map(s => ({ ...s, sourceName: r.source.name }))), results.flatMap(r => r.posters)))
    .filter(s => s.date >= today && isValenciaSession(s) && isFilmContent(s))
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const tmdb = await enrichTmdb(sessions, previous);
  const filled = await fillMissingPosters(tmdb.sessions, previous);
  return { today, fetchedAt: new Date().toISOString(), sessions: filled.sessions, posterCache2: filled.cache, tmdbCache: tmdb.cache, sources: results.map(r => r.source) };
}
