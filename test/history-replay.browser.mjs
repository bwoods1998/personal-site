// Strictly local, memory-only replay. No production origin, screenshots or private test fixtures.
import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'chromium',engine={chromium,webkit,firefox}[name];
const origin='http://127.0.0.1:4187';
const read=file=>JSON.parse(fs.readFileSync('.data/family/'+file,'utf8'));
const messages=read('active').sort((a,b)=>a-b).map(id=>{
 const m=read(id+'.json'),r=read(id+'/review.json');
 for(const k of ['review','evidence','decision',...Array.from({length:8},(_,i)=>'update'+(i+1)),'outcome']){
  if(r[k+'Published'])m[k]={at:Math.round(r[k+'Published']*1000),content:k==='review'?r.responses:r[k]};
 }
 return m;
});
const b=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try{
 const p=await b.newPage({isMobile:engine!==firefox,hasTouch:true,serviceWorkers:'block'});
 const errors=[];
 p.setDefaultTimeout(5000);
 p.on('pageerror',()=>errors.push('page'));
 await p.addInitScript(()=>{window.WebSocket=undefined});
 await p.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.origin!==origin){errors.push('external');return r.abort()}
   if(url.pathname==='/api/kalshi/feedback'){
     if(!r.request().postDataJSON().view){errors.push('write');return r.abort()}
     return r.fulfill({json:{revision:1,messages}});
   }
   if(r.request().method()!=='GET'){errors.push('method');return r.abort()}
   return r.continue();
 });
 const threads=new Set(messages.map(m=>m.thread||m.id));
 let tables=0,answers=0;
 for(const id of threads){
   await p.goto(origin+'/kalshi/#thread-'+id);
   await p.fill('#code','fixture');await p.click('#unlock button');
   await p.waitForSelector('.family-msg');
   const items=messages.filter(m=>(m.thread||m.id)===id);
   assert.equal(await p.locator('.family-msg').count(),items.length);
   await p.evaluate(()=>document.fonts.ready);
   const expected=items.flatMap(m=>Object.values(m)).filter(o=>o?.content?.tables).reduce((sum,v)=>sum+v.content.tables.length,0);
   assert.equal(await p.locator('#conversation table').count(),expected);
   tables+=expected;
   await p.evaluate(()=>document.querySelectorAll('#conversation details').forEach(e=>e.open=true));
   answers+=await p.locator('#conversation article:not(.family-msg)').count();
   for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,840]]){
     await p.setViewportSize({width,height});await p.waitForTimeout(120);
     const issues=await p.evaluate(()=>[...document.querySelectorAll('#family,#reader,#conversation,.bubble,.results-table,td,th,.history-link')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.tagName));
     assert.equal(issues.length,0,name+' '+width+' '+JSON.stringify(issues.slice(0,6)));
   }
   await p.click('#catch-up');
   assert.equal(await p.locator('[data-catch]').count(),items.length);
   await p.click('#close-guide');
   await p.click('#lock');
   assert.equal(await p.locator('#conversation article,.wire-post,[data-catch]').count(),0);
 }
 assert.deepEqual(errors,[]);
 console.log(name,threads.size,'threads',messages.length,'family messages',answers,'answer entries',tables,'tables passed');
}finally{await b.close()}
