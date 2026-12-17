import {chromium,firefox,webkit} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const engine={chromium,firefox,webkit}[process.env.ENGINE||'chromium'];
const browser=await engine.launch(engine===chromium?{executablePath:process.env.CHROMIUM||'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
const page=await browser.newPage({isMobile:engine!==firefox,hasTouch:true,viewport:{width:320,height:568}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(4000);
const examples=[
 {caption:'Settlement after fees',columns:['Market','Outcomes','Won-Lost','Wins $','Losses $','Net $'],rows:[['Example market with an unusually long name',10,'9-1',75,-42,33],['Another category',20,'18-2',42,-53,-11]]},
 {caption:'Limits',columns:['Cap','Total bought','Profit USD','Worst day','Orders'],rows:[['$100',5500,42,-20,178]]},
 {caption:'Results',columns:['Date','Equity','Orders','Main constraint'],rows:[['December 13','$1,234',21,'Not enough contracts at this price']]}
];
const tables=process.env.LOCAL_STUDY?JSON.parse(fs.readFileSync(process.env.LOCAL_STUDY)).outcome.tables:examples;
tables.push({caption:'Worst case layout',columns:['A'.repeat(70),'Header','X','Y','Z','Q','R','S'],rows:[['W'.repeat(100),'B'.repeat(100),-111.42,3,4,5,6,7]]});
const messages=[{id:1,thread:1,at:Date.now(),message:'Compare outcomes',outcome:{at:Date.now()+5,content:{action:'Test comparison',why:'Review the figures',status:'Results checked',tables}}}];
await page.route('**/api/kalshi/feedback',r=>r.fulfill({json:{messages,revision:1}}));
try{
 await page.goto((process.argv[2]||'http://127.0.0.1:4187')+'/kalshi/#thread-1');
 await page.fill('#code','demo');await page.click('#unlock button');await page.waitForSelector('.results-table');
 await page.evaluate(()=>document.fonts.ready);
 await page.evaluate(fs.readFileSync('.data/browser/node_modules/axe-core/axe.min.js','utf8'));
 for(const font of [16,22]){
  await page.evaluate(f=>document.documentElement.style.fontSize=f+'px',font);
  for(const width of [320,375,390,430,740,760,768,870,1024,1440]){
   await page.setViewportSize({width,height:800});
   await page.waitForTimeout(70);
   const failures=await page.evaluate(()=>{
     const errors=[];
     for(const w of document.querySelectorAll('#conversation,.results-table,.results-table tbody :is(th,td)')){
       if(w.scrollWidth>w.clientWidth+1)errors.push([w.tagName,w.clientWidth,w.scrollWidth]);
     }
     for(const w of document.querySelectorAll('.results-table')){
       const box=w.getBoundingClientRect();
       for(const el of w.querySelectorAll('tbody :is(th,td),.field-value')){
         const r=el.getBoundingClientRect();
         if(!r.width||!r.height||r.left<box.left-1||r.right>box.right+1||getComputedStyle(el).position==='sticky')errors.push([el.tagName,'unreachable']);
       }
     }
     return errors;
   });
   assert.deepEqual(failures,[],String(width)+'px, font '+font+'px '+JSON.stringify(failures.slice(0,5)));
   if(width===390&&font===16){
    await page.locator('.results-table').first().evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.waitForTimeout(100);
    assert(await page.evaluate(()=>{
      const rect=q=>document.querySelector(q).getBoundingClientRect();
      return rect('.chat-head').top>=0&&rect('#latest').top>=rect('#conversation').bottom-1;
    }));
    if(process.env.SHOT&&!process.env.LOCAL_STUDY)await page.screenshot({path:'.data/study-layout.png'});
   }
   if(width===390||width===1440){
    const violations=await page.evaluate(async()=>(await axe.run()).violations.map(x=>[x.id,x.nodes[0]?.target]));
    assert.deepEqual(violations,[]);
   }
  }
 }
 await page.setViewportSize({width:375,height:750});
 await page.click('#find-thread');await page.fill('#thread-term',tables[0].columns[2]);
 assert(await page.isVisible('.results-table .field-label.search-hit'));
 await page.fill('#thread-term','B'.repeat(70));assert(await page.isVisible('.field-value.search-hit'));
 await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);
 console.log(tables.length+' tables passed across 10 widths and two text sizes');
}finally{await browser.close()}
