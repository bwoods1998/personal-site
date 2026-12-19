import { guide } from './sample-guide.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { capitalRoute, CAPITAL_OBJECT, tapeObject } from '../lib/capital.mjs';
import { tapeName, TAPES } from '../capital/schema.js';
// worker.mjs imports the Workers runtime's base class. Outside workerd a bare class stands in, so
// the dispatch under test is the deployed file itself and not a copy of it.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './lib/chat-guide.json') return {url:'data:application/json,' + encodeURIComponent(JSON.stringify(guide)),shortCircuit:true};
    if (specifier !== 'cloudflare:workers') return next(specifier, context);
    return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  },
});
const { default: worker } = await import('../worker.mjs');

test('a tape address names its own object and the ordinary path; everything else is the real record', () => {
  assert.equal(CAPITAL_OBJECT, 'capital-v1');
  assert.equal(tapeObject('test'), 'capital-tape-test');
  assert.deepEqual(capitalRoute('/api/capital/t/test/events'), { tape: 'test', object: 'capital-tape-test', path: '/api/capital/events' });
  assert.deepEqual(capitalRoute('/api/capital/t/canary/agents/condor-vrp-2'), { tape: 'canary', object: 'capital-tape-canary', path: '/api/capital/agents/condor-vrp-2' });
  assert.deepEqual(capitalRoute('/api/capital/t/test/stream'), { tape: 'test', object: 'capital-tape-test', path: '/api/capital/stream' });
  for (const path of ['/api/capital', '/api/capital/', '/api/capital/events', '/api/capital/checkpoint', '/api/capital/stream', '/api/capital/agents/t', '/api/capital/tape/demo/events', '/api/capital/unknown']) {
    assert.deepEqual(capitalRoute(path), { tape: null, object: 'capital-v1', path }, path);
  }
  // Two tapes exist and no others: a well-formed name that is not on the list names nothing.
  assert.deepEqual(TAPES, ['test', 'canary']);
  for (const path of ['/api/capital/t', '/api/capital/t/', '/api/capital/t/test', '/api/capital/t//events', '/api/capital/t/Test/events', '/api/capital/t/demo/events',
    '/api/capital/t/test-2/events', '/api/capital/t/tests/events', '/api/capital/t/canary.x/events', `/api/capital/t/${'a'.repeat(25)}/events`, '/api/capital/t/ test/events',
    '/api/capital/t/constructor/events', '/api/capital/t/0/events']) {
    assert.equal(capitalRoute(path), null, path);
  }
  assert.deepEqual(['test', 'canary', 'demo', 'TEST', '', null, undefined, 0, ['test']].map(tapeName), [true, true, false, false, false, false, false, false, false]);
});

const req = (path, init) => new Request('https://blakewoods.us'+path,init);
test('retired public pages and APIs never access storage',async()=>{
  for(const path of ['/capital','/capital/','/capital/desk/','/portfolio/']){
    const r=await worker.fetch(req(path),{});
    assert.equal(r.status,301);assert.equal(r.headers.get('Location'),'/kalshi/');
  }
  for(const path of ['/api/capital','/api/capital/t/test/events','/api/capital/checkpoint','/api/capital/stream','/api/capital/reset']){
    for(const method of ['GET','POST'])assert.equal((await worker.fetch(req(path,{method}),{})).status,410);
  }
});
const {Feed}=await import('../worker.mjs');
const readJson=async response=>(await response).json();
function storage(){
  const values=new Map();
  const store={list:({prefix})=>new Map([...values].filter(([k])=>k.startsWith(prefix))),get:k=>values.get(k),put:(k,v)=>values.set(k,v),delete:k=>values.delete(k),transaction:f=>f(store)};
  const feed=new Feed({storage:store},{});
  return {feed,env:{FEED:{idFromName:name=>name,get:()=>feed}}};
}
test('an empty feed has no fake balances and rejects unsigned writes',async()=>{
  const {env}=storage();
  for(const signature of ['', 'abcd']){
    const r=await worker.fetch(req('/api/kalshi',{method:'POST',body:'{}',headers:{'Content-Length':'2','X-Signature':signature}}),env);
    assert.equal(r.status,403);
  }
  assert.equal((await worker.fetch(req('/api/kalshi'),env)).status,503);
  assert.equal((await worker.fetch(req('/api/kalshi',{method:'DELETE'}),env)).status,405);
});
test('older or repeated snapshots cannot roll the display back',async()=>{
  const {feed,env}=storage();
  assert.equal(await feed.save({at:30,version:2}),true);
  for(const at of [10,30])assert.equal(await feed.save({at}),false);
  const response=await worker.fetch(req('/api/kalshi'),env);
  assert.deepEqual(await response.json(),{at:30,version:2});
  assert.match(response.headers.get('Cache-Control'),/max-age=5/);
});

