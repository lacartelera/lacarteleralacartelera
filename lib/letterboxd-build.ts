// Rellena en el build los carteles que faltan buscándolos en Letterboxd.
// Se reutilizan los de la última versión publicada para no repetir peticiones.
import { posterCandidates, parseLetterboxdPoster, searchFilmSlugs } from './letterboxd.ts';
import { readPage } from './cultural.ts';
import type { Session } from './listings.ts';

const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Respaldo sin clave: la imagen principal del artículo de Wikipedia (casi siempre el cartel).
// Solo se acepta si el texto del artículo menciona el título y, además, el año o el director.
async function wikipediaPoster(title: string, director = '', year?: number): Promise<string | null> {
  const last = director.split(/,| y /)[0]?.trim().split(/\s+/).at(-1) || '';
  for (const lang of ['es', 'en']) {
    try {
      const q = `${title} ${year || ''} ${lang === 'es' ? 'película' : 'film'}`.trim();
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=4&gsrsearch=${encodeURIComponent(q)}&prop=pageimages%7Cextracts&piprop=thumbnail&pithumbsize=500&exintro=1&explaintext=1&exlimit=4`;
      const response = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'LaCarteleraValencia/1.0 (hola.lacartelera@outlook.es)' } });
      if (!response.ok) continue;
      const pages = Object.values((await response.json())?.query?.pages || {}) as any[];
      for (const page of pages.sort((a, b) => a.index - b.index)) {
        const src = page.thumbnail?.source; if (!src) continue;
        const text = norm(`${page.title} ${page.extract || ''}`);
        if (!text.includes(norm(title))) continue;
        if ((year && text.includes(String(year))) || (last && text.includes(norm(last)))) return src;
      }
    } catch { /* se prueba el siguiente idioma */ }
  }
  return null;
}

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

async function findPoster(title: string, director = '', year?: number) {
  return (await lookup(title, director, year)) || (await wikipediaPoster(title, director, year));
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
      try { cache[t] = await findPoster(t, d?.director, d?.year); } catch { cache[t] = null; }
    }));
  }
  const out = sessions.map(s => (!s.poster && !s.posters?.length && cache[s.title]) ? { ...s, poster: cache[s.title]!, posters: [cache[s.title]!] } : s);
  console.log(`Carteles: ${missing.length} sin cartel, ${missing.filter(t => cache[t]).length} encontrados fuera de las salas.`);
  const keep = Object.fromEntries(Object.entries(cache).filter(([t]) => missing.includes(t) || cache[t]));
  return { sessions: out, cache: keep };
}
