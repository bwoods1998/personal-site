import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const engine={chromium,webkit,firefox}[process.argv[2]||'chromium'];
const b=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try{
const p=await b.newPage({isMobile:engine!==firefox,hasTouch:true,reducedMotion:'reduce'});
const widths=[320,330,350,360,370,374,375,390,393,410,411,412,414,430,480,481,530,568,570,571,600,640,667,710,730,731,740,741,744,750,759,760,768,800,820,844,853,870,871,880,900,901,915,932,960,1024,1080,1180,1280,1366,1440,1920,2560];
for(const fallback of [false,true]){
 if(fallback)await p.route('**/fonts/*',r=>r.abort());
 for(const path of ['/','/kalshi/']){
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+path);
 await p.evaluate(()=>document.fonts.ready);
 const all={};
 for(const width of widths){
  await p.setViewportSize({width,height:width>=568&&width<=932?320:800});
  const problems=await p.evaluate(()=>{
   let issues=[];
   if(document.documentElement.scrollWidth>innerWidth)issues.push('horizontal scroll');
   for(const el of document.querySelectorAll('.system-line button,.shortcut,.command button')){
     if(el.scrollWidth>el.clientWidth+1)issues.push(el.textContent);
   }
   const s=document.querySelector('#security'),css=getComputedStyle(s);
   const label=document.createElement('span');label.style.cssText='position:absolute;white-space:nowrap;font:'+css.font;label.textContent=s.selectedOptions[0].text;document.body.append(label);
   if(label.getBoundingClientRect().width+parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)>s.clientWidth+1)issues.push('security');
   label.remove();
   const rows=document.querySelector('.system-line').offsetHeight;
   if(rows>98)issues.push('stack');
   if(document.querySelector('.quote-line')?.offsetHeight>28)issues.push('quote wrap');
   return issues;
  });
  for(const x of problems)(all[x]??=[]).push(width);
 }
 assert.deepEqual(all,{},path+' blocked fonts='+fallback+' '+JSON.stringify(all));
 console.log(engine.name(),path,widths.length,'widths passed, blocked fonts:',fallback);
 }
}
}finally{await b.close()}
