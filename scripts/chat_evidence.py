"""Read-only bot ledger aggregates. A bounded date parser is the only user input."""
import calendar,re,time
from datetime import date,timedelta
from scoreboard import datetime,pt,work,pd,load,dollars,names

def requested(text,today):
    """Return at most two complete date windows. Infer most recent month if year omitted."""
    results=[]
    # Normalize natural date comparisons without interpreting order or dollar amounts.
    text=re.sub(r'(?<=\d)(?:st|nd|rd|th)\b','',text,flags=re.I)
    text=re.sub(r'\b(to|through|until|and)\s+the\s+(?=\d)',r'\1 ',text,flags=re.I)
    text=re.sub(r'\bbetween\s+([a-z]{3,9}\.?\s+\d{1,2})\s+and\s+',r'\1 to ',text,flags=re.I)
    def add(a,b):
        if len(results)<2 and 0<=(b-a).days<366 and b<today and (a,b) not in results:results.append((a,b))
    for a,b in re.findall(r'\b(20\d\d-\d\d-\d\d)\s*(?:to|through|until|[-–—])\s*(20\d\d-\d\d-\d\d)\b',text,re.I):
        try:add(date.fromisoformat(a),date.fromisoformat(b))
        except ValueError:pass
    months={calendar.month_abbr[i].lower():i for i in range(1,13)}
    for m,a,n,b,year in re.findall(r'\b([a-z]{3,9})\.?\s+(\d{1,2})\s*(?:to|through|until|[-–—])\s*(?:([a-z]{3,9})\.?\s+)?(\d{1,2})\b(?:,?\s+(20\d\d))?',text.lower()):
        try:
            first=months[m[:3]];last=months[(n or m)[:3]]
            y=int(year) if year else today.year-int(first>today.month)
            add(date(y,first,int(a)),date(y+int(last<first),last,int(b)))
        except (KeyError,ValueError):pass
    if len(results)==1:
        # “December 6th to the 8th compared with the 8th–14th”
        for a,b in re.findall(r'\b(?:vs\.?|versus|against|compared (?:to|with)|as|from)\s+(?:the\s+)?(\d{1,2})\s*(?:to|through|[-–—])\s*(\d{1,2})\b(?![-–—]\d)',text,re.I):
            end=results[0][1]
            try:add(end.replace(day=int(a)),end.replace(day=int(b)))
            except ValueError:pass
    for count in re.findall(r'\b(?:last|past|prior|previous)\s+(\d{1,2})\+?\s+months?\b',text.lower()):
        if 1<=int(count)<=12:
            add((pd.Timestamp(today)-pd.DateOffset(months=int(count))).date(),today-timedelta(days=1))
    for count,unit in re.findall(r'\b(?:last|past|prior)\s+(\d{1,3})\s+(days?|weeks?)\b',text.lower()):
        add(today-timedelta(days=int(count)*(7 if unit.startswith('week') else 1)),today-timedelta(days=1))
    normalized=re.sub(r'\b20\d\d-\d\d-\d\d\b','1',text)
    if not results and not re.search(r'\d\s*(?:to|through|until|[-–—])\s*(?:[a-z]+\s+)?\d',normalized,re.I):
        for raw in re.findall(r'\b20\d\d-\d\d-\d\d\b',text):
            try:
                stamp=date.fromisoformat(raw)
                add(stamp,stamp)
            except ValueError:pass
        for word,digit,year in re.findall(r'\b([a-z]{3,9})\.?\s+(\d{1,2})\b(?:,?\s+(20\d\d))?',text.lower()):
            try:
                month=months[word[:3]]
                if word not in (calendar.month_name[month].lower(),calendar.month_abbr[month].lower(),'sept'):continue
                stamp=date(int(year) if year else today.year-int(month>today.month),month,int(digit))
                add(stamp,stamp)
            except (KeyError,ValueError):pass
        if re.search(r'\byesterday\b',text,re.I):
            yesterday=today-timedelta(days=1)
            add(yesterday,yesterday)
    return results[:2]

