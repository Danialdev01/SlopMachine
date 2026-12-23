import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import benchmark


class BudgetTest(unittest.TestCase):
    def test_bounds_and_lock(self):
        budget = dict(hardware="L4", checked_at=int(time.time()), enforced_cap_verified=True,
                      prior_gross=100000, other_max=360000, per_second_max=1000, monthly_remaining=900000)
        with tempfile.TemporaryDirectory() as tmp:
            lock = Path(tmp) / "reserved"
            for changes in [dict(prior_gross=100001), dict(monthly_remaining=899999), dict(other_max=-1),
                            dict(checked_at=0), dict(enforced_cap_verified=False), dict(hardware="T4"),
                            dict(per_second_max=float("nan"))]:
                with self.assertRaises(ValueError):
                    benchmark.reserve({**budget, **changes}, "L4", lock)
            request = dict(mode="video", width=1080, height=1920, fps=30)
            with patch.object(benchmark, "LOCK", lock), patch.object(benchmark.modal.Function, "from_name") as lookup:
                lookup.side_effect = TimeoutError
                with self.assertRaises(TimeoutError):
                    benchmark.run(request, "L4", budget)
                with self.assertRaises(FileExistsError):
                    benchmark.run(request, "L4", budget)
                lookup.assert_called_once()


if __name__ == "__main__":
    unittest.main()
