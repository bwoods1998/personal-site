"""Offline regression cases inspired by historical chat. All numbers are fixtures."""
import tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import family as f

class Depth(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder=Path(tmp.name)
        self.item=dict(id=2,thread=1,message='private original')
        self.state=dict(topic='Is the comparison repeatable?',responses={k:'Draft '+k for k in f.names})
        self.brief=dict(acknowledgment_only=False)

    def test_new_result_and_private_revision(self):
        f.save(self.folder/'decision.json',dict(status='Results checked',action='Code replay lost 8',why='Shared limits'))
        with patch.object(f,'invoke',side_effect=[
            '{"Claude":[],"Gemini":["inference"],"Astra":[]}',
            'The code lost 8 with shared limits.',
            '{"Claude":[],"Gemini":[],"Astra":[]}']) as model:
            self.assertTrue(f.verify_drafts(self.brief,self.item,self.state,self.folder))
            self.assertEqual([call.args[0] for call in model.call_args_list],['Claude','Gemini','Claude'])
            prompt=model.call_args_list[1].args[1]
            self.assertIn('Code replay lost 8',prompt)
            self.assertNotIn('private original',prompt)
            self.assertIn('lost 8',self.state['responses']['Gemini'])
            self.assertEqual(self.state['responses']['Claude'],'Draft Claude')

    def test_overlap_alone_after_revision_is_advisory(self):
        report='{"Claude":[],"Gemini":[],"Astra":["overlap"]}'
        with patch.object(f,'invoke',side_effect=[report,'A distinct example.',report]):
            self.assertTrue(f.verify_drafts(self.brief,self.item,self.state,self.folder))
            self.assertEqual(self.state['responses']['Astra'],'A distinct example.')

    def test_unresolved_claim_cannot_pass(self):
        report='{"Claude":["evidence"],"Gemini":[],"Astra":[]}'
        with patch.object(f,'invoke',side_effect=[report,'Still false',report,'Still false',report]):
            self.assertFalse(f.verify_drafts(self.brief,self.item,self.state,self.folder))
            self.assertEqual(self.state['qualityIssues'],{'Claude':['evidence']})

    def test_no_free_text_handoff(self):
        with patch.object(f,'invoke',return_value='{"Claude":[],"Gemini":["private original"],"Astra":[]}') as model:
            with self.assertRaises(ValueError):f.verify_drafts(self.brief,self.item,self.state,self.folder)
            self.assertEqual(model.call_count,1)

    def test_older_table_only_when_retained(self):
        with patch.object(f,'inbox',self.folder):
            for n in range(1,9):
                folder=self.folder/str(n)
                folder.mkdir()
                f.save(folder/'review.json',dict(thread=1,topic='old test',outcome={'tables':[{'rows':[[n]]}]}))
            item=dict(id=9,thread=1,message='Compare #2')
            records={r['number']:r for r in f.context(item)}
            self.assertEqual(records[2]['study_tables']['outcome'][0]['rows'],[[2]])
            f.save(self.folder/'active',[1,8,9])
            self.assertNotIn(2,[r['number'] for r in f.context(item)])

    def test_published_answer_is_immutable(self):
        with patch.object(f,'invoke') as model:
            self.assertTrue(f.review(self.item,self.folder,dict(reviewPublished=1)))
            model.assert_not_called()
