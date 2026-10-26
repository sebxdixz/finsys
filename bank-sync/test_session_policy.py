import tempfile
import unittest
from pathlib import Path
from session_policy import pause, read_state, reserve_login, SessionRequired, LOGIN_COOLDOWN


class SessionPolicyTest(unittest.TestCase):
    def test_never_logs_in_implicitly(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            self.assertTrue(read_state(directory)['paused'])
            with self.assertRaises(SessionRequired):
                reserve_login(directory=directory, now=100000)
            self.assertIsNone(read_state(directory)['last_login_at'])

    def test_one_explicit_attempt_is_reserved_even_if_browser_later_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            reserve_login(explicit=True, directory=directory, now=100000)
            with self.assertRaises(SessionRequired):
                reserve_login(explicit=True, directory=directory, now=100001)
            self.assertEqual(read_state(directory)['last_login_at'], 100000)

    def test_pause_blocks_retry_and_requires_explicit_login_after_cooldown(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            pause(directory, now=100000)
            self.assertTrue(read_state(directory)['paused'])
            with self.assertRaises(SessionRequired):
                reserve_login(explicit=True, directory=directory, now=100001)
            with self.assertRaises(SessionRequired):
                reserve_login(directory=directory, now=100000 + LOGIN_COOLDOWN + 1)
            reserve_login(explicit=True, directory=directory, now=100000 + LOGIN_COOLDOWN + 1)
            self.assertFalse(read_state(directory)['paused'])


if __name__ == '__main__':
    unittest.main()
