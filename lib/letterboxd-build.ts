// Rellena en el build los carteles que faltan buscándolos en Letterboxd.
// Se reutilizan los de la última versión publicada para no repetir peticiones.
import { posterCandidates, parseLetterboxdPoster, searchFilmSlugs } from './letterboxd.ts';
import { readPage } from './cultural.ts';
import { baseTitle } from './names.js';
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
        const bare = !year && !last && norm(page.title).startsWith(norm(title)) && /\b(?:pelicula|film|movie)\b/.test(text);
        if ((year && text.includes(String(year))) || (last && text.includes(norm(last))) || bare) return src;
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
  const base = baseTitle(title);
  const clean = posterCandidates(base, year).title || base;
  return (await lookup(base, director, year)) || (await wikipediaPoster(clean, director, year));
}

// Sesión especial (ciclo, programa, "Otra vez… – Película"): su cartel suele llevar rótulos de la sala o del ciclo,
// así que se prefiere el cartel oficial de la película.
const GENERIC = /^(?:eventos?(?: especiales)?|events?|infantil|cine|cinema|movie|estrenos?|reestrenos?)$/i;
export function isSpecial(s: Session) {
  const cycles = [s.cycle, ...(s.cycles || [])].filter(c => c && !GENERIC.test(c.trim()));
  return cycles.length > 0 || /\s[–—]\s/.test(s.title) || /coloquio|\bpase\b|online|streaming/i.test(s.title) || /^(?:otra vez|cine club|proyecto viridiana|terror[ií]ficamente|preestreno|reestreno)\b/i.test(s.title);
}

type Entry = string | { miss: number };
export async function fillMissingPosters(sessions: Session[], previous: any, budgetMs = 120000) {
  const cache: Record<string, Entry> = { ...(previous?.posterCache || {}) };
  const wanted = (s: Session) => !s.poster && !s.posters?.length || isSpecial(s);
  const titles = [...new Set(sessions.filter(wanted).map(s => s.title))];
  const deadline = Date.now() + budgetMs, sixHours = 6 * 3600 * 1000;
  // Los fallos se reintentan cada 6 h; los aciertos se conservan.
  const todo = titles.filter(t => !(t in cache) || (typeof cache[t] !== 'string' && Date.now() - (cache[t] as any).miss > sixHours));
  for (let i = 0; i < todo.length && Date.now() < deadline; i += 3) {
    await Promise.all(todo.slice(i, i + 3).map(async t => {
      const d = sessions.find(s => s.title === t);
      try { cache[t] = (await findPoster(t, d?.director, d?.year)) || { miss: Date.now() }; } catch { cache[t] = { miss: Date.now() }; }
    }));
  }
  const out = sessions.map(s => {
    const official = cache[s.title];
    if (typeof official !== 'string' || !wanted(s)) return s;
    const rest = [s.poster, ...(s.posters || [])].filter((u): u is string => Boolean(u) && u !== official);
    return { ...s, poster: official, posters: [official, ...rest] };
  });
  console.log(`Carteles: ${titles.length} revisados, ${titles.filter(t => typeof cache[t] === 'string').length} con cartel oficial/externo.`);
  const keep = Object.fromEntries(Object.entries(cache).filter(([t, v]) => typeof v === 'string' || titles.includes(t)));
  return { sessions: out, cache: keep };
}
