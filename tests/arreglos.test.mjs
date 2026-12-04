import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCinestudio,parseOcine} from '../lib/commercial.ts';
import {parseStructured,culturalSources} from '../lib/cultural.ts';
import {isValenciaSession} from '../lib/geography.js';

test('Cinesa: municipio "Aldaya" y nombre canónico de la sala',()=>{
  const html=`<script type="application/ld+json">${JSON.stringify({'@type':'MovieTheaterEvent',name:'Película',startDate:'2026-12-04T18:00',location:{name:'Cinesa LUXE Bonaire',address:{addressLocality:'Aldaya'}}})}</script>`;
  const sessions=parseStructured(html,'https://www.cinesa.es/cines/bonaire/','Cinesa Bonaire',true);
  assert.equal(sessions.length,1);assert.equal(sessions[0].venue,'Cinesa Bonaire');assert.ok(isValenciaSession(sessions[0]));
});
test('una sala de la lista cuenta aunque la fuente indique otro municipio, pero no Alicante',()=>{
  assert.ok(isValenciaSession({venue:'Cinesa Camí Real',city:'Picassent'}));
  assert.equal(isValenciaSession({venue:'Otro espacio',city:'Alacant'}),false);
});
test('MuVIM y Plaza de Toros usan el nombre oficial de la sala',()=>{
  const html=`<script type="application/ld+json">${JSON.stringify({'@type':'ScreeningEvent',name:'Cine',startDate:'2026-12-10T20:00:00',url:'https://x.es/a'})}</script>`;
  for(const [fuente,sala] of [['MuVIM · ciclos de cine','MuVIM'],['Cine d’Estiu · Plaza de Toros','Plaza de Toros de València']]){
    const source=culturalSources.find(item=>item.name===fuente);
    const [session]=parseStructured(html,'https://x.es/',source.venue,true);
    assert.equal(session.venue,sala);assert.ok(isValenciaSession(session));
  }
});
test('Ocine: solo sesiones con fecha y hora',()=>{
  const film={titol:'Cine de prueba',propietats:[14],sessions:[{planificacio:71,data:'2026-12-04',hora:'18:10:00'},{hora:'22:00'}]};
  const sessions=parseOcine({pelicules:[film]});
  assert.deepEqual(sessions.map(({date,time,vose,venue})=>[date,time,vose,venue]),[['2026-12-04','18:10',true,'Ocine Premium Aqua']]);
  assert.ok(sessions.every(isValenciaSession));
});
test('Cinestudio d’Or: semana publicada y horarios por día',()=>{
  const html='<article class="post"><h3><a href="https://www.cinestudiodor.es/2026/11/programa.html">Programa (V.O.S.)</a></h3><span><b>30 noviembre — 6 diciembre</b><br>18:10h. 22:10h. (L M 18:10h.)<br>Versión original subtitulada</span></article>';
  const sessions=parseCinestudio(html,'2026-11-30');
  assert.deepEqual(sessions.slice(0,4).map(({date,time})=>[date,time]),[['2026-11-30','18:10'],['2026-12-01','18:10'],['2026-12-02','18:10'],['2026-12-02','22:10']]);
  assert.ok(sessions.every(isValenciaSession));
});

test('Cinestudio d’Or: el lector alternativo no depende de la estructura HTML',async()=>{
  const {parseCinestudioFlexible}=await import('../lib/commercial.ts');
  const film=(slug,title,range,times,version)=>`<div class="post"><a href="https://www.cinestudiodor.es/2026/11/${slug}.html"><img src="https://img.test/${slug}.jpg"></a><p>${range}</p><p>${times}</p><p>${version}</p><h3 class="post-title"><a href="https://www.cinestudiodor.es/2026/11/${slug}.html">${title}</a></h3><a href="https://tickets.test/">COMPRA ONLINE</a></div>`;
  const html=`<html><body><nav>Horario de taquilla 17:00h.</nav>${film('rebuilding','REBUILDING (V.O.S.)','30 noviembre — 6 diciembre','16:30h. 20:30h.','Versión original subtitulada / digital')}${film('ser-querido','EL SER QUERIDO','30 noviembre — 6 diciembre','18:10h. 22:10h. ( L M 18:10h. )','versión doblada / digital')}${film('odisea','LA ODISEA','7 — 13 diciembre','16:30h. 21:30h.','versión doblada / digital')}</body></html>`;
  const result=parseCinestudioFlexible(html,'2026-12-04');
  assert.equal(result.titles,3);assert.equal(result.ranges,3);
  const rebuilding=result.sessions.filter(s=>/rebuilding/i.test(s.title));
  assert.deepEqual(rebuilding.map(s=>[s.date,s.time]),[['2026-12-04','16:30'],['2026-12-04','20:30'],['2026-12-05','16:30'],['2026-12-05','20:30'],['2026-12-06','16:30'],['2026-12-06','20:30']]);
  assert.ok(rebuilding.every(s=>s.vose && s.poster==='https://img.test/rebuilding.jpg' && isValenciaSession(s)));
  assert.equal(result.sessions.filter(s=>/ser querido/i.test(s.title)).length,6);
  assert.ok(result.sessions.every(s=>s.time!=='17:00'));
  assert.ok(result.sessions.some(s=>/odisea/i.test(s.title) && s.date==='2026-12-07'));
});

import {baseTitle} from '../lib/names.js';
import {groupFilms} from '../lib/presentation.js';
import {parseLetterboxdFilm,largePoster} from '../lib/letterboxd.ts';
test('Dune y Dune: Parte Uno son la misma película; Parte Dos no',()=>{
 assert.equal(baseTitle('Dune: Parte Uno'),'Dune');
 assert.equal(baseTitle('Dune: Parte Dos'),'Dune: Parte Dos');
 const s=(title,venue)=>({title,venue,date:'2026-12-04',time:'20:00',url:'x',cycle:''});
 assert.equal(groupFilms([s('Dune','A'),s('Dune: Parte Uno','B'),s('Dune: Parte Dos','A')],true).length,2);
});
test('el filmId de Letterboxd une títulos distintos',()=>{
 const s=(title,venue,filmId)=>({title,venue,date:'2026-12-04',time:'20:00',url:'x',cycle:'',filmId});
 assert.equal(groupFilms([s('Ahora los suegros son ellos','A','focker-in-law'),s('Focker In-Law','B','focker-in-law'),s('Otra','C','otra')],true).length,2);
});
test('ficha de Letterboxd: nombre, año y cartel grande',()=>{
 const html='<script type="application/ld+json">{"@type":"Movie","name":"Dune","dateCreated":"2021","director":[{"name":"Denis Villeneuve"}],"image":"https://a.ltrbxd.com/resized/film-poster/1/2/3/4/5/12345-dune-2021-0-230-0-345-crop.jpg?v=a"}</script>';
 const f=parseLetterboxdFilm(html);
 assert.equal(f.name,'Dune');assert.equal(f.year,2021);
 assert.match(largePoster(f.poster),/-0-500-0-750-crop/);
});
