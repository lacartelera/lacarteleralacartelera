// Añade ?v=<build> a app.js, styles.css y a todos los imports relativos de dist/, para que el navegador
// no mezcle archivos de publicaciones distintas (caché de GitHub Pages: 10 min).
import { readFile, writeFile, readdir } from 'node:fs/promises';
export async function stamp(dist, version = Date.now().toString(36)) {
  const rewrite = text => text.replace(/(from\s+'\.{1,2}\/[^']+?\.js)'/g, `$1?v=${version}'`);
  const files = ['app.js', 'planner.js', ...(await readdir(`${dist}/lib`)).filter(f => f.endsWith('.js')).map(f => `lib/${f}`)];
  for (const file of files) await writeFile(`${dist}/${file}`, rewrite(await readFile(`${dist}/${file}`, 'utf8')));
  const html = (await readFile(`${dist}/index.html`, 'utf8')).replace('styles.css"', `styles.css?v=${version}"`).replace('src="app.js"', `src="app.js?v=${version}"`);
  await writeFile(`${dist}/index.html`, html);
  const plan = (await readFile(`${dist}/planner.html`, 'utf8')).replace('src="planner.js"', `src="planner.js?v=${version}"`);
  await writeFile(`${dist}/planner.html`, plan);
}
