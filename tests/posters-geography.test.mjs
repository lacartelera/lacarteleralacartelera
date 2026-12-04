import {test} from 'node:test';
import assert from 'node:assert/strict';
import {posterSources} from '../lib/posters.js';
import {parseLetterboxdPoster,posterCandidates,searchFilmSlugs} from '../lib/letterboxd.ts';
import {parseFilmoteca} from '../lib/listings.ts';
import {isValenciaSession} from '../lib/geography.js';

const image='https://a.ltrbxd.com/resized/film-poster/test.jpg';
const page=(year=2001,director='José Luis Guerin',name='Work in Progress')=>`<script type="application/ld+json">${JSON.stringify({'@type':'Movie',name,datePublished:String(year),director:{name:director},image})}</script>`;
test('official images are delivered directly from their publisher',()=>{
 const sources=posterSources({title:'A toda máquina (Ismael Rodríguez, 1951)',venue:'Centre Cultural La Nau',poster:'https://www.uv.es/image.jpg'});
 assert.deepEqual(sources,[{url:'https://www.uv.es/image.jpg',label:'Centre Cultural La Nau'}]);
 assert.deepEqual(posterSources({title:'En construcción',venue:'Universitat Politècnica de València'}),[]);
});
test('translated film lookup validates the year and director',()=>{
 assert.equal(posterCandidates('En construcción',2001).slugs[0],'work-in-progress-2001');
 assert.equal(parseLetterboxdPoster(page(),2001,'José Luis Guerin'),image);
 assert.equal(parseLetterboxdPoster(page(),1999,'José Luis Guerin'),null);
 assert.equal(parseLetterboxdPoster(page(),2001,'Otra persona'),null);
 assert.equal(parseLetterboxdPoster(page(),2001,'','Un título distinto'),null);
 assert.deepEqual(searchFilmSlugs('<div data-film-slug="work-in-progress-2001"></div><a href="/film/work-in-progress-2001/">Film</a><a href="https://other.test/film/unrelated/">Other</a>'),['work-in-progress-2001']);
});
test('provincial venues are excluded even from cached results, without matching film titles',()=>{
 assert.equal(isValenciaSession({venue:'Filmoteca d’Alacant (Arniches)'}),false);
 assert.equal(isValenciaSession({venue:'Filmoteca de Castellón'}),false);
 assert.equal(isValenciaSession({venue:'Otro espacio',city:'Alacant'}),false);
 assert.equal(isValenciaSession({venue:'Cines Lys',title:'Un viaje a Alicante'}),true);
 assert.equal(isValenciaSession({venue:'ABC Gran Turia'}),true);
 const event=city=>`<div class="actividad"><span class="lugar">${city}</span><span class="mes">nov</span><span class="dia">5</span><span class="hora">19:00</span><h2>Película</h2></div>`;
 const sessions=parseFilmoteca(event('València')+event('Alacant')+event('Castellón'),'2026-11-04');assert.equal(sessions.length,1);assert.equal(sessions[0].venue,'Filmoteca de València (Rialto)');
});
