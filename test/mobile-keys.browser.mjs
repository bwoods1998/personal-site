import {chromium,firefox,webkit} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,firefox,webkit}[process.argv[2]||'chromium'];
const browser=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try{
 const p=await browser.newPage({hasTouch:true,isMobile:engine!==firefox});
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/');
 await p.evaluate(()=>document.fonts.ready);
 for(const width of [320,360,375,390,410,411,414,430,480,481,600,740,741,768,1280]){
   await p.setViewportSize({width,height:844});
   const ok=await p.evaluate(()=>{
     const [index,menu,help,earn,bets,watch,chat,clock]=Array.from(document.querySelectorAll('.system-line :is(select,button,a,time)'),el=>el.getBoundingClientRect());
     if(document.documentElement.scrollWidth>innerWidth)return false;
     if(clock.width && clock.top>=menu.bottom)return false;
     if(innerWidth>740)return menu.top===watch.top;
     return index.left===earn.left && index.right===bets.right && menu.left===watch.left && help.right===chat.right && menu.top===index.top && watch.top>menu.top;
   });
   assert(ok,engine.name()+' '+width);
 }
 console.log(engine.name(),'15 header widths passed');
}finally{await browser.close()}
