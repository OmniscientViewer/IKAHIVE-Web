import unittest
from unittest.mock import patch, Mock
from scripts.websub_incremental import ids_from_payload, collect

class WebSubIncrementalTest(unittest.TestCase):
    def test_ids_are_validated_and_deduplicated(self):
        self.assertEqual(ids_from_payload('["Ax9e4D-BMUM", "Ax9e4D-BMUM", "bad", 1]'), ['Ax9e4D-BMUM'])
    def test_only_dispatched_ids_use_existing_collector(self):
        with patch('scripts.websub_incremental.Collector') as collector:
            instance = collector.return_value
            instance.publish.return_value = 1
            self.assertEqual(collect('["Ax9e4D-BMUM"]', Mock()), 1)
            instance.add_candidate.assert_called_once_with({'video_id':'Ax9e4D-BMUM'})
            instance.publish.assert_called_once_with(event_only=True)
