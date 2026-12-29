import guide from './lib/chat-guide.json' with {type:'json'};
import { fieldsFor } from './lib/chat-reply.mjs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { accept, publicSnapshot } from './lib/feed.mjs';
import { acceptGeniuses, publicGeniusesStatus } from './lib/geniuses-feed.mjs';
import cheers from './lib/cheers.json' with {type:'json'};
import { DurableObject } from 'cloudflare:workers';
import { createExchange } from './lib/exchange.mjs';
import { createApi, securityHeaders } from './lib/api.mjs';
import { Capital } from './lib/capital.mjs';
import { retiredRoute } from './lib/retired.mjs';

export { Capital };

export class Exchange extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    let tail = Promise.resolve();
    const database = {
      kind: 'sqlite',
      transaction(callback) {
        const operation = tail.then(() => ctx.storage.transaction(() => callback((sql, params = []) => ctx.storage.sql.exec(sql, ...params).toArray())));
        tail = operation.catch(() => {});
        return operation;
      },
    };
    ctx.blockConcurrencyWhile(async () => {
      this.market = await createExchange(database);
      await this.market.dailyBuy();
      this.api = createApi(this.market, { sessionSecret: env.SESSION_SECRET, adminKey: env.ADMIN_KEY });
    });
  }
  dailyBuy() { return this.market.dailyBuy(); }
  fetch(request) { return this.api(request, request.headers.get('CF-Connecting-IP') || 'unknown'); }
}

const retired = pathname => {
  const route = retiredRoute(pathname);
  return route ? new Response(route.body || null, { status: route.status, headers: route.headers }) : null;
};

// Retired. Portfolio Agent is now Long-Term Capital Management and nothing routes here, but the
// binding and its v2 migration stay declared so the deployment keeps its existing stored object.
export class PortfolioState extends DurableObject {
  fetch(request) { return retired(new URL(request.url).pathname) ?? retired('/api/portfolio'); }
  async alarm() { await this.ctx.storage.deleteAlarm(); }
}

