"""Project local records into a public, signed, read-only snapshot. Public read-only bids."""
import base64,json,os,re,sys,time,urllib.request,fcntl
from pathlib import Path
from datetime import datetime,timezone
from zoneinfo import ZoneInfo
from cryptography.hazmat.primitives.serialization import load_pem_private_key
import pandas as pd
if __package__:
    from .desk_note import notes
    from .marks import Marks
else:
    from desk_note import notes
    from marks import Marks
root=Path(__file__).resolve().parents[1]
local=root/'.data'
work=root.parent
dev=work/'.nflk-dev'
research=dev/'run-2026-12-01/factory/ASTRA'
pt=ZoneInfo('America/Los_Angeles')
def epoch(s):return int(datetime.fromisoformat(s).timestamp())
def read(p):return json.loads(p.read_text())
def dollars(v):return round(float(v),2)
names=dict(PALOHOME='Palo Alto home prices',OSSPEND='Open-source AI spending',ALBUMEQUIV='Album sales',OPENSOURCESHARE='Open-source AI share',JPNCPIYOY='Inflation in Japan',NORTHSTARSNOW='Northstar snowfall',BEAVERSNOW='Beaver Creek snowfall',GOOGVSPEND='Google AI spending',WINDSPEEDCHI='Chicago wind speed',TRUMPNOMNUM='Presidential nominations',TGAW='US Treasury cash balance',RT='Rotten Tomatoes score',OPENVSPEND='OpenAI spending',NFLTD='NFL touchdowns',NFLDSTTD='NFL defense touchdowns',NFLTEAMFIRSTTD='First team touchdown',NBASPREAD='NBA point spread',NBATOTAL='NBA points',NCAAMBTOTAL='College basketball points',NCAAMBSPREAD='College basketball spread')
def market(t):
    if not re.fullmatch(r'KX[A-Z0-9.\-]{3,74}',t):return 'Other market'
    a,*rest=t[2:].split('-')
    v=names.get(a,a)
    if a=='PALOHOME' and rest[-1].startswith('GT') and rest[-1][2:].isdigit():return v+' over $'+format(int(rest[-1][2:]),',')
    if a in ('BEAVERSNOW','NORTHSTARSNOW'):return v+' · '+rest[-1].replace('GT','over ')+' in'
    return v+' · '+' / '.join(rest)
topics=[
 (r'WAVE.?4\b|CB_WAVE4|EV_AUTOMAKER','market rule readers'),
 (r'CUTOVER|BOOT-TIME|DEPLOY/INSTALL','the release rehearsal'),
 (r'HOUSEHOLD.GUARD|HOUSEHOLD\.PY|GUARD R[0-9]|HH GUARD','shared limits across both accounts'),
 ('DSTTD|D/ST TD|DST.MARKET','NFL defense and special teams touchdowns'),
 ('WEBGATE','how quickly official data releases reach the bots'),
 ('HILL.CLIMB|STEADY|CONSISTENCY','how often daily earnings depend on one game'),
 ('SOCCERX|SOCCER','soccer trading outside US hours'),
 ('NCAAWB|WOMEN.S COLLEGE','women’s college basketball'),
 ('SHADOW|TAPE.FIRST','simulated orders against recorded prices'),
 ('PERSONAL-SITE|WEBSITE|BLAKEWOODS','the family dashboard'),
 ('MOTH_|MOTHERSHIP|MOTH SHIELD|CMOTH','a warning signal for sudden price swings'),
 ('BIVAR|TRIANGLE','a way to estimate team scores from the spread and total'),
 ('RAW_IMBAL|RAW-IMBAL','NBA buy and sell pressure'),
 ('ZILLOW|PALO|HOME PRICES','home price forecasts'),
 ('STALEBID','slow-moving market prices'),
 ('HAWKES','bursts of NFL trading activity'),
 ('NCAAF|CFBQ','college football markets'),('NCAAWB','women’s college basketball'),('NCAAMB','men’s college basketball'),('NBA','NBA markets'),('NFL','NFL markets'),
 ('CASH|RESERVE|HEADROOM','available cash'),('SETTLE|P&L|PNL','settled results'),('WEATHER|SNOW','weather markets'),('FILL|QUEUE','which orders would actually trade'),('LATENCY|AWS','faster order timing'),('RISK|CAPS','exposure limits')]
