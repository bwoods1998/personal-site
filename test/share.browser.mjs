import {chromium,firefox,webkit} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,firefox,webkit}[process.argv[2]||'chromium'];
const b=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
const origin=process.argv[3]||'http://127.0.0.1:4187';
try{
 const p=await b.newPage({reducedMotion:'reduce',hasTouch:true,isMobile:engine!==firefox});
 p.setDefaultTimeout(6500);
 if(new URL(origin).hostname==='127.0.0.1'){
   // The local static preview does not run the dashboard worker.
   await p.addInitScript(()=>{window.WebSocket=undefined});
   const t=Math.floor(Date.now()/1000);
   await p.route('**/api/kalshi',r=>r.fulfill({json:{version:2,at:t,asof:t,ledger:t,positions:[],today:0,week:0,cash:10,value:10,trades:[],
      history:[[t-90000,0],[t,0]],wire:[[t,'Astra','Checked recent orders.','Result',[],null]]}}));
 }
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const message='Test transcript: hidden on return';
 await p.route('**/api/kalshi/feedback',r=>{
   assert(r.request().postDataJSON().view);
   return r.fulfill({json:{revision:1,messages:[{id:1,thread:1,message,at:Date.now()}]}});
 });
 for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[820,1180],[1024,768],[1366,1024],[1440,900]]){
   await p.setViewportSize({width,height});
   await p.goto(origin+'/');
   const bounds=async()=>{
     await p.evaluate(()=>document.fonts.ready);
     const keys=await p.locator('.system-line button,.shortcut,.command button').evaluateAll(nodes=>nodes.map(el=>{
       const {width,height}=el.getBoundingClientRect();
       return {width,height,clipped:el.scrollWidth>el.clientWidth+1};
     }));
     assert(keys.every(k=>!k.clipped&&k.width>=44&&k.height>=44&&k.width===keys[0].width&&k.height===keys[0].height),JSON.stringify({width,keys}));
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),p.url()+' '+width);
   };
   await bounds();
   assert(!/terminal/i.test(await p.locator('body').innerText()));
   for(const id of ['#security','#menu','#help','#function','.command button']){
     assert(await p.locator(id).evaluate(el=>el.offsetHeight)>=44,id+' '+width);
   }
   assert.equal(await p.locator('#security').evaluate(el=>getComputedStyle(el).appearance),'none');
   assert.equal(await p.inputValue('#security'),'DES');
   for(const id of ['#menu','#help']){
     assert.equal(await p.locator(id).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(35, 186, 73)');
   }
   await p.tap('#menu');await p.waitForSelector('#directory');
   await p.tap('#help');
   assert.equal(await p.textContent('#menu-title'),'Help · DES');
   await p.tap('#help');assert(!await p.isVisible('#commands'));
   await p.tap('#kalshi-key');
   await p.waitForSelector('.entry summary');
   await p.waitForFunction(()=>document.querySelector('#value').textContent.includes('$'));
   await bounds();
   assert(await p.locator('#open-chat').evaluate(el=>el.offsetHeight)>=44);
   assert.equal(await p.innerText('#menu'),'MENU');
   await p.tap('#menu');await p.waitForSelector('#directory');
   await p.tap('#menu');assert(!await p.isVisible('#commands'));
   for(const [hash,code] of [['earnings','GP'],['positions','POS'],['watch','NH'],['dashboard','BOT'],['watch','NH']]){
     await p.tap('.shortcuts a[href="#'+hash+'"]');
     await p.waitForFunction(c=>document.querySelector('#function-name').textContent===c,code);
     await bounds();
     assert(await p.locator('.shortcuts a').evaluateAll(links=>links.every(l=>l.scrollWidth<=l.clientWidth+1&&l.offsetHeight>=44)));
   }
   await p.waitForSelector('.watching .entry');await bounds();
   const targets=await p.locator('.wire :is(button,select,input,a,summary)').evaluateAll(nodes=>
     nodes.filter(n=>n.offsetHeight&&n.offsetHeight<44).map(n=>[n.id||n.tagName,n.offsetHeight]));
   assert.deepEqual(targets,[],width+'px touch targets');
   assert.equal(await p.inputValue('#security'),'BOT');
   await p.tap('#help');
   assert.equal(await p.textContent('#menu-title'),'Help · NH');
   await p.tap('#close-help');
   assert.equal(await p.evaluate(()=>document.activeElement.id),'help');
   await p.tap('#open-chat');await p.fill('#code','localdemo');await p.tap('#unlock button');
   await p.waitForSelector('.topic',{state:'attached'});
   if(!await p.isVisible('.topic'))await p.tap('#threads');
   await p.tap('.topic');await p.waitForSelector('.family-msg');await p.fill('#idea','private draft');
   await bounds();
   const field=await p.locator('#idea').boundingBox();
   assert(field.y>=0&&field.y+field.height<=height+1,JSON.stringify({width,height,field}));
   await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
   assert.equal(await p.locator('.family-msg').count(),0,'pagehide must clear transcript');
   assert.equal(await p.inputValue('#idea'),'');
   assert(!await p.evaluate(text=>document.body.textContent.includes(text),message));
   await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
   await p.waitForSelector('#code');assert.equal(await p.inputValue('#code'),'');
   await p.tap('#lock');
   await p.waitForFunction(()=>!location.hash);
   await p.tap('.foot a[href="/"]');await p.waitForSelector('#projects');
   console.log(engine.name(),width,'OK');
 }
 assert.deepEqual(errors,[]);
}finally{await b.close()}
