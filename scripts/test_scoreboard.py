import unittest
import pandas as pd
from scoreboard import bots,history

class History(unittest.TestCase):
    def test_manual_and_unverified_never_count(self):
        cols='lane client_order_id order_id filled pnl'.split()
        d=pd.DataFrame([['manual','nflk-test','1',1,10000],['account_check','nflk-other','2',1,500],
                        ['nowcast','nflk-now-1','3',1,5],['manual','external','4',1,-100],
                        ['rb_quote',None,'5',1,-2],['rb_quote',None,'6',1,100],['host',None,'7',1,400]],columns=cols)
        d['settled_time']=pd.Timestamp('2026-11-01T04:00Z')
        result=bots(d,{'5'})
        self.assertEqual(result.order_id.tolist(),['3','5'])
        points=history(result,1793400000,1793700000)
        self.assertEqual(points[0][1],0)
        self.assertEqual(points[-1][1],3)
        self.assertTrue(all(len(p)==2 for p in points))
    def test_work_log(self):
        from scoreboard import describe
        from desk_note import valid
        self.assertTrue(valid('Replaying eight Sundays to compare drawdowns.'))
        for note in ['private suggestion 3', 'Family feedback was sent.', 'see https://example.org', 'me@example.org', 'token=DO_NOT_PUBLISH']:
            self.assertFalse(valid(note))
        line,details=describe('','Astra','guard','VERDICT: NO KEY secret-file 29/30 checks','RESULT','exposure limits','',[])
        self.assertIn('Withheld',line)
        self.assertNotIn('secret-file',line)
        self.assertEqual(details[1:],['29/30 checks'])
        self.assertTrue(details[0].startswith('Why it matters'))
        self.assertNotIn('secret-file',' '.join(details))
    def test_request_is_not_approval(self):
        from scoreboard import describe
        headline,_=describe('','GEMINI','ASTRA audit','Review requested. VERDICT: KEY abc','HANDOFF','markets','',[])
        self.assertEqual(headline,'Asked Astra to check markets.')
        headline,details=describe('','ASTRA','Review','Report\nVERDICT: FIX_REQUIRED\n445/445 tests','RESULT','market rule readers','',[])
        self.assertIn('Withheld approval',headline)
        self.assertIn('445/445 tests',details)
        self.assertTrue(any(n.startswith('Why it matters') for n in details))
    def test_reports_only_complete_combined_rows(self):
        from scoreboard import settlement_story
        def report(rows):
            return settlement_story('2026-12-14 04:51Z','Dec 20 settlement research update',
                'Ledger changes in USD include revisions. Day totals use Pacific settlement dates.\n'+'\n'.join(rows))
        rows=[f'| {account} | {strategy} | +0.01 | -0.02 |' for account in ('main','a2') for strategy in ('ingame-maker','stalebid')]
        self.assertIsNone(report(rows[:3]))
        self.assertIsNone(report(rows+[rows[0]]))
        line,notes=report(rows)
        self.assertIn('+$0.04',line)
        self.assertIn('−$0.08',line)
        self.assertNotIn('main',' '.join(notes))
if __name__=='__main__':unittest.main()