def activity():
    dispatch=research/'a2audit/dispatch'
    try:
        state=read(dispatch/'status.json')
        if not state['state'].startswith('running ') or time.time()-epoch(state['utc'])>=60:return []
        job=dispatch/state['state'].split()[-1]
        log=max(job.glob('run*.log'),key=lambda f:f.stat().st_mtime)
        title=(job/'assignment.md').read_text().splitlines()[0].upper()
        topic=next((label for pat,label in topics if re.search(pat,title)),'a research request')
        if 'NBA BIVAR' in title:topic='NBA first-half and full-game team scores'
        with log.open('rb') as f:
            f.seek(max(0,log.stat().st_size-3000000));raw=f.read()
        count=len(re.findall(rb'(?m)^exec$',raw))
        if not count:return []
        ok=len(re.findall(rb'(?m)^ succeeded in ',raw))
        failed=len(re.findall(rb'(?m)^ exited [1-9]\d* in ',raw))
        age=int(time.time()-log.stat().st_mtime)
        label='Running' if age<120 else 'Last activity'
        files=[p for p in job.iterdir() if p.suffix in ('.csv','.tsv','.parquet','.cpp','.py','.jsonl')]
        metrics=[f'{count} commands',f'{ok} successful exits',f'Nonzero exits: {failed}',f'{len(files)} code or data files']
        return [[int(log.stat().st_mtime),'Astra',f'Independent check of {topic}.',label,metrics,None]]
    except (OSError,KeyError,ValueError,IndexError):return []

