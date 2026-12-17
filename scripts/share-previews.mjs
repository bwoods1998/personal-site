// Capture static link cards from the built HTML. No account data or live scripts.
import {chromium} from '../.data/browser/node_modules/playwright-core/index.mjs';
import {readFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try{
 const page=await browser.newPage({viewport:{width:800,height:420},deviceScaleFactor:1.5});
 await page.route('**/*',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path.startsWith('/fonts/'))return r.fulfill({path:'.'+path});
   return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><body></body></html>'});
 });
 await page.goto('http://localhost/');
 await page.addStyleTag({path:'styles.css'});
 for(const folder of ['','kalshi/']){
   const markup=await readFile(folder+'index.html','utf8');
   await page.evaluate(({markup,folder})=>{
     const src=new DOMParser().parseFromString(markup,'text/html');
     const header=src.querySelector('header');
     header.querySelector('.quote-line')?.remove();
     header.querySelector('input').value=header.querySelector('#function-name').textContent;
     header.querySelector('.command button').disabled=false;
     const main=document.createElement('main');
     const title=document.createElement('h1'),body=document.createElement('p');
     title.textContent=src.querySelector('h1').textContent.toUpperCase().replace('KALSHI ','KALSHI\n');
     body.textContent=folder?'Earnings · Open bets · Live team feed':'Experience · Projects · blakewoods.us';
     main.append(title,body);
     document.body.className='desk';
     document.body.replaceChildren(header,main);
   },{markup,folder});
   await page.addStyleTag({content:'body.desk{padding:26px 48px} body.desk main{display:grid;align-content:center;gap:18px;height:266px;border-bottom:1px solid #666} body.desk main h1{white-space:pre-line;font:600 64px/1 DeskText,sans-serif;color:var(--ink);margin:0} body.desk main p{font:500 24px/1.2 DeskText,sans-serif;color:var(--blue);margin:0}'});
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:folder+'preview.png'});
 }
}finally{await browser.close()}
