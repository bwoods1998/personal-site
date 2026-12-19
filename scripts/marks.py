"""Combine the bot ledger with public Kalshi bids. Never emit order or market IDs."""
from bisect import bisect_right
import json
import logging
import math
from threading import Thread
import time

import pandas as pd

if __package__:
    from . import bid_history as candles
else:
    import bid_history as candles


def bid(leg, yes_bid, yes_ask):
    # The empty book has YES bid 0 and ask 1. Missing data is not an empty book.
    if leg not in ('yes','no'):
        raise ValueError('unknown leg')
    price=float(yes_bid) if leg=='yes' else 1-float(yes_ask)
    if not 0 <= price <= 1:
        raise ValueError('invalid quote')
    return round(price,6)


def live_quotes(tickers):
    quotes={}
    for i in range(0,len(tickers),40):
        batch=tickers[i:i+40]
        for m in candles.get('/markets',tickers=','.join(batch),limit=len(batch))['markets']:
            quotes[m['ticker']]=(m['yes_bid_dollars'],m['yes_ask_dollars'])
    if set(quotes)!=set(tickers):
        raise ValueError('partial quote response')
    return quotes


def mark_fill(net,r,quote,hour=None):
    # Opposite fills in the same account and market return $1 per pair.
    # Only the residual position bears the spread at each sample.
    key=(getattr(r,'acct',0),r.ticker,hour)
    prior=net.get(key,0)
    change=r.filled if r.leg=='yes' else -r.filled
    net[key]=prior+change
    value=r.filled*bid(r.leg,*quote)
    if prior*change<0:
        pairs=min(abs(prior),r.filled)
        value+=pairs*(1-bid('yes',*quote)-bid('no',*quote))
    return value-r.cost-r.fees


def current(d,quotes):
    settled=d.loc[d.status=='settled','pnl'].sum()
    net={}
    gain=sum(mark_fill(net,r,quotes[r.ticker])
             for r in d[d.status=='open'].itertuples())
    return round(float(settled+gain),2)


def split_fills(d,roots):
    # Reconstruct only the orders that straddle an hour. Settlement P&L always
    # comes from the original ledger, once per order, never from these parts.
    spans=d.first_fill.dt.floor('h')!=d.last_fill.dt.floor('h')
    parts={key:[] for key in d.loc[spans,['order_id','ticker','leg']].itertuples(index=False,name=None)}
    if not parts:
        return d
    for root in roots:
        for f in json.loads((root/'ledger/cache/fills.json').read_text()):
            leg=(f.get('outcome_side') or f.get('side') or '').lower()
            key=(f.get('order_id'),f.get('ticker') or f.get('market_ticker'),leg)
            if key in parts:
                n=float(f.get('count_fp') or f['count'])
                parts[key].append((pd.Timestamp(f['created_time']),n,n*float(f[leg+'_price_dollars']),float(f.get('fee_cost') or 0)))
    rows=[]
    for r in d[spans].itertuples(index=False):
        fills=parts[r.order_id,r.ticker,r.leg]
        for i,total in enumerate((r.filled,r.cost,r.fees),1):
            if not math.isclose(sum(f[i] for f in fills),total,abs_tol=1e-6):
                raise ValueError('fill reconciliation failed')
        rows.extend(r._replace(first_fill=t,filled=n,cost=c,fees=f) for t,n,c,f in fills)
    return pd.concat([d[~spans],pd.DataFrame(rows)],ignore_index=True)


def reconstruct(d,times,roots,read):
    settled=d[d.status=='settled'].groupby('settled_time').pnl.sum().sort_index().cumsum()
    realized=settled.reindex(pd.to_datetime(times,unit='s',utc=True),method='ffill',fill_value=0)
    totals=realized.to_numpy(dtype=float,copy=True)
    books={}
    net={}
    missing=set()
    for r,i,j in candles.intervals(split_fills(d,roots),times):
        if r.ticker not in books:
            book=read(r.ticker)
            books[r.ticker]=([v[0] for v in book['rows']],book)
        ends,book=books[r.ticker]
        for k in range(i,j):
            # Sparse candles carry forward only within successfully fetched history.
            idx=bisect_right(ends,times[k])-1
            if idx<0 or times[k]>book['through']:
                missing.add(k)
                continue
            _,buy,ask=book['rows'][idx]
            totals[k]+=mark_fill(net,r,(buy,ask),k)
    return [[t,round(float(totals[i]),2)] for i,t in enumerate(times) if i not in missing]


def read_book(t):
    p=candles.path(t)
    return json.loads(p.read_text()) if p.exists() else {'rows':[],'through':0}


class Marks:
    def __init__(self):
        self.hour=self.tried=self.quoted=0
        self.quotes={}
        self.history=[]
        self.worker=None

    def rebuild(self,d,roots,hour):
        try:
            times=candles.grid(int(d.first_fill.min().timestamp()),hour)
            candles.CACHE.mkdir(mode=0o700,exist_ok=True)
            for batch in candles.batches(d,times):
                candles.download(batch)
                time.sleep(1)
            points=reconstruct(d,times,roots,read_book)
            if points:
                self.history=points
                self.hour=hour
        except Exception:
            logging.exception('hourly bid history refresh failed')

    def snapshot(self,d,roots,now):
        # Allow a minute for the exchange to finalize the last candle.
        hour=(now-60)//3600*3600
        if self.hour!=hour and now-self.tried>=120 and not (self.worker and self.worker.is_alive()):
            self.tried=now
            self.worker=Thread(target=self.rebuild,args=(d,roots,hour),daemon=True)
            self.worker.start()
            if not self.history:
                self.worker.join(timeout=1)
        tickers=sorted(d.loc[d.status=='open','ticker'].unique())
        if now-self.quoted>=30 or set(self.quotes)!=set(tickers):
            try:
                self.quotes=live_quotes(tickers)
                self.quoted=now
            except Exception as e:
                logging.warning('bid update unavailable (%s)',type(e).__name__)
        if now-self.quoted>90 or set(self.quotes)!=set(tickers) or not self.history:
            return {}
        first=int(d.first_fill.min().timestamp())
        return dict(marked=[[first,0],*self.history,[now,current(d,self.quotes)]],bidAt=self.quoted)