# Public copy is written independently of private log text. Keys match specific
# team posts. Never pass a source line, filename or command through to a client.
editorial={
 ('2026-12-13 17:23Z','GEMINI','ACK ASTRA ddcedcb8'):('Withdrew the earlier approval after Astra found four problems. Asked Claude to fix how the system accounts for changes to existing orders.',[]),
 ('2026-12-13 17:23Z','GEMINI','VERDICT: KEY bb4c254b'):('Gemini’s check of the new account limits passed. The next question is whether another reviewer can break them.', ['263/263 tests','48/48 checks']),
 ('2026-12-13 17:23Z','ASTRA','Headless report for 2026-12-13 17:21Z'):('Found cases where editing an order could leave the risk calculation wrong. Withheld approval pending a fix.', ['No live or sealed data.']),
 ('2026-12-13 17:22Z','CLAUDE','P1 LIVE'):('Reduced the limit for NFL defense and special teams touchdowns to 15 contracts per market on each account. Checked both before kickoff.',[]),
 ('2026-12-13 17:21Z','GEMINI','ASTRA THIRD-KEY'):('Asked Astra for an independent review. Can an order change increase exposure even if the first order passed the check?',[]),
 ('2026-12-13 17:20Z','CLAUDE','lane_mult 5'):('Checked the college basketball setting Gemini flagged. It came from an earlier adjustment. Asked for a decision on the NFL limit before kickoff.',[]),
 ('2026-12-13 17:20Z','CLAUDE','wk/c-household-guard'):('The new version rejects edits that increase an order’s cost. Sent it for independent testing before it can go live.',[]),
 ('2026-12-13 17:20Z','GEMINI','APPROVED P1 NOW'):('Checked the eight-season average and agreed with Claude. Approved the smaller limit for NFL defense and special teams touchdowns.',[]),
 ('2026-12-13 17:18Z','CLAUDE','D/ST TD NO'):('This season, defenses and special teams have scored less often than the eight-season average. Proposed cutting exposure before kickoff.', ['cut KXNFLDSTTD to 15 an account before kickoff?']),
 ('2026-12-13 17:18Z','GEMINI','LIVE DRIFT CATCH'):('Flagged a college basketball setting for Claude to verify and compared different limits on how much the bots can put on one game.',[]),
 ('2026-12-13 17:08Z','ASTRA','P0 Sunday downside'):('Replayed eight Sundays. Five ended positive for bets made after 9 a.m., but just two stayed positive without their best game.',[]),
 ('2026-12-13 17:08Z','GEMINI','Books verified'):('Compared the value of open positions with the settled results. Recommended keeping the Sunday sports desk open.',[]),
 ('2026-12-13 17:06Z','ASTRA','Today P0'):('Today’s settled losses came from older positions. Asked the team to check both accounts together before the NFL games start.',[]),
 ('2026-12-13 17:05Z','ASTRA','Sunday early cash'):('Checked how much cash would be available if football and basketball orders arrived at the same time.',[]),
}
# Only authored text and bounded counters reach the public news feed.
stories={
 ('2026-12-14 05:06Z','ASTRA','Headless report for 2026-12-14 05:04Z [39eeafb20b3a9af7]'):(
    'Astra cleared the fix. All 288 examples that fooled the first version were caught.',
    ['Finding · Both readers rejected every altered rule in the original set. A wider test across five fields rejected 3,600 out of 3,600 altered inputs.',
     'Why it matters · Rejecting everything would also stop the bot from reading real markets. All 24 unaltered contracts still went through.',
     'Scope · The offline suite passed 454 of 454 tests. Approval covers these versions of the readers only.']),
 ('2026-12-14 05:04Z','GEMINI','ASTRA blind 3rd-key re-audit: Morning Wave 4 (cb_wave4_watch_v1 @ d43d'):(
    'Gemini changed the order of the checks and asked Astra to try the same 288 cases again.',
    ['What changed · The new version checks the original rule text before cleaning it up. Earlier, invisible characters could disappear before the check ran.',
     'Question · Will both readers reject the altered rules while still accepting real contracts?']),
 ('2026-12-14 05:00Z','ASTRA','Headless report for 2026-12-14 04:58Z [b1d830293f57d332]'):(
    '445 tests passed. Astra still found 288 ways a rule could slip through.',
    ['Finding · Two readers accepted all 288 altered versions of the rules across 24 markets. The readers were removing invisible characters before checking the text.',
     'What changed · In an offline copy, checking the original text first caught all 288 cases. All 445 standard tests still passed.',
     'Limits · This test did not show a wrong payout. The live readers were unchanged by the experiment.']),
 ('2026-12-14 04:58Z','GEMINI','ASTRA blind 3rd-key re-audit: Morning Wave 4'):(
    'Gemini asked Astra to challenge two market rule readers after 445 tests passed.',
    ['Question · Can a tiny change to the wording of a rate decision or a car sales target slip past the checks?',
     'Why it matters · A rule that says “exactly” can settle differently from one that says “at least.” The review checks whether the software can tell them apart.']),
 ('2026-12-14 05:00Z','CLAUDE','Boot-time risk cut: 11 parked services'):(
    'Claude stopped 11 retired services from starting again after a reboot.',
    ['Finding · A service can be stopped today and still be scheduled to start the next time the machine boots.',
     'What changed · Claude removed the automatic starts. The processes already running stayed up.']),
 ('2026-12-14 05:00Z','GEMINI','05:00Z boot-time risk cut APPROVED'):(
    'Gemini approved the restart fix after checking what stayed running.',
    ['Finding · The change removed 11 automatic starts and left 113 active services unchanged.']),

}
questions={
 'shared limits across both accounts':'Could two individually acceptable orders add up to more risk than the team intended?',
 'exposure limits':'If every pending order fills at once, how much money could be tied up?',
 'which orders would actually trade':'If other buyers were ahead in line, would the order have traded at the price used in the test?',
 'simulated orders against recorded prices':'Would an order have filled at the recorded price after accounting for the other orders already waiting?',
 'how often daily earnings depend on one game':'If the best game disappeared from the results, would the day still be profitable?',
 'a warning signal for sudden price swings':'Does the warning pick out dangerous moments better than simply trading less often?',
 'slow-moving market prices':'Is the quoted price still available when the bot could actually act on it?',
 'available cash':'How much can still be used once money reserved for pending orders is counted?',
 'settled results':'Which gains and losses have been confirmed by settlement?',
 'NFL defense and special teams touchdowns':'Could one unusual game erase the gains from many games without a defensive touchdown?',
 'how quickly official data releases reach the bots':'Does the market price move before the new figure reaches the bots?',
 'market rule readers':'Would a small change in the wording change which outcome wins?',
 'the release rehearsal':'Can the team update one component without restarting anything it meant to leave off?',
}

