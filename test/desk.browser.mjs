import {chromium} from '../.data/browser/node_modules/playwright-core/index.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
const origin=process.argv[2]||'http://127.0.0.1:4187';
const p=await b.newPage({permissions:['clipboard-read','clipboard-write']});
p.setDefaultTimeout(5500);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const axe=readFileSync('.data/browser/node_modules/axe-core/axe.min.js','utf8');
async function inspect(){
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const keys=await p.locator('.system-line button,.shortcut,.command button').evaluateAll(els=>els.map(el=>{
   const {width,height}=el.getBoundingClientRect();
   return [width,height];
 }));
 assert(keys.every(([w,h])=>w===keys[0][0]&&h===keys[0][1]),JSON.stringify(keys));
 if(!await p.evaluate(()=>!!window.axe))await p.evaluate(axe);
 const failures=await p.evaluate(async()=> (await axe.run()).violations.map(x=>[x.id,x.nodes[0].target]));
 if(failures.length)errors.push(...failures.map(x=>x.join(" ")));
}
try{
 for(const width of [320,390,768,1280]){
  await p.setViewportSize({width,height:850});
  const requests=[];
  const record=req=>{if(req.url().includes('/api/kalshi'))requests.push(req.url())};
  p.on('request',record);
  await p.goto(origin+'/');await p.evaluate(()=>document.fonts.ready);
  await inspect();
  assert.equal(await p.locator('#open-chat,.function-strip,.quote-line,#spark,#news-list').count(),0);
  assert.equal(await p.locator('.projects strong').first().evaluate(el=>getComputedStyle(el,'::before').content),'none');
  assert(await p.isDisabled('#cmd button'));
  await p.focus('#function');await p.keyboard.press('Enter');
  assert(!await p.isVisible('#commands'));
  await p.fill('#function','BOT');assert(await p.isEnabled('#cmd button'));
  await p.fill('#function','');assert(await p.isDisabled('#cmd button'));
  assert(!await p.isVisible('#commands'));
  await p.click('#menu');
  assert.equal(await p.locator('#directory a').count(),1+await p.locator('.projects a').count());
  assert(!/Chat|Watch the bots|Open bets/.test(await p.innerText('#directory')));
  assert.equal(await p.locator('.system-line #help').count(),1);
  await p.click('#help');
  assert.equal(await p.innerText('#menu-title').then(t=>t.toUpperCase()),'HELP · DES');
  assert.equal(await p.isVisible('#directory'),false);
  assert.match(await p.textContent('#instructions'),/project/);
  await p.keyboard.press('Escape');
  await p.keyboard.press('4');
  assert.equal(p.url(),origin+'/');
  p.off('request',record);assert.deepEqual(requests,[]);
  if(width>700){await p.keyboard.press('/');await p.fill('#function','BOT');await p.keyboard.press('Enter')}
  else await p.click('.projects a[href="/kalshi/"]');
  await p.waitForSelector('#value');
  assert.equal(await p.locator('details:has-text("How to read this"),#week').count(),0);
  assert.equal(await p.innerText('#open-chat'),'CHAT');
  await p.waitForSelector('.entry summary');
  assert.equal(await p.locator('#cheers,[href="#cheers"]').count(),0);
  assert.equal(await p.locator('#crew small').count(),3);
  await p.keyboard.press('/');assert(await p.evaluate(()=>document.activeElement.id==='function'));
  await p.keyboard.press('F1');
  assert.equal(await p.textContent('#menu-title'),'Help · BOT');
  assert.equal(await p.isVisible('#directory'),false);
  assert.equal(await p.getAttribute('#function','aria-expanded'),'false');
  assert.match(await p.textContent('#instructions'),/GP/);
  await p.click('#menu');assert.equal(await p.textContent('#menu-title'),'Functions');
  assert(await p.isDisabled('#cmd button'));
  await p.focus('#function');await p.keyboard.press('ArrowDown');
  assert(await p.isEnabled('#cmd button'));
  await p.fill('#function','chat');
  assert.equal(await p.locator('#directory [role=option]:visible').count(),1);
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.getAttribute('#function','aria-activedescendant'),'option-MSG');
  await p.keyboard.press('Escape');
  await p.fill('#function','???');await p.click('#cmd button');await p.waitForSelector('#cmd-error');assert.match(await p.innerText('#cmd-error'),/Unknown function/);assert.equal(await p.locator('#directory a:visible').count(),0);
  await inspect();await p.keyboard.press('Escape');
  if(width>700){await p.keyboard.press('/');await p.keyboard.type('watch');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter')}
  else await p.click('#watch-mode');
  await p.waitForSelector('.watching .entry');await inspect();
  await p.fill('#function','HELP');await p.click('#cmd button');
  assert.equal(await p.textContent('#menu-title'),'Help · NH');
  assert.match(await p.textContent('#instructions'),/Pause/);
  await p.click('#close-help');
  await inspect();
  await p.waitForSelector('.entry summary');
  assert.equal(await p.locator('#cheers,[href="#cheers"]').count(),0);
  await inspect();
  await p.click('#pause');assert.equal(await p.textContent('#pause'),'Resume feed');await p.click('#pause');
  await p.click('#replay');await p.waitForFunction(()=>document.querySelector('#sync').textContent.startsWith('Replay'));
  assert.equal(await p.locator('.entry').count(),1);
  await p.click('#replay');await p.click('#mode button:last-child');await p.waitForSelector('.trade');
  await p.click('#crew .Claude');await p.waitForSelector('.entry.Claude');
  await p.click('#share');assert((await p.evaluate(()=>navigator.clipboard.readText())).endsWith('#watch'));
  await p.click('#watch-mode');await p.waitForSelector('#value');await inspect();
  await p.keyboard.press('/');await p.fill('#function','KALSHI GP GO');await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('#function-name').textContent==='GP');
  await p.keyboard.press('/');await p.keyboard.press('ArrowUp');
  assert.equal(await p.inputValue('#function'),'GP');await p.keyboard.press('Escape');
  for(const range of [1,7,30,0]){
    await p.click('[data-range="'+range+'"]');
    await p.focus('#chart');await p.keyboard.press('Home');
    assert.equal(await p.getAttribute('#chart','aria-valuenow'),'0');
    await p.keyboard.press('End');
    assert.equal(await p.getAttribute('#chart','aria-valuenow'),await p.getAttribute('#chart','aria-valuemax'));
  }
  await p.keyboard.press('/');await p.fill('#function','6');await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('#function-name').textContent==='POS');
  for(const direction of ['descending','ascending']){
    await p.click('[data-sort=q]');
    assert.equal(await p.getAttribute('th[aria-sort]','aria-sort'),direction);
    const sizes=await p.locator('#positions td:nth-child(2)').evaluateAll(cells=>cells.map(el=>Number(el.textContent.replaceAll(',',''))));
    assert.deepEqual(sizes,[...sizes].sort((a,b)=>direction==='ascending'?a-b:b-a));
  }
  await inspect();
  await p.click('#open-chat');await p.waitForSelector('#code');
  assert.equal(await p.getAttribute('#family','aria-label'),'Chat');
  assert.equal(await p.innerText('label[for=code]'),'Code');
  await p.keyboard.type('1234/');assert.equal(await p.inputValue('#code'),'1234/');await p.click('#lock');
  await p.keyboard.press('3');await p.waitForSelector('.watching .entry');
  await p.keyboard.press('2');await p.keyboard.press('Enter');
  assert.equal(await p.innerText('#feed details[open] .rank'),'2)');
  await p.click('#menu');await p.keyboard.press('2');await p.waitForSelector('#value');
  console.log(width,'checked');
 }
 assert.deepEqual([...new Set(errors)],[]);
}finally{await b.close()}
