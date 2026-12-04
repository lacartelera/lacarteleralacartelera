// Genera la carpeta "dist" con la web lista para GitHub Pages.
// Lo ejecuta GitHub Actions: recoge las carteleras y crea listings.json.
import { getListings } from '../lib/collect.ts';
import { stamp } from './stamp.mjs';
import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';

// Última versión publicada: permite conservar durante 24 h las sesiones de salas cuya web falle hoy.
async function publicadaAnterior() {
  const repo = process.env.GITHUB_REPOSITORY; // "usuario/repositorio"
  if (!repo) return null;
  const [owner, name] = repo.split('/');
  const base = name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? '' : `${name}/`;
  try {
    const response = await fetch(`https://${owner}.github.io/${base}listings.json`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const data = await response.json();
    return Array.isArray(data?.sessions) ? data : null;
  } catch { return null; }
}

const previous = await publicadaAnterior();
const data = await getListings(previous);

// Si hoy no se obtiene nada pero ya había una versión con datos, se conserva esa (el despliegue falla a propósito).
// Si nunca hubo datos, se publica igualmente para que la web cargue y muestre qué fuentes fallan y por qué.
if (!data.sessions.length && previous?.sessions?.length) {
  throw new Error('No se obtuvo ninguna sesión; se conserva la última versión publicada.');
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('vendor', 'dist/vendor', { recursive: true });
await cp('lib', 'dist/lib', { recursive: true, filter: src => !src.endsWith('.ts') });
for (const file of ['index.html', 'app.js', 'styles.css', 'planner.html', 'planner.js']) await copyFile(file, `dist/${file}`);
await stamp('dist');
await writeFile('dist/listings.json', JSON.stringify(data));
await writeFile('dist/.nojekyll', '');

console.log(`Listo: ${data.sessions.length} sesiones, ${data.sources.filter(s => s.available).length}/${data.sources.length} fuentes disponibles.`);
const failed = data.sources.filter(s => !s.available);
if (failed.length) {
  console.log('Fuentes que han fallado:');
  for (const s of failed) console.log(`- ${s.name}: ${s.error || 'error'}`);
}
