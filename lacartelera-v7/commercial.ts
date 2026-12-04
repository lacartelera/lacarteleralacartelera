import { load } from 'cheerio';
import { displayName } from './presentation.js';
import type { Session } from './listings.ts';
import { readPage } from './cultural.ts';
import { addDays, normalize } from './filters.js';

export const commercialSources = [
  {name:'ABC Park',url:'https://www.reservaentradas.com/cine/valencia/abcpark',kind:'reserva'},
  {name:'ABC Gran Turia',url:'https://www.reservaentradas.com/cine/valencia/abcgranturia',kind:'reserva'},
  {name:'ABC El Saler',url:'https://www.reservaentradas.com/cine/valencia/abcelsaler',kind:'reserva'},
  {name:'Cinestudio d’Or',url:'https://www.reservaentradas.com/cine/valencia/cinestudiodor',kind:'reserva'},
  {name:'MN4',url:'https://www.reservaentradas.com/cine/alfafar/cinesmn4',kind:'reserva'},
  {name:'Yelmo Mercado de Campanar',url:'https://yelmocines.es/cartelera/valencia/mercado-de-campanar',kind:'yelmo'},
  {name:'Cinesa Bonaire',url:'https://www.cinesa.es/cines/bonaire/',kind:'structured'},
  {name:'Cinesa Camí Real',url:'https://www.cinesa.es/cines/cami-real/',kind:'structured'},
];
export function parseReserva(html:string, venue:string, base:string):Session[] {
  const $=load(html), sessions:Session[]=[];
  const scripts=$('script').map((_,el)=>$(el).text()).get().join('\n');
  const match=scripts.match(/window\.reAnalyticsSesiones\s*=\s*(\{[^;]+\});/);
  if(!match)return [];
  const entries=JSON.parse(match[1]);
  $('a.sesion[href]').each((_,el)=>{
    const node=$(el), href=node.attr('href') || '';
    const id=href.includes('/entrada/')?href.match(/\/(\d+)\/(?:\?|$)/)?.[1]:undefined;
    const entry=id?entries[id]:undefined;
    if(!entry || !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}/.test(entry.session_datetime || ''))return;
    const movie=node.closest('.movie');
    const img=movie.find('.caratula-cine img').first();
    const poster=img.attr('data-original') || img.attr('src') || $('img.media-object').first().attr('src');
    const title=displayName(entry.item_name || movie.find('.title-movie-list a').first().text());
    if(!title)return;
    sessions.push({id:`${entry.location_id || venue}-${id}`,title,venue,date:entry.session_datetime.slice(0,10),time:entry.session_datetime.slice(11,16),url:new URL(href,base).href,poster:poster?new URL(poster,base).href:undefined,vose:/VOSE|SUBTITUL/i.test(entry.item_category4 || ''),cycle:'',festival:false,details:entry.item_category4 || '',rerelease:/reestreno|restaurad|cl[aá]sic/i.test(title)});
  });
  return sessions;
}
export async function collectReserva(html:string,venue:string,base:string,deadline=Date.now()+16000){
  const $=load(html), pages=new Set<string>();
  const cinemaSlug=new URL(base).pathname.split('/').filter(Boolean).at(-1);
  $('a.sesion[href*="/sesiones/"]').each((_,el)=>{
    const url=new URL($(el).attr('href')!,base);
    if(url.origin==='https://www.reservaentradas.com' && url.pathname.startsWith('/sesiones/') && url.pathname.split('/')[3]===cinemaSlug)pages.add(url.href);
  });
  const sessions=parseReserva(html,venue,base);
  // Bounded batches avoid flooding the ticket provider; all movie detail pages are dated.
  const links=[...pages].slice(0,100);
  let failed=0;
  let completed=0;
  for(let i=0;i<links.length && Date.now()<deadline;i+=4){
    const results=await Promise.all(links.slice(i,i+4).map(async url=>{
      try{return parseReserva(await readPage(url),venue,url);}catch{failed++;return [];}
    }));
    sessions.push(...results.flat());completed+=results.length;
  }
  if(!sessions.length)throw new Error('No dated showtimes available');
  return {sessions,partial:failed>0 || pages.size>completed};
}
export function parseYelmo(payload:any):Session[]{
  const data=typeof payload.d==='string'?JSON.parse(payload.d):payload.d;
  if(!Array.isArray(data?.Cinemas))throw new Error('Invalid Yelmo response');
  const sessions:Session[]=[];
  for(const cinema of data.Cinemas){
    if(cinema.Key!=='mercado-de-campanar')continue;
    for(const day of cinema.Dates || [])for(const movie of day.Movies || [])for(const format of movie.Formats || [])for(const time of format.Showtimes || []){
      const stamp=String(day.FilterDate || '').match(/\/Date\((\d+)/)?.[1];
      const date=stamp?new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Number(stamp))):'';
      if(!date || !/^\d{2}:\d{2}$/.test(time.Time) || !movie.Title)continue;
      const url=new URL('https://inetvis.yelmocines.es/compra/visSelectTickets.aspx');
      url.searchParams.set('cinemacode',cinema.VistaId);url.searchParams.set('txtSessionId',time.ShowtimeId);
      sessions.push({id:`yelmo-${cinema.VistaId}-${time.ShowtimeId}`,title:displayName(movie.Title),venue:'Yelmo Mercado de Campanar',date,time:time.Time,url:url.href,poster:movie.Poster,cycle:movie.ProjectionType && !/^movie$/i.test(movie.ProjectionType)?movie.ProjectionType:'',vose:/VOSE|SUBTITUL/i.test(format.Language),festival:false,details:[movie.Director,format.Language,movie.RunTime?movie.RunTime+' min':''].filter(Boolean).join(' · ')});
    }
  }
  return sessions;
}
export async function collectYelmo(){
  const response=await fetch('https://yelmocines.es/now-playing.aspx/GetNowPlaying',{method:'POST',headers:{'Content-Type':'application/json; charset=utf-8','Accept':'application/json, text/javascript, */*; q=0.01','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Accept-Language':'es-ES,es;q=0.9','Origin':'https://yelmocines.es','Referer':'https://yelmocines.es/cartelera/valencia/mercado-de-campanar','X-Requested-With':'XMLHttpRequest'},body:'{"cityKey": "valencia"}',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  return parseYelmo(await response.json());
}

export const cinestudioUrl='https://www.cinestudiodor.es/';
export const ocineUrl='https://tickets.ocinepremiumaqua.es/';

export function parseCinestudio(html:string, today:string):Session[] {
  const $=load(html), sessions:Session[]=[];
  const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const hours=(text:string)=>[...text.matchAll(/\b((?:[01]?\d|2[0-3]):[0-5]\d)\s*h\b/gi)].map(match=>match[1].padStart(5,'0'));
  $('.post h3 a').each((_,element)=>{
    const heading=$(element), title=displayName(heading.text()), url=heading.attr('href') || '';
    const publication=url.match(/^https:\/\/www\.cinestudiodor\.es\/(20\d{2})\/(\d{2})\//);
    if(!title || !publication)return;
    const schedule=heading.parent().siblings('span').first().clone();
    const poster=schedule.find('img').first().attr('src');
    schedule.find('p,a,script,style').remove();
    schedule.find('br').replaceWith(' ');
    const text=schedule.text().trim().replace(/\s+/g,' ');
    const range=text.match(/^(\d{1,2})(?:\s+(?:de\s+)?(\p{L}+))?\s*[—–-]\s*(\d{1,2})\s+(?:de\s+)?(\p{L}+)/iu);
    if(!range)return;
    const lastMonth=months.indexOf(range[4].toLowerCase())+1;
    const firstMonth=range[2]?months.indexOf(range[2].toLowerCase())+1:lastMonth;
    if(!firstMonth || !lastMonth)return;
    const monthGap=firstMonth-Number(publication[2]);
    const firstYear=Number(publication[1])+(monthGap<-6?1:monthGap>6?-1:0);
    const dateFor=(year:number,month:number,day:string)=>`${year}-${String(month).padStart(2,'0')}-${day.padStart(2,'0')}`;
    const first=dateFor(firstYear,firstMonth,range[1]), last=dateFor(firstYear+Number(lastMonth<firstMonth),lastMonth,range[3]);
    if(![first,last].every(date=>Number.isFinite(Date.parse(date)) && addDays(date,0)===date) || last<first || last>addDays(first,13))return;
    const programme=text.slice(range[0].length);
    const regular=hours(programme.replace(/\([^)]*\)/g,''));
    const special=[...programme.matchAll(/\(([^)]*)\)/g)].map(match=>match[1]).filter(part=>hours(part).length);
    const overrides=new Map<string,string[]>();
    for(const part of special){
      const days=normalize(part.split(/\d/)[0].trim()).match(/^(?:[lmxjvsd][\s,/]*)+$/)?.[0].match(/[lmxjvsd]/g);
      if(!days)return;
      for(const day of days)overrides.set(day,hours(part));
    }
    const vose=/\bV\.?O\.?S\b|versi[oó]n original subtitulada/i.test(title+' '+programme);
    for(let date=first>today?first:today;date<=last;date=addDays(date,1)){
      const day='dlmxjvs'[new Date(`${date}T12:00:00Z`).getUTCDay()];
      for(const time of new Set(overrides.get(day) || regular))sessions.push({id:`dor-${title}-${date}-${time}`,title,venue:'Cinestudio d’Or',date,time,url,poster,vose,cycle:'',festival:false,details:vose?'Versión original subtitulada':'Programación de Cinestudio d’Or'});
    }
  });
  return sessions;
}

export function parseOcine(payload:any):Session[] {
  if(!Array.isArray(payload?.pelicules))throw new Error('Invalid OCINE response');
  const sessions:Session[]=[];
  for(const films of [payload.pelicules,payload.estrenes,payload.anticipades]){
    if(!Array.isArray(films))continue;
    for(const film of films){
      const title=typeof film.titol==='string'?displayName(film.titol):'';
      if(!title || !Array.isArray(film.sessions))continue;
      for(const screening of film.sessions){
        const date=screening.data, time=typeof screening.hora==='string'?screening.hora.slice(0,5):'';
        if(!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))continue;
        sessions.push({id:`ocine-${screening.planificacio || film.id}-${date}-${time}`,title,venue:'Ocine Premium Aqua',date,time,url:ocineUrl,vose:Array.isArray(film.propietats) && film.propietats.includes(14),cycle:'',festival:false,details:typeof screening.nomSala==='string'?screening.nomSala:''});
      }
    }
  }
  return sessions;
}