test('family code required on both unlock and send, readback requires a separate signature',async()=>{
  const {feed,env}=storage();
  Object.assign(env,{SESSION_SECRET:'test',FAMILY_CODE:'test-pass'});
  const post=(code,message)=>{
    const body=JSON.stringify({code,message});
    return worker.fetch(req('/api/kalshi/feedback',{method:'POST',body,headers:{Origin:'https://blakewoods.us','Content-Type':'application/json','Content-Length':String(body.length)}}),env);
  };
  assert.equal((await post('no')).status,403);
  assert.equal((await post('test-pass')).status,204);
  assert.equal((await post('no','wrong')).status,403);
  assert.equal((await post('test-pass','  ')).status,400);
  assert.deepEqual(await (await post('test-pass','private note')).json(),{id:1,thread:1});
  assert.equal((await readJson(feed.inbox(0)))[0].message,'private note');
  assert.equal((await readJson(feed.inbox(1))).length,0);
  assert.equal((await post('test-pass','#99 missing')).status,404);
  assert.deepEqual(await (await post('test-pass','#1 follow up')).json(),{id:2,thread:1});
  assert.deepEqual(await (await post('test-pass','#2: and more')).json(),{id:3,thread:1});
  assert.equal((await readJson(feed.inbox(2)))[0].parent,2);
  assert.equal((await worker.fetch(req('/api/kalshi/inbox',{method:'POST'}),env)).status,403);
  await feed.save({version:2,at:40});
  assert.deepEqual(await (await worker.fetch(req('/api/kalshi'),env)).json(),{version:2,at:40});
  for(let i=0;i<6;i++)await post('wrong');
  assert.equal((await post('wrong')).status,429);
});

