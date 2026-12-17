import unittest
from unittest.mock import patch
import pandas as pd
import marks
from bid_history import grid


def ledger():
    t=pd.Timestamp('2026-12-12T12:22:00Z')
    return pd.DataFrame([dict(order_id='1',ticker='a',leg='no',filled=1849.,cost=469.7229,
                              fees=22.5868,first_fill=t,last_fill=t,status='open',
                              settled_time=pd.NaT,pnl=float('nan')),
                         dict(order_id='2',ticker='b',leg='yes',filled=2.,cost=.7,fees=.02,
                              first_fill=t,last_fill=t,status='settled',
                              settled_time=t+pd.Timedelta('1min'),pnl=1.28)])


class MarkedEarnings(unittest.TestCase):
    def test_bid_sides_empty_and_missing(self):
        self.assertEqual(marks.bid('yes',.2,.7),.2)
        self.assertEqual(marks.bid('no',.2,.7),.3)
        self.assertEqual(marks.bid('yes',0,1),0)
        self.assertEqual(marks.bid('no',0,1),0)
        with self.assertRaises(ValueError):
            marks.bid('no',0,1.2)
        with patch.object(marks.candles,'get',return_value={'markets':[]}):
            with self.assertRaises(ValueError):
                marks.live_quotes(['a'])

    def test_palo_loss_recognized_once(self):
        d=ledger()
        self.assertEqual(marks.current(d,{'a':(.98,.99)}),-472.54)
        d.loc[0,['status','settled_time','pnl']]=['settled',pd.Timestamp('2026-12-17T14:00:38Z'),-492.3097]
        ts=[int(pd.Timestamp('2026-12-'+t+'Z').timestamp()) for t in
            ('12T12:00','12T13:00','12T23:00','13T00:00','17T14:00','17T15:00')]
        def read(t):
            return dict(through=ts[-1],rows=[[ts[1],.78,.85],[ts[2],.98,.99],[ts[4],0,1]])
        points=marks.reconstruct(d,ts,[],read)
        self.assertEqual([v for _,v in points],[0,-213.68,-472.54,-472.54,-491.03,-491.03])
        self.assertEqual(marks.current(d,{}),points[-1][1])

    def test_no_future_prices_or_missing_mark_as_zero(self):
        d=ledger()
        t=int(d.first_fill.min().timestamp())+3600
        self.assertEqual(marks.reconstruct(d,[t],[],lambda _:dict(through=t+1,rows=[[t+1,.9,.95]])),[])

    def test_refresh_independent_of_ledger_and_quote_outage(self):
        d=ledger()
        t=int(d.first_fill.min().timestamp())+1800
        m=marks.Marks()
        m.hour=(t-60)//3600*3600
        m.history=[[t-300,2]]
        with patch.object(marks,'live_quotes',side_effect=[{'a':(.98,.99)},{'a':(0,1)},TimeoutError(),TimeoutError()]):
            self.assertEqual(m.snapshot(d,[],t)['marked'][-1][1],-472.54)
            self.assertEqual(m.snapshot(d,[],t+31)['marked'][-1][1],-491.03)
            self.assertEqual(m.snapshot(d,[],t+70)['bidAt'],t+31)
            self.assertEqual(m.snapshot(d,[],t+122),{})

    def test_grid_bounded(self):
        times=grid(1,20*365*86400)
        self.assertLess(len(times)+2,2500)
        self.assertEqual(times,sorted(set(times)))
