// Solo se publica cine: películas, cortos, documentales y teatro filmado o en directo (p. ej. NT Live).
// Se descartan exposiciones, conciertos, talleres, charlas, ópera, ballet, etc. Se mira título y ciclo, no la sinopsis.
const NOT_FILM = /\b(?:exposici[oó]n(?:es)?|exposici[oó]|concierto|concert|recital|taller|workshop|visita(?:s)? guiada|charla|conferencia|presentaci[oó]n de(?:l)? libro|[oó]pera|ballet|danza|stand[- ]?up|mon[oó]logo|espect[aá]culo)\b/i;
const THEATRE = /\bteatro\b|\btheat(?:re|er)\b|\bnt live\b/i;
const LIVE = /\blive\b|en directo|en vivo|retransmi|filmad[oa]|grabad[oa]|national theatre/i;
export function isFilmContent(session) {
  const text = `${session.title || ''} ${session.cycle || ''}`;
  if (THEATRE.test(text)) return LIVE.test(text);
  return !NOT_FILM.test(text);
}
