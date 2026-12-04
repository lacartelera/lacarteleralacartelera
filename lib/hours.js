// Tabla de horarios de un día: una fila por cine y una columna por hora de inicio (16 h, 18 h…).
// Las sesiones de la misma hora quedan siempre en la misma columna, una debajo de otra.
export const hourOf = screening => /^\d{1,2}:/.test(screening.time || '') ? parseInt(screening.time, 10) : '';
export function hourTable(venues) {
  const hours = [...new Set(venues.flatMap(group => group.screenings.map(hourOf)))].sort((a, b) => (a === '') - (b === '') || a - b);
  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');
  return { hours, rows: venues.map(group => ({ venue: group.venue, cells: hours.map(hour => group.screenings.filter(screening => hourOf(screening) === hour).sort(byTime)) })) };
}