export async function collectOcine() {
  const response=await fetch(new URL('api/v1/sessions',ocineUrl),{method:'POST',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify({idioma:'es',urlWeb:ocineUrl})});
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  return parseOcine(await response.json());
}

const ocineCalendar='https://www.sensacine.com/cines/cine/E0474/';

export function parseOcineCalendar(html: string, today: string, ticketUrl: string) {
  const $=load(html), sessions:Session[]=[];
  const dateLabel=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'}).format(new Date(`${today}T12:00:00Z`));
  $('.movie-card-theater').each((_,element)=>{
    const card=$(element), title=displayName(card.find('.meta-title-link').first().text());
    const poster=card.find('img.thumbnail-img').first().attr('src');
    if(!title)return;
    card.find('.showtimes-version').each((_,item)=>{
      const screening=$(item), [date,format]=screening.find('.text').first().text().split(/\s+-\s+/).map(part=>part.trim().replace(/\s+/g,' '));
      if(date!==dateLabel)return;
      screening.find('.showtimes-hour-item-value').each((_,hour)=>{
        const time=$(hour).text().trim();
        if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))return;
        sessions.push({id:`sensa-aqua-${title}-${today}-${time}`,title,venue:'Ocine Premium Aqua',date:today,time,url:ticketUrl,poster,vose:/subtitulad|\bVOSE\b/i.test(format || ''),cycle:'',festival:false,details:['Horario publicado por SensaCine',format].filter(Boolean).join(' · ')});
      });
    });
  });
  return sessions;
}

