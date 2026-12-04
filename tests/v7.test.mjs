import test from 'node:test'; import assert from 'node:assert/strict';
import { isFilmContent } from '../lib/content.js';
import { unifyTitles } from '../lib/names.js';
import { pickMovie, pickTrailer } from '../lib/tmdb.ts';
test('filtra no-cine y conserva teatro en directo', () => {
  assert.equal(isFilmContent({title:'Concierto de primavera'}), false);
  assert.equal(isFilmContent({title:'Exposición Hitchcock'}), false);
  assert.equal(isFilmContent({title:'Yojimbo'}), true);
  assert.equal(isFilmContent({title:'NT Live: Hamlet'}), true);
  assert.equal(isFilmContent({title:'Teatro de la ciudad'}), false);
});
test('sagas coherentes', () => {
  const t = unifyTitles([{title:'Dune'},{title:'Dune: Part Two'},{title:'Dune Parte 2'},{title:'Alien'}]).map(s => s.title);
  assert.deepEqual(t, ['Dune: Parte Uno','Dune: Parte Dos','Dune: Parte Dos','Alien']);
  assert.deepEqual(unifyTitles([{title:'Dune'}]).map(s=>s.title), ['Dune']);
});
test('tmdb: elección de película y tráiler', () => {
  assert.equal(pickMovie([{id:1,title:'Dune',release_date:'2021-10-01'}],'Dune',undefined).id, 1);
  assert.equal(pickTrailer([{site:'YouTube',key:'en1',iso_639_1:'en',type:'Trailer'},{site:'YouTube',key:'es1',iso_639_1:'es',type:'Trailer',official:true}]), 'es1');
  assert.equal(pickTrailer([{site:'YouTube',key:'en1',iso_639_1:'en',type:'Trailer'}]), undefined);
});
import { cleanTitle } from '../lib/names.js';
test('títulos: V.o.S. y subtítulo repetido', () => {
  assert.deepEqual(cleanTitle('Rebuilding (V.o.S.)'), { title: 'Rebuilding', vose: true });
  assert.equal(cleanTitle('Spider-Man: Brand New: Brand New Day').title, 'Spider-Man: Brand New Day');
  assert.equal(cleanTitle('Spider-Man: Brand New Day').title, 'Spider-Man: Brand New Day');
  assert.equal(cleanTitle('Alien VOSE').title, 'Alien');
  assert.equal(cleanTitle('Los Vengadores').vose, false);
});
import { mergeSamePoster } from '../lib/names.js';
test('misma película con dos títulos se fusiona; películas distintas con el mismo cartel no', () => {
  const P = 'https://x/p.jpg';
  const out = mergeSamePoster([{title:'Cine Club: Viridiana',poster:P},{title:'Viridiana',poster:P},{title:'Viridiana',poster:P}]).map(s=>s.title);
  assert.deepEqual(out, ['Viridiana','Viridiana','Viridiana']);
  const wrong = mergeSamePoster([{title:'I Want Your Sex',poster:P},{title:'Ratones al Ataque',poster:P}]).map(s=>s.title);
  assert.deepEqual(wrong, ['I Want Your Sex','Ratones al Ataque']);
});
test('tmdb: no acepta un estreno cualquiera si el título no coincide', () => {
  assert.equal(pickMovie([{id:9,title:'I Want Your Sex',release_date:'2026-01-01'}],'Ratones al Ataque',undefined), null);
});
