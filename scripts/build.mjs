// Arma la carpeta dist/ con SOLO lo que se publica:
// las páginas de public/, su CSS/JS y las imágenes que de verdad se usan.
// Nunca entran: "Piscinas 2/" (fichas del cliente), capturas, el logo suelto, scripts/.
// También genera robots.txt y sitemap.xml, y pone en cada página su enlace canónico.
//
//   node scripts/build.mjs                       → sitio final (Google lo indexa)
//   node scripts/build.mjs --vista-previa        → vista previa (Google no la indexa)
//   node scripts/build.mjs --url=https://dominio → URL pública (canónicos, sitemap e imagen al compartir)
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, statSync, lstatSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'public');
const DIST = join(ROOT, 'dist');
const args = process.argv.slice(2);
const PROD = !args.includes('--vista-previa');
const SITE_URL = (args.find(a => a.startsWith('--url='))?.slice(6)
  || process.env.SITE_URL
  || 'https://sermasclubnatacion.com').replace(/\/+$/, '');
const siteUrl = new URL(SITE_URL);
if (!['http:', 'https:'].includes(siteUrl.protocol) || siteUrl.username || siteUrl.password) {
  throw new Error('SITE_URL debe ser una URL pública HTTP(S) sin credenciales.');
}

// se vacía dist/ en vez de borrarla: en Windows falla si algo la tiene abierta
// La ruta es fija y se comprueba que no sea un enlace antes de vaciarla.
if (existsSync(DIST) && (!statSync(DIST).isDirectory() || lstatSync(DIST).isSymbolicLink())) {
  throw new Error('dist/ debe ser una carpeta local del proyecto, no un enlace.');
}
mkdirSync(DIST, { recursive: true });
for (const f of readdirSync(DIST)) rmSync(join(DIST, f), { recursive: true, force: true });

const rootFiles = readdirSync(SOURCE).filter(f => statSync(join(SOURCE, f)).isFile());
const pages = rootFiles.filter(f => f.endsWith('.html'));
const code = rootFiles.filter(f => /\.(css|js)$/.test(f));

// URL pública de cada página: Cloudflare sirve club.html como /club (html_handling)
const pageUrl = f => `${SITE_URL}/${f === 'index.html' ? '' : f.replace(/\.html$/, '')}`;
const indexable = []; // páginas que van al sitemap (todas menos las marcadas noindex, como /admin)

// 1. páginas, estilos y scripts
const refs = new Set();
const inlineHashes = new Set(); // scripts en línea permitidos por la política de seguridad (CSP)
const missing = [];
for (const f of [...pages, ...code]) {
  let text = readFileSync(join(SOURCE, f), 'utf8');
  for (const m of text.matchAll(/assets\/[^"'()\s?#]+/g)) refs.add(m[0]);
  if (f.endsWith('.html')) {
    // WhatsApp/Facebook necesitan la imagen de vista previa con URL absoluta
    text = text.replace(/(property="og:image" content=")(assets\/)/g, `$1${SITE_URL}/$2`);
    if (!/<meta name="robots" content="[^"]*noindex/i.test(text)) {
      // una sola dirección por página para Google, aunque llegue por www, workers.dev o /club.html
      if (!text.includes('</head>')) throw new Error(`${f}: no tiene </head>.`);
      text = text.replace('</head>',
        `  <link rel="canonical" href="${pageUrl(f)}">\n  <meta property="og:url" content="${pageUrl(f)}">\n</head>`);
      indexable.push(f);
    }
  }
  if (f.endsWith('.html')) {
    for (const m of text.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      inlineHashes.add(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
    }
    if (/\son[a-z]+\s*=\s*["']/i.test(text.replace(/<script[\s\S]*?<\/script>/g, ''))) {
      throw new Error(`${f}: los atributos on...="" no funcionan con la política de seguridad; usa addEventListener.`);
    }
  }
  writeFileSync(join(DIST, f), text);
}

// 2. solo las imágenes que se usan
let bytes = 0;
for (const ref of [...refs].sort()) {
  const src = join(SOURCE, ref);
  if (!existsSync(src)) { missing.push(ref); continue; }
  const dst = join(DIST, ref);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  bytes += statSync(src).size;
}

// 3. cabeceras de Workers Static Assets
let headers = readFileSync(join(SOURCE, '_headers'), 'utf8');
for (const marca of ['__NOINDEX__', '__CSP_SCRIPTS__']) {
  if (!headers.includes(marca)) throw new Error(`public/_headers perdió el marcador ${marca}.`);
}
headers = PROD
  ? headers.replace(/^[ \t]*__NOINDEX__[ \t]*\r?\n/m, '')
  : headers.replace('__NOINDEX__', 'X-Robots-Tag: noindex');
headers = headers.replaceAll('__CSP_SCRIPTS__', [...inlineHashes].sort().join(' '));
writeFileSync(join(DIST, '_headers'), headers);

// 4. robots.txt y sitemap.xml (Search Console lee el sitemap para descubrir las páginas)
writeFileSync(join(DIST, 'robots.txt'),
  `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
const ultimoCambio = f => { // fecha del último commit que tocó la página; sin Git, se omite
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs', '--', join('public', f)],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
};
const orden = f => (f === 'index.html' ? 0 : 1);
const urls = indexable.sort((a, b) => orden(a) - orden(b) || a.localeCompare(b)).map(f => {
  const fecha = ultimoCambio(f);
  return `  <url>\n    <loc>${pageUrl(f)}</loc>\n${fecha ? `    <lastmod>${fecha}</lastmod>\n` : ''}  </url>`;
});
writeFileSync(join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

console.log(`dist/ listo · ${pages.length} páginas (${indexable.length} en el sitemap) · ${code.length} css/js · ${refs.size - missing.length} imágenes (${(bytes / 1048576).toFixed(1)} MB)`);
console.log(`URL pública: ${SITE_URL}`);
console.log(PROD ? 'Modo producción: Google puede indexar el sitio.' : 'Modo vista previa: Google NO indexa el sitio (npm run build lo publica indexable).');
if (missing.length) {
  console.error('\nFALTAN imágenes referenciadas:\n  ' + missing.join('\n  '));
  process.exit(1);
}
