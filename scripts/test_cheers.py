from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import tempfile,cheers
class RelayTest(TestCase):
    def test_counter_batch(self):
        with tempfile.TemporaryDirectory() as path,patch.object(cheers,'office',Path(path)),patch.object(cheers,'state',Path(path)/'counts'),patch.object(cheers.subprocess,'run') as send:
            (Path(path)/'THREAD.md').write_text('')
            self.assertRaises(ValueError,cheers.relay,['injected',0,0,0],500)
            self.assertFalse(cheers.relay([0]*4,500))
            self.assertTrue(cheers.relay([0,2,0,0],500))
            self.assertIn(cheers.choices[1],send.call_args.args[0][-1])
            self.assertFalse(cheers.relay([1,2,0,0],510))
            self.assertTrue(cheers.relay([1,2,0,0],810))
            self.assertNotIn(cheers.choices[1],send.call_args.args[0][-1])
            self.assertFalse(cheers.relay([1,2,0,0],1200))
            (Path(path)/'THREAD.md').write_text('[CHEER] Visitor cheers for Gemini, Claude and Astra (total 4)')
            self.assertTrue(cheers.relay([1,2,0,1],1250))
            self.assertEqual(send.call_count,2)
