"""Offline tests. Never register real timers or open the user's browser."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import backend as app


class TestUbuntu(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix='场馆 测试 ')
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for key, value in [('CORE', self.root), ('UNITS', self.root / 'units'),
                           ('MENU', self.root / 'app.desktop')]:
            change = patch.object(app, key, value)
            change.start()
            self.addCleanup(change.stop)

    def test_menu_is_reversible(self):
        app.main('--install-menu')
        self.assertIn('start.sh', app.MENU.read_text())
        app.main('--remove-menu')
        self.assertFalse(app.MENU.exists())
        app.MENU.write_text('unrelated')
        with self.assertRaises(RuntimeError):
            app.main('--install-menu')
        self.assertEqual(app.MENU.read_text(), 'unrelated')

    def test_no_launch_when_disabled(self):
        with patch.object(app, 'plan', return_value={'fresh': False, 'rows': []}), patch.object(app.os, 'execv') as execute:
            app.browser_action('scheduled')
            execute.assert_not_called()

    def test_scheduled_guard(self):
        rows = [dict(day=i, enabled=True) for i in range(7)]
        with patch.object(app, 'plan', return_value={'fresh': False, 'rows': rows}), patch.object(app.os, 'execv') as execute:
            execute.side_effect = SystemExit(0)
            with self.assertRaises(SystemExit):
                app.browser_action('scheduled')
            execute.assert_called_once()
            self.assertEqual(execute.call_args.args[1][-1], '--scheduled')

    def test_timer_lifecycle(self):
        enabled = set()
        def system(action, *args, **kwargs):
            name = args[-1] if args else None
            if action == 'show-environment':
                return 'DISPLAY=:0'
            if action == 'enable':
                enabled.add(name)
            if action == 'disable':
                enabled.discard(name)
            if action == 'is-active':
                return 'active' if name in enabled else 'inactive'
            if action == 'is-enabled':
                return 'enabled' if name in enabled else 'disabled'
        with patch.object(app, 'plan', return_value={'fresh': False, 'revision': 'r'}), patch.object(app, 'system', system):
            with self.assertRaises(RuntimeError):
                app.enable('r')
            (self.root / '.auth-state.json').write_text('{}')
            with self.assertRaises(RuntimeError):
                app.enable('stale')
            app.enable('r')
            self.assertEqual(app.timer_status(), ('已启用', True))
            timer = (app.UNITS / (app.BOOK + '.timer')).read_text()
            self.assertIn('11:59:45 Asia/Shanghai', timer)
            self.assertIn('Persistent=false', timer)
            app.pause()
            self.assertEqual(enabled, {app.CLEAN + '.timer'})
            app.remove_timers()
            self.assertFalse(enabled)
            self.assertFalse(list(app.UNITS.iterdir()))


if __name__ == '__main__':
    unittest.main()
