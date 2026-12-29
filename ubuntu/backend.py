"""Ubuntu integration. Keep application data alongside the existing booking engine."""
import fcntl
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
BASE = HERE.parent
CORE = BASE / 'outputs/edge-gym-booker'
NODE = HERE / 'runtime/bin/node'
if not NODE.is_file():
    NODE = Path(shutil.which('node') or '/usr/bin/node')
UNITS = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'systemd/user'
MENU = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share') / 'applications/sjtu-gym-booker.desktop'
BOOK = 'sjtu-gym-booker'
CLEAN = BOOK + '-cleanup'
MARK = '# Managed by SJTU Gym Booker Ubuntu'
os.umask(0o077)
os.environ['TZ'] = 'Asia/Shanghai'


def run(*args, data=None, timeout=20, check=True):
    result = subprocess.run(args, input=data, text=True, capture_output=True, timeout=timeout)
    if check and result.returncode:
        raise RuntimeError((result.stderr or result.stdout or '操作失败').strip()[-1600:])
    return result.stdout.strip()


def node(*args, **kwargs):
    return run(NODE, CORE / args[0], *args[1:], **kwargs)


def plan(value=None):
    if value is None:
        return json.loads(node('desktop.mjs', 'load'))
    return json.loads(node('desktop.mjs', 'save', data=json.dumps(value)))


def system(*args, **kwargs):
    return run('systemctl', '--user', '--no-pager', *args, **kwargs)


def atomic_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink() or (path.exists() and not path.read_text().startswith(MARK + '\n')):
        raise RuntimeError(f'该文件由其他程序管理，已保留原件。\n{path}')
    with tempfile.NamedTemporaryFile('w', dir=path.parent, delete=False) as f:
        f.write(content)
    os.replace(f.name, path)


def quote(path, desktop=False):
    text = str(path)
    if any(c in text for c in '\n\r\t'):
        raise ValueError('请把程序放入不含换行或制表符的路径。')
    text = text.replace('%', '%%')
    if desktop:
        for char in ('\\', '"', '$', '`'):
            text = text.replace(char, '\\\\' + char)
    else:
        text = text.replace('\\', '\\\\').replace('"', '\\"').replace('$', '$$')
    return '"' + text + '"'


def units():
    files = {}
    for name, action, at, limit in [(BOOK, 'scheduled', '11:59:45', '2h'),
                                    (CLEAN, 'cleanup', '03:00:00', '10min')]:
        files[name + '.service'] = f"""{MARK}
[Unit]
Description=SJTU Gym Booker ({action})

[Service]
Type=exec
UMask=0077
ExecStart=/usr/bin/python3 -B {quote(HERE / 'backend.py')} {action}
RuntimeMaxSec={limit}
StandardOutput=null
"""
        files[name + '.timer'] = f"""{MARK}
[Unit]
Description=SJTU Gym Booker timer ({action})

[Timer]
OnCalendar=*-*-* {at} Asia/Shanghai
AccuracySec=1s
Persistent={'true' if name == CLEAN else 'false'}

[Install]
WantedBy=timers.target
"""
    return files


def timer_status():
    file = UNITS / (BOOK + '.service')
    if file.exists() and file.read_text() != units()[file.name]:
        return '其他目录或旧版本', False
    if not file.exists():
        return '未启用', False
    active = system('is-active', BOOK + '.timer', check=False)
    enabled = system('is-enabled', BOOK + '.timer', check=False)
    if active == 'active' and enabled == 'enabled':
        return '已启用', True
    if active == 'active' or enabled == 'enabled':
        return '请更新定时', True
    return '已暂停', False


def enable(revision):
    current = plan()
    if current['fresh'] or current['revision'] != revision:
        raise RuntimeError('计划已更改，请重新打开助手核对。')
    if not (CORE / '.auth-state.json').is_file():
        raise RuntimeError('请先在专用 Edge 窗口中完成校内登录。')
    env = system('show-environment').splitlines()
    if not any(s.startswith(('DISPLAY=', 'WAYLAND_DISPLAY=')) for s in env):
        raise RuntimeError('定时服务未连接图形桌面，请重新登录 Ubuntu 后再试。')
    files = units()
    for name in files:
        file = UNITS / name
        if file.is_symlink() or (file.exists() and not file.read_text().startswith(MARK + '\n')):
            raise RuntimeError(f'检测到同名文件，未替换。\n{file}')
    for name, content in files.items():
        atomic_write(UNITS / name, content)
    system('daemon-reload')
    for name in (CLEAN, BOOK):
        system('enable', '--now', name + '.timer')
    if timer_status()[0] != '已启用':
        raise RuntimeError('定时器状态异常，请检查用户级 systemd 服务。')


def pause():
    if not timer_status()[1]:
        raise RuntimeError('当前目录没有正在使用的定时任务。')
    system('disable', '--now', BOOK + '.timer')


def remove_timers():
    files = units()
    for name, content in files.items():
        file = UNITS / name
        if file.exists() and file.read_text() != content:
            raise RuntimeError('发现其他目录或版本的任务，未移除。')
    for name in (BOOK, CLEAN):
        if (UNITS / (name + '.timer')).exists():
            system('disable', '--now', name + '.timer')
    for name in files:
        (UNITS / name).unlink(missing_ok=True)
    system('daemon-reload')


def menu():
    return f"""{MARK}
[Desktop Entry]
Name=交大场馆预约助手
Comment=设置每周场馆计划，使用 Edge 登录和预约
Type=Application
Exec={quote(BASE / 'start.sh', desktop=True)}
Icon={HERE / 'icon.svg'}
Terminal=false
Categories=Utility;
Keywords=SJTU;Gym;预约;场馆;体育;
StartupNotify=false
"""


def browser_action(action):
    flag = {'login': '--login', 'check': '--check-auth', 'scheduled': '--scheduled'}[action]
    with (CORE / '.browser.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('专用 Edge 正在使用中，请先完成当前操作。') from None
        if action == 'scheduled':
            weekday = datetime.now(ZoneInfo('Asia/Shanghai')).isoweekday() % 7
            saved = plan()
            if saved['fresh'] or not any(r['day'] == weekday and r['enabled'] for r in saved['rows']):
                return
            os.set_inheritable(lock.fileno(), True)
            os.execv(NODE, [str(NODE), str(CORE / 'booker.mjs'), flag])
        return node('booker.mjs', flag, timeout=750)


def main(action):
    if action == '--install-menu':
        atomic_write(MENU, menu())
        print(MENU)
    elif action == '--remove-menu':
        if MENU.exists() and MENU.read_text() == menu():
            MENU.unlink()
    elif action == '--remove-timers':
        remove_timers()
    elif action == '--check':
        import gi
        gi.require_version('Gtk', '3.0')
        from gi.repository import Gtk
        if not Gtk.init_check()[0]:
            raise RuntimeError('无法连接 Ubuntu 图形桌面。')
        print('GTK', Gtk.get_major_version(), Gtk.get_minor_version(), 'Node', run(NODE, '-v'))
        print(run('microsoft-edge', '--version'))
        print(node('booker.mjs', '--self-test'))
        print('每周计划可读取，定时状态为' + timer_status()[0], len(plan()['rows']), '天')
    elif action == 'scheduled':
        browser_action(action)
    elif action == 'cleanup':
        os.execv(NODE, [str(NODE), str(CORE / 'log-retention.mjs')])
    else:
        raise ValueError('未知操作')


if __name__ == '__main__':
    try:
        main(sys.argv[1])
    except Exception as error:
        sys.exit(str(error))
