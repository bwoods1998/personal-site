import {chromium,firefox,webkit} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,firefox,webkit}[process.argv[2]||'chromium'];
const browser=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try {
 const p=await browser.newPage({hasTouch:true,isMobile:engine!==firefox});
 await p.addInitScript(()=>{window.WebSocket=undefined});
 const t=1797522360, day=86400;
 const data={version:2,at:t,asof:t,ledger:t,positions:[],today:-12.34,week:0,cash:500,value:600,trades:[],wire:[],
   history:[[t-40*day,0],[t-30*day,100],[t-7*day,200],[t-day,150],[t,150]]};
 data.marked=data.history;data.bidAt=t;
 await p.route('**/api/kalshi',r=>r.fulfill({json:data}));
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/');
 const amount=p.locator('#movement span').first();
 for(const width of [320,390,768,1280]){
   await p.setViewportSize({width,height:844});
   for(const [range,text,cls] of [[0,'+$150.00','up'],[7,'-$50.00 (-25.00%)','down'],[30,'+$50.00 (+50.00%)','up'],[1,'$0.00 (0.00%)','']]){
     await p.locator('[data-range="'+range+'"]').click();
     assert.equal(await amount.textContent(),text);
     if(range===0)assert.match(await p.locator('#movement span').last().textContent(),/^since /);
     assert.equal(await amount.getAttribute('class'),cls);
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
 }

 data.marked=[[t-40*day,0],[t-7*day,200],[t-day,120],[t-1,112],[t,100]];
 data.bidAt=t;
 await p.reload();
 await p.locator('[data-range="7"]').click();
 assert.equal(await amount.textContent(),'-$100.00 (-50.00%)');
 assert.equal(await p.locator('#net-quote').textContent(),'+$100.00');
 assert.equal(await p.locator('#settled-card,#settled,#settled-change').count(),0);
 assert.match(await p.locator('.basis').textContent(),/best bid/);
 assert.equal(await p.locator('#market-value,#settled-key,.earnings-pair').count(),0);
 await p.locator('#chart').focus();
 await p.keyboard.press('End');
 assert.match(await p.locator('#chart').getAttribute('aria-valuetext'),/ · \$100\.00$/);
 for(const width of [320,390,768,1280]){
   await p.setViewportSize({width,height:844});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.doesNotMatch(await p.locator('#earnings').innerText(),/settled/i);
   for(const id of ['#today','#day-quote'])assert.equal(await p.locator(id).textContent(),'-$12.00');
 }
 delete data.marked;
 await p.reload();
 await p.waitForFunction(()=>document.querySelector('#movement').textContent.includes('unavailable'));
 assert.equal(await p.locator('#net-quote').textContent(),'—');
 assert.equal(await p.locator('#today').textContent(),'—');
 console.log(engine.name(),'four ranges and four widths passed');
}finally{await browser.close()}
