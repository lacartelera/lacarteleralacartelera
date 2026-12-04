// Carteles: Letterboxd primero (cartel oficial y limpio, sin rótulos de sala ni de ciclo).
// Si no aparece, se conserva el que publica la sala. Además da una identidad de película (filmId)
// que sirve para juntar el mismo film aunque cada sala lo titule distinto.
import { posterCandidates, parseLetterboxdFilm, searchFilmSlugs, largePoster } from './letterboxd.ts';
import { readPage } from './cultural.ts';
import { baseTitle } from './names.js';
import type { Session } from './listings.ts';

const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const NOT_A_FILM = /exposici[oó]n|taller|concierto|teatro|[oó]pera|ballet|visita|charla|conferencia|espect[aá]culo/i;
type Film = NonNullable<ReturnType<typeof parseLetterboxdFilm>>;
type Found = { poster: string; id: string; src: 'lb' | 'wiki' };
type Entry = Found | { miss: number };
const stats = { blocked: 0 };

async function lookup(rawTitle: string, director = '', year?: number): Promise<Found | null> {
  const title = baseTitle(rawTitle);
  const c = posterCandidates(title, year);
  const thisYear = new Date().getUTCFullYear();
  let blocked = false;
  const read = async (url: string) => { try { return await readPage(url, 6000); } catch (e: any) { if (/403|429|503/.test(e?.message)) { blocked = true; stats.blocked++; } return null; } };
  const sameTitle = (f: Film) => [f.name, ...f.alt].map(norm).includes(norm(c.title));
  const sameDirector = (f: Film) => !director || director.split(/,| y /).map(norm).some(n => n && f.directors.map(norm).join(' ').includes(n));
  const validated = Boolean(c.year || director);
  const ok = (f: Film) => {
    if (validated) return (!c.year || f.year === c.year) && sameDirector(f);
    if (f.year > thisYear + 1) return false;
    // Sin año ni director: título idéntico, o estreno reciente con título traducido (salvo exposiciones, conciertos…).
    return sameTitle(f) || (f.year >= thisYear - 1 && !NOT_A_FILM.test(rawTitle));
  };
  const seen = new Set<string>();
  const trySlug = async (slug: string): Promise<Found | null> => {
    if (seen.has(slug) || blocked) return null;
    seen.add(slug);
    const html = await read(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`);
    const film = html && parseLetterboxdFilm(html);
    return film && ok(film) ? { poster: film.poster, id: slug, src: 'lb' } : null;
  };
  if (validated) for (const slug of c.slugs.slice(0, 3)) { const found = await trySlug(slug); if (found) return found; }
  // La búsqueda ordena por relevancia/popularidad: "Dune" encuentra la de 2021 antes que la de 1984.
  const html = blocked ? null : await read(`https://letterboxd.com/search/films/${encodeURIComponent(c.title)}/`);
  const slugs = html ? searchFilmSlugs(html).slice(0, 3) : [];
  if (!validated && !slugs.length) slugs.push(...c.slugs.slice(0, 2));
  for (const slug of slugs) { const found = await trySlug(slug); if (found) return found; }
  return null;
}

// Último recurso, solo si ninguna sala publica cartel: imagen de Wikipedia, y solo si tiene forma de cartel (vertical).
async function wikipediaPoster(rawTitle: string, director = '', year?: number): Promise<Found | null> {
  const title = baseTitle(rawTitle);
  const last = director.split(/,| y /)[0]?.trim().split(/\s+/).at(-1) || '';
  for (const lang of ['es', 'en']) {
    try {
      const q = `${title} ${year || ''} ${lang === 'es' ? 'película' : 'film'}`.trim();
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=4&gsrsearch=${encodeURIComponent(q)}&prop=pageimages%7Cextracts&piprop=thumbnail&pithumbsize=500&exintro=1&explaintext=1&exlimit=4`;
      const response = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'LaCarteleraValencia/1.0 (hola.lacartelera@outlook.es)' } });
      if (!response.ok) continue;
      const pages = Object.values((await response.json())?.query?.pages || {}) as any[];
      for (const page of pages.sort((a, b) => a.index - b.index)) {
        const thumb = page.thumbnail; if (!thumb?.source) continue;
        const ratio = thumb.height / thumb.width;
        if (!(ratio >= 1.35 && ratio <= 1.8)) continue;   // descarta logos, fotogramas y capturas
        const text = norm(`${page.title} ${page.extract || ''}`);
        if (!text.includes(norm(title))) continue;
        const bare = !year && !last && norm(page.title).startsWith(norm(title)) && /\b(?:pelicula|film|movie)\b/.test(text);
        if ((year && text.includes(String(year))) || (last && text.includes(norm(last))) || bare) return { poster: thumb.source, id: '', src: 'wiki' };
      }
    } catch { /* se prueba el siguiente idioma */ }
  }
  return null;
}

export async function fillMissingPosters(sessions: Session[], previous: any, budgetMs = 200000) {
  const cache: Record<string, Entry> = { ...(previous?.posterCache2 || {}) };
  const byTitle = new Map<string, Session[]>();
  for (const s of sessions) { if (!byTitle.has(s.title)) byTitle.set(s.title, []); byTitle.get(s.title)!.push(s); }
  const titles = [...byTitle.keys()];
  const deadline = Date.now() + budgetMs, sixHours = 6 * 3600 * 1000;
  // Los aciertos se conservan; los fallos se reintentan cada 6 h.
  const todo = titles.filter(t => !cache[t] || (!('poster' in cache[t]) && Date.now() - (cache[t] as { miss: number }).miss > sixHours));
  for (let i = 0; i < todo.length && Date.now() < deadline; i += 3) {
    await Promise.all(todo.slice(i, i + 3).map(async t => {
      const list = byTitle.get(t)!, first = list[0];
      try {
        let found = await lookup(t, first.director, first.year);
        if (!found && !list.some(s => s.poster || s.posters?.length)) found = await wikipediaPoster(t, first.director, first.year);
        cache[t] = found || { miss: Date.now() };
      } catch { cache[t] = { miss: Date.now() }; }
    }));
  }
  const out = sessions.map(s => {
    const entry = cache[s.title];
    if (!entry || !('poster' in entry)) return s;
    if (entry.src === 'wiki') return s.poster || s.posters?.length ? s : { ...s, poster: entry.poster, posters: [entry.poster] };
    const big = largePoster(entry.poster);
    const rest = [s.poster, ...(s.posters || [])].filter((u): u is string => Boolean(u));
    return { ...s, filmId: entry.id, poster: big, posters: [...new Set([big, entry.poster, ...rest])] };
  });
  const found = titles.filter(t => 'poster' in (cache[t] || {}));
  console.log(`Carteles: ${titles.length} películas, ${found.length} con cartel externo (${titles.filter(t => (cache[t] as Found)?.src === 'lb').length} de Letterboxd).`);
  if (stats.blocked) console.log(`Letterboxd: ${stats.blocked} peticiones bloqueadas (403/429/503). Si es constante, Letterboxd está rechazando a GitHub Actions; los carteles saldrán de TMDB.`);
  const keep = Object.fromEntries(Object.entries(cache).filter(([t]) => titles.includes(t)));
  return { sessions: out, cache: keep };
}
