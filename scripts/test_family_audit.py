"""Offline queue and conversation scenarios. All external calls replaced by fixtures."""
import concurrent.futures as futures
import json,tempfile,threading,unittest
from pathlib import Path
from unittest.mock import patch
import family as f
from chat_evidence import date,requested,card,datetime,pt

class Audit(unittest.TestCase):
    def test_incomplete_range_is_not_a_single_day(self):
        self.assertEqual(requested('2026-11-21 through 2026-12-15',date(2026,12,15)),[])

    def test_concurrent_intake_and_recovery(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)),patch.object(f,'facts',return_value=None),patch.object(f,'notify_team') as notify,patch.object(f,'review') as review,patch.object(f,'push',return_value='delivered'),patch.object(f,'deliver') as deliver:
            gate=threading.Event()
            started=threading.Event()
            def slow(item,folder,state):
                started.set()
                gate.wait(5)
                state['responses']={name:'Reviewed' for name in f.names}
                return True
            review.side_effect=slow
            for n in (1,2):
                f.save(f.inbox/f'{n}.json',dict(id=n,at=1,thread=n,message='Please compare these two scenarios'))
            with futures.ThreadPoolExecutor(max_workers=1) as pool:
                task=f.scan(pool,None)
                try:
                    self.assertTrue(started.wait(2))
                    self.assertEqual(notify.call_count,2)
                    self.assertFalse(task[1].done())
                    f.save(f.inbox/'2/decision.json',dict(status='Testing',action='Comparing two periods',why='Check repeatability'))
                    self.assertIs(f.scan(pool,task),task)
                    self.assertEqual(deliver.call_args.args[:2],(2,'decision'))
                    self.assertEqual(review.call_count,1)
                finally:gate.set()
                task[1].result()
                task=f.scan(pool,task)
                task[1].result()
                self.assertIsNone(f.scan(pool,task))
                self.assertEqual(review.call_count,2)
                self.assertEqual([c.args[1] for c in deliver.call_args_list],['decision','review','review'])

    def test_dated_follow_up_and_conversation_isolation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)):
            (f.inbox/'1').mkdir()
            f.save(f.inbox/'1/review.json',dict(thread=1))
            f.save(f.inbox/'1.json',dict(id=1,thread=1,at=datetime(2026,11,23,12,tzinfo=pt).timestamp()*1000,message='What happened yesterday?'))
            item=dict(id=2,thread=1,parent=1,message='#1 Show the evidence')
            self.assertIn('2026-11-22 to 2026-11-22',f.evidence_request(item))
            self.assertEqual(f.evidence_request(dict(item,thread=4)),item['message'])
            self.assertEqual(f.evidence_request(dict(item,message='What about today?')),'What about today?')
            f.save(f.inbox/'active',[2])
            self.assertEqual(f.evidence_request(item),item['message'])

    def test_old_subject_in_long_conversation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)):
            for n in range(1,30):
                (f.inbox/str(n)).mkdir()
                f.save(f.inbox/str(n)/'review.json',dict(thread=99 if n==6 else 1,topic='repeat orders' if n==7 else 'different',responses={'Astra':'Old response'}))
            rows=f.context(dict(id=30,thread=1,parent=29,message='#29 What happened with repeat orders? Compare #4 and #6.'))
            self.assertEqual([r['number'] for r in rows],[1,4,7,26,27,28,29])
            self.assertNotIn('responses',rows[1])

    def test_evidence_delivery_does_not_block_replies(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(f,'inbox',Path(tmp)),patch.object(f,'facts',return_value={'net':12}),patch('chat_evidence.card',return_value='Ledger summary'),patch.object(f,'notify_team'),patch.object(f,'review',return_value=True) as review,patch.object(f,'push',return_value='ok'),patch.object(f,'deliver') as deliver:
            p=f.inbox/'1.json'
            f.save(p,dict(id=1,at=1,thread=1,message='Show the evidence'))
            def answer(item,folder,state):
                state['responses']={a:'Replied' for a in f.names}
                return True
            review.side_effect=answer
            deliver.side_effect=[TimeoutError(),None,None]
            f.process(p)
            record=f.inbox/'1/review.json'
            state=f.read(record)
            self.assertIn('reviewPublished',state)
            self.assertNotIn('evidencePublished',state)
            state['evidenceRetry']=0
            f.save(record,state)
            f.process(p)
            self.assertEqual([c.args[1] for c in deliver.call_args_list],['evidence','review','evidence'])
            self.assertEqual(review.call_count,1)

    def test_calendar_and_receipt_bounds(self):
        today=date(2026,12,15)
        for text in ['November 22nd','Nov. 22','2026-11-22']:
            self.assertEqual(requested(text,today),[(date(2026,11,22),)*2])
        self.assertEqual(requested('yesterday',today),[(date(2026,12,14),)*2])
        self.assertTrue(f.acknowledgment('#5 Thanks team!'))
        self.assertFalse(f.acknowledgment('#5 Thanks, what did we learn?'))
        p=dict(start='2026-11-02',end='2026-11-05',days=4,positive=4,flat=0,net=1,fees=0,filled_orders=12,worst=0,drawdown=0,without_best=0)
        result=card(dict(basis='Example',complete_days=[p]*24,as_of='today',today_partial_net=0,open_cost=0))
        self.assertLessEqual(len(result),2500)
        self.assertIn('omitted',result)
