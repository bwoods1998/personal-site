import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('home shows only experience and projects and keeps the live dashboard link', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...page.replace(/<\/?a\b[^>]*>/g,'').matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map(m => m[1]), ['Experience','Projects']);
  assert.doesNotMatch(page, /github|oceanside|mailto:|@|stock.exchange|woods stock|\$woods|<dialog/i);
  assert.match(page, /href="\/kalshi\/"/);
  assert.match(page,/UC San Diego<small>Education/);
  assert.match(page,/<li>University of Chicago<\/li>/);
  assert.doesNotMatch(page,/Booth/i);
  assert.deepEqual([...page.matchAll(/<li>.*?<small>(.*?)<\/small>/g)].map(m=>m[1]),['Current','Education']);
  assert.doesNotMatch(page,/I work at SpaceX|After hours, I run|id="machine"|vintage stock terminal/i);
  const script = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(script, /api\/kalshi/);
  assert.equal((page.match(/<section /g)||[]).length,2);
  assert.doesNotMatch(page,/open-chat|#family|bot-pulse|quote-line|#watch|#cheers|news-list|spark/);
  assert.doesNotMatch(script, /api\/exchange|chart\.js/);
});

test('shared links use static preview art with no account values', async()=>{
  for(const folder of ['','kalshi/']){
    const html=await readFile(new URL('../'+folder+'index.html',import.meta.url),'utf8');
    assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0],/woods/i);
    assert.doesNotMatch(html,/terminal/i);
    const image=await readFile(new URL('../'+folder+'preview.png',import.meta.url));
    assert.ok(html.includes('property="og:image" content="https://blakewoods.us/'+folder+'preview.png?v='+(folder?11:10)+'"'));
    assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1200,630]);
  }
});
