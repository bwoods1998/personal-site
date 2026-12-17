"""Make a dated, allowlisted reference for private chat. Review before deploying."""
import json,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def build(source):
    fields='name status kind what cap why_sized first_day last_day outcomes won lost net worst_day days days_up'.split()
    result={k:source[k] for k in ('as_of','basis','kinds')}
    result['cards']=[{k:c[k] for k in fields} for c in source['cards']]
    if re.search(r'https?://|www\.|@|[/~]home|\bKX[A-Z]+-|[a-zA-Z0-9_-]{35,}',json.dumps(result)):raise ValueError('check source')
    return result
if __name__=='__main__':
    src=root.parent/'.nflk-dev/factory/CLAUDE_BG/chat_facts/cards.json'
    (root/'lib/chat-guide.json').write_text(json.dumps(build(json.loads(src.read_text())),ensure_ascii=False,indent=2,allow_nan=False)+'\n')
