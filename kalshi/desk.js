const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=n=>fmt.format(n);
const percent=new Intl.NumberFormat('en-US',{style:'percent',signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2});
const signed=n=>(n>0?'+':'')+money(n);
const now=()=>Date.now()/1000;
const stamp=t=>new Date(t*1000).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
function age(t){
  const s=Math.max(0,Math.floor(now()-t));
  return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':stamp(t);
}
const write=(id,v)=>{$(id).textContent=v};
function node(tag,text,cls=''){
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
}

let data,range=0,mode='team',agent='',paused=false,expanded=false,older=false,points=[],offline=false;

function color(id,n){$(id).className=n>0?'up':n<0?'down':''}
function state(){
  const t=data&&Math.min(data.asof,data.ledger);
  const live=t&&!offline&&now()-data.asof<300&&now()-data.ledger<600&&now()-data.at<90;
  $('status').className=live?'live':'';
  write('status',!t?'Feed unavailable · retrying':(offline?'Offline':live?'Live':'Delayed')+' · '+age(t));
}
let focusPoint=null;
function chart(pointer){
  if(!points.length||document.body.classList.contains('watching'))return;
  const canvas=$('chart'),w=canvas.clientWidth,h=canvas.clientHeight,ratio=devicePixelRatio||1;
  canvas.width=w*ratio;canvas.height=h*ratio;
  const c=canvas.getContext('2d');c.scale(ratio,ratio);
  const values=points.map(p=>p[1]),min=Math.min(...values),max=Math.max(...values),span=max-min||1;
  const ticks=Array.from({length:max===min?1:5},(_,i)=>max-span*i/4);
  const labels=ticks.map(v=>v.toLocaleString('en-US',{maximumFractionDigits:span<8?2:0}));
  c.font='500 13px DeskText, sans-serif';
  const right=w-Math.ceil(Math.max(...labels.map(text=>c.measureText(text).width)))-12;
  const x=p=>3+(p[0]-points[0][0])/(points.at(-1)[0]-points[0][0]||1)*(right-3);
  const y=p=>max===min?h/2:9+(max-p[1])/span*(h-18);
  const grad=c.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,'#324f67');grad.addColorStop(.5,'#1c3041');
  grad.addColorStop(.85,'#004b92');grad.addColorStop(1,'#102e59');
  const line=new Path2D();
  points.forEach((p,i)=>{
    if(!i)line.moveTo(x(p),y(p));
    else{line.lineTo(x(p),y(points[i-1]));line.lineTo(x(p),y(p))}
  });
  const area=new Path2D(line);
  area.lineTo(x(points.at(-1)),h);area.lineTo(3,h);area.closePath();
  c.fillStyle=grad;c.fill(area);
  c.strokeStyle='#566377';c.setLineDash([2,3]);
  c.textAlign='right';c.textBaseline='middle';c.fillStyle='#e0e4ea';
  ticks.forEach((v,i)=>{
    const level=y([0,v]);
    c.beginPath();c.moveTo(0,level);c.lineTo(right,level);c.stroke();
    c.fillText(labels[i],w-2,level);
  });
  c.setLineDash([]);c.strokeStyle='white';c.lineWidth=1.5;c.lineJoin='round';c.stroke(line);
  const description=p=>stamp(p[0])+' · '+money(p[1]);
  let p=points.at(-1);
  if(focusPoint!==null)pointer=x(points[Math.min(focusPoint,points.length-1)]);
  $('tip').hidden=pointer==null;
  if(pointer!=null){
    p=points.reduce((a,b)=>Math.abs(x(b)-pointer)<Math.abs(x(a)-pointer)?b:a);
    c.strokeStyle='#ef9b21';c.lineWidth=1;c.beginPath();
    c.moveTo(x(p),0);c.lineTo(x(p),h);c.moveTo(0,y(p));c.lineTo(right,y(p));c.stroke();
    write('tip',description(p));
    $('tip').style.left=Math.max(0,Math.min(w-$('tip').offsetWidth,x(p)-90))+'px';
  }
  canvas.setAttribute('aria-valuemax',points.length-1);
  canvas.setAttribute('aria-valuenow',points.indexOf(p));
  canvas.setAttribute('aria-valuetext',description(p));
  c.fillStyle='#ef9b21';c.fillRect(x(p)-3,y(p)-3,6,6);
}
let sortKey='cost',direction=-1;
const sortButtons=document.querySelectorAll('.holdings [data-sort]');
for(const button of sortButtons)button.onclick=()=>{
  const key=button.dataset.sort;
  direction=key===sortKey?-direction:['cost','q'].includes(key)?-1:1;
  sortKey=key;
  for(const control of sortButtons)control.parentElement.removeAttribute('aria-sort');
  button.parentElement.setAttribute('aria-sort',direction===1?'ascending':'descending');
  if(data)book();
};
function book(){
  const rows=new Map();
  for(const [title,side,q,cost] of data.positions){
    const k=JSON.stringify([title,side]),v=rows.get(k)||{title,side,q:0,cost:0};v.q+=q;v.cost+=cost;rows.set(k,v);
  }
  write('ledger','As of '+age(data.ledger));
  const list=[...rows.values()].sort((a,b)=>{
    const v=a[sortKey],w=b[sortKey];
    return direction*(typeof v==='number'?v-w:v.localeCompare(w,'en-US',{numeric:true}));
  });
  write('total','('+list.length+')');
  const box=$('positions');box.replaceChildren();
  if(!list.length){
    const cell=box.insertRow().insertCell();
    cell.colSpan=4;cell.textContent='No open bets.';
  }
  for(const r of list.slice(0,expanded?list.length:5)){
    const row=box.insertRow();
    row.insertCell().textContent=r.title;
    row.insertCell().textContent=r.q.toLocaleString('en-US',{maximumFractionDigits:2});
    const side=row.insertCell();
    side.className=r.side==='YES'?'up':'down';side.textContent=r.side;
    row.insertCell().textContent=money(r.cost);
  }
  $('more').hidden=list.length<=5;write('more',expanded?'Show less':'See all '+list.length+' bets');
}
for(const name of ['Gemini','Claude','Astra']){
  const b=node('button','',name);
  b.append(node('strong',name),node('small',''));b.title='Filter updates from '+name;
  b.onclick=()=>{stopPlayback();agent=agent===name?'':name;mode='team';older=false;paused=false;feed()};$('crew').append(b);
}
const newsSearch=$('news-search'),newsDate=$('news-date');
const readStories=new Set();
$('search-news').onclick=()=>{newsSearch.focus();newsSearch.select()};
newsDate.onchange=changeNews;
function updateNewsDates(rows){
  const dates=[...new Set(rows.map(row=>ptDay.format(row[0]*1000)))];
  const selected=newsDate.value;
  if(selected&&!dates.includes(selected))dates.push(selected);
  if(newsDate.options.length===dates.length+1&&dates.every((d,i)=>newsDate.options[i+1].value===d))return;
  newsDate.replaceChildren(new Option('All Dates',''),...dates.map(d=>new Option(d,d)));
  newsDate.value=selected;
}
let ascending=false;
const newest=(a,b)=>b[0]-a[0];
const ptDay=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric'});
const ptTime=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Los_Angeles',hour:'2-digit',minute:'2-digit'});
const clock=t=>ptTime.format(t*1000);
function readingNews(){return !!$('feed').querySelector('.entry[open]')}
function closeStories(){
  for(const story of $('feed').querySelectorAll('.entry[open]'))story.open=false;
}
function changeNews(){
  closeStories();stopPlayback();older=false;feed();
}
newsSearch.oninput=changeNews;
$('order').onclick=()=>{
  ascending=!ascending;
  write('order',ascending?'Time ↑':'Time ↓');
  changeNews();
};
const twoColumns=matchMedia('(min-width:871px)');
twoColumns.addEventListener('change',()=>feed());
function newsHeadline([,name,line,type,notes=[]]){
  if(!type)return line;
  if(line==='Held off on shared limits across both accounts after an independent test. This includes money reserved by pending orders.')
    return 'Shared limits on hold after review of pending orders';
  const short=line.replace('simulated orders against recorded prices. This is a simulation.','simulated orders at recorded prices.')
    .replace(/^Reported findings on (.+?)\.$/,(_,topic)=>topic[0].toUpperCase()+topic.slice(1)+' · Results')
    .replace(/^Reported a successful check on (.+?)\.$/,(_,topic)=>topic+' · Check passed');
  const figures=notes.filter(note=>/^\d[\d,]* (games|fills|tests|markets|orders)$/.test(note));
  return short!==line&&figures.length?short+' · '+figures.slice(0,2).join(', '):short;
}
function matchesNews(row){
  if(newsDate.value&&newsDate.value!==ptDay.format(row[0]*1000))return false;
  const term=newsSearch.value.trim().toLowerCase();
  return !term||[row[1],row[2],newsHeadline(row),row[3],...(row[4]||[])].join(' ').toLowerCase().includes(term);
}
let watching=false,playback=null,lastDraw='',previous=new Set();
function stopPlayback(){
  if(playback)clearInterval(playback.timer);
  closeStories();playback=null;paused=false;lastDraw='';
}
function updateWatch(){
  const next=location.hash==='#watch';
  if(next===watching)return;
  watching=next;stopPlayback();newsSearch.value='';newsDate.value='';
  document.title=watching?'Inside the bots · Blake Woods':'Kalshi Degenerate Bots · Blake Woods';
  document.body.classList.toggle('watching',watching);
  $('watch-mode').href=watching?'#dashboard':'#watch';
  write('watch-mode',watching?'Dashboard':'Watch');
  const key=$('watch-key');
  key.href=$('watch-mode').getAttribute('href');
  key.title=watching?'Return to dashboard (BOT)':'Watch the bots (NH)';
  key.textContent=watching?'Back':'Watch';
  agent='';mode='team';older=false;previous.clear();
  if(data)render();
  if(!next && ['#positions','#earnings'].includes(location.hash)){
    $(location.hash.slice(1)).scrollIntoView({block:'start'});
  }else window.scrollTo({top:0,behavior:'instant'});
}
window.addEventListener('hashchange',updateWatch);
window.addEventListener('news-source',e=>{
  updateWatch();
  agent=[...$('crew').querySelectorAll('strong')].find(b=>b.textContent.toUpperCase()===e.detail)?.textContent||'';
  mode='team';newsSearch.value='';newsDate.value='';changeNews();
  $('feed').scrollIntoView({block:'nearest'});
});
$('feed').addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const item=e.target.closest('.entry');
  if(!item)return;
  if(e.key==='Escape'&&item.open){
    e.preventDefault();e.stopPropagation();
    item.open=false;item.firstElementChild.focus();
  }else if(['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();
    const items=[...$('feed').querySelectorAll('.entry')];
    const next=items[items.indexOf(item)+(e.key==='ArrowDown'?1:-1)];
    if(!next)return;
    if(item.open){item.open=false;next.open=true}
    next.firstElementChild.focus({preventScroll:true});
    next.scrollIntoView({block:next.open?'start':'nearest',behavior:'instant'});
  }
});
updateWatch();
function syncLabel(){
  if(!data){
    if(offline){
      write('sync','Offline');
      write('hint','Work log unavailable. Retrying automatically…');
    }
    return;
  }
  const stale=offline||now()-data.at>45;
  const sync=$('sync');
  const state=paused?'Paused':readingNews()?'Reading':playback?'Replay':stale?'Delayed':'Synced';
  const detail=state==='Replay'?playback.step+'/'+playback.rows.length:
    state==='Synced'?Math.max(0,Math.floor(now()-data.at))+'s ago':'';
  const prefix=detail?(state==='Replay'?'Replay · ':'Synced '):'';
  if(sync.textContent!==prefix+(detail||state)){
    sync.replaceChildren();
    if(prefix)sync.append(node('span',prefix,'wide-key'));
    sync.append(detail||state);
    sync.title=sync.textContent;
  }
  sync.classList.toggle('live',state==='Synced');
}
setInterval(()=>{if(!document.hidden)syncLabel()},1000);
$('replay').onclick=()=>{
  if(playback){stopPlayback();feed();return}
  if(!data)return;
  closeStories();
  const rows=data.wire.filter(v=>(!agent||v[1]===agent)&&matchesNews(v)).slice(0,12).reverse();
  if(!rows.length)return;
  paused=false;
  playback={rows,step:1,timer:setInterval(()=>{
    if(paused||readingNews()||document.hidden)return;
    if(playback.step===rows.length)stopPlayback();
    else playback.step++;
    feed();
  },6500)};
  window.scrollTo({top:0,behavior:'instant'});feed();
};
// Link a reply only when its timestamp identifies exactly one other public post.
// Keep replay chronological, even when the final result has already arrived.
function newsLinks(rows){
  const parents=new Map(),responses=new Map();
  for(const row of rows){
    const [t,name,,,,reply]=row;
    if(!reply||reply>t)continue;
    const candidates=rows.filter(v=>v[0]===reply&&v[1]!==name&&!['Running','Last activity','Site','Desk note'].includes(v[3]));
    if(candidates.length!==1)continue;
    const parent=candidates[0];
    parents.set(row,parent);
    if(!responses.has(parent))responses.set(parent,[]);
    responses.get(parent).push(row);
  }
  return {parents,responses};
}
function storyEvidence(body,notes){
  const metrics=node('div','','metrics-log');
  for(const note of notes){
    const section=note.match(/^(Question|Finding|What changed|Why it matters|Scope|Limits) · (.+)$/);
    if(section){
      const p=node('p','','evidence');
      p.append(node('strong',section[1]+' '),document.createTextNode(section[2]));
      body.append(p);
    }else if(/^\d+(?:\/\d+)? (?:tests|checks|commands|code or data files|successful exits|games|fills|orders|trades|nights|dates|contracts)$|^Nonzero exits:|^(?:FIFO|THRU|mo60|mo300) /.test(note)){
      metrics.append(node('span',note));
    }else body.append(node('blockquote','“'+note+'”'));
  }
  if(metrics.children.length)body.append(metrics);
}
function linkedStory(row,label){
  const [t,name,line,,notes=[]]=row;
  const link=node('div','','reply '+name);
  link.append(node('strong',label+name+' · '+stamp(t)+' PT'),node('p',line));
  if(notes.length){
    const more=node('details','','related');
    more.append(node('summary','View supporting details'));
    storyEvidence(more,notes);link.append(more);
  }
  return link;
}
function feed(){
  write('pause-action',paused?'Resume':'Pause');syncLabel();
  if(paused||readingNews()||!data)return;
  const frozen=playback?.rows.slice(0,playback.step).reverse();
  const wire=frozen||data.wire;
  $('order').disabled=!!playback;
  write('replay',playback?'Go live':'Replay');
  for(const b of $('crew').children){
    const name=b.querySelector('strong').textContent,last=wire.find(v=>v[1]===name);
    b.setAttribute('aria-pressed',mode==='team'&&agent===name);
    b.lastChild.textContent=last?age(last[0]):'No update';
  }
  for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.mode===mode);
  const team=mode==='team';
  write('hint',team?(playback?'Replaying earlier updates in order. Returns to live automatically.':agent?agent+' only · tap again for everyone.':''):'Fills show cost. Settlements show net gain or loss.');
  const source=team?wire.filter(v=>!agent||v[1]===agent):data.trades.map(([t,kind,title,side,n])=>[t,kind,side+' · '+title+' · '+(kind==='Fill'?money(n):signed(n))]);
  if(!playback)updateNewsDates(team?data.wire:source.sort(newest));
  const list=source.filter(matchesNews).sort(newest);
  $('replay').hidden=!watching||!team||!list.length;
  if(ascending&&!playback)list.reverse();
  const today=ptDay.format(Date.now());
  const signature=JSON.stringify([mode,agent,older,watching,twoColumns.matches,!!playback,today,team?wire:null,list,list.map(([t,,,type])=>[type==='Running'&&now()-t<120,now()-t>86400])]);
  if(signature===lastDraw)return;
  lastDraw=signature;
  const box=$('feed'),seenNow=new Set();
  // A snapshot may have arrived while a story was open. Follow the story,
  // not its old row number, when resuming keyboard navigation.
  const internal=twoColumns.matches&&!watching;
  const panelTop=internal?box.getBoundingClientRect().top:0;
  const focused=box.contains(document.activeElement)?document.activeElement.closest('.entry'):null;
  const anchor=focused||[...box.children].find(el=>el.dataset.key&&el.getBoundingClientRect().bottom>panelTop);
  const anchorTop=anchor?.getBoundingClientRect().top;
  const preserve=internal?box.scrollTop>0:box.getBoundingClientRect().top < -40&&!playback;
  box.replaceChildren();
  if(!list.length)box.append(node('p',newsSearch.value.trim()||newsDate.value?'No matching updates.':'No recent updates.'));
  const limit=watching||twoColumns.matches?20:7;
  let day=today,index=0;
  const {parents,responses}=newsLinks(team?wire:[]);
  for(const row of list.slice(0,older?list.length:limit)){
    const [t,name,line,type,notes=[],reply]=row;
    const date=ptDay.format(t*1000);
    if(day!==date){
      box.append(node('div',date===today?'Today':date,'news-day'));
      day=date;
    }
    const running=type==='Running'&&now()-t<120;
    const item=node('details','','entry '+(team?name:'trade')+(running?' active':''));
    item.setAttribute("name","news-story");
    item.dataset.key=JSON.stringify([name,t,line]);
    seenNow.add(item.dataset.key);
    if(previous.size&&!previous.has(item.dataset.key))item.classList.add('incoming');
    const summary=node('summary'),time=node('time',clock(t));
    time.dateTime=new Date(t*1000).toISOString();
    time.title=stamp(t)+' PT';
    const number=node('span',++index+')','rank');
    number.setAttribute('aria-hidden','true');
    const headline=newsHeadline(row);
    summary.append(number,node('span',headline,'headline'),node('span',name,'source'),time);
    item.classList.toggle('seen',readStories.has(item.dataset.key));
    item.ontoggle=()=>{
      if(!item.isConnected)return;
      if(item.open){
        if(twoColumns.matches&&!watching){
          if(item.getBoundingClientRect().bottom>box.getBoundingClientRect().bottom)
            box.scrollTop+=item.getBoundingClientRect().top-box.getBoundingClientRect().top;
        }else if(item.getBoundingClientRect().top>innerHeight*.55){
          item.scrollIntoView({block:'start',behavior:'instant'});
        }
      }
      // A quick open and Escape can coalesce into one closed toggle.
      item.classList.add('seen');
      readStories.add(item.dataset.key);
      if(readStories.size>500)readStories.delete(readStories.values().next().value);
      feed();
    };
    item.append(summary);
    const body=node('div','','story'),head=node('div','','row');
    const author=node('span',name);
    if(type)author.append(node('small',' · '+(type==='Running'&&!running?'Last activity':type)));
    head.append(author,node("time",time.title));body.append(head);
    if(headline!==line)body.append(node('p',line));
    const parent=parents.get(row);
    if(parent)body.append(linkedStory(parent,'Reply to '));
    else if(reply)body.append(node('small','Reply to an update at '+stamp(reply)+' PT','reply'));
    storyEvidence(body,notes);
    const replies=responses.get(row)||[];
    for(const response of replies.slice().reverse())body.append(linkedStory(response,'Reply from '));
    if(parent||replies.length){
      const mark=node('span','','thread-mark');
      mark.title='Includes a linked update';
      summary.append(mark);
    }
    if(running)body.append(node('small','Audit in progress','running'));
    item.append(body);box.append(item);
  }
  previous=seenNow;
  if(anchor&&(preserve||focused)){
    const match=[...box.children].find(el=>el.dataset.key===anchor.dataset.key);
    if(match&&preserve)(internal?box:window).scrollBy({top:match.getBoundingClientRect().top-anchorTop,behavior:'instant'});
    if(focused){
      const target=match?.firstElementChild||box.querySelector('.entry>summary')||newsSearch;
      target.focus({preventScroll:true});
      if(target.getBoundingClientRect().bottom>innerHeight||target.getBoundingClientRect().top<0)
        target.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  $('older').hidden=list.length<=limit;write('older',older?'Show less':'Earlier updates');
}
function render(){
  if(!data)return;
  state();
  write('value',money(data.value));write('cash',money(data.cash));
  write('exposure',money(data.value-data.cash));
  const series=data.marked;
  if(!series?.length){
    points=[];focusPoint=null;
    for(const id of ['net-quote','day-quote','today','from','to']){write(id,'—');color(id,0)}
    write('movement','Market value unavailable · retrying…');
    $('tip').hidden=true;
    $('chart').width=0;
    $('chart').setAttribute('aria-label','Market value unavailable');
    for(const key of ['valuenow','valuemax','valuetext'])$('chart').removeAttribute('aria-'+key);
    book();feed();return;
  }
  const net=series.at(-1)[1];
  write('net-quote',signed(net));color('net-quote',net);
  // The midnight PT sample is the opening mark, including on DST dates.
  const date=ptDay.format(series.at(-1)[0]*1000);
  const start=series.find(([t])=>ptDay.format(t*1000)===date);
  const today=(Math.round(net*100)-Math.round(start[1]*100))/100;
  for(const id of ['day-quote','today']){write(id,signed(today));color(id,today)}
  const cutoff=range?series.at(-1)[0]-range*86400:0;
  const before=series.filter(p=>p[0]<=cutoff).at(-1);
  points=series.filter(p=>p[0]>cutoff);
  if(before)points.unshift([cutoff,before[1]]);
  if(points.length){
    const opening=Math.round(points[0][1]*100);
    const change=Math.round(points.at(-1)[1]*100)-opening;
    const amount=node('span',signed(change/100)+(opening?' ('+percent.format(change/Math.abs(opening))+')':''));
    amount.className=change>0?'up':change<0?'down':'';
    const movement=$('movement');
    movement.title=opening?'Change relative to the magnitude of starting earnings ('+money(opening/100)+')':'Percentage change is undefined from $0';
    movement.replaceChildren(amount,node('span','since '+stamp(points[0][0])));
    write('from',stamp(points[0][0]));write('to',stamp(points.at(-1)[0]));
    $('chart').setAttribute('aria-label','Cumulative bot earnings from '+money(points[0][1])+' to '+money(points.at(-1)[1]));
    chart();
  }
  book();feed();
}
$('more').onclick=()=>{expanded=!expanded;book()};
$('older').onclick=()=>{
  closeStories();paused=false;older=!older;feed();
  if(twoColumns.matches&&!watching){
    const box=$('feed'),first=box.querySelectorAll('.entry')[older?20:0];
    if(first)box.scrollTop+=first.getBoundingClientRect().top-box.getBoundingClientRect().top;
  }
};
$('pause').onclick=()=>{paused=!paused;feed()};
for(const b of $('mode').children)b.onclick=()=>{stopPlayback();agent='';mode=b.dataset.mode;newsSearch.value='';newsDate.value='';paused=false;older=false;feed()};
for(const b of $('range').children)b.onclick=()=>{focusPoint=null;range=Number(b.dataset.range);for(const n of $('range').children)n.setAttribute('aria-pressed',b===n);render()};
$('chart').onkeydown=e=>{
  if(!points.length)return;
  const i=focusPoint??points.length-1;
  const target={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i-1,ArrowUp:i+1,Home:0,End:points.length-1}[e.key];
  if(target===undefined)return;
  e.preventDefault();focusPoint=Math.max(0,Math.min(target,points.length-1));chart();
};
$('chart').onblur=()=>{focusPoint=null;chart()};
$('chart').onpointerdown=$('chart').onpointermove=e=>{focusPoint=null;chart(e.offsetX)};
$('chart').onpointerleave=()=>chart();
window.addEventListener('resize',()=>chart());
document.fonts.ready.then(()=>chart());

let socket=null,lastFrame=0,fetching=false,reconnectAt=0;
function acceptSnapshot(next){
  if(next?.version!==2||!next.history?.length)throw Error();
  if(data && next.at<data.at)return;
  next.wire.sort(newest);
  data=next;offline=false;render();
}
async function update(){
  if(document.hidden||fetching)return;
  fetching=true;
  const started=now();
  try{
    const r=await fetch('/api/kalshi',{signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error();
    acceptSnapshot(await r.json());
  }catch{
    // A WebSocket snapshot may have superseded this request while it was in flight.
    if(!lastFrame||lastFrame<started){
      offline=true;state();syncLabel();
      if(!data)write('movement','Updates unavailable. Retrying automatically…');
    }
  }finally{fetching=false}
}
function disconnect(){
  const ws=socket;socket=null;lastFrame=0;
  if(ws)ws.close();
}
function connect(){
  if(document.hidden||socket||now()<reconnectAt||!window.WebSocket)return;
  try{
    const url=new URL('/api/kalshi/live',location.origin);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    const ws=socket=new WebSocket(url);
    ws.onmessage=e=>{
      if(ws!==socket)return;
      try{acceptSnapshot(JSON.parse(e.data));lastFrame=now()}catch{ws.close()}
    };
    ws.onclose=()=>{if(socket===ws){socket=null;reconnectAt=now()+20+Math.random()*10}};
  }catch{reconnectAt=now()+60}
}
function resume(){
  if(document.hidden){disconnect();return}
  update();connect();
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('pagehide',disconnect);
window.addEventListener('pageshow',resume);
window.addEventListener('online',resume);
window.addEventListener('offline',()=>{disconnect();offline=true;state();syncLabel()});
setInterval(()=>{
  if(document.hidden)return;
  state();
  if(lastFrame && now()-lastFrame>45)disconnect();
  if(!lastFrame || !socket)update();
  connect();
},15000);
resume();

$('share').onclick=async()=>{
  const url=document.querySelector('link[rel=canonical]').href+(watching?'#watch':'');
  try{
    if(navigator.share)await navigator.share({title:document.title,url});
    else{await navigator.clipboard.writeText(url);write('share','Copied');setTimeout(()=>write('share','Share'),2500)}
  }catch(e){if(e.name!=='AbortError')window.prompt('Copy the dashboard link',url)}
};

// Keep private messages, drafts and credentials in this page only.
const chat=$('family'),box=$('conversation'),idea=$('idea');
const drafts=new Map(),groups=new Map(),seen=new Map(),attempts=new Map();
let draftParent=null;
let familyCode='',session=0,revision=-1,selected=0,target=null,reading=false,sending=false;
const chatLink=()=>location.hash.match(/^#thread-(\d{1,9})(?:-msg-(\d{1,9})-(review|decision|update[1-8]|outcome))?$/);
const linked=()=>Number(chatLink()?.[1]||0);
let guide=null;
const stages=['decision',...Array.from({length:8},(_,i)=>'update'+(i+1)),'outcome'];
function appendTable(parent,t){
  const wrap=node('div','','results-table');
  // Explicit table roles preserve header relationships when narrow rows use CSS Grid.
  const table=node('table');
  table.setAttribute('role','table');
  table.createCaption().textContent=t.caption;
  const head=table.createTHead(),row=head.insertRow(),body=table.createTBody();
  head.setAttribute('role','rowgroup');body.setAttribute('role','rowgroup');
  row.setAttribute('role','row');
  for(const k of t.columns){
    const th=node('th',k);th.scope='col';th.setAttribute('role','columnheader');row.append(th);
  }
  table.dataset.fields=String(t.columns.length-1);
  for(const values of t.rows){
    const tr=body.insertRow();tr.setAttribute('role','row');
    values.forEach((value,i)=>{
      const cell=node(i?'td':'th');
      cell.setAttribute('role',i?'cell':'rowheader');
      if(!i)cell.scope='row';
      const label=node('span',t.columns[i],'field-label');
      label.setAttribute('aria-hidden','true');
      cell.append(label,node('span',String(value),'field-value'));
      tr.append(cell);
    });
  }
  wrap.append(table);parent.append(wrap);
}
// A standalone progress note can point to another question’s study.
function finding(m){
  const k=stages.filter(key=>m[key]).at(-1);
  const part=m[k]||m.review;
  const status=k?part.content.status:m.review?'First replies':'Awaiting reply';
  const phase=m.outcome?.content.status||m.decision?.content.status;
  const open=!phase||['Testing','Deferred'].includes(phase);
  return {m,k,status,open,phase,at:part?.at||m.at,answer:k?part.content.action:m.review?.content.Gemini};
}
function findingText(text,items,id,cls=''){
  const p=node('p','',cls);
  let start=0;
  for(const match of text.matchAll(/#([1-9]\d{0,8})\b/g)){
    const ref=items.find(m=>m.id===Number(match[1])&&m.id<id);
    if(!ref)continue;
    const {k}=finding(ref);
    const link=node('button',match[0],'finding-ref');
    link.title=plain(ref);
    link.setAttribute('aria-label','Open '+match[0]+' · '+plain(ref).slice(0,100));
    link.onclick=()=>{closeSearch();jumpTo(ref.id,k||(ref.review?'review':'family-msg'),true)};
    p.append(text.slice(start,match.index),link);
    start=match.index+match[0].length;
  }
  p.append(text.slice(start));
  return p;
}
function addHistory(article,m,expanded){
  const keys=stages.filter(k=>m[k]);
  if(keys.length<2)return;
  const details=node('details','','finding-history');
  details.id='history-'+m.id;
  details.dataset.reviewed='';
  details.open=expanded.has(details.id);
  details.append(node('summary','Follow this question · '+keys.length+' updates'));
  for(const k of keys){
    const part=m[k],link=node('button','','history-link');
    link.append(node('small',part.content.status+' · '+wireTime(part.at)),node('span',part.content.action));
    if(part.content.tables?.length)link.append(node('small','Includes results table'));
    link.onclick=()=>{closeSearch();jumpTo(m.id,k,true)};
    details.append(link);
  }
  article.append(details);
}
function researchItems(){
  return [...groups.values()].flat().map(finding).filter(r=>r.k&&r.phase!=='Progress').sort((a,b)=>b.at-a.at);
}
function openFinding(m,k){
  if($('guide').open)$('guide').close();
  const id=m.thread||m.id;
  if(!groups.has(id)){notice('This chat is no longer available.');return}
  navigate(id);
  jumpTo(m.id,k,true);
}
function jumpTo(id,part,respond=false){
  const reply=part==='review'?$('initial-'+id):$('turn-'+id+'-'+part);
  const entry=reply||$('turn-'+id+'-family-msg');
  if(!entry)return notice('This message is no longer available.');
  if(reply?.tagName==='DETAILS')reply.open=true;
  if(respond&&!idea.value.trim()&&!sending&&(!target||target.implicit)){
    target=null;
    if(reply&&stages.includes(part)){
      const who=part.startsWith('update')?'Progress '+part.slice(6):entry.querySelector('strong').textContent;
      target={id,who,source:entry.id,implicit:true};
    }else if(reply&&['Gemini','Claude','Astra'].includes(part)){
      target={id,who:part,source:entry.id,implicit:true};
    }else if(reply){
      target={id,who:'Family',source:'turn-'+id+'-family-msg',implicit:true};
    }
    resizeComposer();
  }
  const focus=entry.tagName==='DETAILS'?entry.querySelector('summary'):entry;
  focus.focus({preventScroll:true});
  entry.scrollIntoView({block:'start'});
  if(!reply)notice('Showing the original question while the response loads.');
}
function catchUp(){
  const items=groups.get(selected);
  if(!items)return;
  const area=$('guide-body'),top=area.scrollTop;
  const focus=document.activeElement?.dataset.catch;
  area.replaceChildren();
  $('guide-nav').hidden=true;
  write('guide-title','Catch up');
  area.setAttribute('aria-label','Latest answers in this conversation');
  const entries=items.map(finding).sort((a,b)=>b.at-a.at);
  area.append(node('p','Latest answer to each message. Open one to see the evidence or reply.','guide-date'));
  for(const title of ['Still open','Answered','Related updates']){
    const rows=entries.filter(r=>(r.open?'Still open':r.phase==='Progress'?'Related updates':'Answered')===title);
    if(!rows.length)continue;
    area.append(node('h4',title+' · '+rows.length));
    for(const {m,k,status,at,answer} of rows){
      const link=node('button','','study-link');
      link.dataset.catch=m.id;
      link.append(node('small',status+' · '+wireTime(at)),node('span',plain(m)));
      if(answer)link.append(node('span',answer));
      link.onclick=()=>{
        $('guide').close();
        closeSearch();
        jumpTo(m.id,k||(m.review?'review':'family-msg'),true);
      };
      area.append(link);
    }
  }
  if(!$('guide').open){$('guide').showModal();area.scrollTop=0}
  else {
    area.scrollTop=top;
    if(focus)area.querySelector('[data-catch="'+focus+'"]')?.focus({preventScroll:true});
  }
}
$('catch-up').onclick=catchUp;
function guideView(view){
  $('guide-nav').hidden=false;
  write('guide-title','Research guide');
  $('guide-body').setAttribute('aria-label','Strategy reference and changes');
  for(const b of $('guide-nav').children)b.setAttribute('aria-pressed',String(b.dataset.view===view));
  const area=$('guide-body');area.replaceChildren();area.scrollTop=0;
  if(view==='research'||view==='changes'){
    const changes=view==='changes';
    const work=researchItems().filter(r=>!changes||r.status==='Implemented');
    if(!work.length)area.append(node('p',changes?'No retained chats have a verified change yet.':'No research updates yet.'));
    for(const open of [true,false]){
      const rows=work.filter(r=>r.open===open);
      if(!rows.length)continue;
      if(!changes)area.append(node('h4',open?'In progress':'Decisions'));
      for(const {m,k,status,at} of rows){
        const link=node('button','',changes?'change-link':'study-link');
        link.append(node('small',status+' · '+wireTime(at)),node('span',plain(m)),node('span',m[k].content.action));
        link.onclick=()=>openFinding(m,k);area.append(link);
      }
    }
    return;
  }
  area.append(node('p','We aim for steady gains after fees and limit how much one bad result can cost.'));
  if(guide){
    area.append(node('p','As of '+guide.as_of.slice(0,10)+' UTC. Settings may have changed. '+guide.basis,'guide-date'));
    let category='';
    for(const c of [...guide.cards].sort((a,b)=>Number(a.status.startsWith('off'))-Number(b.status.startsWith('off')))){
      const next=c.status.startsWith('off')?'Stopped':'Active or seasonal';
      if(next!==category){category=next;area.append(node('h4',category))}
      const entry=node('details'),title=node('summary',c.name);
      entry.append(title,node('p',c.what),node('p',c.status+' · '+c.cap),node('p',c.why_sized));
      const dl=node('dl');
      for(const [key,value] of [['Period',c.first_day+' to '+c.last_day],['Outcome type',guide.kinds[c.kind]],['Won / lost',c.won+' / '+c.lost],['Net USD',signed(c.net)],['Worst day',signed(c.worst_day)],['Positive days',c.days_up+' of '+c.days]]){
        dl.append(node('dt',key),node('dd',String(value)));
      }
      const ask=node('button','Ask about this strategy');
      ask.onclick=()=>{
        $('guide').close();
        if(sending){notice('Wait for your message to send.');return}
        navigate(0);
        if(idea.value.trim()){notice('Finish your saved draft first.');return}
        idea.value='For the '+c.name+', what has changed since '+guide.as_of.slice(0,10)+'? What evidence would justify changing the approach?';
        resizeComposer();idea.focus();
      };
      entry.append(dl,ask);area.append(entry);
    }
  }else area.append(node('p','Strategy data unavailable. Reopen chat to refresh.'));
}
function showGuide(view='approach'){
  guideView(view);$('guide').showModal();$('guide-body').scrollTop=0;
}
$('learn').onclick=()=>showGuide();
for(const button of $('guide-nav').children)button.onclick=()=>guideView(button.dataset.view);
$('close-guide').onclick=()=>$('guide').close();
const recent=items=>Math.max(...items.map(m=>Math.max(m.at,m.evidence?.at||0,m.review?.at||0,...stages.map(k=>m[k]?.at||0))));
const plain=m=>m.message.replace(/^#\d+[:\s]+/,'');
function subject(items){
  const first=plain(items[0]).trim().split(/\n|(?<=[.!?])\s/)[0].replace(/\s+/g,' ');
  if(first.length<=68)return first;
  return (first.slice(0,65).replace(/\s+\S*$/,'')||first.slice(0,65))+'…';
}
// Private feed is derived from the current unlocked view. No extra requests or storage.
const wideFeed=matchMedia('(min-width:760px) and (min-height:690px)');
const posts=$('wire-posts'),postFilter=$('wire-filter');
const stampTime=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function wireTime(at){
  const d=new Date(at);
  return d.toDateString()===new Date().toDateString()?stampTime.format(d):d.toLocaleDateString('en-US',{month:'short',day:'numeric'})+' '+stampTime.format(d).slice(0,5);
}
function showFeed(open){
  const follow=nearEnd();
  $('wire-toggle').setAttribute('aria-expanded',String(open));
  posts.hidden=postFilter.hidden=$('wire-clear').hidden=!open;
  if(open)drawFeed();
  else posts.replaceChildren();
  if(follow&&selected)box.scrollTop=box.scrollHeight;
}
$('wire-toggle').onclick=()=>showFeed(posts.hidden);
postFilter.oninput=()=>{posts.scrollTop=0;drawFeed()};
$('wire-clear').onclick=()=>{postFilter.value='';postFilter.oninput();postFilter.focus()};
wideFeed.addEventListener('change',()=>{if(familyCode)showFeed(wideFeed.matches)});
function drawFeed(){
  $('chat-wire').hidden=!familyCode||!groups.size;
  if(posts.hidden||$('chat-wire').hidden){posts.replaceChildren();return}
  const term=postFilter.value.trim().toLowerCase(),rows=[];
  for(const [thread,items] of groups){
    for(const m of items){
      function add(who,body,at,part){
        if(!term||[who,body,plain(m)].some(v=>v.toLowerCase().includes(term)))
          rows.push({thread,id:m.id,who,body,at,part});
      }
      add('Family',plain(m),m.at,'family-msg');
      if(m.review)for(const name of ['Gemini','Claude','Astra'])add(name,m.review.content[name],m.review.at,name);
      for(const k of stages)if(m[k]){
        const {action,why,status}=m[k].content;
        add(status,action+' · '+why,m[k].at,k);
      }
    }
  }
  const active=document.activeElement?.dataset.post,top=posts.scrollTop;
  const anchor=top>0?[...posts.children].find(e=>e.offsetTop+e.offsetHeight>top):null;
  const offset=anchor?anchor.offsetTop-top:0;
  const fragment=document.createDocumentFragment();
  for(const r of rows.sort((a,b)=>b.at-a.at).slice(0,60)){
    const b=node('button','','wire-post');
    b.dataset.post=r.id+'-'+r.part;
    const team=stages.includes(r.part);
    b.append(node('strong',team?'Team':r.who),node('span',team?r.who+' · '+r.body:r.body),node('small',wireTime(r.at)));
    b.title=r.who+' · '+r.body;
    b.onclick=()=>{
      if(!wideFeed.matches)showFeed(false);
      navigate(r.thread);
      const entry=$('turn-'+r.id+'-'+r.part);
      const bucket=entry?.closest('details');
      if(bucket)bucket.open=true;
      jumpTo(r.id,r.part,true);
    };
    fragment.append(b);
  }
  if(!rows.length)fragment.append(node('p','No matching posts.'));
  posts.replaceChildren(fragment);
  const byKey=key=>posts.querySelector('[data-post="'+key+'"]');
  if(active)byKey(active)?.focus({preventScroll:true});
  const same=anchor&&byKey(anchor.dataset.post);
  posts.scrollTop=same?same.offsetTop-offset:top;
}
const nearEnd=()=>{
  const overflow=box.scrollHeight-box.clientHeight;
  return overflow<=1 || overflow-box.scrollTop<=Math.min(48,overflow/2);
};
function notice(text,error=false){
  $('receipt').classList.toggle('error',error);write('receipt',text);
}
function fitChat(){
  if(!chat.open)return;
  const v=window.visualViewport,follow=nearEnd();
  if(v&&v.scale===1){
    chat.classList.toggle('compact-access',v.height<325);
    chat.style.setProperty('--vh',v.height+'px');
    chat.style.setProperty('--top',v.offsetTop+'px');
  }
  if(follow&&selected)box.scrollTop=box.scrollHeight;
}
window.visualViewport?.addEventListener('resize',fitChat);
window.visualViewport?.addEventListener('scroll',fitChat);
const findBar=$('thread-search'),findTerm=$('thread-term');
let hit=-1;
function closeSearch(){
  findBar.hidden=true;findTerm.value='';hit=-1;
  for(const el of box.querySelectorAll('.search-hit'))el.classList.remove('search-hit');
}
function findInThread(step=0){
  const term=findTerm.value.trim().toLowerCase();
  const matches=term?[...box.querySelectorAll('article > p, .ledger-evidence p, article > .row > strong, .results-table :is(caption,thead th,.field-label,.field-value)')]
    .filter(el=>el.matches('thead th')?getComputedStyle(el.closest('thead')).position!=='absolute':el.getClientRects().length||el.closest('details:not([open])'))
    .filter(el=>el.textContent.toLowerCase().includes(term)):[];
  const old=box.querySelector('.search-hit');
  old?.classList.remove('search-hit');
  const n=matches.length;
  hit=n?(step?(hit+step+n)%n:0):-1;
  $('prev-hit').disabled=$('next-hit').disabled=n<2;
  write('hit-count',term?(n?(hit+1)+' / '+n:'No match'):'');
  if(hit<0)return;
  const el=matches[hit];
  const parent=el.closest('details');
  if(parent)parent.open=true;
  el.classList.add('search-hit');
  el.scrollIntoView({block:'center'});
}
function openSearch(term=''){
  findBar.hidden=false;
  findTerm.value=term;findTerm.focus();findTerm.select();findInThread();
}
$('find-thread').onclick=()=>findBar.hidden?openSearch():closeSearch();
$('end-search').onclick=()=>{closeSearch();$('find-thread').focus()};
$('next-hit').onclick=()=>findInThread(1);
$('prev-hit').onclick=()=>findInThread(-1);
findTerm.oninput=()=>findInThread();
chat.addEventListener('keydown',e=>{
  if(e.isComposing||!familyCode||$('confirm-delete').open)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){
    e.preventDefault();
    if(selected&&$('reader').offsetWidth)openSearch(findTerm.value);
    else if($('inbox').offsetWidth){$('find-chat').focus();$('find-chat').select()}
    else navigate(0,true);
  }else if(!findBar.hidden&&e.key==='Escape'){
    e.preventDefault();e.stopPropagation();$('end-search').click();
  }else if(e.target===findTerm&&e.key==='Enter'){
    e.preventDefault();findInThread(e.shiftKey?-1:1);
  }
});
function clearChat(){
  if($('guide').open)$('guide').close();
  $('guide-body').replaceChildren();guide=null;$('learn').hidden=true;
  closeSearch();$('find-thread').hidden=true;
  dismissDelete();
  session++;draftParent=null;familyCode='';revision=-1;selected=0;target=null;reading=sending=false;
  for(const map of [groups,drafts,seen,attempts])map.clear();
  $('code').removeAttribute('aria-invalid');
  $('chat-filter').value=$('code').value=idea.value=$('find-chat').value='';
  $('topics').replaceChildren();box.replaceChildren();
  $('chat-wire').hidden=true;postFilter.value='';showFeed(false);
  $('unlock').hidden=false;$('forum').hidden=$('threads').hidden=true;
  $('unlock').querySelector('button').disabled=false;
  write('subject','New chat');notice('');resizeComposer();
}
function closeChat(){
  if(chat.open)chat.close();
  clearChat();
  if(linked()||['#family','#new-chat'].includes(location.hash)){history.replaceState(null,'',location.pathname);window.dispatchEvent(new Event('hashchange'))}
}
function routeChat(){
  if(!linked()&&!['#family','#new-chat'].includes(location.hash)){
    if(chat.open)closeChat();
    return;
  }
  if(!chat.open){chat.showModal();fitChat()}
  if(familyCode&&linked()&&!groups.has(linked())){
    returnChatList('That conversation is no longer available. Choose another chat or start a new one.');
    return;
  }
  if(familyCode){
    if($('guide').open)$('guide').close();
    selectChat(linked(),location.hash==='#family'&&history.state?.chatList===true);
    const match=chatLink();
    if(match?.[2]){
      jumpTo(Number(match[2]),match[3],true);
      history.replaceState(history.state,'',location.pathname+location.search+'#thread-'+linked());
    }
  }
}

chat.oncancel=e=>{e.preventDefault();closeChat()};
$('lock').onclick=closeChat;
window.addEventListener('hashchange',routeChat);
// A back/forward cache restore must start locked, even with a nested dialog.
window.addEventListener('pagehide',()=>{
  clearChat();
  if(chat.open)chat.close();
});
window.addEventListener('pageshow',e=>{if(e.persisted)routeChat()});
function navigate(id,list=false){
  const hash=id?'#thread-'+id:list?'#family':'#new-chat';
  if(location.hash!==hash||!!history.state?.chatList!==list)history.pushState({chatList:list},'',hash);
  selectChat(id,list);
}
function selectChat(id,list=false){
  closeSearch();
  $('find-thread').hidden=!id||list;
  $('learn').hidden=!id&&!list;
  $('forum').classList.toggle('starting',!id);
  dismissDelete();
  if(!selected||groups.has(selected))drafts.set(selected,{text:idea.value,target,draftParent});
  selected=id;
  const draft=drafts.get(id);
  idea.value=draft?.text||'';target=draft?.target||null;draftParent=draft?.draftParent||null;
  $('forum').classList.toggle('list',list&&groups.size>0);
  $('threads').hidden=$('forum').classList.contains('list')||!groups.size;
  if(groups.has(id))seen.set(id,recent(groups.get(id)));
  notice('');drawTopics();drawThread(true);resizeComposer();
  if($('reader').offsetWidth)(id?$('subject'):box).focus({preventScroll:true});
  else $('new').focus({preventScroll:true});
}
$('threads').onclick=()=>navigate(0,true);
$('new').onclick=()=>navigate(0);
$('copy-thread').onclick=async()=>{
  const turn=session;
  try{await navigator.clipboard.writeText(location.origin+location.pathname+'#thread-'+selected);
    if(turn===session)notice('Link copied. The code is still required.')}
  catch{if(turn===session)notice('Copy the link from the address bar.',true)}
};
let deletion=null;
function dismissDelete(){
  deletion=null;
  if($('confirm-delete').open)$('confirm-delete').close();
  write('delete-subject','');
}
function returnChatList(text){
  $('find-chat').value='';
  history.replaceState(null,'',location.pathname+'#family');
  selectChat(0,true);notice(text);
}
$('delete-chat').onclick=()=>{
  if(sending||!groups.has(selected))return;
  deletion={deleteThread:selected,revision};
  write('delete-subject',subject(groups.get(selected)));
  $('confirm-remove').disabled=false;
  $('confirm-delete').showModal();
};
$('cancel-delete').onclick=dismissDelete;
$('confirm-delete').oncancel=e=>{e.preventDefault();dismissDelete()};
$('confirm-remove').onclick=async()=>{
  const request=deletion,turn=session;
  if(!request)return;
  $('confirm-remove').disabled=true;
  try{
    await familyPost({code:familyCode,...request});
    if(turn!==session)return;
    const id=request.deleteThread;
    groups.delete(id);drafts.delete(id);attempts.delete(id);seen.delete(id);
    if(selected===id)returnChatList('Conversation deleted for everyone.');
    else drawTopics();
  }catch(e){
    if(turn===session)notice(e.message,true);
  }finally{
    if(request===deletion)dismissDelete();
    if(turn===session)syncChat();
  }
};
function fillQuestion(text,reply){
  if(!findBar.hidden)closeSearch();
  if(idea.value.trim()||sending){notice('Finish your current draft first.');idea.focus();return}
  target=reply;idea.value=text;notice('');resizeComposer();idea.focus();
  const slot=text.match(/\[[^\]]+\]/);
  if(slot)idea.setSelectionRange(slot.index,slot.index+slot[0].length);
}
function followUp(label,text){
  const button=node('button',label,'ask-team');
  button.type='button';
  button.onclick=()=>fillQuestion(text,null);
  return button;
}
function drawTopics(){
  drawFeed();
  const topics=$('topics'),query=$('find-chat').value.trim().toLowerCase();
  const active=document.activeElement?.dataset.topic,top=topics.scrollTop;
  topics.replaceChildren();
  for(const [id,items] of [...groups].sort((a,b)=>recent(b[1])-recent(a[1]))){
    const filter=$('chat-filter').value;
    let matches=items.filter(m=>{
      const {phase,open}=finding(m);
      return !filter||(filter==='pending'?open:phase===filter);
    });
    if(query)matches=matches.filter(m=>[m.message,'#'+m.id,...[m.review,m.evidence,...stages.map(k=>m[k])].flatMap(x=>Object.values(x?.content||{}).map(v=>typeof v==='string'?v:JSON.stringify(v)))].some(t=>t.toLowerCase().includes(query)));
    if(!matches.length)continue;
    const last=matches.reduce((a,b)=>recent([a])>recent([b])?a:b),at=recent(items),btn=node('button','','topic');
    btn.dataset.topic=id;
    if(id===selected)btn.setAttribute('aria-current','true');
    const latestStage=stages.filter(k=>last[k]).at(-1);
    const status=last[latestStage]?.content.status||(last.review?'First replies':'In review');
    if(seen.get(id)<at)btn.classList.add('unread');
    const badge=seen.get(id)<at?'New activity':drafts.get(id)?.text&&id!==selected?'Draft':status;
    btn.append(node('span',subject(items)),node('small',badge,'flag'),node('small',wireTime(at)));
    btn.onclick=()=>{
      navigate(id);
      if(query&&!query.startsWith('#'))openSearch(query);
      else if(filter||query){
        const update=$('turn-'+last.id+'-'+(latestStage||'family-msg'));
        update?.focus({preventScroll:true});update?.scrollIntoView({block:'nearest'});
      }
    };topics.append(btn);
  }
  if(!topics.children.length)topics.append(node('p',query||$('chat-filter').value?'No matching chats.':'Your conversations will appear here.'));
  topics.scrollTop=top;
  if(active)topics.querySelector('[data-topic="'+active+'"]')?.focus({preventScroll:true});
}
$('find-chat').oninput=$('chat-filter').onchange=drawTopics;
function drawThread(bottom=false){
  const old=box.scrollTop,follow=bottom||nearEnd(),items=groups.get(selected);
  const active=document.activeElement?.dataset.reply;
  const expanded=new Set([...box.querySelectorAll('details[data-reviewed][open]')].map(el=>el.id));
  const anchor=follow?null:[...box.children].find(el=>el.offsetTop>=box.offsetTop+old);
  const offset=anchor?anchor.offsetTop-old:0;
  box.replaceChildren();$('latest').hidden=true;
  $('suggest').hidden=!!selected&&!items;
  $('catch-up').hidden=$('delete-chat').hidden=$('copy-thread').hidden=!items;
  write('subject',items?subject(items):selected?'Chat unavailable':'New chat');
  if(!selected){
    const welcome=node('div','','welcome');
    const jump=node('div','','desk-links');
    const studies=researchItems(),open=studies.filter(r=>r.open).length;
    for(const [label,view] of [['How the bots trade','approach'],['Research'+(open?' · '+open+' open':''),'research'],['Changes','changes']]){
      const b=node('button',label);b.onclick=()=>showGuide(view);jump.append(b);
    }
    welcome.append(jump,node('p','Ask what changed, challenge a result or suggest a test. The agents reply here. Team decisions and research updates follow in the same chat.','welcome-note'),node('h4','Start a question'),
      followUp('How steady were the last 7 days?','Show the last 7 days after fees. Compare them with the previous week. How much did the best day matter?'),
      followUp('Explain a recent loss','Walk me through the worst day in the last 28 days. What caused the loss and what have we changed since then?'),
      followUp('Challenge the current approach','What is the strongest evidence against our current approach? Would it still look good without our best day?'),
      followUp('Test my idea','Test [my idea] against the current approach. Compare profit after fees, losing days and the biggest drop. Should we change anything?'));
    welcome.append(followUp('What’s the team working on?','Catch me up on the current work. What are we testing, why does it matter and what has actually changed?'));
    if(groups.size){
      const [id,latest]=[...groups].sort((a,b)=>recent(b[1])-recent(a[1]))[0];
      const resume=node('button','','resume-chat');
      resume.append(node('small','Continue chat · '+wireTime(recent(latest))),node('span',subject(latest)));
      resume.onclick=()=>navigate(id);welcome.append(resume);
    }
    box.append(welcome);box.scrollTop=0;return;
  }
  if(!items){$('threads').hidden=false;box.append(node('p','This conversation is unavailable. Open another chat or start a new one.'));return}
  const timeline=[];
  for(const m of items){
    timeline.push(['Family',plain(m),m.at,'family-msg',m.id]);
    if(m.review)for(const name of ['Gemini','Claude','Astra'])timeline.push([name,m.review.content[name],m.review.at,name,m.id]);
    for(const stage of stages){
      const part=m[stage];
      if(part)timeline.push([part.content.status,part.content.action+'\n\n'+part.content.why,part.at,'decision',m.id,stage,part.content.tables]);
    }
  }
  const earlier=new Set(items.filter(m=>m.decision||m.outcome).map(m=>m.id));
  const bundles=new Map();
  for(const [who,line,at,kind,id,stage,tables] of timeline.sort((a,b)=>a[2]-b[2])){
    const article=node('article','','bubble '+kind),header=node('div','','row');
    let container=box;
    if(['Gemini','Claude','Astra'].includes(kind)){
      if(!bundles.has(id)){
        const details=node('details','','first-replies');
        details.id='initial-'+id;
        if(earlier.has(id))details.dataset.reviewed='';
        details.open=!earlier.has(id)||expanded.has(details.id)||['Gemini','Claude','Astra'].some(name=>active===id+'-'+name);
        details.append(node('summary',earlier.has(id)?'Earlier replies':'Initial replies · review pending'));
        bundles.set(id,details);box.append(details);
      }
      container=bundles.get(id);
    }
    article.id='turn-'+id+'-'+(stage||kind);
    article.tabIndex=-1;
    header.append(node('strong',who));
    if(kind!=='family-msg'&&!stage){
      const origin=node('button','Question','origin');
      origin.setAttribute('aria-label','Show original question');
      origin.onclick=()=>{
        const question=$('turn-'+id+'-family-msg');
        question.focus({preventScroll:true});
        box.scrollTop=question.offsetTop-box.offsetTop-12;
      };
      header.append(origin);
    }
    const time=node('small',wireTime(at));
    time.title=new Date(at).toLocaleString();header.append(time);
    if(kind!=='family-msg'){
      const reply=node('button','Reply','respond');
      reply.dataset.reply=id+'-'+(stage||kind);
      reply.setAttribute('aria-label','Reply to '+who);
      reply.onclick=()=>{
        if(!findBar.hidden)closeSearch();
        target={id,who:stage?.startsWith('update')?'Progress '+stage.slice(6):who,source:article.id};
        notice('');resizeComposer();idea.focus({preventScroll:true});
      };
      header.append(reply);

    }
    article.append(header);
    if(stage){
      const m=items.find(r=>r.id===id);
      const context=node('button',plain(m),'origin question-summary');
      context.title='Show the original message';
      context.onclick=()=>jumpTo(id,'family-msg');
      article.append(context);
      article.append(findingText(m[stage].content.action,items,id));
      const why=findingText(m[stage].content.why,items,id,'reason');
      why.prepend(node('b','Why · '));article.append(why);
    }else article.append(node('p',line));
    if(kind==='family-msg'){
      const message=items.find(m=>m.id===id);
      addHistory(article,message,expanded);
      const evidence=message.evidence;
      if(evidence){
        const info=node('details','','ledger-evidence');
        info.id='evidence-'+id;info.dataset.reviewed='';info.open=expanded.has(info.id);
        info.append(node('summary','View ledger evidence'),node('p',evidence.content.summary));
        article.append(info);
      }
    }
    for(const table of tables||[])appendTable(article,table);
    container.append(article);
  }
  if(!items.at(-1).review&&!items.at(-1).decision)box.append(node('p','Waiting for the team. It’s fine to leave this page.'));
  if(active)box.querySelector('[data-reply="'+active+'"]')?.focus({preventScroll:true});
  box.scrollTop=follow?box.scrollHeight:anchor?.id&&$(anchor.id)?$(anchor.id).offsetTop-offset:old;
  if(!findBar.hidden&&findTerm.value)findInThread();
  write('latest',follow?'Latest':'New messages');box.onscroll();
}
box.onscroll=()=>{
  $('latest').hidden=!selected||nearEnd();
  if(nearEnd())write('latest','Latest');
};
$('latest').onclick=()=>{
  if(target?.implicit&&!idea.value.trim()){target=null;resizeComposer()}
  box.scrollTop=box.scrollHeight;box.focus();
};
function prefix(){
  const parent=target?.id||draftParent||groups.get(selected)?.at(-1)?.id;
  if(!parent)return '';
  const kind=target?.source?.match(/-(decision|outcome)$/)?.[1]||'update';
  const address=!target||target.who==='Family'?'':['Astra','Gemini','Claude'].includes(target.who)?target.who+', ':'On the “'+target.who+'” '+kind+': ';
  return '#'+parent+' '+address;
}
const replyPrompts=[
  ['Evidence','Which dates, trades and fees support this? What did you exclude?'],
  ['Challenge','What is the strongest case against this conclusion? Does it hold on different dates?'],
  ['Explain','Explain this in everyday language. What happened, what does it mean for us and what happens next?'],
  ['Test an idea','Test [my idea] against this finding. Compare profit after fees, losing days and the largest drop. Would you change the approach?']
];
for(const [label,text] of replyPrompts){
  const button=node('button',label,'ask-team');
  button.type='button';
  button.onclick=()=>{
    if(!target||idea.value.trim()||sending)return;
    fillQuestion(text,target);
  };
  $('reply-actions').append(button);
  const quick=node('button',label);
  quick.type='button';
  quick.title=text;
  quick.onclick=()=>{
    const items=groups.get(selected);
    const last=items?.at(-1);
    if(!last)return;
    const k=stages.filter(key=>last[key]).at(-1);
    fillQuestion(text,k?{id:last.id,who:k.startsWith('update')?'Progress '+k.slice(6):last[k].content.status,source:'turn-'+last.id+'-'+k}:null);
  };
  $('desk-keys').append(quick);
}
$('reply-source').onclick=()=>{
  const article=target&&$(target.source);
  if(!article)return;
  const bundle=article.closest('details');
  if(bundle)bundle.open=true;
  article.focus({preventScroll:true});article.scrollIntoView({block:'center'});
};
function resizeComposer(){
  const follow=nearEnd();
  const last=groups.get(selected)?.at(-1);
  // Keep the question being answered stable when somebody else posts mid-draft.
  if(!idea.value.trim()||target)draftParent=null;
  else if(last){
    draftParent??=last.id;
    if(draftParent!==last.id){
      target={id:draftParent,who:'Family',source:'turn-'+draftParent+'-family-msg',implicit:true};
      draftParent=null;
    }
  }
  $('desk-keys').hidden=!!target||!!idea.value.trim()||sending||!(last?.review||last?.decision||last?.outcome);
  $('reply-target').hidden=!target;
  const source=target&&$(target.source);
  $('reply-actions').hidden=!source||!!target?.implicit||!!idea.value.trim()||sending;
  write('reply-source',source?(target.implicit?'Reply to ':'')+target.who+' · '+source.querySelector('p').textContent.replace(/\s+/g,' ').slice(0,120):'');
  idea.placeholder=target?'Ask for clarification or reply…':selected?'Reply to the team…':'Ask a question or share an idea…';
  const remaining=1000-prefix().length-idea.value.length;
  write('remaining',remaining<100?remaining+' characters left':'');
  const unavailable=target&&!source;
  if(unavailable){
    write('reply-source','Original message unavailable');
    write('remaining','Cancel this reply to send your draft to the current chat.');
  }
  const incomplete=/\[my idea\]/i.test(idea.value);
  if(incomplete)write('remaining','Replace the text in brackets.');
  $('send').disabled=!!unavailable||sending||incomplete||!idea.value.trim()||remaining<0;
  idea.style.height='auto';idea.style.height=(idea.scrollHeight+2)+'px';
  if(follow&&selected)box.scrollTop=box.scrollHeight;
}
$('cancel-target').onclick=()=>{target=null;resizeComposer();idea.focus()};
idea.oninput=()=>{resizeComposer();if(!$('receipt').classList.contains('error'))notice('')};
idea.onkeydown=e=>{
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing&&!$('send').disabled){
    e.preventDefault();$('suggest').requestSubmit();
  }
};
async function familyPost(body){
  const turn=session;
  const response=await fetch('/api/kalshi/feedback',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(response.ok)return response.status===204?null:response.json();
  if(response.status===403&&!familyCode&&turn===session&&body.view&&$('code').value===body.code){
    $('code').setAttribute('aria-invalid','true');
    $('code').focus();
    $('code').select();
  }
  if(response.status===403&&familyCode&&turn===session){
    clearChat();
    notice('Access expired. Enter the current code to reopen chat.',true);
    $('code').focus();
  }
  const errors={409:'Chat updated. Review the latest messages before deleting.',410:'This chat was deleted.',429:'Please wait ten minutes before trying again.',403:'Check the code and try again.',404:'Conversation not found. Open another chat or start a new one.',400:'Enter a message of up to 1,000 characters.'};
  throw Error(errors[response.status]||(body.view?'Could not load chat. Please try again.':'Could not confirm delivery. Retry with the same text.'));
}
async function refreshChat(unlock=false){
  const turn=session,code=unlock?$('code').value:familyCode;
  if(!code||reading)return;
  reading=true;
  try{
    const view=await familyPost({code,view:true,revision});
    if(turn!==session||!chat.open)return;
    if($('receipt').textContent.startsWith('Chat refresh'))notice('');
    if(!view.messages||view.revision<revision)return;
    const before=groups.has(selected)?recent(groups.get(selected)):0;
    revision=view.revision;groups.clear();
    for(const m of view.messages){
      const id=m.thread||m.id;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(m);
    }
    for(const id of seen.keys())if(!groups.has(id)){
      seen.delete(id);drafts.delete(id);attempts.delete(id);
    }
    if(!unlock&&selected&&!groups.has(selected)){
      if($('guide').open)$('guide').close();
      returnChatList('This conversation is no longer available.');return;
    }
    for(const [id,items] of groups)if(unlock||id===selected)seen.set(id,recent(items));
    if(unlock){
      guide=view.guide||null;$('learn').hidden=false;
      familyCode=code;$('code').value='';$('unlock').hidden=true;$('forum').hidden=false;
      showFeed(wideFeed.matches);
      routeChat();
    }else{
      drawTopics();
      if($('guide').open&&$('guide-nav').hidden)catchUp();
      if(!selected&&(!box.contains(document.activeElement)||box===document.activeElement)){
        const top=box.scrollTop;drawThread();box.scrollTop=top;
      }
      if(selected&&before!==(groups.has(selected)?recent(groups.get(selected)):0)){
        drawThread();resizeComposer();
        if(!sending)notice('New messages in this conversation.');
      }
    }
  }catch(e){
    if(turn===session)notice(unlock?(e.name==='Error'?e.message:'Could not load chat. Please try again.'):'Chat refresh delayed. Retrying…',true);
  }finally{if(turn===session)reading=false}
}
$('code').oninput=()=>{
  $('code').removeAttribute('aria-invalid');
  if($('receipt').classList.contains('error'))notice('');
};
$('unlock').onsubmit=async e=>{
  e.preventDefault();const b=$('unlock').querySelector('button');b.disabled=true;
  notice('Checking…');await refreshChat(true);b.disabled=false;
};
$('suggest').onsubmit=async e=>{
  e.preventDefault();
  const turn=session,txt=idea.value.trim(),thread=selected;
  if(sending||!txt||!familyCode||$('send').disabled)return;
  let request=attempts.get(thread);
  if(!request||request.message!==prefix()+txt){
    request={txt,target,message:prefix()+txt,nonce:crypto.randomUUID()};
    attempts.set(thread,request);
  }
  sending=true;resizeComposer();notice('Sending…');
  try{
    const {id,thread:ref}=await familyPost({code:familyCode,message:request.message,nonce:request.nonce});
    if(turn!==session||!chat.open)return;
    attempts.delete(thread);
    if(!groups.has(ref))groups.set(ref,[]);
    const items=groups.get(ref);
    if(!items.some(m=>m.id===id))items.push({id,thread:ref,message:request.message,at:Date.now()});
    if(selected===thread){
      const nextText=idea.value.trim()===txt?'':idea.value;
      idea.value='';draftParent=null;
      if(!nextText||target===request.target)target=null;
      if(ref!==thread)history.replaceState(null,'',location.pathname+'#thread-'+ref);
      selectChat(ref);
      if(nextText){idea.value=nextText;idea.focus()}
    }else{
      if(drafts.get(thread)?.text.trim()===txt)drafts.delete(thread);
      drawTopics();
    }
    notice('Sent. We’ll ping the family ntfy channel when the team replies.');
    await refreshChat();
  }catch(e){if(turn===session)notice(e.message,true)}
  finally{if(turn===session){sending=false;resizeComposer()}}
};
function syncChat(){if(familyCode&&!document.hidden&&!sending&&!$('confirm-delete').open)refreshChat()}
setInterval(syncChat,10000);
document.addEventListener('visibilitychange',syncChat);
window.addEventListener('online',syncChat);
routeChat();

