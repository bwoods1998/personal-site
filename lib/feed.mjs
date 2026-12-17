import { createPublicKey, verify } from 'node:crypto';
const key = createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEA2siDa2l6s2CsVFSEDO3YZfOMuNvtUniL5nbsNd5PqoQ=', 'base64'), format:'der', type:'spki' });

export async function accept(request, now = Date.now()) {
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 110000) return null;
  const data = Buffer.from(await request.arrayBuffer());
  if (!verify(null, data, key, Buffer.from(request.headers.get('X-Signature') || '', 'base64'))) return null;
  const snap = JSON.parse(data);
  if (!Number.isInteger(snap.at) || Math.abs(now/1000 - snap.at)>120) return null;
  return snap;
}

// Fail closed if a publisher accidentally mixes private records into a public snapshot.
export function publicSnapshot(s) {
  const fields=['at','version','asof','value','cash','wire','today','week','positions','ledger','trades','history','marked','bidAt'];
  const num=Number.isFinite;
  const text=v=>typeof v==='string' && v.length<=400 && !/https?:|@|private suggestion|family feedback|[a-z0-9]{32}/i.test(v);
  const rows=(list,max,check)=>Array.isArray(list)&&list.length<=max&&list.every(r=>Array.isArray(r)&&check(r));
  return s?.version===2 && Object.keys(s).every(k=>fields.includes(k))
    && ['at','asof','ledger'].every(k=>Number.isSafeInteger(s[k])&&s[k]>0)
    && ['cash','value','today','week'].every(k=>num(s[k]))
    && rows(s.history,2500,r=>r.length===2&&Number.isSafeInteger(r[0])&&num(r[1])) && s.history.length>=2
    && s.history.every(([t],i)=>!i||s.history[i-1][0]<=t)
    && ((!('marked' in s)&&!('bidAt' in s)) || (
      Number.isSafeInteger(s.bidAt)&&s.bidAt<=s.at&&s.bidAt>=s.at-90
      && rows(s.marked,2500,r=>r.length===2&&Number.isSafeInteger(r[0])&&num(r[1]))
      && s.marked.length>=2&&s.marked[0][0]===s.history[0][0]&&s.marked.at(-1)[0]===s.at
      && s.marked.every(([t],i)=>!i||s.marked[i-1][0]<t)))
    && rows(s.positions,250,r=>r.length===4&&text(r[0])&&['YES','NO'].includes(r[1])&&num(r[2])&&num(r[3]))
    && rows(s.trades,30,r=>r.length===5&&num(r[0])&&['Fill','Settled'].includes(r[1])&&text(r[2])&&['YES','NO'].includes(r[3])&&num(r[4]))
    && rows(s.wire,40,r=>r.length===6&&num(r[0])&&['Astra','Claude','Gemini'].includes(r[1])&&text(r[2])&&text(r[3])&&Array.isArray(r[4])&&r[4].length<=6&&r[4].every(text)&&(num(r[5])||r[5]===null));
}