export async function collectOcineCalendar(today: string, ticketUrl: string) {
  return parseOcineCalendar(await readPage(ocineCalendar,4500),today,ticketUrl);
}

// Lector alternativo de Cinestudio d'Or: no depende de la estructura HTML. Recorre la página en orden
// y empareja cada título (enlace a una entrada) con cada rango de fechas ("30 noviembre — 6 diciembre").
const cinestudioMonths=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function cinestudioProgramme(title:string,url:string,raw:string,poster:string|undefined,today:string):Session[]{
  const hours=(value:string)=>[...value.matchAll(/\b((?:[01]?\d|2[0-3]):[0-5]\d)\s*h\b/gi)].map(match=>match[1].padStart(5,'0'));
  const publication=url.match(/^https:\/\/www\.cinestudiodor\.es\/(20\d{2})\/(\d{2})\//);
  const range=raw.match(/^\s*(\d{1,2})(?:\s+(?:de\s+)?(\p{L}+))?\s*[—–-]\s*(\d{1,2})\s+(?:de\s+)?(\p{L}+)/iu);
  if(!title || !publication || !range)return [];
  const lastMonth=cinestudioMonths.indexOf(range[4].toLowerCase())+1;
  const firstMonth=range[2]?cinestudioMonths.indexOf(range[2].toLowerCase())+1:lastMonth;
  if(!firstMonth || !lastMonth)return [];
  const monthGap=firstMonth-Number(publication[2]);
  const firstYear=Number(publication[1])+(monthGap<-6?1:monthGap>6?-1:0);
  const dateFor=(year:number,month:number,day:string)=>`${year}-${String(month).padStart(2,'0')}-${day.padStart(2,'0')}`;
  const first=dateFor(firstYear,firstMonth,range[1]), last=dateFor(firstYear+Number(lastMonth<firstMonth),lastMonth,range[3]);
  if(![first,last].every(date=>Number.isFinite(Date.parse(date)) && addDays(date,0)===date) || last<first || last>addDays(first,13))return [];
  // El programa termina en el botón de compra; así no se cuelan horas de otras zonas de la página.
  const programme=raw.slice(range[0].length).split(/compra|comprar|entradas|taquilla/i)[0].slice(0,220);
  const regular=hours(programme.replace(/\([^)]*\)/g,''));
  const special=[...programme.matchAll(/\(([^)]*)\)/g)].map(match=>match[1]).filter(part=>hours(part).length);
  const overrides=new Map<string,string[]>();
  for(const part of special){
    const days=normalize(part.split(/\d/)[0].trim()).match(/^(?:[lmxjvsd][\s,/]*)+$/)?.[0].match(/[lmxjvsd]/g);
    if(!days)return [];
    for(const day of days)overrides.set(day,hours(part));
  }
  const vose=/\bV\.?O\.?S\b|versi[oó]n original subtitulada/i.test(title+' '+programme);
  const sessions:Session[]=[];
  for(let date=first>today?first:today;date<=last;date=addDays(date,1)){
    const day='dlmxjvs'[new Date(`${date}T12:00:00Z`).getUTCDay()];
    for(const time of new Set(overrides.get(day) || regular))sessions.push({id:`dor-${title}-${date}-${time}`,title,venue:'Cinestudio d’Or',date,time,url,poster,vose,cycle:'',festival:false,details:vose?'Versión original subtitulada':'Programación de Cinestudio d’Or'});
  }
  return sessions;
}
export function parseCinestudioFlexible(html:string,today:string,base=cinestudioUrl){
  const $=load(html);$('script,style,noscript').remove();
  let flat='';
  const titles:{title:string;url:string}[]=[], images:{src:string;at:number}[]=[];
  const isPost=/^https:\/\/www\.cinestudiodor\.es\/20\d{2}\/\d{2}\//;
  const walk=(node:any)=>{
    if(node.type==='text'){flat+=` ${node.data}`;return;}
    if(node.type!=='tag')return;
    if(node.name==='img'){const src=node.attribs?.['data-src'] || node.attribs?.src;if(src)images.push({src,at:flat.length});return;}
    if(node.name==='a'){
      let href='';try{href=new URL(node.attribs?.href || '',base).href.replace(/[?#].*$/,'');}catch{}
      if(isPost.test(href)){
        const label=$(node).text().replace(/\s+/g,' ').trim();
        if(label && !/compra|entradas/i.test(label) && !titles.some(item=>item.url===href))titles.push({title:displayName(label),url:href});
        $(node).find('img').each((_,img)=>{const src=img.attribs?.['data-src'] || img.attribs?.src;if(src)images.push({src,at:flat.length});});
        flat+=' ';return;  // el título no forma parte del texto del programa
      }
    }
    (node.children || []).forEach(walk);
  };
  const body=$('body')[0];if(body)walk(body);
  const ranges=[...flat.matchAll(/(\d{1,2})(?:\s+(?:de\s+)?(\p{L}+))?\s*[—–-]\s*(\d{1,2})\s+(?:de\s+)?(\p{L}+)/giu)]
    .filter(match=>cinestudioMonths.includes(match[4].toLowerCase()) && (!match[2] || cinestudioMonths.includes(match[2].toLowerCase())));
  if(!titles.length || titles.length!==ranges.length)return {sessions:[] as Session[],titles:titles.length,ranges:ranges.length};
  const sessions:Session[]=[];
  ranges.forEach((match,index)=>{
    const start=match.index!, previousEnd=index?ranges[index-1].index!+ranges[index-1][0].length:0;
    const image=images.filter(item=>item.at>=previousEnd && item.at<=start).at(-1);
    let poster:string|undefined;try{poster=image && !image.src.startsWith('data:')?new URL(image.src,base).href:undefined;}catch{}
    sessions.push(...cinestudioProgramme(titles[index].title,titles[index].url,flat.slice(start,ranges[index+1]?.index ?? flat.length),poster,today));
  });
  return {sessions,titles:titles.length,ranges:ranges.length};
}
