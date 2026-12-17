"""Read-only aggregate audit. No message bodies, credentials, model calls or network."""
import json
from statistics import median
from family import inbox,read,acknowledgment
from chat_evidence import pt,datetime,work,load,pd,summarize,requested,card

def run():
    paths=[work/p for p in ('nfl-kalshi/data','.nflk-accounts/a2/data')]
    def versions():return [(p/'ledger/ledger.parquet').stat().st_mtime_ns for p in paths]
    start=versions()
    data=pd.concat([load(p) for p in paths],ignore_index=True)
    if start!=versions():raise ValueError('ledger changed, retry')
    active=read(inbox/'active')
    reviews=[];ack=[];asked=original=replayed=unavailable=0
    for n in active:
        path=inbox/str(n)/'review.json'
        if not path.exists():continue
        r=read(path);item=read(inbox/f'{n}.json')
        reviews.append(r)
        if acknowledgment(item['message']):ack.append(sum(map(len,r.get('responses',{}).values())))
        when=datetime.fromtimestamp(item['at']/1000,pt)
        windows={(str(a),str(b)) for a,b in requested(item['message'],when.date())}
        if not windows:continue
        asked+=1
        def covered(report):
            return windows.issubset({(p['start'],p['end']) for p in report.get('complete_days',[])})
        original+=covered(r.get('ledger',{}))
        # Test date coverage only. A current ledger cannot reproduce an earlier open book.
        report=summarize(data,when,item['message'])
        replayed+=covered(report)
        unavailable+=not covered(report) and any('Earlier dates' in c for c in report['coverage'])
        assert len(card(report).encode('utf-16-le'))<=5000
    report=dict(retained=len(active),threads=len({r['thread'] for r in reviews}),
        three_replies=sum(bool(r.get('reviewPublished')) and len(r.get('responses',{}))==3 for r in reviews),
        acknowledgments=len(ack),median_ack_reply_chars=median(ack) if ack else None,
        dated_requests=asked,original_windows=original,current_windows=replayed,limited_coverage=unavailable)
    for phase in ('review','decision'):
        v=[r[phase+'Published']-r['received']/1000 for r in reviews if r.get(phase+'Published')]
        report[phase]=dict(count=len(v),median_seconds=round(median(v)) if v else None)
    print(json.dumps(report))
if __name__=='__main__':run()
