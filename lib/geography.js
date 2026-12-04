import { venues } from './venues.js';
import { normalize } from './filters.js';

export function isLocalCity(city) {
  return /^(?:valencia|xirivella|chirivella|alfafar|aldaia|aldaya)$/.test(normalize(city.trim()));
}

// Keep the requested metropolitan cinemas, while excluding other provincial programmes.
export function isValenciaSession(session) {
  const location=[session.venue,session.city].filter(Boolean).join(' ');
  if(/alicante|alacant|arniches|castell[oó]|alco[yi]|benic[aà]ssim/i.test(location)) return false;
  // Una sala de la lista oficial siempre cuenta, aunque la fuente informe de otro municipio
  // (p. ej. Picassent para Cinesa Camí Real); la lista la decide el mantenimiento, no la fuente.
  if(venues.some(venue=>venue.name===session.venue)) return true;
  if(session.city) return isLocalCity(session.city);
  return false;
}