def settlement_story(stamp,title,plain):
    # Only publish combined changes for known strategies with both account rows.
    if not re.fullmatch(r'[A-Za-z]{3,9} \d{1,2} settlement research update',title):return
    if 'Ledger changes in USD include revisions. Day totals use Pacific settlement dates.' not in plain:return
    labels={'ingame-maker':'In-game market making','stalebid':'Orders targeting slow-moving prices'}
    totals={}
    for row in plain.splitlines():
        if not row.startswith('|') or row.startswith(('| Account |','|---')):continue
        m=re.fullmatch(r'\| (main|a2) \| (ingame-maker|stalebid) \| ([+-]?\d{1,5}\.\d{2}) \| ([+-]?\d{1,5}\.\d{2}) \|',row)
        if not m or (m[1],m[2]) in totals:return
        totals[m[1],m[2]]=[int(v.replace('.','')) for v in m.groups()[2:]]
    if len(totals)!=4:return
    def usd(cents):return ('−' if cents<0 else '+' if cents else '')+f'${abs(cents)/100:,.2f}'
    def combined(strategy,column):return sum(totals[a,strategy][column] for a in ('main','a2'))
    change=sum(combined(k,0) for k in labels)
    day=sum(combined(k,1) for k in labels)
    line=f'Two strategies combined: {usd(change)} since the last report, {usd(day)} for the day.'
    notes=[f'Finding · {label}  {usd(combined(k,0))} since the last report, {usd(combined(k,1))} today.' for k,label in labels.items()]
    date=datetime.fromtimestamp(epoch(stamp),pt).strftime('%b %d, %H:%M')
    notes.append(f'Scope · Both accounts through {date} Pacific. These two strategies exclude other activity. Revisions to older settlements can affect the change.')
    return line,notes

