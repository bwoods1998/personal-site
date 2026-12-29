import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from '../server.mjs';

test('home links to AI Geniuses and the page uses static 1200x630 preview art', async () => {
  const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(home, /href="\/geniuses\/" data-command="GEN"/);
  assert.match(home, /<strong>AI Geniuses<\/strong>/);

  const html = await readFile(new URL('../geniuses/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0], /woods/i);
  assert.doesNotMatch(html, /terminal/i);
  assert.match(html, /Does experience make an AI wiser\?/);
  assert.match(html, /Poincaré’s learning method is still being tested\./);
  assert.ok(html.includes('property="og:image" content="https://blakewoods.us/geniuses/preview.png?v=1"'));

  const image = await readFile(new URL('../geniuses/preview.png', import.meta.url));
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
});

test('local server serves /geniuses/ assets and refuses private paths', async () => {
  const server = createServer(() => { throw new Error('No exchange calls expected'); }, { origin: 'http://localhost' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(origin + '/geniuses', { redirect: 'manual' })).status, 308);
    for (const path of ['/geniuses/', '/geniuses/geniuses.css', '/geniuses/geniuses.js', '/geniuses/killer.json', '/geniuses/preview.png']) {
      assert.equal((await fetch(origin + path)).status, 200, path);
    }
    assert.equal((await fetch(origin + '/geniuses/status.json')).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
