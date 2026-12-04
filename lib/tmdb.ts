// Tráiler en español y cartel limpio desde TMDB (API oficial; de ahí salen también los carteles de Letterboxd).
// Necesita el secreto TMDB_API_KEY (clave v3 o "Read Access Token"). Sin clave, se omite sin romper el build.
import { posterCandidates } from './letterboxd.ts';
import { baseTitle } from './names.js';
import type { Session } from './listings.ts';

const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const NOT_A_FILM = /exposici[oó]n|taller|concierto|teatro|[oó]pera|ballet|visita|charla|conferencia|espect[aá]culo/i;
type Hit = { id: number; poster?: string; trailer?: string; at: number };
type Entry = Hit | { miss: number };

export function pickMovie(results: any[], title: string, year: number | undefined, rawTitle: string, thisYear = new Date().getUTCFullYear()) {
  const want = norm(title), yr = (m: any) => Number(String(m.release_date || '').slice(0, 4)) || 0;
  const same = (m: any) => [m.title, m.original_title].filter(Boolean).map(norm).includes(want);
  if (year) return results.find(m => yr(m) === year && same(m)) || results.find(m => yr(m) === year) || null;
  return results.find(same) || results.find(m => yr(m) >= thisYear - 1 && yr(m) <= thisYear + 1 && !NOT_A_FILM.test(rawTitle)) || null;
}
// Solo vídeos de YouTube con idioma "es": tráiler oficial primero, teaser como último recurso.
export function pickTrailer(videos: any[]) {
  const rank = (v: any) => (v.type === 'Trailer' ? 0 : 2) + (v.official ? 0 : 1);
  return videos.filter(v => v.site === 'YouTube' && v.key && v.iso_639_1 === 'es' && (v.type === 'Trailer' || v.type === 'Teaser')).sort((a, b) => rank(a) - rank(b))[0]?.key as string | undefined;
}

async function api(path: string, params: Record<string, string>) {
  const key = process.env.TMDB_API_KEY || '', url = new URL(`https://api.themoviedb.org/3${path}`), headers: Record<string, string> = { Accept: 'application/json' };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; else url.searchParams.set('api_key', key);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`TMDB ${response.status}`);
  return response.json() as Promise<any>;
}
const trailerOf = async (id: number) => pickTrailer((await api(`/movie/${id}/videos`, { language: 'es-ES', include_video_language: 'es' })).results || []);

async function lookup(rawTitle: string, year?: number): Promise<Hit | null> {
  const c = posterCandidates(baseTitle(rawTitle), year);
  const params: Record<string, string> = { query: c.title, language: 'es-ES', include_adult: 'false' };
  if (c.year) params.primary_release_year = String(c.year);
  const movie = pickMovie((await api('/search/movie', params)).results || [], c.title, c.year, rawTitle);
  if (!movie) return null;
  return { id: movie.id, poster: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : undefined, trailer: await trailerOf(movie.id), at: Date.now() };
}

export async function enrichTmdb(sessions: Session[], previous: any, budgetMs = 120000) {
  const cache: Record<string, Entry> = { ...(previous?.tmdbCache || {}) };
  if (!process.env.TMDB_API_KEY) { console.log('TMDB: sin TMDB_API_KEY; no se añaden tráilers.'); return { sessions, cache }; }
  const byTitle = new Map<string, Session[]>();
  for (const s of sessions) { if (!byTitle.has(s.title)) byTitle.set(s.title, []); byTitle.get(s.title)!.push(s); }
  const titles = [...byTitle.keys()], now = Date.now(), deadline = now + budgetMs, H = 3600 * 1000;
  // Aciertos fijos; fallos cada 6 h; aciertos sin tráiler se reconsultan cada 24 h (los tráilers en español salen tarde).
  const todo = titles.filter(t => { const e = cache[t]; return !e || ('miss' in e ? now - e.miss > 6 * H : !e.trailer && now - e.at > 24 * H); });
  let errors = 0;
  for (let i = 0; i < todo.length && Date.now() < deadline && errors < 5; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async t => {
      const old = cache[t];
      try {
        if (old && 'id' in old) cache[t] = { ...old, trailer: await trailerOf(old.id), at: Date.now() };
        else { const list = byTitle.get(t)!; cache[t] = await lookup(t, list.find(s => s.year)?.year) || { miss: Date.now() }; }
      } catch (e: any) { if (errors++ === 0) console.log(`TMDB: error (${e?.message}). Revisa TMDB_API_KEY.`); }
    }));
  }
  const out = sessions.map(s => {
    const e = cache[s.title];
    if (!e || !('id' in e)) return s;
    const rest = [s.poster, ...(s.posters || [])].filter((u): u is string => Boolean(u));
    const posters = [...new Set([e.poster, ...rest].filter((u): u is string => Boolean(u)))];
    return { ...s, poster: posters[0], posters, trailer: e.trailer, filmId: `tmdb-${e.id}` };
  });
  const hits = titles.filter(t => 'id' in (cache[t] || {}));
  console.log(`TMDB: ${hits.length}/${titles.length} películas encontradas, ${hits.filter(t => (cache[t] as Hit).trailer).length} con tráiler en español.`);
  return { sessions: out, cache: Object.fromEntries(Object.entries(cache).filter(([t]) => titles.includes(t))) };
}