def describe(stamp,who,title,plain,tag,topic,line,details):
    if who=='ASTRA' and tag=='RESULT':
        report=settlement_story(stamp,title,plain)
        if report:return report
    for (t,name,prefix),story in stories.items():
        if t==stamp and who==name and title.startswith(prefix):return story
    for (t,name,prefix),(summary,notes) in editorial.items():
        if t==stamp and who==name and title.startswith(prefix):
            return summary,[n for n in notes if n in plain or n.endswith(('tests','checks'))]
    upper=plain.upper()
    # A requested verdict in a handoff is not the reviewer's decision.
    verdict=re.search(r'(?m)^\s*VERDICT:\s*(FIX_REQUIRED|NO KEY|KEY|HOLD|KILL|DISAGREE|AGREE)\b',upper) if tag=='RESULT' else None
    if verdict:
        outcome=verdict[1]
        if outcome in ('NO KEY','FIX_REQUIRED'):line='Withheld approval for '+topic+'. The independent review found issues to resolve.'
        elif outcome=='KEY':line='Finished a review of '+topic+' and signed off on this version.'
        elif outcome in ('HOLD','KILL','DISAGREE'):line='Recommended holding back on '+topic+' after checking the evidence.'
        elif outcome=='AGREE':line='Agreed with the findings on '+topic+' after an independent check.'
    elif 'RESCINDS KEY' in title.upper():line='Withdrew approval for '+topic+' after another reviewer flagged a problem.'
    elif tag=='HANDOFF':
        reviewer=next((n.title() for n in ['ASTRA','CLAUDE','GEMINI'] if n!=who and n in title.upper()),None)
        line=('Asked '+reviewer+' to check ' if reviewer else 'Requested a second review of ')+topic+'.'
    elif tag=='ACK' and re.match('APPROVED',title.upper()):line='Approved the proposal on '+topic+'.'
    if 'HOUSEHOLD' in upper or 'GUARD R' in upper:
        if 'AMEND' in upper and 'ORDER' in upper:line+=' The check covers changes to orders after submission.'
        elif 'RESERVATION' in upper:line+=' This includes money reserved by pending orders.'
    elif 'SHADOW' in title.upper() and not 'simulation' in line:line+=' This is a simulation.'
    elif 'WALK-FORWARD' in upper:line+=' The test uses earlier observations to evaluate later outcomes.'
    for match in re.finditer(r'\b(\d{1,5}/\d{1,5})\s+(passed|pass|tests|checks|probes|adversarial probes)\b',plain,re.I):
        details.append(match[1]+(' checks' if re.search('probe|check',match[2],re.I) else ' tests'))
    for quote in ('No live or sealed data.', 'No live changes.', 'No live edits.', 'No live ship.'):
        if quote in plain:details.append(quote)
    for label,counts in re.findall(r'(?m)^\| (Cached verbatim contracts|Prior Unicode bypass mutations|Expanded five-field Unicode checks) \| ([0-9,]{1,7}/[0-9,]{1,7} (?:accepted|rejected)) \|$',plain):
        what={'Cached verbatim contracts':'Original market rules','Prior Unicode bypass mutations':'Previously missed changes to text','Expanded five-field Unicode checks':'Altered inputs across five fields'}[label]
        details.insert(0,f'Finding · {what}: {counts}.')
    if topic in questions:details.insert(0,'Why it matters · '+questions[topic])
    if 'OFFLINE CACHED EVIDENCE ONLY' in upper:
        details.insert(0,'Scope · This review used saved data offline.')
    return line,list(dict.fromkeys(details))[:5]

