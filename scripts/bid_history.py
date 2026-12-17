"""Offline public candle cache for bot earnings. No account or trading API."""
import json, time, urllib.request, urllib.parse
from pathlib import Path

BASE='https://api.elections.kalshi.com/trade-api/v2'
CACHE=Path(__file__).resolve().parents[1]/'.data'/'bid-history'
HOUR=3600

def get(path, **params):
    req=urllib.request.Request(BASE+path+'?'+urllib.parse.urlencode(params),
                               headers={'User-Agent':'BotEarningsChart/1.0'})
    with urllib.request.urlopen(req,timeout=6) as r:
        return json.load(r)

def grid(first,end):
    # Daily beyond two months keeps the signed feed bounded.
    recent=(end//86400-60)*86400
    older=range((first//86400+1)*86400,recent,86400)
    return [*older[::1+len(older)//900],
            *range(max(recent,(first//HOUR+1)*HOUR),end+1,HOUR)]

def intervals(d,times):
    from bisect import bisect_left
    for r in d.itertuples():
        i=bisect_left(times,r.first_fill.timestamp())
        j=len(times) if r.status=='open' else bisect_left(times,r.settled_time.timestamp())
        if i<j:yield r,i,j

def path(ticker):
    return CACHE/(urllib.parse.quote(ticker,safe='')+'.json')

def batches(d,times):
    jobs={}
    for r,i,j in intervals(d,times):
        start,end=jobs.get(r.ticker,(times[i],times[j-1]))
        jobs[r.ticker]=min(start,times[i]),max(end,times[j-1])
    batch=[]
    for t,(a,b) in sorted(jobs.items(),key=lambda item:-item[1][1]):
        if path(t).exists():
            through=json.loads(path(t).read_text())['through']
            if through>=b:continue
            a=max(a,through+HOUR)
        if batch and (len(batch)>=40 or (batch[0][2]-min(a,low))//HOUR>9000//(len(batch)+1)-25):
            yield batch
            batch=[]
        low=min(low,a) if batch else a
        batch.append((t,a,b))
    if batch:yield batch

def download(batch):
    # Batch the same 60-minute public candles to avoid thousands of individual GETs.
    start=min(a for _,a,_ in batch)-86400
    end=max(b for _,_,b in batch)
    data=get('/markets/candlesticks',market_tickers=','.join(t for t,_,_ in batch),
             start_ts=start,end_ts=end,period_interval=60)
    markets={m['market_ticker']:m['candlesticks'] for m in data['markets']}
    for t,a,b in batch:
        p=path(t)
        if t not in markets:
            raise ValueError('partial candle response')
        rows=json.loads(p.read_text())['rows'] if p.exists() else []
        fresh=[[c['end_period_ts'],c['yes_bid']['close_dollars'],c['yes_ask']['close_dollars']]
               for c in markets.get(t,[]) if c['end_period_ts']<=b]
        if not rows and not fresh:
            print('empty',t,flush=True)
            continue
        rows=sorted({row[0]:row for row in rows+fresh}.values())
        tmp=p.with_suffix('.part')
        tmp.write_text(json.dumps(dict(through=b,rows=rows)))
        tmp.replace(p)

if __name__=='__main__':
    import scoreboard as s
    CACHE.mkdir(mode=0o700,exist_ok=True)
    d=s.pd.concat([s.load(s.work/p) for p in ('nfl-kalshi/data','.nflk-accounts/a2/data')])
    times=grid(int(d.first_fill.min().timestamp()),int(time.time()))
    for i,batch in enumerate(batches(d,times)):
        for delay in (1,5,15):
            time.sleep(delay)
            try:
                download(batch)
                print(i,len(batch),flush=True)
                break
            except Exception as e:
                print(i,type(e).__name__,str(e)[:80],flush=True)
