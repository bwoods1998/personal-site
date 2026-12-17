import {chromium,webkit,firefox} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'chromium',engine={chromium,webkit,firefox}[name];
const b=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium'}:engine===webkit&&process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{});
try{
 const p=await b.newPage({viewport:{width:320,height:568},isMobile:engine!==firefox,hasTouch:true});
 p.setDefaultTimeout(process.argv[3]?12000:4000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const at=Date.now()-1e6,content={Gemini:'One sample',Claude:'Check the baseline',Astra:'Private comparison'};
 const messages=Array.from({length:27},(_,i)=>({id:3+i,thread:3,message:'Compare the strategy over period '+i+' with the previous period.',at:at+i*30000,review:{at:at+i*30000+10,content},
 decision:{at:at+i*30000+20,content:{status:i===1?'Testing':'Results checked',action:'This is the finding for period '+i,why:'Prices changed.'}}}));
 messages[1].update1={at:at+400000,content:{status:'Progress',action:'Halfway through the replay.',why:'We need more dates.'}};
 messages[4].decision.content={status:'Progress',action:'See #4 and #98 for details.',why:'An earlier study.'};
 await p.route('**/api/kalshi/feedback',r=>r.fulfill({json:{revision:1,messages}}));
 await p.goto((process.argv[3]||'http://127.0.0.1:4187')+'/kalshi/#thread-3-msg-4-update1');
 await p.fill('#code','mock');await p.click('#unlock button');
 await p.waitForSelector('#turn-4-update1:focus');
 if(process.env.SCREENSHOTS)await p.screenshot({path:".data/family-long-"+p.viewportSize().width+".png"});
 assert.match(await p.innerText('#reply-source'),/Reply to Progress 1/);
 assert.equal(await p.locator('#turn-4-update1 .question-summary').innerText(),messages[1].message);
 for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,800]]){
   await p.setViewportSize({width,height});
   await p.click('#catch-up');
   assert.equal(await p.locator('#guide .study-link').count(),27);
   assert.equal(await p.locator('#guide-body h4').first().innerText().then(t=>t.toLowerCase()),'still open · 1');
   assert(await p.evaluate(()=>['#guide','#guide-body','#reader','#conversation','.chat-sub'].every(q=>{const e=document.querySelector(q);return e.scrollWidth<=e.clientWidth+1})));
   await p.click('[data-catch="4"]');await p.waitForSelector('#turn-4-update1:focus');
 if(process.env.SCREENSHOTS)await p.screenshot({path:".data/family-long-"+p.viewportSize().width+".png"});
   await p.click('#turn-4-update1 .respond');
   await p.getByRole('button',{name:'Explain',exact:true}).click();
   assert.match(await p.inputValue('#idea'),/everyday/);
   await p.fill('#idea','');await p.click('#cancel-target');
 }
 await p.click('#turn-7-decision .finding-ref');
 await p.waitForSelector('#turn-4-update1:focus');
 assert.equal(await p.locator('#turn-7-decision .finding-ref').count(),1);
 await p.click('#turn-4-update1 .question-summary');
 await p.click('#history-4 summary');
 assert.equal(await p.locator('#history-4 .history-link').count(),2);
 await p.click('#history-4 .history-link >> nth=0');
 await p.waitForSelector('#turn-4-decision:focus');
 assert.match(await p.innerText('#reply-source'),/Testing/);
 await p.click('#learn');
 await p.click('[data-view="research"]');
 assert.equal(await p.locator('#guide .study-link').count(),26);
 await p.click('#guide .study-link >> nth=0');
 await p.waitForSelector('#turn-4-update1:focus');
 assert.match(await p.innerText('#reply-source'),/Progress 1/);
 await p.click('#find-thread');await p.fill('#thread-term','Private comparison');
 assert.equal(await p.locator('.search-hit:visible').count(),1);
 await p.click('#end-search');await p.click('#lock');
 assert.equal(await p.locator('#guide-body *').count(),0);
 assert.deepEqual(errors,[]);
 console.log(name,'long thread, notifications, catch-up, explanation and private cleanup passed');
}finally{await b.close()}