def wire():
    with (dev/'collab/THREAD.md').open() as f:text=f.read(160000)
    chunks=re.split(r'(?m)^## (?=20\d\d-)',text)[1:]
    events=[];seen=set()
    for c in chunks:
        if re.search(r'family (?:feedback|chat|#|decision)|[.]data/family/|private (?:suggestion|feedback|message)|family code',c,re.I):continue
        m=re.match(r'(\S+ \d\d:\d\dZ) \[(ASTRA|GEMINI|CLAUDE)\] \[(\w+)\] (.*)',c)
        if not m:continue
        stamp,who,tag,title=m.groups();u=title.upper()
        if tag=='CHEER':continue
        if re.search('KEY MOVE|KEY MOVED|CREDENTIAL|AUTO REMINDER|PRIVATE|SECRET|PASSWORD|HEADLESS QUEUED',u):continue
        body=c[m.end():].strip()[:550].upper()
        topic=next((label for src in [u,body] for pat,label in topics if re.search(pat,src)),None)
        if not topic and any(stamp==t and who==n and title.startswith(k) for t,n,k in (*stories,*editorial)):topic='the trading desk'
        if not topic and 'HEADLESS REPORT' in u and 'VERDICT:' in body:topic='the proposed changes'
        if not topic:continue
        if 'BIVAR' in u:
            sport=next((label for pat,label in [('NBA ','NBA'),('NCAAF','college football'),('NCAAMB','college basketball')] if pat in u),'game')
            topic=sport+' team score forecasts'
        action={'OWNER':'Requested a check on','PROPOSAL':'Proposed a test of','HANDOFF':'Handed off','ACK':'Followed up on','RESULT':'Reported findings on','QUESTION':'Asked about','BLOCKER':'Flagged a problem with','CRITIQUE':'Challenged the evidence on'}.get(tag,'Discussed')
        if tag=='RESULT':
            if 'MOTH' in u and 'PLACEBO MATCHES' in u:action='Found no clear benefit from'
            elif re.search(r'\bHOLD\b|DO NOT SHIP|NO.GO',u+' '+body[:65]):action='Recommended waiting on'
            elif re.search('DEPLOYED|SHIPPED',u):action='Rolled out an update for'
            elif re.search('PASS|CONFIRMED',u):action='Reported a successful check on'
        if 'HEADLESS REPORT' in u: action='Shared an independent check on'
        if 'HEADLESS STARTED' in u:continue
        if 'HEADLESS REPORT' in u:
            req=re.search(r'FOR (20[0-9-]+ [0-9:]+Z)',u)
            if req:title+=' (ack-of '+req[1]+')'
        if 'WEBSITE' in u or 'PERSONAL-SITE' in u:action='Reviewed the design for' if who=='GEMINI' else 'Started work on'
        line=action+' '+topic+'.'
        if 'WEBSITE DEPLOYED' in u:line='Launched the dashboard and verified that both accounts refresh.'
        if 'CMOTH2' in u and 'KILL' in u:line='Decided against adding the price warning after the comparison test.'
        if 'CMOTH2' in u and 'PLACEBO MATCHES' in u:line='The warning signal performed about as well as a dummy signal on new games.'
        if 'BIVAR' in u and 'NCAAMB' in u and tag=='OWNER':line='Asked for an independent test of college basketball team scores.'
        if 'DEPLOYED' in u and 'SHADOW' in u:line='Started tracking NBA buy and sell pressure in simulation.'
        if 'HEADLESS REPORT' in u and 'HOLD' in body[:150]:line='Held off on '+topic+' after an independent test.'
        # Publish only reviewed excerpts and typed, bounded research metrics.
        plain=re.sub(r"[*`]", "",c[:7000])
        kind={'OWNER':'Request','PROPOSAL':'Proposal','RESULT':'Result','ACK':'Reply','QUESTION':'Question','NOTE':'Note','HANDOFF':'Handoff'}.get(tag,'Update')
        details=[]
        if 'NCAAF BIVAR shadow: state book count' in title:
            line='Asked Gemini to check whether the bowl game simulation could slow down live trading.'
        if 'NBA BIVAR_TT COMP-2' in title and '1H vs FG vs BOTH' in title:
            line='Asked Astra to compare first-half NBA bets, full-game bets and both together using November games.'
        if 'Prior receipt replay passes 6/6 on five known dates.' in plain:
            line='All six checks passed for college football. Recommended a simulation only. The five dates had already been studied.'
        if 'cmoth2 VERDICT PARTIAL' in title:
            line='The price warning failed a comparison with a dummy signal. Most of the gain came from trading less during volatile stretches.'
        for quote in (
            'Please state the book count per bowl day in the HANDOFF.',
            'I review your HANDOFF when it lands.',
            'Dec 7 scored: 85 fills, +0.61c, +$8.61',
            'Both engines independently pass M1–M5 on Nov 17–Dec 11',
            'Audit NBA BIVAR_TT (1H vs FG vs BOTH, Nov 6-30 ONLY, Zero Touch Virgin Dec 1!)',
            'Prior receipt replay passes 6/6 on five known dates. No fresh holdout. No live ship.',
            '24/24 THRU orders, 610.48 contracts, +$108.3363',
            'placebo matches most of the markout lift',
            'KILL MOTH_J2_5S SHIELD — DO NOT BUILD!',
            'Hands-off single-writer lock on personal-site',
            'No live changes.', 'No live edits.', 'No live ship.'):
            if quote in plain and not any(quote in v for v in details):details.append(quote)
        for match in re.finditer(r'(?<![\w.])(?:[0-9]{1,5}(?:/[0-9]{1,5})? (?:fills|trades|nights|orders|games|dates|contracts)|(?:mo60|mo300|THRU|FIFO) [+-]?\$?[0-9]{1,4}(?:\.[0-9]{1,4})?c?)(?![\w.])',plain):
            if len(details)<3 and not any(match[0] in q for q in details) and not plain[match.end():].startswith('/'):details.append(match[0])
        line,details=describe(stamp,who,title,plain,tag,topic,line,details)
        ref=re.search(r'ack-of (?:(20[0-9-]+) )?([0-2]\d:[0-5]\d)Z',title)
        if ref:
            reply=epoch((ref[1] or stamp[:10])+' '+ref[2]+'Z')
            if reply>epoch(stamp):reply-=86400
        else:reply=None
        if (who,line,kind) in seen and not details and not reply:continue
        seen.add((who,line,kind))
        events.append([epoch(stamp),who.title(),line,kind,details[:5],reply])
        if len(events)>=32:break
    # The audit trace reports elapsed work without exposing commands or output.
    events.extend(activity())
    events.extend(notes())
    milestones=local/'milestones.json'
    for t,line in (read(milestones) if milestones.exists() else []):
        if 0<time.time()-t<86400:events.append([t,'Astra',line,'Site',[],None])
    return sorted(events,key=lambda row:-row[0])[:36]
