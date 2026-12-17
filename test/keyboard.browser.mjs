// iOS keyboards can resize only visualViewport while layout and dvh stay tall.
import {webkit,chromium} from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
for(const engine of [webkit,chromium]){
  const browser=await engine.launch(engine===webkit?(process.env.WEBKIT?{executablePath:process.env.WEBKIT}:{}):{executablePath:'/usr/bin/chromium'});
  try{
    const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
    p.setDefaultTimeout(6000);
    const message={id:1,thread:1,message:'Test',at:Date.now(),decision:{at:Date.now(),content:{status:'Testing',action:'Checking fees',why:'Open costs'}}};
    await p.route('**/api/kalshi/feedback',r=>r.fulfill({json:{revision:1,messages:[message]}}));
    await p.goto((process.argv[2]||'http://127.0.0.1:4187')+'/kalshi/#thread-1');
    await p.fill('#code','demo');await p.tap('#unlock button');await p.tap('.respond');
    for(const [width,height] of [[390,280],[568,155],[844,185],[768,360],[390,844]]){
      await p.setViewportSize({width,height:width===768?1024:width>500?390:844});
      await p.evaluate(h=>{
        Object.defineProperty(visualViewport,'height',{value:h,configurable:true});
        visualViewport.dispatchEvent(new Event('resize'));
      },height);
      for(const draft of ['', '123456789 '.repeat(92)]){
        await p.fill('#idea',draft);
        const send=await p.locator('#send').boundingBox();
        assert(send.y>=0&&send.y+send.height<=height,JSON.stringify({width,height,send}));
        assert(await p.locator('#conversation').evaluate(el=>el.clientHeight>0));
      }
      await p.tap('#find-thread');await p.fill('#thread-term','fees');
      await p.tap('.respond');
      assert.equal(await p.inputValue('#idea'),'123456789 '.repeat(92));
      assert(await p.isVisible('#send'));
    }
    console.log(engine.name(),'keyboard, rotation, long drafts and search-to-reply passed');
  }finally{await browser.close()}
}
