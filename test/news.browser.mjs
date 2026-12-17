import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT:engine===chromium?'/usr/bin/chromium':undefined});
try{
 for(const width of [320,768,1366]){
  const p=await browser.newPage({hasTouch:true,viewport:{width,height:760}});
  p.setDefaultTimeout(4000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(r.url().includes('/cheers'))errors.push(r.url())});
  await p.addInitScript(()=>{window.WebSocket=class{constructor(){window.testSocket=this}close(){}}});
  const t=Math.floor(Date.now()/1000);
  const data={version:2,at:t,asof:t,ledger:t,positions:[],today:0,week:0,cash:10,value:10,trades:[],history:[[t-90000,0],[t,0]],
    wire:[[t-90000,'Gemini','First request','Request'],[t,'Astra','Long '+ 'x'.repeat(220),'Result',['12 tests','Finding · The control failed.'],t-90000]]};
  await p.route('**/api/kalshi',r=>r.fulfill({json:data}));
  await p.goto('http://127.0.0.1:4187/kalshi/#watch');
  const first=p.locator('#feed summary').first();
  await first.waitFor();
  assert.match(await first.innerText(),/Astra/);
  assert.match(await first.locator('time').innerText(),/^\d\d:\d\d$/);
  assert(await p.isVisible('.news-day'));
  await p.keyboard.press('1');
  await p.keyboard.press('Enter');
  await p.waitForSelector('details[open] .reply');
  assert.match(await p.innerText('.reply'),/Gemini/);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  data.wire.push([t+1,'Claude','Incoming','Result']);
  await p.evaluate(data=>window.testSocket.onmessage({data:JSON.stringify(data)}),data);
  assert.equal(await p.locator('.entry').count(),2);
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.querySelector('#feed .headline').textContent==='Incoming');
  assert.equal(await p.locator('.Astra.seen').count(),1);
  assert.equal(await p.evaluate(()=>document.activeElement.closest('.entry')?.querySelector('.source').textContent),'Astra','Story focus after a queued refresh');
  await p.keyboard.press('ArrowUp');
  assert.equal(await p.evaluate(()=>document.activeElement.closest('.entry')?.querySelector('.source').textContent),'Claude');
  const date=await p.locator('#news-date option').last().getAttribute('value');
  await p.selectOption('#news-date',date);
  assert.equal(await p.locator('.entry').count(),1);
  assert.match(await first.innerText(),/First request/);
  await p.selectOption('#news-date','');
  if(width>800){
    await p.click('#search-news');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'news-search');
  }
  await p.click('#order');
  assert.match(await first.innerText(),/First request/);
  await first.click();
  const supporting=p.locator('.entry[open] .related>summary');
  assert(await supporting.evaluate(el=>el.offsetHeight>=44));
  await supporting.tap();
  assert.match(await p.innerText('.entry[open] .related .evidence'),/control failed/);
  await first.click();
  await p.fill('#news-search','12 tests');
  assert.equal(await p.locator('.entry').count(),1);
  await p.fill('#news-search','');
  await p.click('#crew .Claude');
  assert.equal(await p.locator('.entry').count(),1);
  assert.match(await first.innerText(),/Incoming/);
  await p.fill('#function','NH ASTRA GO');await p.keyboard.press('Enter');
  assert.equal(await p.locator('.entry.Astra').count(),1);
  assert.equal(await p.locator('.entry').count(),1);
  await p.fill('#function','NH');await p.keyboard.press('Enter');
  assert.equal(await p.locator('.entry').count(),3);
  await first.press('Enter');await p.keyboard.press('ArrowDown');
  assert.equal(await p.innerText('#feed .entry[open] .rank'),'2)');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.entry[open]').count(),0);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log(width,'passed');
 }
}finally{await browser.close()}
