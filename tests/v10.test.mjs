import test from 'node:test'; import assert from 'node:assert/strict';
import { unifyTitles } from '../lib/names.js';
import { groupFilms } from '../lib/presentation.js';
import { hourTable } from '../lib/hours.js';
import { posterSources } from '../lib/posters.js';
import { enrichTmdb } from '../lib/tmdb.ts';

test('I Want Your Sex y Ratones al ataque son una sola película', () => {
  const base = { venue: 'V', date: '2026-12-05', time: '20:00', url: '' };
  const sessions = unifyTitles([{ ...base, title: 'Ratones al ataque' }, { ...base, venue: 'W', title: 'I Want Your Sex (V.O.S.E.)' }]);
  assert.deepEqual(sessions.map(s => s.title), ['I Want Your Sex', 'I Want Your Sex']);
  assert.equal(groupFilms(sessions).length, 1);
});
test('el año se muestra desde TMDB o desde el título', () => {
  const base = { venue: 'V', date: '2026-12-05', time: '20:00', url: '' };
  assert.equal(groupFilms([{ ...base, title: 'X', year: 2026 }])[0].year, 2026);
  assert.equal(groupFilms([{ ...base, title: 'A toda máquina (Ismael Rodríguez, 1951)' }])[0].year, 1951);
  assert.equal(groupFilms([{ ...base, title: 'Sin año' }])[0].year, undefined);
});
test('tabla de horarios: cada hora en su columna, una sesión debajo de otra', () => {
  const t = hourTable([
    { venue: 'A', screenings: [{ time: '16:00' }, { time: '18:30' }] },
    { venue: 'B', screenings: [{ time: '16:30' }, { time: '16:00' }, { time: '' }] },
  ]);
  assert.deepEqual(t.hours, [16, 18, '']);
  assert.deepEqual(t.rows[1].cells[0].map(s => s.time), ['16:00', '16:30']);
  assert.deepEqual(t.rows[0].cells.map(c => c.length), [1, 1, 0]);
});
test('el cartel de TMDB va primero', () => {
  const urls = posterSources({ venue: 'V', poster: 'https://cine.test/a.jpg', posters: ['https://image.tmdb.org/t/p/w780/p.jpg'] }).map(s => s.url);
  assert.equal(urls[0], 'https://image.tmdb.org/t/p/w780/p.jpg');
});
test('TMDB aporta año y cartel de 780 px', async context => {
  process.env.TMDB_API_KEY = 'clave-de-prueba';
  context.mock.method(globalThis, 'fetch', async url => new Response(JSON.stringify(String(url).includes('/search/movie')
    ? { results: [{ id: 7, title: 'I Want Your Sex', original_title: 'I Want Your Sex', release_date: '2026-02-05', poster_path: '/p.jpg' }] } : { results: [] })));
  const { sessions, status } = await enrichTmdb([{ title: 'I Want Your Sex', venue: 'V', date: '2026-12-05', time: '20:00', url: '' }], null, 5000);
  delete process.env.TMDB_API_KEY;
  assert.deepEqual([status.enabled, status.found, status.total], [true, 1, 1]);
  assert.equal(sessions[0].year, 2026);
  assert.equal(sessions[0].poster, 'https://image.tmdb.org/t/p/w780/p.jpg');
});

test('sin clave, TMDB se declara desactivado en el estado', async () => {
  delete process.env.TMDB_API_KEY;
  const { status } = await enrichTmdb([{ title: 'X', venue: 'V', date: '2026-12-05', time: '20:00', url: '' }], null, 1000);
  assert.equal(status.enabled, false);
});