def summarize(d,now,text=''):
    day=pd.Timestamp(now).tz_convert(pt).normalize()
    settled=d[d.status.eq('settled')&d.settled_time.notna()]
    local=settled.settled_time.dt.tz_convert(pt).dt.normalize()
    daily=settled.groupby(local).pnl.sum()
    earliest=d.first_fill.min().tz_convert(pt).date()
    periods=[]
    ranges=requested(text,day.date())
    asked=ranges.copy()
    if len(ranges)==1:
        a,b=ranges[0]
        ranges.append((a-(b-a)-timedelta(days=1),a-timedelta(days=1)))
    for n in [7,28]:
        pair=(day.date()-timedelta(days=n),day.date()-timedelta(days=1))
        if pair not in ranges:ranges.append(pair)
    def label_for(key):
        return {'KXNBA3D':'NBA triple-doubles','KXNFLDSTTD':'NFL defensive touchdowns',
                'KXNCAAFTEAMRECTD':'College football receiving touchdowns'}.get(key,names.get(key[2:],'Other market series'))
    for a,b in ranges:
        if earliest>a:continue
        days=pd.date_range(a,b,tz=pt)
        v=daily.reindex(days,fill_value=0).round(4)
        sample=settled.loc[local.isin(days)]
        curve=v.cumsum()
        periods.append(dict(start=str(a),end=str(b),days=len(days),positive=int((v>0).sum()),
            flat=int((v==0).sum()),net=dollars(v.sum()),worst=dollars(v.min()),
            without_best=dollars(v.sum()-max(0,v.max())),filled_orders=len(sample),
            fees=dollars(sample.fees.sum()),drawdown=dollars((curve-curve.cummax().clip(lower=0)).min())))
        if 'ticker' in sample and len(sample):
            by_market=sample.groupby(sample.ticker.str.split('-').str[0]).pnl.sum()
            if len(by_market) and by_market.max()>0:
                best=by_market.idxmax()
                periods[-1]['top_series']=dict(market=label_for(best),net=dollars(by_market.max()),
                    rest=dollars(v.sum()-by_market.max()))
        if v.min()<0 and 'ticker' in sample:
            worst=settled[local.eq(v.idxmin())]
            by_series=worst.groupby(worst.ticker.str.split('-').str[0]).pnl.sum()
            if len(by_series):
                key=by_series.idxmin()
                # Use labels from a local dictionary only. Never expose order or ticker text.
                label=label_for(key)
                periods[-1]['worst_date']=str(v.idxmin().date())
                periods[-1]['worst_day_largest_losing_series']={'market':label,'net':dollars(by_series.min())}
    opened=d[d.status.eq('open')]
    today=settled.loc[local.eq(day)]
    fresh=today.first_fill.ge(day)
    attribution=dict(first_filled_today=dollars(today.loc[fresh,'pnl'].sum()),
                     first_filled_earlier=dollars(today.loc[~fresh,'pnl'].sum()),
                     open_cost_first_filled_today=dollars((opened.cost+opened.fees)[opened.first_fill.ge(day)].sum()))
    if 'ticker' in today and not today.empty:
        by_series=today.groupby(today.ticker.str.split('-').str[0]).pnl.sum()
        if len(by_series) and by_series.min()<0:
            key=by_series.idxmin()
            attribution['largest_losing_series']=dict(market=names.get(key[2:],'Other market series'),net=dollars(by_series.min()))
    coverage=[]
    if any(a<earliest for a,b in asked):
        coverage.append(f'Bot records start {earliest}. Earlier dates cannot be verified.')
    if re.search(r'\b(?:last|past|prior|previous)\s+\d+\+\s+months?',text,re.I):
        coverage.append('The comparison uses the stated minimum number of months when available.')
    if len(asked)==2 and max(a for a,b in asked)<=min(b for a,b in asked):
        coverage.append('The requested periods overlap. Shared days count in both totals.')
    return dict(coverage=coverage,as_of=now.isoformat(timespec='minutes'),basis='Pacific, both bot ledgers. Settled USD after fees. Personal trades and transfers excluded. Open cost includes fees, not a loss.',
        today_by_order_start=attribution,first_fill_date=str(earliest),complete_days=periods,today_partial_net=dollars(daily.get(day,0)),
        open_cost=dollars((opened.cost+opened.fees).sum()))

