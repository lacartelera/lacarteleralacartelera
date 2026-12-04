// Rellena en el build los carteles que faltan buscándolos en Letterboxd.
// Se reutilizan los de la última versión publicada para no repetir peticiones.
import { posterCandidates, parseLetterboxdPoster, searchFilmSlugs } from './letterboxd.ts';
import { readPage } from './cultural.ts';
import type { Session } from './listings.ts';

async function lookup(title: string, director = '', year?: number): Promise<string | null> {
  const c = posterCandidates(title, year);
  let blocked = false;
  const read = async (url: string) => { try { return await readPage(url, 6000); } catch (e: any) { if (/403|429|503/.test(e?.message)) blocked = true; return null; } };
  for (const slug of c.slugs.slice(0, 3)) {
    const html = await read(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`);
    const poster = html && parseLetterboxdPoster(html, c.year, director);
    if (poster) return poster;
    if (blocked) return null;
  }
  const html = await read(`https://letterboxd.com/search/films/${encodeURIComponent(c.title)}/`);
  if (html) for (const slug of searchFilmSlugs(html).slice(0, 3)) {
    const page = await read(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`);
    const poster = page && parseLetterboxdPoster(page, c.year, director, c.title);
    if (poster) return poster;
  }
  return null;
}

export async function fillMissingPosters(sessions: Session[], previous: any, budgetMs = 120000) {
  const cache: Record<string, string | null> = { ...(previous?.letterboxd || {}) };
  const missing = [...new Set(sessions.filter(s => !s.poster && !s.posters?.length).map(s => s.title))];
  const deadline = Date.now() + budgetMs;
  // Solo se reintentan los fallos antiguos (null) si sobra tiempo; los aciertos se conservan siempre.
  const todo = missing.filter(t => !(t in cache) || cache[t] === null && Math.random() < 0.2);
  for (let i = 0; i < todo.length && Date.now() < deadline; i += 3) {
    await Promise.all(todo.slice(i, i + 3).map(async t => {
      const d = sessions.find(s => s.title === t);
      try { cache[t] = await lookup(t, d?.director, d?.year); } catch { cache[t] = null; }
    }));
  }
  const out = sessions.map(s => (!s.poster && !s.posters?.length && cache[s.title]) ? { ...s, poster: cache[s.title]!, posters: [cache[s.title]!] } : s);
  const keep = Object.fromEntries(Object.entries(cache).filter(([t]) => missing.includes(t) || cache[t]));
  return { sessions: out, cache: keep };
}
