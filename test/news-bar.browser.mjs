import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const b=await engine.launch({executablePath:engine===chromium?'/usr/bin/chromium':engine===webkit?process.env.WEBKIT:undefined});
try{
 const p=await b.newPage({hasTouch:true,isMobile:engine!==firefox});
 p.setDefaultTimeout(6000);
 await p.addInitScript(()=>{window.WebSocket=undefined});
 const now=Math.floor(Date.now()/1000);
 const snapshot={version:2,at:now-19,asof:now,ledger:now,positions:[],today:0,week:0,cash:10,value:10,trades:[],history:[[now-90000,0],[now,0]],wire:Array.from({length:12},(_,i)=>[now-i*60,'Claude','Story '+i,'Result'])};
 await p.route('**/api/kalshi',r=>r.fulfill({json:snapshot}));
 for(const fallback of [false,true]){
   if(fallback)await p.route('**/fonts/*',r=>r.abort());
   await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/');
   await p.waitForSelector('.entry');await p.evaluate(()=>document.fonts.ready);
   for(const action of ['dashboard','#watch-key','#pause','#pause','#replay','#pause','#replay','[data-mode="trades"]']){
     if(action!=='dashboard')await p.tap(action);
     for(const width of [320,360,375,390,412,430,480,512,568,768,820,1024]){
       await p.setViewportSize({width,height:800});
       const problem=await p.locator('.news-controls').evaluate(bar=>{
         const rect=bar.getBoundingClientRect();
         const items=[...bar.querySelectorAll('button,#sync')].filter(x=>x.offsetHeight);
         const failures=items.filter(el=>{
           const r=el.getBoundingClientRect();
           return r.right>rect.right+1||r.left<rect.left-1||el.scrollWidth>el.clientWidth+1||
             Math.abs(r.top+r.height/2-rect.top-rect.height/2)>1||
             (el.matches('button')&&(r.width<44||r.height<44));
         });
         return failures.map(el=>[el.innerText,el.offsetWidth,el.offsetHeight,rect.height]);
       });
       assert.deepEqual(problem,[],JSON.stringify({action,width,fallback,problem}));
     }
   }
   console.log(engine.name(),'single row, fallback fonts',fallback);
 }
}finally{await b.close()}
