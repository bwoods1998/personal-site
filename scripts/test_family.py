import unittest,tempfile
from pathlib import Path
from unittest.mock import patch
import family as f
class Test(unittest.TestCase):
    def test_reply_context(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)):
            (f.inbox/'1').mkdir()
            f.save(f.inbox/'1/review.json',dict(thread=1,responses={'Gemini':'First reply'},
                update1=dict(status='Progress',tables=['old']),update2=dict(status='Progress',tables=['later']),
                decision=dict(status='Testing',action='Earlier'),outcome=dict(status='Testing',tables=['final'])))
            def selected(message,thread=1):
                item=dict(id=2,thread=thread,parent=1,message='#1 '+message+'private')
                return f.referenced_reply(item,f.context(item))
            self.assertEqual(selected('On the “Progress 1” update: ')['finding']['tables'],['old'])
            self.assertEqual(selected('On the “Testing” decision: ')['finding']['action'],'Earlier')
            self.assertEqual(selected('')['finding']['tables'],['final'])
            self.assertEqual(selected('Gemini, '),dict(agent='Gemini',reply='First reply'))
            self.assertIsNone(selected('On the “Progress 8” update: '))
            self.assertIsNone(selected('',thread=2))
            f.save(f.inbox/'active',[])
            self.assertIsNone(selected(''))

    def test_thread(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)),patch.object(f,'notify_team') as team,patch.object(f,'deliver') as deliver,patch.object(f,'push',return_value='delivered') as ntfy,patch.object(f,'invoke') as model,patch.object(f,'facts',return_value={'net':15.75}),patch('chat_evidence.card',return_value='Test evidence'):
            def reply(name,prompt):
                if 'QUALITY CHECK' in prompt:return '{"Claude":[],"Gemini":[],"Astra":[]}'
                return '{"topic":"price history","reply":"Review fees first."}' if name=='Claude' else 'Use the ledger for fee checks.'
            model.side_effect=reply
            file=f.inbox/'1.json';f.save(file,dict(id=1,at=1,thread=1,message='private input'))
            f.process(file);f.process(file)
            self.assertEqual(4,model.call_count)
            self.assertTrue(all('15.75' in c.args[1] for c in model.call_args_list))
            team.assert_called_once();ntfy.assert_called_once();self.assertEqual([x.args[1] for x in deliver.call_args_list],['evidence','review'])
            self.assertIn('#thread-1-msg-1-review',ntfy.call_args.args[1])
            self.assertNotIn('Review fees',str(ntfy.call_args))
            self.assertNotIn('private input',str(ntfy.call_args))
            f.save(f.inbox/'1/decision.json',dict(status='Testing',action='Reconcile fees',why='Confirm net results'))
            f.process(file);f.process(file)
            self.assertEqual(ntfy.call_count,2)
            self.assertIn('#thread-1-msg-1-decision',ntfy.call_args.args[1])
            f.save(f.inbox/'1/outcome.json',dict(status='Implemented',action='Confirmed fee totals',why='Ledger verified'))
            f.process(file)
            self.assertEqual(ntfy.call_count,3)
            self.assertIn('#thread-1-msg-1-outcome',ntfy.call_args.args[1])
            file=f.inbox/'2.json';f.save(file,dict(id=2,at=2,thread=1,parent=1,message='#1 What about December?'))
            f.process(file)
            self.assertIn('Confirmed fee totals',model.call_args.args[1])
            self.assertIn('Reconcile fees',model.call_args.args[1])
            self.assertIn('Review fees first.',model.call_args.args[1])
            self.assertNotIn('private input',model.call_args.args[1])
            self.assertIn('Chat',ntfy.call_args.args[0])
            f.save(f.inbox/'active',[1])
            f.save(f.inbox/'2/decision.json',dict(status='Testing',action='test',why='test'))
            f.process(file)
            self.assertEqual(ntfy.call_count,4)
            self.assertFalse(f.context(dict(id=3,thread=3)))

    def test_decision_during_model_outage(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)),patch.object(f,'notify_team') as team,patch.object(f,'deliver') as deliver,patch.object(f,'push',return_value='ping') as push,patch.object(f,'facts',return_value=None),patch.object(f,'invoke',side_effect=TimeoutError):
            file=f.inbox/'1.json'
            f.save(file,dict(id=1,at=1,thread=1,message='private question'))
            f.process(file)
            team.assert_called_once()
            f.save(f.inbox/'1/decision.json',dict(status='Results checked',action='Compared two dates',why='Same period'))
            f.process(file);f.process(file)
            self.assertEqual(deliver.call_args.args[1],'decision')
            push.assert_called_once()
            self.assertNotIn('private question',str(team.call_args))

    def test_table_limits_and_ratios(self):
        table=dict(caption='Open cost',columns=['Limit','Net'],rows=[['$25 / $150',-10]])
        data=dict(action='First week',why='Test',tables=[table])
        self.assertEqual(f.update_payload('update1',data),dict(status='Progress',**data))
        self.assertRaises(ValueError,f.clean,'private /home/example')
        self.assertRaises(ValueError,f.clean,'private https://example.com')
        self.assertRaises(ValueError,f.update_payload,'update1',dict(data,tables=[dict(table,rows=[[1]])]))

