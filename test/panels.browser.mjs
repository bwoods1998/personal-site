import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const origin=process.argv[3]||'http://127.0.0.1:4187';
const b=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT:engine===chromium?'/usr/bin/chromium':undefined});
try{
 const p=await b.newPage({hasTouch:engine===webkit});
 p.setDefaultTimeout(4500);
 await p.addInitScript(()=>{window.WebSocket=undefined});
 const t=Math.floor(Date.now()/1000);
 const data={version:2,at:t,asof:t,ledger:t,positions:Array.from({length:12},(_,i)=>['Market '+i,'YES',2,1]),today:0,week:0,cash:10,value:10,trades:[],history:[[t-90000,0],[t,0]],
   wire:Array.from({length:36},(_,i)=>[t-i*60,'Claude','Reported findings on sample market '+i+'.','Result',['98 fills','38 games']])};
 await p.route('**/api/kalshi',r=>r.fulfill({json:data}));
 const rect=sel=>p.locator(sel).boundingBox();
 const same=(a,c)=>assert(Math.abs(a-c)<1,JSON.stringify({a,c,width:p.viewportSize().width}));
 for(const width of [390,768,871,1024,1440,1920]){
   await p.setViewportSize({width,height:940});
   await p.goto(origin+'/');await p.evaluate(()=>document.fonts.ready);
   const path=await rect('.path'),project=await rect('.project');
   if(width>=871)same(path.height,project.height);
   await p.goto(origin+'/kalshi/');await p.waitForSelector('#feed summary');await p.evaluate(()=>document.fonts.ready);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width<871){
     assert.equal(await p.locator('#feed .entry').count(),7);
     assert((await rect('.book')).y>(await rect('.wire')).y);continue;
   }
   same(path.width,(await rect('.score')).width);same(project.x,(await rect('.wire')).x);
   same((await rect('.score>h2')).height,(await rect('.log-title')).height);
   const check=async()=>{
      same((await rect('.left')).height,(await rect('.wire')).height);
      same((await rect('#older')).y,(await rect('#more')).y);
   };
   await check();
   assert.equal(await p.locator('#feed .entry').count(),20);
   assert.match(await p.locator('.headline').first().innerText(),/98 fills/);
   await p.click('#more');await check();await p.click('#more');
   await p.click('#older');assert(await p.locator('#feed').evaluate(e=>e.scrollTop>0));
   await p.click('#older');await p.locator('#feed summary').first().click();
   await check();
   await p.click('#watch-mode');await p.waitForSelector('.watching');
   assert.equal(await p.locator('#feed').evaluate(e=>getComputedStyle(e).overflowY),'visible');
 }
 console.log(engine.name(),'panel checks passed');
}finally{await b.close()}
