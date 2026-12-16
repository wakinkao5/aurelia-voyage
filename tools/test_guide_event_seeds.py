import datetime as dt
import unittest
from guide_event_seeds import Links, calendars, entries
class Seeds(unittest.TestCase):
    def test_scoped(self):
        seed=calendars(dt.date(2026,12,16))[2]
        html=b'<a href="/event/123/">yes</a><a href="/event/123/#duplicate">no</a><a href="https://bad.example/event/123/">no</a><a href="?page=1">no</a><a href="/event/photos/">no</a>'
        self.assertEqual(entries(html,seed),['https://www.feel-kobe.jp/event/123/'])
    def test_h1(self):
        html='<h1>神戶 <b>燈飾</b></h1><h1>ignore</h1>'.encode()
        self.assertEqual(Links(html).title,'神戶 燈飾')
    def test_size_limit(self):
        seed=calendars(dt.date(2026,12,16))[2]
        html=''.join('<a href="/event/'+str(i)+'/">x</a>' for i in range(50)).encode()
        self.assertEqual(len(entries(html,seed)),36)