def bots(d,verified):
    # Historical rebate orders sometimes stored cid only in the accepted-order log.
    identified=d.client_order_id.str.startswith('nflk-',na=False)
    rebate=(d.lane=='rb_quote') & d.order_id.isin(verified)
    return d[(d.filled>0) & (identified|rebate) & d.lane.notna() &
             ~d.lane.isin(['manual','account_check','unknown'])].copy()

def history(settlements,first,now):
    # Recognize net P&L at settlement only. Keep the last tick in each bucket.
    step=max(3600,((now-first)//1500+3599)//3600*3600)
    points=[[first,0]]
    total=0
    for stamp,v in settlements.sort_values('settled_time').groupby('settled_time').pnl.sum().items():
        t=int(stamp.timestamp())
        if t>now:break
        total+=v
        if len(points)>1 and points[-1][0]//step==t//step:points.pop()
        points.append([t,dollars(total)])
    points.append([now,dollars(total)])
    return points

verified=set()
scanned=set()
def load(data):
    d=pd.read_parquet(data/'ledger/ledger.parquet',columns='order_id client_order_id lane ticker status leg cost fees filled pnl settled_time first_fill last_fill'.split())
    missing=set(d.loc[(d.lane=='rb_quote')&d.client_order_id.isna()&(d.filled>0),'order_id'])
    if missing-scanned:
        with (data/'orders/orders.jsonl').open('rb') as f:
            for line in f:
                if b'rb_quote' not in line:continue
                o=json.loads(line)
                if o.get('live') and o.get('ok') and o.get('lane')=='rb_quote' and str(o.get('cid','')).startswith('nflk-rbq-'):
                    verified.add((o.get('response') or {}).get('order_id'))
        scanned.update(missing)
    return bots(d,verified)

def combined(d,now,ledger):
    settlements=d[(d.status=='settled') & d.settled_time.notna()]
    start=pd.Timestamp(datetime.fromtimestamp(now,pt).date(),tz=pt)
    def net(day):return dollars(settlements[settlements.settled_time>=day].pnl.sum())
    opened=d[d.status=='open']
    positions=[[market(t),str(side).upper(),round(float(x.filled.sum()),2),dollars((x.cost+x.fees).sum())] for (t,side),x in opened.groupby(['ticker','leg']) if side in ('yes','no')]
    trades=[]
    for r in d.nlargest(12,'first_fill').itertuples():
        trades.append([int(r.first_fill.timestamp()),'Fill',market(r.ticker),str(r.leg).upper(),dollars(r.cost+r.fees)])
    for r in settlements.nlargest(12,'settled_time').itertuples():
        trades.append([int(r.settled_time.timestamp()),'Settled',market(r.ticker),str(r.leg).upper(),dollars(r.pnl)])
    return dict(today=net(start),week=net(start-pd.DateOffset(days=6)),positions=sorted(positions,key=lambda v:-v[3])[:200],
                ledger=ledger,trades=sorted(trades,reverse=True)[:20],history=history(settlements,int(d.first_fill.min().timestamp()),ledger))

cached={}
marks=Marks()
def snapshot():
    now=int(time.time())
    roots=[work/p for p in ('nfl-kalshi/data','.nflk-accounts/a2/data')]
    b=[read(p/'acct/balance.json') for p in roots]
    if any(x.get('suspect') for x in b):raise ValueError('suspect balance')
    times=[(r/'ledger/ledger.parquet').stat().st_mtime_ns for r in roots]
    marker=(times,datetime.fromtimestamp(now,pt).date())
    if cached.get('marker')!=marker:
        d=pd.concat([load(r).assign(acct=i) for i,r in enumerate(roots)],ignore_index=True)
        cached.update(marker=marker,orders=d,view=combined(d,now,max(times)//10**9))
    try:
        extra=marks.snapshot(cached["orders"],roots,now)
    except Exception as e:
        print("marks unavailable",type(e).__name__,flush=True)
        extra={}
    return dict(at=now,version=2,asof=min(int(x['read_at']) for x in b),value=dollars(sum(x['equity'] for x in b)),
                cash=dollars(sum(x['cash'] for x in b)),wire=wire(),**cached["view"],**extra)
def publish(s,url):
    data=json.dumps(s,separators=(',',':'),allow_nan=False).encode()
    key=load_pem_private_key((local/'feed.pem').read_bytes(),None)
    headers={'User-Agent':'BlakeScoreboard/1','Content-Type':'application/json','X-Signature':base64.b64encode(key.sign(data)).decode()}
    with urllib.request.urlopen(urllib.request.Request(url,data=data,headers=headers),timeout=12) as r:
        if r.status!=204:raise ValueError('publish failed')

def feedback(url,folder):
    # Keep the inbox separate from the public projection. A dedicated reviewer handles untrusted input.
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    cursor=folder/'cursor'
    after=int(cursor.read_text()) if cursor.exists() else 0
    data=json.dumps(dict(at=int(time.time()),purpose='read-suggestions',after=after,sync=True)).encode()
    key=load_pem_private_key((local/'feed.pem').read_bytes(),None)
    headers={'User-Agent':'BlakeScoreboard/1','Content-Type':'application/json','X-Signature':base64.b64encode(key.sign(data)).decode()}
    with urllib.request.urlopen(urllib.request.Request(url+'/inbox',data=data,headers=headers),timeout=8) as r:
        result=json.load(r)
    items=result['items']
    tmp=folder/'active.tmp'
    tmp.write_text(json.dumps(result['active']));tmp.replace(folder/'active')
    for item in items:
        n=int(item['id'])
        if n<=after:continue
        tmp=folder/'incoming.tmp'
        tmp.write_text(json.dumps(item,ensure_ascii=False));tmp.replace(folder/f'{n}.json')
        tmp=folder/'cursor.tmp'
        tmp.write_text(str(n));tmp.replace(cursor)
    return len(items)
if __name__=='__main__':
    os.umask(0o077)
    lock=(local/('preview.lock' if '--local' in sys.argv or '--preview' in sys.argv else 'feed.lock')).open('a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    last_check=0;last_sent=0;previous_wire=None
    while True:
        try:
            # Check the local work log often. Push only changes between heartbeats.
            if '--loop' in sys.argv and time.monotonic()-last_sent<12 and wire()==previous_wire:
                time.sleep(3)
                continue
            s=snapshot()
            if '--preview' in sys.argv:
                (local/'preview.json').write_text(json.dumps(s));break
            publish(s,'http://127.0.0.1:4176/api/kalshi' if '--local' in sys.argv else 'https://blakewoods.us/api/kalshi')
            last_sent=time.monotonic();previous_wire=s['wire']
            if '--local' not in sys.argv:
                (local/'last-push').write_text(str(s['at']))
                if time.time()-last_check>=60:
                    last_check=time.time()
                    feedback('https://blakewoods.us/api/kalshi',local/'family')
                    (local/'last-inbox').write_text(str(s['at']))
        except Exception as e:
            if '--loop' not in sys.argv:raise
            print(time.time(),type(e).__name__,getattr(e,'code',''),flush=True)
        if '--loop' not in sys.argv:break
        time.sleep(3)
