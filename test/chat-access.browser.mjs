import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const b=await engine.launch({executablePath:engine===chromium?'/usr/bin/chromium':engine===webkit?process.env.WEBKIT:undefined});
try{
 const p=await b.newPage({hasTouch:engine!==chromium,isMobile:engine===webkit});
 p.setDefaultTimeout(4500);
 await p.route('**/api/kalshi/feedback',r=>{
   const {view,code}=r.request().postDataJSON();
   assert(view);
   return code==='retry'?r.fulfill({json:{revision:1,messages:[{id:1,thread:1,message:'What changed?',at:Date.now()}]}}):r.fulfill({status:403});
 });
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/#thread-1');
 await p.waitForSelector('#code');await p.evaluate(()=>document.fonts.ready);
 for(const [width,height,visible] of [[1440,900,900],[768,1024,540],[320,568,568],[390,844,365],[568,320,155],[844,390,185]]){
   await p.setViewportSize({width,height});
   await p.evaluate(h=>{
     Object.defineProperty(visualViewport,'height',{value:h,configurable:true});
     visualViewport.dispatchEvent(new Event('resize'));
   },visible);
   if(process.env.SCREENSHOTS)await p.locator('#family').screenshot({path:'.data/prompt'+width+'.png'});
   await p.fill('#code','invalid');await p.click('#unlock button');
   await p.waitForSelector('#code[aria-invalid=true]');
   const ok=await p.evaluate(h=>{
     const rect=s=>document.querySelector(s).getBoundingClientRect();
     const code=rect('#code'),submit=rect('#unlock button'),dialog=rect('#family');
     return dialog.top>=-1&&dialog.bottom<=h+1&&dialog.width<=innerWidth&&submit.height===code.height&&
       code.bottom<=rect('#unlock').bottom+1&&code.width>90&&submit.right<=dialog.right&&
       document.activeElement.id==='code'&&document.querySelector('#receipt').textContent.includes('Check the code');
   },visible);
   assert(ok,engine.name()+' '+width);
   await p.fill('#code','retry');
   assert.equal(await p.innerText('#receipt'),'');
 }
 await p.press('#code','Enter');
 await p.waitForSelector('#conversation');
 assert.equal(await p.locator('#chat-title').count(),0);
 await p.click('#lock');
 assert.equal(await p.inputValue('#code'),'');
 console.log(engine.name(),'code form alignment, keyboard, retry, submit and exit passed');
}finally{await b.close()}