def card(facts):
    def money(x):return ('−' if x<0 else '')+f'${abs(x):,.2f}'
    lines=[facts['basis'],*facts.get('coverage',[])]
    for r in facts['complete_days']:
        down=r['days']-r['positive']-r['flat']
        lines.append(f"{r['start']} to {r['end']}\n{money(r['net'])} net · {r['positive']} up · {down} down · {r['flat']} flat\n{r['filled_orders']:,} settled orders · {money(r['fees'])} fees\nWorst day {money(r['worst'])} · Drawdown {money(r['drawdown'])}\nWithout best day {money(r['without_best'])}")
        if top:=r.get('top_series'):
            lines[-1]+=f"\nLargest gain · {top['market']} {money(top['net'])} · All other series {money(top['rest'])}"
        if 'worst_date' in r:
            loss=r['worst_day_largest_losing_series']
            lines[-1]+=f"\nLargest loss by market series on {r['worst_date']} (worst day) · {loss['market']} {money(loss['net'])}"
    lines.append(f"As of {facts['as_of']}\nToday settled {money(facts['today_partial_net'])} · Open cost {money(facts['open_cost'])}")
    if split:=facts.get('today_by_order_start'):
        lines[-1]+=f"\nSettled by first fill · Earlier {money(split['first_filled_earlier'])} · Today {money(split['first_filled_today'])}\nStill open from today {money(split['open_cost_first_filled_today'])}"
        if loss:=split.get('largest_losing_series'):
            lines[-1]+=f"\nLargest losing series today · {loss['market']} {money(loss['net'])}"
    if facts.get('separate_study'):lines.append(facts['separate_study'])
    # Never let a long report block delivery of all three reviews.
    result='\n\n'.join(lines)
    if len(result.encode('utf-16-le'))<=5000:return result
    kept=[facts['basis'],*facts.get('coverage',[])]
    for line in lines[len(kept):]:
        if len('\n\n'.join(kept+[line]).encode('utf-16-le'))<=4820:kept.append(line)
    return '\n\n'.join(kept+['Additional periods omitted for length.'])

def evidence(text=''):
    roots=[work/p for p in ('nfl-kalshi/data','.nflk-accounts/a2/data')]
    def versions():return [(p/'ledger/ledger.parquet').stat().st_mtime_ns for p in roots]
    before=versions()
    if any(not 0<=time.time()-v/1e9<=1800 for v in before):return None
    frames=[load(p) for p in roots]
    if versions()!=before or any(f.empty for f in frames):return None
    result=summarize(pd.concat(frames,ignore_index=True),datetime.now(pt),text)
    study=consistency(text)
    if study and len(card(result))+len(study)+2<=2500:result['separate_study']=study
    return result

def consistency(text,folder=None):
    """Use only fixed, integrity-pinned summaries. Never query on free text."""
    import json,math
    if not re.search(r'stead|consisten|hill[ -]?climb|daily profit|every day|drawdown|365 days|current approach',text,re.I):
        return ''
    if folder is None:folder=work/'.nflk-dev/run-2026-12-01/factory/ASTRA/downside'
    digest='bc52c17c156ff45595b2634aff331961883c5e676715fbbe7929bbbfe1cb58b8'
    lines=[]
    for filename,title in [('retrospective','Historical replay'),('latest','Forward paper trial')]:
        try:
            x=json.loads((folder/f'consistency-{filename}.json').read_text())
            if x['code']!=digest:continue
            start,end=date.fromisoformat(x['first']),date.fromisoformat(x['last'])
            if end<start or end>=datetime.now(pt).date():continue
            data=[f'{title} · {start} to {end}']
            if [r['cap'] for r in x['results']]!=[0,25,50,100]:continue
            for r in x['results']:
                if not all(type(v) in (int,float) and math.isfinite(v) for v in r.values()):raise ValueError
                n=r['days']-r['up']-r['flat']
                if r['days']!=(end-start).days+1 or n<0:raise ValueError
                rule='Recorded' if not r['cap'] else f"${r['cap']} limit"
                data.append(f"{rule} · ${r['net']:.2f} net · {r['up']} up, {n} down, {r['flat']} flat · ${r['openCost']:.2f} open")
            lines.append('\n'.join(data))
        except (ValueError,TypeError,KeyError,OSError,OverflowError):continue
    if not lines:return ''
    return ('Separate study · NFL stale offers, college football touchdowns and college basketball spreads only. Simulated game limits share a $200 budget across accounts. Recorded orders only.\n\n'+'\n\n'.join(lines)+'\n\nThese three strategies were selected after seeing results. In the 56-day replay the $50 limit still had a $53.52 intraday decline. Dropping 10% of events at random produced a losing day in 438 of 1,000 replays. Seasonal coverage remains unproven.')
