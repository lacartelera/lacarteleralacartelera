import test from 'node:test';
import assert from 'node:assert/strict';
import { pickMovie, ownsArtwork } from '../lib/tmdb.ts';
import { posterSources } from '../lib/posters.js';

test('sin año, un título homónimo ambiguo no recibe cartel', () => {
  const r = [{ id: 1, title: 'Generación', release_date: '1990-01-01' }, { id: 2, title: 'Generación', release_date: '2025-01-01' }];
  assert.equal(pickMovie(r, 'Generación', undefined), null);
  assert.equal(pickMovie(r, 'Generación', 2025).id, 2);
});
test('la Filmoteca no pasa por TMDB y su cartel va primero', () => {
  assert.ok(ownsArtwork({ venue: 'Filmoteca de València (Rialto)' }));
  const urls = posterSources({ venue: 'V', poster: 'https://image.tmdb.org/t/p/w780/x.jpg', posters: ['https://ivc.gva.es/a.jpg'] }).map(s => s.url);
  assert.equal(urls[0], 'https://ivc.gva.es/a.jpg');
});
