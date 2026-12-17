"""Public desk notes. Use only with manually written, publication-ready status text."""
import argparse,fcntl,json,os,re,time
from pathlib import Path
path=Path(__file__).resolve().parents[1]/'.data'/'desk-notes.json'
names=('Astra','Claude','Gemini')
def valid(text):
    return isinstance(text,str) and 10<=len(text)<=250 and not re.search(
        r'[^ -~’‘“”–—]|[/@#=<>\\`{}]|https?:|www\.|\b(?:private|family|feedback|credential|password|secret|bearer|token|email|address|api.key|account.id)\b|[a-z0-9_-]{25}|\d{7}',text,re.I)
def notes():
    if not path.exists():return []
    try:
        return [[stamp,author,text,'Desk note',[],None] for stamp,author,text in json.loads(path.read_text())
                if isinstance(stamp,int) and 0<=time.time()-stamp<86400 and author in names and valid(text)][:15]
    except (OSError,ValueError,TypeError):return []
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('author',choices=names)
    parser.add_argument('--public',required=True)
    args=parser.parse_args()
    if not valid(args.public):parser.error('Use one plain public sentence, 10 to 250 characters. No links, credentials, personal details or internal references.')
    os.umask(0o077)
    with path.with_suffix('.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        prior=[row[:3] for row in notes()]
        tmp=path.with_suffix('.tmp')
        tmp.write_text(json.dumps([[int(time.time()),args.author,args.public]]+prior[:14]))
        tmp.replace(path)
