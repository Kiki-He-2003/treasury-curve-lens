import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.update_data import build_dataset, parse_feed


class TreasuryDataTests(unittest.TestCase):
    def test_atom_namespaces_and_missing_tenors(self):
        xml = b'''<feed xmlns="http://www.w3.org/2005/Atom" xmlns:m="http://schemas.microsoft.com/ado/2007/08/dataservices/metadata" xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices"><entry><content><m:properties><d:NEW_DATE>2026-12-10T00:00:00</d:NEW_DATE><d:BC_3MONTH>4.1</d:BC_3MONTH><d:BC_2YEAR>4.2</d:BC_2YEAR><d:BC_10YEAR>4.8</d:BC_10YEAR><d:BC_30YEAR>5.1</d:BC_30YEAR></m:properties></content></entry><entry><content><m:properties><d:NEW_DATE>2026-12-11T00:00:00</d:NEW_DATE><d:BC_3MONTH>4.1</d:BC_3MONTH><d:BC_2YEAR>4.2</d:BC_2YEAR><d:BC_10YEAR>4.8</d:BC_10YEAR></m:properties></content></entry></feed>'''
        self.assertEqual(parse_feed(xml), [{"date": "2026-12-10", "3m": 4.1, "2y": 4.2, "10y": 4.8, "30y": 5.1}])

    def test_year_boundary_deduplicates_and_sorts(self):
        old = [{"date": f"2025-11-{d:02d}", "3m": 4.0, "2y": 4.1, "10y": 4.3, "30y": 4.7} for d in range(1, 31)]
        new = [{"date": f"2026-01-{d:02d}", "3m": 3.9, "2y": 4.0, "10y": 4.4, "30y": 4.8} for d in range(1, 21)]
        real = [{"date": "2026-01-20", "r10": 2.1}, {"date": "2030-01-01", "r10": 2.0}]
        with patch("scripts.update_data.fetch_year", side_effect=[[], old, new]), patch("scripts.update_data.fetch_real_year", side_effect=[[], [], real]):
            data = build_dataset(2026)
        self.assertEqual(data["observation_count"], 50)
        self.assertEqual(data["rows"][0]["date"], "2025-11-01")
        self.assertEqual(data["rows"][-1]["date"], "2026-01-20")
        self.assertEqual(data["rows"][-1]["r10"], 2.1)


if __name__ == "__main__":
    unittest.main()