class HistoryTest(unittest.TestCase):
    def test_explicit_parent(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(f,'inbox',Path(tmp)):
            for n in range(1,10):
                folder=f.inbox/str(n)
                folder.mkdir()
                f.save(folder/'review.json',dict(thread=3 if n==3 else 1))
            self.assertEqual([1,2,6,7,8,9],[r['number'] for r in f.context(dict(id=10,thread=1,parent=2))])


class EvidenceTest(unittest.TestCase):
    def test_evidence_considers_the_end_of_a_long_message(self):
        import chat_evidence as evidence
        text='Some context. '*1000+'Compare last 2 weeks and check consistency.'
        with tempfile.TemporaryDirectory() as tmp,patch.object(evidence,'work',Path(tmp)), \
             patch.object(evidence,'load',return_value=evidence.pd.DataFrame({'example':[1]})), \
             patch.object(evidence,'summarize',return_value={}) as summary, \
             patch.object(evidence,'consistency',return_value='') as study:
            for root in ('nfl-kalshi/data','.nflk-accounts/a2/data'):
                ledger=Path(tmp)/root/'ledger'
                ledger.mkdir(parents=True)
                (ledger/'ledger.parquet').touch()
            evidence.evidence(text)
            self.assertEqual(summary.call_args.args[2],text)
            study.assert_called_once_with(text)

    def test_ledger_dates(self):
        from chat_evidence import summarize,pd,pt
        now=pd.Timestamp('2026-12-13 12:00',tz=pt)
        d=pd.DataFrame(dict(first_fill=[now-pd.Timedelta(days=32)]*4,
            settled_time=[now-pd.Timedelta(days=i) for i in [7,1,0]]+[pd.NaT],
            status=['settled']*3+['open'],pnl=[10,-6,50,0],cost=[1,6,2,4],fees=[0,0,0,0.1]))
        z=summarize(d,now)
        self.assertEqual(z['open_cost'],4.1)
        self.assertEqual(z['today_partial_net'],50)
        self.assertEqual(z['complete_days'][0],dict(start='2026-12-06',end='2026-12-12',days=7,positive=1,flat=5,net=4,worst=-6,without_best=-6,drawdown=-6,fees=0,filled_orders=2))
        d['ticker']=['KXNBA3D-X','KXNBA3D-PRIVATE','PRIVATE','PRIVATE']
        from chat_evidence import card
        report=card(summarize(d,now))
        self.assertIn('NBA triple-doubles',report)
        self.assertNotIn('PRIVATE',report)
        self.assertIn('2026-12-12 (worst day)',report)
    def test_carry(self):
        from chat_evidence import summarize,card,pd,pt
        now=pd.Timestamp('2026-12-13 12:00',tz=pt)
        old=now-pd.Timedelta(days=2)
        d=pd.DataFrame(dict(first_fill=[old,now,now,old],settled_time=[now,now,pd.NaT,pd.NaT],
            ticker=['KXOPENSOURCESHARE-X','PRIVATE-X','PRIVATE-Y','PRIVATE-Z'],
            status=['settled']*2+['open']*2,pnl=[-20,7,0,0],cost=[20,5,3,4],fees=[0,0,.1,.2]))
        z=summarize(d,now)
        s=z['today_by_order_start']
        self.assertEqual((z['today_partial_net'],s['first_filled_earlier'],s['first_filled_today']),(-13,-20,7))
        self.assertEqual((z['open_cost'],s['open_cost_first_filled_today']),(7.3,3.1))
        self.assertIn('Open-source AI share',card(z))
        self.assertNotIn('PRIVATE',card(z))
    def test_separate_study(self):
        from chat_evidence import consistency
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            rows=[dict(cap=k,days=1,up=1,flat=0,net=1,openCost=0) for k in (0,25,50,100)]
            data=dict(code='bc52c17c156ff45595b2634aff331961883c5e676715fbbe7929bbbfe1cb58b8',first='2025-11-02',last='2025-11-02',results=rows)
            f.save(p/'consistency-latest.json',data)
            self.assertIn('Forward paper trial',consistency('steady',p))
            self.assertEqual('',consistency('Which bot?',p))
            rows[0]['net']='raw input'
            f.save(p/'consistency-latest.json',data)
            self.assertEqual('',consistency('steady',p))
    def test_activity_is_recent_public_and_bounded(self):
        now=f.time.time()
        with patch('scoreboard.wire',return_value=[[now-100000,'Claude','Old','Result'],[now-10,'Astra','Trace','Running'],[now-100,'Gemini','Compared dates','Result',['unused'],None]]):
            rows=f.project_activity()
            self.assertEqual([r['headline'] for r in rows],['Compared dates'])
            self.assertNotIn('unused',str(rows))

    def test_natural_comparison_and_attribution(self):
        from chat_evidence import summarize,requested,pd,pt,card,date
        now=pd.Timestamp('2026-12-15 10:00',tz=pt)
        text='December 6th to the 8th compared with the 8th–14th'
        self.assertEqual(requested(text,now.date()),[(date(2026,12,6),date(2026,12,8)),(date(2026,12,8),date(2026,12,14))])
        self.assertEqual(requested('between Dec 6th and the 8th',now.date()),[(date(2026,12,6),date(2026,12,8))])
        d=pd.DataFrame(dict(first_fill=[now-pd.Timedelta(days=42)]*2,settled_time=[now-pd.Timedelta(days=7)]*2,
            status=['settled']*2,pnl=[12,-2],cost=[1,2],fees=[0,0],ticker=['KXNBA3D-PRIVATE','OTHER-PRIVATE']))
        result=summarize(d,now,text)
        self.assertIn('overlap',card(result))
        self.assertNotIn('PRIVATE',card(result))
        self.assertEqual(result['complete_days'][0]['top_series']['rest'],-2)
        self.assertIn('Earlier dates cannot be verified',card(summarize(d,now,'last 6+ months')))
        self.assertLessEqual(len(card(result)),2500)

    def test_bounded_request(self):
        from chat_evidence import requested,date
        t=date(2026,12,13)
        self.assertEqual(requested('Nov 9–21 vs 2026-11-22 to 2026-12-12',t),[(date(2026,11,22),date(2026,12,12)),(date(2026,11,9),date(2026,11,21))])
        self.assertFalse(requested('Feb 30-31 or Dec 1-13 or last 900 days',t))
        self.assertEqual(requested('last 2 weeks',t),[(date(2026,11,29),date(2026,12,12))])
if __name__=='__main__':unittest.main()
