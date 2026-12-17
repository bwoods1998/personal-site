"""Relay only local, fixed cheers to the team. No visitor text or trade access."""
import json,subprocess,sys,time,urllib.request
from pathlib import Path
root=Path(__file__).resolve().parents[1]
choices=json.loads((root/'lib/cheers.json').read_text())
office=root.parent/'.nflk-dev/collab'
state=root/'.data/cheer-relay.json'

def relay(counts,now):
    if not isinstance(counts,list) or len(counts)!=len(choices) or not all(type(n) is int and 0<=n<10**12 for n in counts):
        raise ValueError('invalid cheer counters')
    prev=json.loads(state.read_text()) if state.exists() else {'counts':[0]*len(choices),'at':0}
    if now-prev['at']<300:return False
    delta=[n-m for n,m in zip(counts,prev['counts'])]
    if min(delta)<0 or not any(delta):return False
    # Use the cumulative total for idempotency across a crash after posting.
    title=f'Visitor cheers for Gemini, Claude and Astra (total {sum(counts)})'
    with (office/'THREAD.md').open() as f:recent=f.read(200000)
    if '[CHEER] '+title not in recent:
        lines=[f'{n} × “{text}”' for n,text in zip(delta,choices) if n]
        body='Encouragement from the public watch page. No task, change of priorities, or trade authorization.\n\n'+'\n'.join(lines)
        subprocess.run([sys.executable,str(office/'post.py'),'ASTRA','CHEER',title,'--body',body],check=True,timeout=10)
    tmp=state.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(counts=counts,at=now)))
    tmp.replace(state)
    return True

def collect():
    req=urllib.request.Request('https://blakewoods.us/api/kalshi/cheers',headers={'User-Agent':'BlakeScoreboard/1'})
    with urllib.request.urlopen(req,timeout=5) as r:
        data=json.load(r)
    if data.get('choices')!=choices:raise ValueError('cheer options differ')
    relay(data['counts'],int(time.time()))
