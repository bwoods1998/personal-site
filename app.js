const $=id=>document.getElementById(id);
const home=document.body.classList.contains('profile');
const isGeniuses=document.body.classList.contains('geniuses');
const profile=['DES','Personal profile','/','blake woods experience education'];
const projects=[
  profile,
  ...Array.from(document.querySelectorAll('.projects [data-command]'),link=>[
    link.dataset.command,link.querySelector('strong').textContent,link.getAttribute('href'),'projects'
  ])
];
const kalshi=[
  profile,['BOT','Kalshi dashboard','/kalshi/','bots account balance'],
  ['NH','Watch the bots','/kalshi/#watch','live stream news feed mon'],
  ['MSG','Chat','/kalshi/#family','family messages ib'],
  ['GP','Bot earnings chart','/kalshi/#earnings','performance pnl p&l graph profits'],
  ['POS','Open bets','/kalshi/#positions','holdings positions'],
];
const geniuses=[
  profile,['GEN','AI Geniuses','/geniuses/','ai geniuses dgx spark mistral'],
  ['GP','Does experience make an AI wiser?','/geniuses/#lead','chart practice poincare laplace lead'],
  ['RUN','Spark run progress','/geniuses/#run','live progress sealed speed eta'],
  ['BOT','Degen Bots','/kalshi/','bots account balance kalshi'],
];
const functions=home?projects:isGeniuses?geniuses:kalshi;
const security=$('security');
const current=home?'DES':isGeniuses?'GEN':'BOT';
const pagesByCode=[profile,['BOT','Degen Bots','/kalshi/',''],['GEN','AI Geniuses','/geniuses/','']];
security.onchange=()=>{
  const code=security.value;
  security.value=current;
  const target=pagesByCode.find(row=>row[0]===code);
  if(code!==current&&target)go(target);
};
window.addEventListener('pageshow',()=>{security.value=current});
const historyKey='function-history';
const knownCodes=new Set([...projects,...kalshi,...geniuses].map(row=>row[0]));
const input=$('function');
const options=[];
let rows;
let directoryMode='';
let selected=-1;
// Store only recognized mnemonics in this tab, never typed queries or chat text.
function recent(){
  try{return (sessionStorage.getItem(historyKey)||'').split(',').filter(code=>knownCodes.has(code))}
  catch{return []}
}
let historyIndex=-1;
function directory(show,error='',query=''){
  const projectSearch=show&&directoryMode==='search'&&scoped();
  const next=projectSearch?kalshi:functions;
  if(next!==rows)renderFunctions(next);
  $('commands').hidden=!show;
  if(!show)directoryMode='';
  const help=directoryMode==='help';
  $('menu').setAttribute('aria-expanded',String(show&&directoryMode==='menu'));
  input.setAttribute('aria-expanded',String(show&&!help));
  $('directory').hidden=help;
  $('help').setAttribute('aria-expanded',String(show&&help));
  $('instructions').hidden=!help;
  if(!help)$('menu-title').textContent=directoryMode==='search'?'Matching functions':'Functions';
  choose(-1);
  if(!show)return;
  $('cmd-error').textContent=error;
  const terms=query.split(/\s+/);
  const exact=rows.some(([code])=>code===query);
  const showAll=projectSearch&&/^KAL(?:BOT(?: INDEX)?|SHI) $/.test(normalized());
  options.forEach((a,i)=>{
    const [code,name, ,aliases]=rows[i];
    const identifier=code==='DES'?'BLKWD US Equity':code==='BOT'?'KALBOT Index':code==='GEN'?'GENIUS Index':'';
    const words=(identifier+' '+code+' '+name+' '+aliases).toUpperCase();
    const matches=exact?code===query:String(i+1)===query||terms.every(term=>words.includes(term));
    a.hidden=(projectSearch&&code==='DES')||(!showAll&&!matches);
  });
  if(!error&&options.every(a=>a.hidden))$('cmd-error').textContent='No matches. Press Esc to clear.';
}
const submit=$('cmd').querySelector('button');
function syncGo(){submit.disabled=selected<0&&!input.value.trim()}
function choose(index){
  selected=index;syncGo();
  options.forEach((a,i)=>a.setAttribute('aria-selected',String(index===i)));
  if(index<0)input.removeAttribute('aria-activedescendant');
  else{
    input.setAttribute('aria-activedescendant',options[index].id);
    options[index].scrollIntoView({block:'nearest'});
  }
}
function go(row){
  try{sessionStorage.setItem(historyKey,[row[0],...recent().filter(code=>code!==row[0])].join(','))}catch{}
  historyIndex=-1;
  input.value='';directory(false);input.blur();
  location.assign(row[2]);
}
function renderFunctions(next){
  rows=next;
  options.length=0;
  $('directory').replaceChildren();
  rows.forEach(([code,name,url],i)=>{
    const a=document.createElement('a');a.href=url;a.id='option-'+code;a.setAttribute('role','option');
    const label=document.createElement('b');label.textContent=(i+1)+') '+code;
    const description=document.createElement('span');description.textContent=name;
    a.append(label,description);options.push(a);
    a.onclick=e=>{if(!e.metaKey&&!e.ctrlKey){e.preventDefault();go(next[i])}};
    if(code===$('function-name').textContent)a.setAttribute('aria-current','page');
    $('directory').append(a);
  });
}
const guidance={
  DES:'Choose a project using the amber selector. Type KALBOT Index GP and press GO for earnings. The symbols are local to this site.',
  BOT:'KALBOT Index is the site code for the combined bots. GP opens earnings, POS shows open bets and NH opens the live work log.',
  GEN:'All three start from the same Mistral model, read only news from before each question, and seal every answer before reality grades it. Run badges: RUNNING means on pace, SLOW means more than 15% behind plan over the last hour, STOPPED means no new forecasts for 30 minutes, no update for 10 minutes, or a reported stop. GP opens the lead chart and RUN opens run progress.',
  RUN:'Clock-time progress: share of questions answered against the straight dashed plan line. Badges: RUNNING means on pace, SLOW means more than 15% behind plan over the last hour, STOPPED means no new forecasts for 30 minutes, no update for 10 minutes, or a reported stop. No scores are shown here.',
  NH:'Enter a number and press GO to read a story. Use ↑ and ↓ to browse, Esc to close. NH ASTRA filters by source. NH restores all agents. MENU selects functions. Pause freezes the feed.',
  GP:'Choose a range, then touch the chart or use Left and Right to inspect a day. Home and End jump to the first and last points.',
  POS:'Select a column heading to sort. Select it again to reverse the order. Cost includes fees.',
  MSG:'Enter the shared code to open chat. Everyone with the code can read and reply.'
};
function menu(help=false){
  directoryMode=help?'help':'menu';
  historyIndex=-1;
  if(!help)input.value='';
  directory(true);
  $('commands').scrollTop=0;
  if(help){
    const code=$('function-name').textContent;
    $('menu-title').textContent='Help · '+code;
    $('instructions').textContent=guidance[code]||guidance.DES;
    $('close-help').focus();
  }else{
    if(matchMedia('(pointer:fine)').matches)input.focus();
    else $('menu').focus();
  }
}
$('menu').onclick=()=>directoryMode==='menu'?directory(false):menu();
$('help').onclick=()=>directoryMode==='help'?directory(false):menu(true);
function closePanel(){
  const trigger=directoryMode==='help'?'help':'menu';
  directory(false);$(trigger).focus();
}
$('close-help').onclick=closePanel;
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#cmd,#commands,#menu,#help'))directory(false);
});
// Ticker + sector selects the page. An optional mnemonic selects a view.
const normalized=()=>input.value.trimStart().toUpperCase().replace(/\s+/g,' ');
function query(){
  const raw=normalized().trimEnd().replace(/ GO$/,'').replace(/\bMON$/,'NH');
  if(/^KALBOT (I|IN|IND|INDE)$/.test(raw))return 'BOT';
  if(/^GENIUS(?: INDEX)?$/.test(raw))return 'GEN';
  const match=raw.match(/^(KALBOT(?: INDEX)?|KALSHI|GENIUS(?: INDEX)?|BLKWD(?: US)?(?: EQUITY)?|WOODS US)(?: (.*))?$/);
  if(!match)return raw;
  const profileCode=match[1].startsWith('B')||match[1]==='WOODS US';
  const geniusCode=match[1].startsWith('G');
  const key=match[2]||(profileCode?'DES':geniusCode?'GEN':'BOT');
  if(profileCode)return key==='DES'?key:raw;
  return key==='DES'?raw:key;
}
function scoped(){
  return /^KAL(?:BOT|SHI)\s/i.test(input.value.trimStart());
}
function newsSource(term){
  return !home&&/^NH (ASTRA|GEMINI|CLAUDE)$/.test(term);
}
function newsNumber(term){
  return document.body.classList.contains('watching')&&/^[1-9]\d*$/.test(term);
}
input.oninput=()=>{
  historyIndex=-1;directoryMode='search';
  const term=query();
  directory(!!term&&!newsNumber(term)&&!newsSource(term)&&!['HELP','?','MENU'].includes(term),'',term);
};
input.onkeydown=e=>{
  if(directoryMode==='menu'&&!input.value&&/^[1-9]$/.test(e.key)&&functions[Number(e.key)-1]&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.isComposing){
    e.preventDefault();go(functions[Number(e.key)-1]);return;
  }
  if(e.isComposing||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  if($('commands').hidden && (historyIndex>=0 || (!input.value&&e.key==='ArrowUp'))){
    const codes=recent();
    if(codes.length){
      historyIndex=Math.max(-1,Math.min(codes.length-1,historyIndex+(e.key==='ArrowUp'?1:-1)));
      const code=codes[historyIndex];
      input.value=code&&!functions.some(row=>row[0]===code)?'KALBOT Index '+code:code||'';
      syncGo();input.select();
      return;
    }
  }
  if($('commands').hidden||directoryMode==='help'){directoryMode='search';directory(true,'',query())}
  const visible=options.filter(a=>!a.hidden);
  if(!visible.length)return;
  const i=visible.indexOf(options[selected]),n=visible.length;
  choose(options.indexOf(visible[e.key==='ArrowDown'?(i+1)%n:i<0?n-1:(i+n-1)%n]));
};
$('cmd').onsubmit=e=>{
  e.preventDefault();
  const key=query();
  if(newsSource(key)||(!home&&key==='NH'&&location.hash==='#watch')){
    input.value='';directory(false);input.blur();
    location.hash='watch';
    window.dispatchEvent(new CustomEvent('news-source',{detail:key.slice(3)}));
    return;
  }
  if(newsNumber(key)&&directoryMode!=='menu'){
    const story=document.querySelectorAll('#feed .entry')[Number(key)-1];
    if(!story)return directory(true,'Choose a visible headline number.', 'NH');
    input.value='';directory(false);
    story.open=true;
    story.querySelector('summary').focus({preventScroll:true});
    story.scrollIntoView({block:'center'});
    return;
  }
  if(selected>=0)return go(rows[selected]);
  if(!key)return;
  if(key==='MENU')return menu();
  if(key==='HELP'||key==='?'){input.value='';return menu(true)}
  directoryMode='search';
  const row=(scoped()?kalshi:functions).find(([code],i)=>code===key||(!scoped()&&String(i+1)===key));
  if(row)return go(row);
  directory(true,'',key);
  const matches=options.filter(a=>!a.hidden);
  if(matches.length===1)return go(rows[options.indexOf(matches[0])]);
  if(!matches.length){directory(true,'Unknown function. Press Esc to clear.',key);input.select()}
};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){
    const restore=directoryMode==='help'||directoryMode==='menu';
    historyIndex=-1;input.value='';
    if(restore)closePanel();else{directory(false);input.blur()}
    return;
  }
  if(e.target===$('menu')&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();menu();input.focus();
    choose(e.key==='ArrowDown'?0:options.length-1);
    return;
  }
  if(e.key==='F1'){e.preventDefault();menu(true);return}
  if(e.target.closest('input,textarea,select,[contenteditable]')||e.repeat)return;
  if(e.key==='/'){e.preventDefault();historyIndex=-1;input.focus();input.select()}
  if(e.key==='?'){e.preventDefault();menu(true)}
  if(newsNumber(e.key)&&$('commands').hidden){
    e.preventDefault();input.focus();input.value=e.key;input.oninput();return;
  }
  if(/^[1-9]$/.test(e.key)&&functions[Number(e.key)-1]){e.preventDefault();go(functions[Number(e.key)-1])}
  if(/^[a-z]$/i.test(e.key)&&e.target.matches('body,html,#menu,#help')){
    e.preventDefault();input.focus();input.value=e.key;input.oninput();
  }
});
document.addEventListener('focusin',e=>{
  if(!$('commands').hidden&&!e.target.closest('#cmd,#commands,#menu,#help'))directory(false);
});
function route(){
  directory(false);
  const watch=!isGeniuses&&location.hash==='#watch',family=!isGeniuses&&/^#(family|thread-|new-chat)/.test(location.hash);
  const linked=functions.find(row=>row[2]===location.pathname+location.hash);
  const [code,title]=linked||functions[home?0:isGeniuses?1:family?3:watch?2:1];
  options.forEach((option,i)=>{
    if(functions[i][0]===code)option.setAttribute('aria-current','page');
    else option.removeAttribute('aria-current');
  });
  $('function-name').textContent=code;$('path-label').textContent=title;
}
window.addEventListener('hashchange',route);
const tz='America/Los_Angeles';
const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:tz});
const date=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:tz});
function tick(){
  $('clock').textContent=clock.format(new Date())+' PT';
  $('site-date').textContent=date.format(new Date()).toUpperCase();
}
tick();setInterval(tick,1000);
if(home){
  $('share').onclick=async()=>{
    const url=location.origin+'/';
    try{
      if(navigator.share)await navigator.share({title:document.title,url});
      else{await navigator.clipboard.writeText(url);$('share').textContent='Copied';setTimeout(()=>$('share').textContent='Share',2400)}
    }catch(e){if(e.name!=='AbortError')window.prompt('Copy this link',url)}
  };
}
route();
