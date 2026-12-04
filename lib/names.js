export function displayName(value = '') {
  const text = value.replace(/\s+/g, ' ').trim().replace(/[.。…]+$/u, '').trim();
  const smallWords = new Set(['a','al','con','de','del','el','en','la','las','los','o','para','por','sin','un','una','unos','unas','y']);
  let index = 0;
  return text.toLocaleLowerCase('es').replace(/\p{L}[\p{L}\p{M}\d]*/gu, word => {
    const first = index++ === 0;
    if (/^(vose|abc)$/.test(word) || /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(word)) return word.toUpperCase();
    return !first && smallWords.has(word) ? word : word.charAt(0).toLocaleUpperCase('es') + word.slice(1);
  });
}

// Título "de película": quita decoraciones de evento (coloquio, pase, online, ciclo…) y paréntesis,
// para que la misma película se junte aunque cada sala la anuncie distinto.
const EVENT = /coloquio|colloqui|cine\s*club|cineclub|cine\s*f[oó]rum|\bpase\b|sesi[oó]n|sessi[oó]|ciclo|cicle|proyecto|otra vez|preestreno|reestreno|online|streaming|especial|aula de|muestra|festival|presenta|en directo|en vivo/i;
export function baseTitle(value = '') {
  let text = value.replace(/\s+/g, ' ').trim();
  const parts = text.split(/\s+[–—-]\s+/);
  if (parts.length > 1) { const kept = parts.filter(part => !EVENT.test(part)); if (kept.length) text = kept.join(' – '); }
  text = text.replace(/^(?:cine\s*con\s*coloquio|coloquio|cine\s*club(?:\s+lys)?|cineclub|pase\s+especial|preestreno|reestreno|sesi[oó]n\s+especial)\s*(?:\([^)]*\))?\s*:\s*/i, '');
  text = text.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  // "Dune: Parte Uno" es la película "Dune"; "Parte Dos" sí es otra.
  text = text.replace(/[\s:–-]*\b(?:parte|part)\s+(?:uno|1|one|i)\s*$/i, '').trim();
  return text || value.trim();
}

// Coherencia de sagas: si en cartelera hay "X: Parte Dos", la primera se muestra como "X: Parte Uno",
// y todas las variantes ("Part Two", "Parte 2", "Parte II") se escriben igual.
const PART = /^(.*?)[\s:–-]*\b(?:parte|part)\s+(uno|dos|tres|cuatro|one|two|three|four|iv|iii|ii|i|[1-4])\s*$/i;
const PART_N = { uno: 1, one: 1, i: 1, 1: 1, dos: 2, two: 2, ii: 2, 2: 2, tres: 3, three: 3, iii: 3, 3: 3, cuatro: 4, four: 4, iv: 4, 4: 4 };
const PART_WORD = ['', 'Uno', 'Dos', 'Tres', 'Cuatro'];
const plain = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\((?:19|20)\d{2}\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
// "Rebuilding (V.o.S.)" -> "Rebuilding" (el idioma ya se indica con la etiqueta VOSE) y
// "Spider-Man: Brand New: Brand New Day" -> "Spider-Man: Brand New Day" (subtítulo repetido).
const VOS_MARK = /\s*[(\[]\s*(?:v\.?\s*o\.?\s*s\.?\s*e?\.?|versi[oó]n original(?:\s+subtitulada)?)\s*[)\]]|\s+[-–]?\s*\bV\.?O\.?S\.?E?\.?\s*$/i;
export function cleanTitle(value = '') {
  const original = value.replace(/\s+/g, ' ').trim(), vose = VOS_MARK.test(original);
  const parts = original.replace(VOS_MARK, '').split(/:\s+/).map(p => p.trim()).filter(Boolean);
  const kept = parts.filter((p, i) => i === 0 || i === parts.length - 1 || !plain(parts[i + 1]).startsWith(plain(p)));
  return { title: kept.join(': ').replace(/[\s:–-]+$/, '') || original, vose };
}
// Una misma película anunciada con nombres distintos. Formato: [título oficial, otros nombres...].
// Para añadir un caso nuevo basta con añadir otra línea.
const ALIASES = [['I Want Your Sex', 'Ratones al ataque']];
const aliasOf = new Map(ALIASES.flatMap(([official, ...others]) => [official, ...others].map(title => [plain(title), official])));
export function unifyTitles(sessions) {
  sessions = sessions.map(s => { const c = cleanTitle(s.title), title = aliasOf.get(plain(c.title)) || c.title; return title === s.title && !c.vose ? s : { ...s, title, vose: Boolean(s.vose || c.vose) }; });
  const sequels = new Set(), parsed = new Map();
  for (const { title } of sessions) {
    if (parsed.has(title)) continue;
    const match = PART.exec(title.trim());
    const base = match?.[1].replace(/[\s:–-]+$/, '').trim();
    if (!match || !base) { parsed.set(title, null); continue; }
    const n = PART_N[match[2].toLowerCase()];
    parsed.set(title, { base, n });
    if (n >= 2) sequels.add(plain(base));
  }
  return sessions.map(session => {
    const part = parsed.get(session.title);
    if (part) return { ...session, title: `${part.base}: Parte ${PART_WORD[part.n]}` };
    const bare = session.title.replace(/\s*\((?:19|20)\d{2}\)/g, '').trim();
    return sequels.has(plain(bare)) ? { ...session, title: `${bare}: Parte Uno` } : session;
  });
}

// Mismo cartel y títulos relacionados => la misma película anunciada de dos maneras ("Cine Club: Viridiana" / "Viridiana").
// Se deja el título oficial (el de TMDB si existe; si no, el más frecuente y, a igualdad, el más corto).
// Dos títulos sin ninguna palabra en común NO se fusionan: lo más probable es un cartel mal asignado, no un duplicado.
const keyWords = value => new Set(plain(value).split(' ').filter(w => w.length > 3));
export function mergeSamePoster(sessions) {
  const byPoster = new Map();
  for (const s of sessions) {
    if (!s.poster) continue;
    const titles = byPoster.get(s.poster) || byPoster.set(s.poster, new Map()).get(s.poster);
    const entry = titles.get(s.title) || { n: 0, official: '' };
    entry.n++; entry.official ||= s.officialTitle || ''; titles.set(s.title, entry);
  }
  const rename = new Map();
  for (const [poster, titles] of byPoster) {
    if (titles.size < 2) continue;
    const official = [...titles.values()].find(e => e.official)?.official;
    const canon = official || [...titles.entries()].sort((a, b) => b[1].n - a[1].n || a[0].length - b[0].length)[0][0];
    const base = keyWords(canon);
    for (const title of titles.keys()) if (title !== canon && [...keyWords(title)].some(w => base.has(w))) rename.set(`${poster}\n${title}`, canon);
  }
  return rename.size ? sessions.map(s => rename.has(`${s.poster}\n${s.title}`) ? { ...s, title: rename.get(`${s.poster}\n${s.title}`) } : s) : sessions;
}
