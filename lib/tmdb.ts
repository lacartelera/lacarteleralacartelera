// Tráiler en español y cartel limpio desde TMDB (API oficial; de ahí salen también los carteles de Letterboxd).
// Necesita el secreto TMDB_API_KEY (clave v3 o "Read Access Token"). Sin clave, se omite sin romper el build.
import { posterCandidates } from './letterboxd.ts';
import { baseTitle } from './names.js';
import type { Session } from './listings.ts';

const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const CACHE_V = 4;   // v4: sin título repetido (ambiguo = sin cartel); v3: guarda el año; v2: emparejado estricto (las anteriores pudieron ser carteles equivocados)
type Hit = { id: number; v: number; name?: string; year?: number; poster?: string; trailer?: string; at: number };
type Entry = Hit | { miss: number };

const words = (v: string) => new Set(norm(v).split(' ').filter(w => w.length > 3));
// Emparejado estricto: un cartel equivocado es peor que ninguno. Sin año, el título debe coincidir exactamente;
// con año, basta compartir alguna palabra significativa.
export function pickMovie(results: any[], title: string, year: number | undefined) {
  const want = norm(title), mine = words(title), yr = (m: any) => Number(String(m.release_date || '').slice(0, 4)) || 0;
  const names = (m: any) => [m.title, m.original_title].filter(Boolean) as string[];
  const same = (m: any) => names(m).map(norm).includes(want);
  const related = (m: any) => names(m).some(n => [...words(n)].some(w => mine.has(w)));
  if (year) return results.find(m => yr(m) === year && same(m)) || results.find(m => yr(m) === year && related(m)) || null;
  // Sin año, si hay varias películas con ese mismo título (remakes, homónimas) no se adivina: sin cartel antes que uno equivocado.
  const exact = results.filter(same);
  return exact.length === 1 ? exact[0] : null;
}
// La Filmoteca publica su propio cartel y año: no se busca en TMDB (ahí se confundían títulos homónimos).
export const ownsArtwork = (s: Session) => /^filmoteca/i.test(s.venue);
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
  const movie = pickMovie((await api('/search/movie', params)).results || [], c.title, c.year);
  if (!movie) return null;
  return { id: movie.id, v: CACHE_V, name: movie.title, year: Number(String(movie.release_date || '').slice(0, 4)) || undefined, poster: movie.poster_path ? `https://image.tmdb.org/t/p/w780${movie.poster_path}` : undefined, trailer: await trailerOf(movie.id), at: Date.now() };
}

export async function enrichTmdb(sessions: Session[], previous: any, budgetMs = 120000) {
  const cache: Record<string, Entry> = Object.fromEntries(Object.entries(previous?.tmdbCache || {}).filter(([, e]: any) => 'miss' in e || e.v === CACHE_V)) as Record<string, Entry>;
  if (!process.env.TMDB_API_KEY) { console.log('TMDB: sin TMDB_API_KEY; no se añaden carteles ni tráilers.'); return { sessions, cache, status: { enabled: false } }; }
  const byTitle = new Map<string, Session[]>();
  for (const s of sessions) { if (ownsArtwork(s)) continue; if (!byTitle.has(s.title)) byTitle.set(s.title, []); byTitle.get(s.title)!.push(s); }
  const titles = [...byTitle.keys()], now = Date.now(), deadline = now + budgetMs, H = 3600 * 1000;
  // Aciertos fijos; fallos cada 6 h; aciertos sin tráiler se reconsultan cada 24 h (los tráilers en español salen tarde).
  const todo = titles.filter(t => { const e = cache[t]; return !e || ('miss' in e ? now - e.miss > 6 * H : !e.trailer && now - e.at > 24 * H); });
  let errors = 0, firstError = '';
  for (let i = 0; i < todo.length && Date.now() < deadline && errors < 5; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async t => {
      const old = cache[t];
      try {
        if (old && 'id' in old) cache[t] = { ...old, trailer: await trailerOf(old.id), at: Date.now() };
        else { const list = byTitle.get(t)!; cache[t] = await lookup(t, list.find(s => s.year)?.year) || { miss: Date.now() }; }
      } catch (e: any) { if (errors++ === 0) { firstError = String(e?.message || 'error'); console.log(`TMDB: error (${firstError}). Revisa TMDB_API_KEY.`); } }
    }));
  }
  const out = sessions.map(s => {
    const e = ownsArtwork(s) ? undefined : cache[s.title];
    if (!e || !('id' in e)) return s;
    const rest = [s.poster, ...(s.posters || [])].filter((u): u is string => Boolean(u));
    const posters = [...new Set([e.poster, ...rest].filter((u): u is string => Boolean(u)))];
    return { ...s, poster: posters[0], posters, trailer: e.trailer, filmId: `tmdb-${e.id}`, officialTitle: e.name, year: e.year ?? s.year };
  });
  const hits = titles.filter(t => 'id' in (cache[t] || {}));
  console.log(`TMDB: ${hits.length}/${titles.length} películas encontradas, ${hits.filter(t => (cache[t] as Hit).trailer).length} con tráiler en español.`);
  return { sessions: out, cache: Object.fromEntries(Object.entries(cache).filter(([t]) => titles.includes(t))), status: { enabled: true, total: titles.length, found: hits.length, error: firstError ? `error de TMDB (${firstError}); revisa la clave` : undefined } };
}