export default {
  async scheduled(controller, env) {
    await env.EXCHANGE.get(env.EXCHANGE.idFromName('bw-exchange-v1')).dailyBuy();
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    // The Portfolio Agent pages and API are retired: one project, one address.
    const gone = retired(url.pathname);
    if (gone) return gone;
    if (url.pathname === '/api/geniuses/live') {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
      if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      return env.FEED.get(env.FEED.idFromName('geniuses-v1')).fetch(request);
    }
    if (url.pathname === '/api/geniuses') {
      const feed = env.FEED.get(env.FEED.idFromName('geniuses-v1'));
      if (request.method === 'GET') {
        const latest = await feed.latest();
        const snapshot = publicGeniusesStatus(latest) ? latest : { state: 'PREPARING' };
        return Response.json(snapshot, {
          status: 200,
          headers: {
            'Cache-Control': 'public, max-age=5, s-maxage=10',
            'X-Content-Type-Options': 'nosniff',
            'X-Live-Stream': '1',
          },
        });
      }
      if (request.method !== 'POST') return new Response(null, { status: 405 });
      if (!env.GENIUSES_PUBLIC_KEY) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      const body = await acceptGeniuses(request, env.GENIUSES_PUBLIC_KEY);
      if (!publicGeniusesStatus(body)) return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      return new Response(null, { status: await feed.save(body) ? 204 : 409, headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/api/kalshi/live') {
      if (request.method!=='GET' || request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response(null,{status:426});
      if (request.headers.get('Origin')!==url.origin) return new Response(null,{status:403});
      return env.FEED.get(env.FEED.idFromName('public-v1')).fetch(request);
    }
    if(url.pathname==='/api/kalshi/cheers'){
      const reply=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
      const feed=env.FEED.get(env.FEED.idFromName('cheers-v1'));
      if(request.method==='GET')return reply(200,{choices:cheers,counts:await feed.cheerCounts()});
      return reply(410);

    }
    if (url.pathname === '/api/kalshi/feedback') {
      const reply = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
      if (request.method !== 'POST') return reply(405);
      if (request.headers.get('Origin') !== url.origin || request.headers.get('Content-Type') !== 'application/json') return reply(403);
      if (!env.FAMILY_CODE || !env.SESSION_SECRET) return reply(503);
      const body=await request.json().catch(()=>null);
      if (typeof body?.code !== 'string') return reply(400);
      const hash = text => createHmac('sha256',env.SESSION_SECRET).update(text).digest();
      const valid=timingSafeEqual(hash(body.code),hash(env.FAMILY_CODE));
      const bucket=hash('family:'+ (request.headers.get('CF-Connecting-IP')||'local')).toString('hex');
      const feed=env.FEED.get(env.FEED.idFromName('family-v1'));
      const message=body.message===undefined ? null : typeof body.message==='string' ? body.message.trim() : '';
      if (message==='') return reply(400);
      if (body.nonce!==undefined && (typeof body.nonce!=='string'||!/^[a-f0-9-]{36}$/i.test(body.nonce))) return reply(400);
      if ('deleteThread' in body) {
        const auth=await feed.feedback(bucket,valid,null);
        if(auth!==204)return reply(auth);
        if(!Number.isSafeInteger(body.deleteThread)||body.deleteThread<1||!Number.isSafeInteger(body.revision))return reply(400);
        return reply(await feed.deleteThread(body.deleteThread,body.revision));
      }
      if (body.view===true) {
        const auth=await feed.feedback(bucket,valid,null);
        if (auth!==204) return reply(auth);
        return feed.discussion(Number.isSafeInteger(body.revision)?body.revision:-1,body.revision===-1);
      }
      const nonce=valid && body.nonce && message ? hash('retry:'+body.nonce+':'+message).toString('hex') : null;
      // Stream large text across the Worker / Durable Object boundary.
      const payload=valid && message?.length>textPartSize ? new Response(message).body : message;
      const result=await feed.feedback(bucket,valid,valid?payload:null,nonce);
      if (typeof result==='number') return reply(result);
      return Response.json(result,{status:201,headers:{'Cache-Control':'no-store'}});
    }
    if (url.pathname === '/api/kalshi/reply') {
      if (request.method!=='POST') return new Response(null,{status:405});
      const proof=await accept(request);
      if(proof?.purpose!=='family-reply'||!Number.isSafeInteger(proof.id)||proof.id<1) return new Response(null,{status:403});
      const {id,stage,content}=proof;
      const fields=fieldsFor(stage,content);
      if(!fields)return new Response(null,{status:400});
      const feed=env.FEED.get(env.FEED.idFromName('family-v1'));
      return new Response(null,{status:await feed.respond(id,stage,fields),headers:{'Cache-Control':'no-store'}});
    }
    if (url.pathname === '/api/kalshi/inbox') {
      if (request.method !== 'POST') return new Response(null,{status:405});
      const proof=await accept(request);
      if (proof?.purpose!=='read-suggestions' || !Number.isSafeInteger(proof.after)) return new Response(null,{status:403});
      const feed=env.FEED.get(env.FEED.idFromName('family-v1'));
      return feed.inbox(proof.after,proof.sync===true);
    }
    if (url.pathname === '/api/kalshi') {
      const feed = env.FEED.get(env.FEED.idFromName('public-v1'));
      if (request.method === 'GET') {
        const latest = await feed.latest();
        const snapshot = latest?.version===2 ? latest : null;
        return Response.json(snapshot, {status:snapshot ? 200 : 503, headers:{
          'Cache-Control': snapshot ? 'public, max-age=5, s-maxage=10' : 'no-store',
          'X-Content-Type-Options':'nosniff'
        }});
      }
      if (request.method !== 'POST') return new Response(null,{status:405});
      const body = await accept(request);
      if (!publicSnapshot(body)) return new Response(null,{status:403});
      return new Response(null,{status:await feed.save(body) ? 204 : 409});
    }
    if (url.pathname.startsWith('/api/')) {
      if (!env.ADMIN_KEY || !env.SESSION_SECRET) return Response.json({ error: 'Exchange setup is incomplete.' }, { status: 503 });
      // Only the public snapshot is cached. Visitor text is projected on the server.
      const cacheable = url.pathname === '/api/exchange' && request.method === 'GET' && !url.search;
      const key = new Request(url.origin + '/api/exchange');
      if (cacheable) { const hit = await caches.default.match(key); if (hit) return hit; }
      const response = await env.EXCHANGE.get(env.EXCHANGE.idFromName('bw-exchange-v1')).fetch(request);
      if (cacheable && response.ok) {
        const cached = new Response(response.body, response);
        cached.headers.set('Cache-Control', 'public, max-age=0, s-maxage=3');
        ctx.waitUntil(caches.default.put(key, cached.clone()));
        return cached;
      }
      return response;
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(securityHeaders)) response.headers.set(name, value);
    return response;
  },
};

// Keep the original inline format for everyday messages. Large pastes span
// storage rows, but still share one ID, retry token, rate-limit slot and review.
const textPartSize = 64 * 1024;
const textKey = (id,index) => 'text:'+id+':'+index;
async function storeText(tx,id,message) {
  if (message.length<=textPartSize) return {message};
  let parts=0;
  for(let start=0;start<message.length;){
    let end=Math.min(start+textPartSize,message.length);
    // Keep a supplementary Unicode character together at a part boundary.
    if(end<message.length && /[\uD800-\uDBFF]/.test(message[end-1]))end--;
    await tx.put(textKey(id,parts++),message.slice(start,end));
    start=end;
  }
  return {parts};
}
async function removeMessage(tx,id,item) {
  for(let i=0;i<(item?.parts||0);i++)await tx.delete(textKey(id,i));
  await tx.delete('message:'+id);
}

// Keep the existing JSON wire format. A whole history can exceed the RPC
// value size, so stream larger records directly from storage to the reader.
function chatResponse(storage,rows,headers,key,fields) {
  if(!rows.some(row=>row.parts))return Response.json(key?{...fields,[key]:rows}:rows,{headers});
  async function* json(){
    yield key ? JSON.stringify(fields).slice(0,-1)+',"'+key+'":[' : '[';
    for(const [i,item] of rows.entries()){
      if(i)yield ',';
      if(!item.parts){yield JSON.stringify(item);continue}
      const {parts,...row}=item;
      yield JSON.stringify(row).slice(0,-1)+',"message":"';
      for(let n=0;n<parts;n++){
        const text=await storage.get(textKey(row.id,n));
        if(typeof text!=='string')throw new Error('Incomplete chat message');
        yield JSON.stringify(text).slice(1,-1);
      }
      yield '"}';
    }
    yield key ? ']}' : ']';
  }
  const chunks=json(),encoder=new TextEncoder();
  return new Response(new ReadableStream({
    async pull(controller){
      const {value,done}=await chunks.next();
      if(done)controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    cancel(){return chunks.return()}
  }),{headers:{...headers,'Content-Type':'application/json'}});
}

export class Feed extends DurableObject {
  async fetch(request) {
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426});
    if(this.ctx.getWebSockets().length>=200)return new Response(null,{status:503});
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const current=await this.latest();
    if(publicSnapshot(current)||publicGeniusesStatus(current))server.send(JSON.stringify(current));
    return new Response(null,{status:101,webSocket:client});
  }
  webSocketMessage(socket) { socket.close(1008,'Read only'); }
  webSocketError(socket) { socket.close(1011,'Reconnect'); }
  webSocketClose(socket,code) { socket.close(code===1000?1000:1001); }
  async cheerCounts(){
    return await this.ctx.storage.get('counts')||cheers.map(()=>0);
  }
  async feedback(bucket,valid,message,nonce=null) {
    if(message instanceof ReadableStream)message=await new Response(message).text();
    const now=Date.now();
    return this.ctx.storage.transaction(async tx=>{
      const key='attempt:'+bucket;
      let rate=await tx.get(key);
      if (!rate || now-rate.start>=600000) rate={start:now,bad:0,sent:0};
      if (rate.bad>=8) return 429;
      if (!valid) { rate.bad++; await tx.put(key,rate); return 403; }
      if (message===null) return 204;
      if (nonce) {
        const prior=await tx.get('retry:'+nonce);
        if (prior) return prior;
      }
      if (rate.sent>=5) return 429;
      const id=(await tx.get('sequence')||0)+1;
      const ref=message.match(/^#(\d{1,9})(?=\s|:|$)/);
      const parent=ref ? Number(ref[1]) : null;
      if (ref && !message.slice(ref[0].length).replace(/^:/,'').trim()) return 400;
      const prior=ref ? await tx.get('message:'+parent) : null;
      if (ref && !prior) return 404;
      const thread=prior?.thread ?? prior?.id ?? id;
      await tx.put('message:'+id,{id,thread,parent,at:now,...await storeText(tx,id,message)});
      await tx.put('sequence',id);
      await tx.put('revision',(await tx.get('revision')||0)+1);
      if (nonce) {
        await tx.put('retry:'+nonce,{id,thread});
        await tx.put('nonce:'+id,nonce);
      }
      if (id>300) {
        const old=id-300;
        const priorNonce=await tx.get('nonce:'+old);
        if(priorNonce)await tx.delete('retry:'+priorNonce);
        await tx.delete('nonce:'+old);
        await removeMessage(tx,old,await tx.get('message:'+old));
      }
      rate.sent++;
      await tx.put(key,rate);
      return {id,thread};
    });
  }
  async respond(id,stage,content) {
    return this.ctx.storage.transaction(async tx=>{
      const key='message:'+id;
      const item=await tx.get(key);
      if(!item)return 404;
      if(item[stage])return JSON.stringify(item[stage].content)===JSON.stringify(content)?204:409;
      if(stage.startsWith('update')&&item.outcome)return 409;
      item[stage]={at:Date.now(),content};
      await tx.put(key,item);
      await tx.put('revision',(await tx.get('revision')||0)+1);
      return 204;
    });
  }
  async discussion(since,includeGuide=false) {
    const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
    const revision=await this.ctx.storage.get('revision')||0;
    if(revision===since)return Response.json({revision},{headers});
    const messages=[...(await this.ctx.storage.list({prefix:'message:',limit:300})).values()];
    messages.sort((a,b)=>a.id-b.id);
    return chatResponse(this.ctx.storage,messages,headers,'messages',includeGuide?{revision,guide}:{revision});
  }
  async deleteThread(thread,expected) {
    return this.ctx.storage.transaction(async tx=>{
      const revision=await tx.get('revision')||0;
      if(revision!==expected)return 409;
      const messages=await tx.list({prefix:'message:',limit:300});
      let found=false;
      for(const m of messages.values()){
        if((m.thread||m.id)!==thread)continue;
        found=true;
        const nonce=await tx.get('nonce:'+m.id);
        if(nonce)await tx.put('retry:'+nonce,410);
        await removeMessage(tx,m.id,m);
      }
      if(!found)return 404;
      await tx.put('revision',revision+1);
      return 204;
    });
  }
  async inbox(after,sync=false) {
    const rows=[...(await this.ctx.storage.list({prefix:'message:',limit:300})).values()];
    const items=rows.filter(m=>m.id>after).sort((a,b)=>a.id-b.id).slice(0,20)
      .map(({id,parent,thread,at,message,parts})=>({id,parent,thread,at,message,parts}));
    return chatResponse(this.ctx.storage,items,{'Cache-Control':'no-store'},sync?'items':null,{active:rows.map(m=>m.id)});
  }
  async latest() { return (await this.ctx.storage.get('snapshot')) ?? null; }
  async save(body) {
    const saved=await this.ctx.storage.transaction(async tx => {
      if ((await tx.get('snapshot'))?.at >= body.at) return false;
      await tx.put('snapshot', body);
      return true;
    });
    if(saved){
      const data=JSON.stringify(body);
      for(const socket of this.ctx.getWebSockets?.()||[]){
        try { socket.send(data); } catch { /* disconnected during broadcast */ }
      }
    }
    return saved;
  }
}
