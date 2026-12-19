"""Run from the repository root with python3 tests/audit_fill.py."""
import io
from pathlib import Path
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import apply_overrides as rules
import audit_fill


def audit(*args, data=''):
    output = io.StringIO()
    with patch.object(sys, 'argv', ['audit_fill', *args]), patch.object(sys, 'stdin', io.StringIO(data)), redirect_stdout(output):
        audit_fill.main()
    return output.getvalue().splitlines()


class AuditTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        (folder / '75-short.txt').write_text('[short = 25]\nDPS\nIBOS\n')
        (folder / '90-hand.txt').write_text('ibos;27 # personal exception\n')
        with patch.object(rules, 'OVERRIDES', folder):
            rows = list(rules.override_rows())
            text = rules.apply('DPS;49\nMGMT;25\nBETON;43\nCOZY;49\n', rules.load_overrides())
        path = folder / 'generated'
        path.write_text(text)
        mock = patch.multiple(audit_fill, LIST=path, override_rows=lambda: iter(rows))
        mock.start()
        self.addCleanup(mock.stop)

    def test_trace(self):
        ibos, mgmt, missing = audit('ibos', 'mgmt', 'sgmt')
        self.assertEqual(ibos, 'IBOS\t27\t75-short.txt:3 (25) -> 90-hand.txt:1 (27)')
        self.assertIn('MGMT\t25\tbundled only', mgmt)
        self.assertIn('SGMT\tabsent', missing)

    def test_inspector(self):
        rows = audit('--compare', '-', data='cozy;60\\\nIBOS;27\\\nDPS;20\\\nbet on;22\\\nDPS;25')
        self.assertEqual(rows, ['BETON\t43 -> 22\tbundled only'])

    def test_short(self):
        self.assertEqual([row.split()[0] for row in audit('--short')], ['COZY', 'BETON'])


if __name__ == '__main__':
    unittest.main()
