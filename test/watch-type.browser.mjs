import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const b=await engine.launch({executablePath:engine===chromium?'/usr/bin/chromium':engine===webkit?process.env.WEBKIT:undefined});
try{
 const p=await b.newPage({hasTouch:engine===webkit});
 p.setDefaultTimeout(5000);
 await p.addInitScript(()=>{window.WebSocket=undefined});
 const t=Math.floor(Date.now()/1000);
 const data={version:2,at:t,asof:t,ledger:t,positions:[],today:0,week:0,cash:10,value:10,trades:[],history:[[t-90000,0],[t,0]],
   wire:[[t,'Astra','A long update about recorded prices. '.repeat(12),'Result',['Finding · A full review took place.'],t-90000],[t-90000,'Gemini','Prior question','Request']]};
 await p.route('**/api/kalshi',r=>r.fulfill({json:data}));
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/#watch');
 await p.waitForSelector('#feed summary');await p.evaluate(()=>document.fonts.ready);
 for(const width of [320,390,492,493,600,768,776,777,820,1024,1366,1920]){
   await p.setViewportSize({width,height:800});
   const result=await p.evaluate(()=>{
     const el=s=>document.querySelector(s),rect=s=>el(s).getBoundingClientRect();
     const sizes=['.log-title h1','.news-label span','.headline','#feed .source','#feed summary time'].map(s=>parseFloat(getComputedStyle(el(s)).fontSize));
     const aligned=Math.abs(rect('.news-label span').left-rect('.headline').left)<1&&Math.abs(rect('.news-label span:last-child').right-rect('#feed summary time').right)<1;
     const clear=rect('#feed summary time').right<rect('.thread-mark').left;
     const fits=document.documentElement.scrollWidth<=innerWidth&&rect('.news-label span').height<30;
     return {sizes,aligned,clear,fits};
   });
   assert.deepEqual(result,{sizes:[18,17,16,15,15],aligned:true,clear:true,fits:true},JSON.stringify({width,result}));
   await p.locator('#feed summary').first().click();
   assert(await p.locator('.entry[open] .headline').evaluate(e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1));
   await p.keyboard.press('Escape');
 }
 console.log(engine.name(),'12 widths, headline hierarchy, alignment and expansion passed');
}finally{await b.close()}
