import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'chromium',engine={chromium,webkit,firefox}[name];
const browser=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try{
 const p=await browser.newPage({hasTouch:true,isMobile:engine!==firefox,viewport:{width:1280,height:850}});
 p.setDefaultTimeout(9000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const t=Date.now()-60000;
 const messages=Array.from({length:4},(_,i)=>({
  id:i+1,thread:i+1,message:'How is test '+(i+1)+' doing?',at:t+i*1000,
  review:{at:t+i*1000+50,content:{Gemini:'Review '+i,Claude:'Check assumptions '+i,Astra:'Audit '+i}},
  decision:{at:t+i*1000+100,content:{status:'Testing',action:'Study '+i,why:'Repeat the test.'}}
 }));
 let revision=1;
 await p.route('**/api/kalshi/feedback',r=>{
   assert(r.request().postDataJSON().view);
   return r.fulfill({json:{revision,messages}});
 });
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/#thread-1');
 await p.fill('#code','fixture');await p.click('#unlock button');
 await p.waitForSelector('#wire-posts .wire-post');
 assert.equal(await p.locator('.wire-post').count(),20);
 await p.click('#desk-keys button >> nth=0');
 assert.match(await p.inputValue('#idea'),/fees/);
 await p.fill('#idea','Saved draft');
 await p.fill('#wire-filter','audit 2');
 assert.equal(await p.locator('.wire-post').count(),1);
 await p.click('.wire-post');
 await p.waitForSelector('#turn-3-Astra:focus');
 assert.match(await p.innerText('#reply-source'),/Astra.*Audit 2/);
 await p.click('#wire-clear');
 await p.click('[data-post="1-decision"]');
 assert.equal(await p.inputValue('#idea'),'Saved draft');
 messages[2].update1={at:Date.now(),content:{status:'Progress',action:'Fresh report',why:'More data'}};
 revision++;
 await p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await p.waitForSelector('[data-post="3-update1"]');
 assert.equal(await p.inputValue('#idea'),'Saved draft');
 for(const [width,height] of [[768,1024],[390,844],[320,568],[1024,768]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(180);
  if(width<760)await p.tap('#wire-toggle');
  await p.waitForSelector('#wire-posts .wire-post');
  assert(await p.evaluate(()=>['#family','#chat-wire','.wire-bar','#wire-posts','#reader','#conversation'].every(q=>{
   const el=document.querySelector(q);return el.clientHeight>0&&el.scrollWidth<=el.clientWidth+1;
  })),String(width));
  if(width<760)await p.tap('#wire-toggle');
 }
 await p.click('#lock');
 assert.equal(await p.locator('.wire-post').count(),0);
 assert.equal(await p.inputValue('#wire-filter'),'');
 assert.deepEqual(errors,[]);
 console.log(name,'live feed, follow-up keys, jumps, refresh, drafts, resize and cleanup passed');
}finally{await browser.close()}
