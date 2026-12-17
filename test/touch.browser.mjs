import { chromium, firefox, webkit } from '../.data/browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';

const engine = { chromium, firefox, webkit }[process.argv[2] || 'webkit'];
const origin = process.argv[3] || 'http://127.0.0.1:4187';
const browser = await engine.launch(engine === chromium ? { executablePath: '/usr/bin/chromium' }
  : engine === webkit && process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {});
try {
  for (const [width,height,scale] of [[320,568,3],[390,844,3],[820,1180,2],[1440,900,1]]) {
    const touch = scale > 1;
    const p = await browser.newPage({viewport:{width,height},hasTouch:touch,
      isMobile:touch && engine !== firefox,deviceScaleFactor:scale,reducedMotion:'reduce'});
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', r => { if (r.status() >= 400) errors.push([r.url(),r.status()]); });
    p.setDefaultTimeout(12000);
    p.setDefaultNavigationTimeout(45000);
    const check = async selectors => {
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth-innerWidth),0);
      for (const sel of selectors) {
        const rect = await p.locator(sel).first().boundingBox();
        assert(rect && rect.x>=0 && rect.x+rect.width<=width+0.5,sel);
        if (touch) assert(Math.min(rect.width,rect.height)>=44,sel+' '+JSON.stringify(rect));
      }
    };
    await p.goto(origin+'/');
    await check(['#menu','#help','#security']);
    await p.goto(origin+'/kalshi/');
    await p.waitForFunction(() => document.querySelector('#net-quote').textContent.includes('$'));
    await check(['#watch-key','#open-chat','#range button','#news-search','#order']);
    await p.locator('#chart').focus();
    await p.keyboard.press('End');
    await p.waitForSelector('#tip');
    assert(await p.evaluate(() => {
      const c=document.querySelector('#chart'), t=document.querySelector('#tip').getBoundingClientRect();
      return t.left>=0 && t.right<=innerWidth && c.width===c.clientWidth*devicePixelRatio;
    }));
    await p.locator('#watch-key').click();
    await p.waitForSelector('body.watching');
    await check(['#news-search','#order']);
    await p.locator('#open-chat').click();
    await p.waitForSelector('#code');
    await check(['#code','#lock','#unlock button']);
    assert.equal(await p.locator('#code').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16),true);
    await p.locator('#lock').click();
    await p.waitForSelector('#family',{state:'hidden'});
    assert.deepEqual(errors,[]);
    await p.close();
    console.log(engine.name(),width,'OK');
  }
} finally { await browser.close(); }
