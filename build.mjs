import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile, rm } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const output = new URL('./dist/', root);

// Both directories are generated. Clearing them also retires the old Portfolio Agent output.
for (const directory of ['assets/', 'capital/', 'kalshi/', 'geniuses/', 'portfolio/']) {
  await rm(new URL(directory, output), { recursive: true, force: true });
}
for (const directory of ['assets/', 'kalshi/', 'geniuses/', 'admin/']) {
  await mkdir(new URL(directory, output), { recursive: true });
}
for (const path of ['preview.png','sitemap.xml','kalshi/preview.png','geniuses/preview.png','geniuses/killer.json']) await copyFile(new URL(path,root),new URL(path,output));
await mkdir(new URL('fonts/',output),{recursive:true});
for(const name of ['ibm-plex-mono-latin-500-normal.woff2','ibm-plex-mono-latin-600-normal.woff2','ibm-plex-sans-condensed-latin-500-normal.woff2','ibm-plex-sans-condensed-latin-600-normal.woff2','IBM-Plex-LICENSE.txt']){
  await copyFile(new URL('fonts/'+name,root),new URL('fonts/'+name,output));
}
const assets = new Map();
// Hash shared chart module first so page scripts can rewrite imports to its hashed filename.
const chartContent = await readFile(new URL('desk-chart.js', root));
const chartDigest = createHash('sha256').update(chartContent).digest('hex').slice(0, 12);
const chartAsset = `assets/desk-chart.${chartDigest}.js`;
assets.set('desk-chart.js', chartAsset);
await writeFile(new URL(chartAsset, output), chartContent);
const chartBasename = chartAsset.split('/').at(-1);

for (const filename of [
  'styles.css', 'app.js', 'favicon.svg', 'admin/admin.js',
  'kalshi/desk.css', 'kalshi/desk.js',
  'geniuses/geniuses.css', 'geniuses/no-js.css', 'geniuses/geniuses.js',
]) {
  let content = await readFile(new URL(filename, root));
  if (filename.endsWith('.js')) {
    const text = content.toString('utf8').replaceAll('../desk-chart.js', `./${chartBasename}`);
    content = Buffer.from(text, 'utf8');
  }
  const digest = createHash('sha256').update(content).digest('hex').slice(0, 12);
  const name = filename.split('/').at(-1);
  const dot = name.lastIndexOf('.');
  const asset = `assets/${name.slice(0, dot)}.${digest}${name.slice(dot)}`;
  assets.set(filename, asset);
  await writeFile(new URL(asset, output), content);
}
for (const filename of ['index.html', 'admin/index.html', 'kalshi/index.html', 'geniuses/index.html']) {
  let html = await readFile(new URL(filename, root), 'utf8');
  const directory = filename.includes('/') ? filename.slice(0, filename.lastIndexOf('/') + 1) : '';
  for (const [source, target] of assets) {
    const depth = directory.split('/').filter(Boolean).length;
    const prefix = '../'.repeat(depth);
    const common = directory.split('/').filter(Boolean);
    const parts = source.split('/');
    while (common.length && parts.length && common[0] === parts[0]) { common.shift(); parts.shift(); }
    const relative = '../'.repeat(common.length) + parts.join('/');
    const reference = relative.startsWith('../') ? relative : './' + relative;
    html = html.replaceAll(reference, `${depth ? prefix : './'}${target}`);
  }
  await writeFile(new URL(filename, output), html);
}

// Prevent analytics injection outside the self-only script policy.
const publicHtmlHeaders = ['/', '/index.html', '/kalshi/', '/kalshi/index.html', '/geniuses/', '/geniuses/index.html']
  .map(path => `${path}\n  Cache-Control: public, max-age=0, must-revalidate, no-transform\n`)
  .join('');
await writeFile(new URL('_headers', output), `/*
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self' wss://blakewoods.us wss://www.blakewoods.us; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
/fonts/*
  Cache-Control: public, max-age=604800
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/admin/*
  X-Robots-Tag: noindex, nofollow
${publicHtmlHeaders}`);
console.log('Built personal site, review shell, and Degen Bots → dist/');