test('a retry after an interrupted feedback response preserves its reference and charges one slot',async()=>{
  const {feed}=storage();
  assert.deepEqual(await feed.feedback('local',true,'check this','unique'),{id:1,thread:1});
  assert.equal(await feed.feedback('local',false,'check this','unique'),403);
  assert.deepEqual(await feed.feedback('local',true,'check this','unique'),{id:1,thread:1});
  assert.equal((await readJson(feed.inbox(0))).length,1);
});
test('long family messages and replies survive storage, retry, review and deletion intact',async()=>{
  const {feed,env}=storage();
  Object.assign(env,{SESSION_SECRET:'test',FAMILY_CODE:'allowed'});
  const post=params=>{
    const body=JSON.stringify({code:'allowed',...params});
    return worker.fetch(req('/api/kalshi/feedback',{method:'POST',body,headers:{
      Origin:'https://blakewoods.us','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))
    }}),env);
  };
  const question='First paragraph.\n\n'+'More context 🌱. '.repeat(700)+'My actual question?';
  const reply='#1 '+'x'.repeat(64*1024-4)+'🌊\n'+'An "observation". \\ '.repeat(25000)+'Final thought.';
  const nonce=crypto.randomUUID();
  assert.equal((await post({message:question,code:'wrong'})).status,403);
  for(const message of [null,123,' '.repeat(9000)])assert.equal((await post({message})).status,400);
  assert.deepEqual(await (await post({message:question})).json(),{id:1,thread:1});
  for(let i=0;i<2;i++)assert.deepEqual(await (await post({message:reply,nonce})).json(),{id:2,thread:1});
  assert.equal(await feed.respond(2,'evidence',{summary:'Checked'}),204);
  const {messages,revision}=await (await post({view:true})).json();
  assert.deepEqual(messages.map(m=>m.message),[question,reply]);
  assert.equal(messages[1].evidence.content.summary,'Checked');
  assert.equal(messages[1].parent,1);
  assert.equal(revision,3);
  assert.deepEqual(await (await post({view:true,revision})).json(),{revision});
  const {items,active}=await readJson(feed.inbox(1,true));
  assert.deepEqual(active,[1,2]);
  assert.deepEqual(await readJson(feed.inbox(1)),items);
  assert.deepEqual(items,[{id:2,parent:1,thread:1,at:messages[1].at,message:reply}]);
  assert.equal((await post({deleteThread:1,revision})).status,204);
  assert.equal((await post({message:reply,nonce})).status,410);
  assert.equal(feed.ctx.storage.list({prefix:'text:'}).size,0);
});
test('retention removes the entire message when an older long conversation expires',async()=>{
  const {feed}=storage();
  await feed.feedback('local',true,'large message '.repeat(50000));
  assert.ok(feed.ctx.storage.list({prefix:'text:'}).size>1);
  for(let i=0;i<300;i++)await feed.feedback('bucket'+i,true,'short');
  assert.equal(feed.ctx.storage.list({prefix:'text:'}).size,0);
  assert.equal(feed.ctx.storage.list({prefix:'message:'}).size,300);
});
test('stream requires same-origin upgrade and never broadcasts rolled-back data',async()=>{
  for(const [headers,status] of [[{},426],[{Upgrade:'websocket',Origin:'https://example.com'},403]]){
    assert.equal((await worker.fetch(req('/api/kalshi/live',{headers}),{})).status,status);
  }
  const {feed}=storage();
  const sent=[];
  feed.ctx.getWebSockets=()=>[{send(){throw Error('disconnected')}},{send:v=>sent.push(JSON.parse(v).at)}];
  await feed.save({at:12});await feed.save({at:11});
  assert.deepEqual(sent,[12]);
});
test('public projection will not accept private fields, split balances or untyped messages',async()=>{
  const {publicSnapshot}=await import('../lib/feed.mjs');
  const snapshot={at:2,asof:2,version:2,ledger:2,value:25,cash:20,today:2,week:3,positions:[],trades:[],history:[[1,0],[2,2]],wire:[[2,'Claude','Example','Result',[],null]]};
  assert.equal(publicSnapshot(snapshot),true);
  const marked={...snapshot,bidAt:2,marked:[[1,0],[2,-3]]};
  assert.equal(publicSnapshot(marked),true);
  for(const patch of [{bidAt:3},{bidAt:null},{marked:[[1,0],[2,3,'private']]},{marked:[[1,0],[2,NaN]]},{marked:[[1,0],[1,3],[2,0]]}]){
    assert.equal(publicSnapshot({...marked,...patch}),false);
  }
  for(const patch of [{accounts:[]},{feedback:'hi'},{history:[[1,2,3],[2,4,5]]},{wire:[[1,'Gemini','Private suggestion 1','Note',[],null]]},{wire:[['bad']]},{ledger:null},{value:NaN}]){
    assert.equal(publicSnapshot({...snapshot,...patch}),false);
  }
});
test('discussion reads require the code, while posting as a model requires the publisher',async()=>{
  const {feed,env}=storage();
  Object.assign(env,{SESSION_SECRET:'private',FAMILY_CODE:'allowed'});
  const send=async(path,params)=>{
    const body=JSON.stringify(params);
    return worker.fetch(req('/api/kalshi/'+path,{method:'POST',body,headers:{Origin:'https://blakewoods.us','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))}}),env);
  };
  await feed.feedback('a',true,'private text');
  assert.equal((await send('feedback',{code:'invalid',view:true})).status,403);
  assert.equal((await send('reply',{code:'allowed',id:1,purpose:'family-reply',stage:'review'})).status,403);
  const content={Astra:'a',Gemini:'g',Claude:'c'};
  assert.equal(await feed.respond(1,'review',content),204);
  assert.equal(await feed.respond(1,'review',content),204);
  assert.equal(await feed.respond(1,'review',{...content,Claude:'wrong'}),409);
  assert.equal(await feed.respond(1,'evidence',{summary:'Ledger check'}),204);
  assert.equal(await feed.respond(1,'evidence',{summary:'Rewrite'}),409);
  const response=await send('feedback',{code:'allowed',view:true});
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  const {revision,messages}=await response.json();
  assert.equal(messages.length,1);assert.deepEqual(messages[0].review.content,content);assert.equal(messages[0].evidence.content.summary,'Ledger check');
  const opened=await send('feedback',{code:'allowed',view:true,revision:-1});
  const {guide}=await opened.json();
  assert(guide.cards.length>0);assert.equal(guide.studies,undefined);
  assert(!('id' in guide.cards[0]));
  const next=await send('feedback',{code:'allowed',view:true,revision});
  assert.deepEqual(await next.json(),{revision});
  assert.equal(await feed.latest(),null);
});
test('shared chat deletion checks access and revision, drops replies and preserves other threads', async()=>{
  const {feed,env}=storage();
  Object.assign(env,{SESSION_SECRET:'private',FAMILY_CODE:'allowed'});
  const remove=async(code,revision)=>{
    const body=JSON.stringify({code,deleteThread:1,revision});
    return (await worker.fetch(req('/api/kalshi/feedback',{method:'POST',body,headers:{Origin:'https://blakewoods.us','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))}}),env)).status;
  };
  await feed.feedback('a',true,'question','unique');
  await feed.feedback('a',true,'other');
  await feed.feedback('a',true,'#1 followup');
  assert.equal(await remove('wrong',3),403);
  assert.equal(await remove('allowed',2),409);
  assert.equal(await remove('allowed',3),204);
  assert.equal(await feed.feedback('a',true,'question','unique'),410);
  assert.equal(await feed.feedback('a',true,'#3 later'),404);
  assert.equal(await feed.respond(3,'review',{}),404);
  const remaining=await readJson(feed.discussion(3));
  assert.equal(remaining.revision,4);
  assert.deepEqual(remaining.messages.map(x=>x.id),[2]);
  assert.deepEqual((await readJson(feed.inbox(0,true))).active,[2]);
  assert.equal((await readJson(feed.inbox(0)))[0].message,'other');
});

test('retired cheer controls cannot write from cached pages',async()=>{
  const {env,feed}=storage();
  const response=await worker.fetch(req('/api/kalshi/cheers',{method:'POST',body:'{"choice":1}',
    headers:{Origin:'https://blakewoods.us','Content-Type':'application/json','Content-Length':'12'}}),env);
  assert.equal(response.status,410);
  const {counts,choices}=await (await worker.fetch(req('/api/kalshi/cheers'),env)).json();
  assert.equal(choices.length,4);
  assert.deepEqual(counts,[0,0,0,0]);
  assert.deepEqual(await readJson(feed.inbox(0)),[]);
  assert.equal(await feed.latest(),null);
});

test('signed reply fields support measured progress with bounded tables and immutable outcomes',async()=>{
  const {fieldsFor}=await import('../lib/chat-reply.mjs');
  const table={caption:'Busiest days',columns:['Day','USD'],rows:[['Monday',10.5]]};
  const entry={status:'Progress',action:'Measured',why:'x'.repeat(1200),tables:[table]};
  assert.deepEqual(fieldsFor('update8',entry),entry);
  assert.equal(fieldsFor('update9',entry),null);
  assert.equal(fieldsFor('update1',{...entry,status:'Testing'}),null);
  assert.equal(fieldsFor('outcome',{...entry,action:'x'.repeat(1201)}),null);
  assert.equal(fieldsFor('decision',{...entry,tables:[{...table,rows:[[1]]}]}),null);
  assert.equal(fieldsFor('outcome',{...entry,tables:[{...table,rows:[[{},2]]}]}),null);
  assert.equal(fieldsFor('outcome',{...entry,tables:Array(5).fill(table)}),null);
  const {feed}=storage();
  await feed.feedback('bucket',true,'test');
  assert.equal(await feed.respond(1,'update1',entry),204);
  assert.equal(await feed.respond(1,'update1',{...entry,action:'replacement'}),409);
  assert.equal(await feed.respond(1,'outcome',{...entry,status:'Implemented'}),204);
  assert.equal(await feed.respond(1,'update2',entry),409);
});
