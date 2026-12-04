import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
// Si app.js pide un export que no existe, el navegador no ejecuta nada: la web se queda en "Cargando…".
test('todos los imports nombrados de app.js existen', async () => {
  for (const m of readFileSync(new URL('../app.js', import.meta.url), 'utf8').matchAll(/import \{([^}]+)\} from '([^']+)'/g)) {
    const mod = await import(new URL(`../${m[2]}`, import.meta.url));
    for (const name of m[1].split(',').map(x => x.trim())) assert.ok(name in mod, `${m[2]} no exporta ${name}`);
  }
});
test('groupFilms propaga el tráiler', async () => {
  const { groupFilms } = await import('../lib/presentation.js');
  const s = { title: 'X', venue: 'V', date: '2026-12-05', time: '20:00', trailer: 'abc', url: '' };
  assert.equal(groupFilms([s])[0].trailer, 'abc');
});
