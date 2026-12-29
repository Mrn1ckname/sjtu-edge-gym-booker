"""Native GTK 3 weekly planner for Ubuntu."""
import copy
import sys
import threading
from datetime import datetime
import gi
gi.require_version('Gtk', '3.0')
gi.require_version('Gdk', '3.0')
from gi.repository import Gtk, Gdk, GLib, Pango, GdkPixbuf
import backend as api

STYLE = b"""
#planner, #page { background: #f5f7f7; }
#planner label { color: #172e33; font-size: 14px; }
#planner .title { font-size: 23px; font-weight: bold; }
#planner .bold { font-weight: bold; }
#planner .muted { color: #53676e; font-size: 13px; }
#planner .badge { background: #e2eeeb; color: #11594d; border-radius: 18px; padding: 7px 15px; font-weight: bold; }
#planner .warn { color: #a13a17; background: #ffecdf; }
#planner .card { background: white; border-radius: 14px; border: 1px solid #dae3e4; padding: 13px 18px; }
#planner entry, #planner button { box-shadow:none; border: 1px solid #ccd7d9; background: white; color:#172e33; border-radius:7px; min-height:30px; padding-top:1px; padding-bottom:1px; }
#planner entry:focus, #planner button:focus { border-color:#187362; }
#planner button:hover { background:#edf6f3; }
#planner button.primary { background:#136353; border-color:#136353; padding-left:19px; padding-right:19px; }
#planner button.primary:hover { background:#0d5043; }
#planner button.primary label { color:white; font-weight:bold; }
#planner button:disabled, #planner entry:disabled { background:#f4f6f6; color:#78898f; }
#planner button:disabled label, #planner button:disabled cellview { color:#78898f; }
#planner switch { min-width:40px; min-height:22px; }
#planner switch:checked, #planner radio:checked { background:#177661; border-color:#177661; }
#planner switch slider { min-height:20px; min-width:20px; }
#planner separator { background:#e1e8e9; }
"""


def style(widget, name):
    widget.get_style_context().add_class(name)
    return widget


def label(text, name=''):
    w = Gtk.Label(label=text, xalign=0)
    if name:
        style(w, name)
    return w


def pack(parent, widget, grow=False):
    parent.pack_start(widget, grow, grow, 0)
    return widget


def box(parent, gap=12, vertical=False, card=False, grow=False):
    w = Gtk.Box(orientation=Gtk.Orientation.VERTICAL if vertical else Gtk.Orientation.HORIZONTAL,
                spacing=gap)
    if card:
        style(w, 'card')
    return pack(parent, w, grow)


def choice(values, selected):
    w = Gtk.ComboBoxText()
    for value in values:
        w.append_text(value)
    w.set_active(selected)
    return w


def button(parent, text, fn, primary=False):
    btn = Gtk.Button(label=text)
    if primary:
        style(btn, 'primary')
    btn.connect('clicked', lambda *_: fn())
    return pack(parent, btn)


def message(parent, text, confirm=False):
    dialog = Gtk.MessageDialog(transient_for=parent, modal=True, text=text,
              message_type=Gtk.MessageType.QUESTION if confirm else Gtk.MessageType.INFO,
              buttons=Gtk.ButtonsType.NONE if confirm else Gtk.ButtonsType.CLOSE)
    if confirm:
        dialog.add_button('取消', Gtk.ResponseType.CANCEL)
        dialog.add_button('确认', Gtk.ResponseType.OK)
        dialog.set_default_response(Gtk.ResponseType.CANCEL)
    result = dialog.run()
    dialog.destroy()
    return result == Gtk.ResponseType.OK


class Assistant:
    def __init__(self, window):
        self.win = window
        self.busy = False
        self.saved = api.plan()
        self.win.set_title('交大场馆预约助手')
        self.win.set_icon_from_file(str(api.HERE / 'icon.svg'))
        self.win.connect('delete-event', self.close)
        theme = Gtk.CssProvider()
        theme.load_from_data(STYLE)
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), theme, 650)
        scroll = Gtk.ScrolledWindow()
        scroll.set_propagate_natural_height(True)
        scroll.set_propagate_natural_width(True)
        display = Gdk.Display.get_default()
        area = (display.get_primary_monitor() or display.get_monitor(0)).get_workarea()
        scroll.set_max_content_height(max(360, area.height - 92))
        scroll.set_max_content_width(max(480, area.width - 56))
        self.win.add(scroll)
        self.body = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14)
        scroll.set_name('planner')
        self.body.set_border_width(18)
        scroll.add(self.body)
        scroll.get_child().set_name('page')
        top = box(self.body)
        icon = GdkPixbuf.Pixbuf.new_from_file_at_size(str(api.HERE / 'icon.svg'), 48, 48)
        pack(top, Gtk.Image.new_from_pixbuf(icon))
        title = box(top, 3, vertical=True, grow=True)
        pack(title, label('交大场馆预约助手', 'title'))
        pack(title, label('提前 7 天预约  ·  北京时间 11:59:45 启动，12:00 开始，12:03 停止尝试', 'muted'))
        self.badge = pack(top, label('', 'badge'))
        self.badge.set_valign(Gtk.Align.CENTER)
        card = box(self.body, 12, vertical=True, card=True)
        head = box(card, 16)
        self.week = pack(head, label('', 'bold'), True)
        self.dry = pack(head, Gtk.RadioButton.new_with_label_from_widget(None, '演练（不提交）'))
        self.real = pack(head, Gtk.RadioButton.new_with_label_from_widget(self.dry, '真实下单'))
        self.dry.set_active(self.saved['dryRun'])
        self.real.set_active(not self.saved['dryRun'])
        pack(card, Gtk.Separator())
        grid = Gtk.Grid(column_spacing=18, row_spacing=6)
        pack(card, grid)
        for col, text in enumerate(('星期', '场馆与项目', '使用时段', '优先场地', '排除场地')):
            grid.attach(label(text, 'muted'), col, 0, 1, 1)
        self.rows = []
        slots = [f'{h:02}:00-{h+1:02}:00' for h in range(7, 22)]
        for i, row in enumerate(self.saved['rows'], 1):
            day = Gtk.Box(spacing=10)
            pack(day, label(row['name'], 'bold'))
            switch = pack(day, Gtk.Switch(active=row['enabled'], valign=Gtk.Align.CENTER))
            switch.get_accessible().set_name(row['name'])
            grid.attach(day, 0, i, 1, 1)
            presets = self.saved['choices'][:]
            if row['preset'] == -1:
                presets.append('自定义 · ' + row['custom'] if row['custom'] else '请选择场馆与项目')
            venue = choice(presets, row['preset'] % len(presets))
            selected = row['slot'] or '请选择时段'
            options = slots if selected in slots else slots + [selected]
            time = choice(options, options.index(selected))
            entries = []
            for key in ('preferred', 'excluded'):
                entry = Gtk.Entry(text=row[key], width_chars=20 if key == 'preferred' else 10)
                entry.set_max_length(512)
                entry.set_tooltip_text('多个编号用逗号分隔，可留空')
                entries.append(entry)
            fields = (venue, time, *entries)
            for column, field in enumerate(fields, 1):
                field.set_hexpand(column in (1, 3, 4))
                grid.attach(field, column, i, 1, 1)
                field.connect('changed', self.changed)
            self.rows.append((switch, *fields))
            switch.connect('notify::active', self.changed)
        self.dry.connect('toggled', self.changed)
        pack(card, Gtk.Separator())
        bottom = box(card)
        pack(bottom, label('场地可留空。多个编号用逗号分隔，例如 2,4,3。更换项目后请核对场地编号。', 'muted'), True)
        button(bottom, '保存计划', self.save, True)
        controls = box(self.body, 12, vertical=True, card=True)
        auth = box(controls)
        pack(auth, label('校园账号', 'bold'))
        self.auth = pack(auth, label('有登录记录，请检查有效性' if (api.CORE / '.auth-state.json').exists()
                                     else '请在专用 Edge 窗口中登录', 'muted'), True)
        button(auth, '校内登录', lambda: self.login('login'))
        button(auth, '检查登录', lambda: self.login('check'))
        pack(controls, Gtk.Separator())
        timer = box(controls)
        pack(timer, label('定时预约', 'bold'))
        pack(timer, label('关闭助手后仍可运行，请保持桌面已登录、联网且未休眠。', 'muted'), True)
        self.pause_btn = button(timer, '暂停定时', self.pause)
        button(timer, '启用 / 更新定时', self.enable)
        foot = box(self.body)
        self.status = pack(foot, label('', 'muted'), True)
        self.status.set_ellipsize(Pango.EllipsizeMode.END)
        button(foot, '预约记录', self.history)
        self.refresh()
        self.changed()

    def read(self):
        value = copy.deepcopy(self.saved)
        value['dryRun'] = self.dry.get_active()
        for item, (on, venue, time, first, skip) in zip(value['rows'], self.rows):
            index = venue.get_active()
            item.update(enabled=on.get_active(), preset=index if index < len(value['choices']) else -1,
                        slot='' if time.get_active_text() == '请选择时段' else time.get_active_text(), preferred=first.get_text(), excluded=skip.get_text())
        return value

    def changed(self, *_):
        for on, *fields in self.rows:
            for field in fields:
                field.set_sensitive(on.get_active())
        count = sum(row[0].get_active() for row in self.rows)
        self.week.set_text(f'每周计划    ·    已选 {count} 天')
        if self.read() != self.saved:
            self.status.set_text('有未保存的修改，定时任务仍按已保存的计划执行。')
        elif self.saved['fresh']:
            self.status.set_text('首次使用请先保存演练计划，再登录并启用定时。')
        elif self.saved['dryRun']:
            self.status.set_text('演练只选场地，不提交订单。')
        else:
            self.status.set_text('真实下单会创建订单，到达支付页后请自行付款。')

    def refresh(self):
        state, active = api.timer_status()
        self.pause_btn.set_sensitive(active)
        mode = '演练' if self.saved['dryRun'] else '真实下单'
        self.badge.set_text(f'{mode}  ·  定时{state}')
        ctx = self.badge.get_style_context()
        (ctx.remove_class if self.saved['dryRun'] else ctx.add_class)('warn')

    def close(self, *_):
        if self.busy:
            message(self.win, '操作尚未完成。如需取消登录，请先关闭专用 Edge 窗口。')
            return True
        return self.read() != self.saved and not message(self.win, '放弃未保存的修改并退出？', True)

    def task(self, progress, work, done):
        if self.busy:
            return
        self.busy = True
        self.body.set_sensitive(False)
        self.status.set_text(progress)

        def finish(value, error):
            self.busy = False
            self.body.set_sensitive(True)
            try:
                if error:
                    raise error
                done(value)
            except Exception as exc:
                self.status.set_text('操作未完成，请检查提示。')
                message(self.win, str(exc))
            return False

        def worker():
            try:
                GLib.idle_add(finish, work(), None)
            except Exception as exc:
                GLib.idle_add(finish, None, exc)
        threading.Thread(target=worker, daemon=True).start()

    def ready(self):
        if self.saved['fresh'] or self.read() != self.saved:
            message(self.win, '请先保存计划。')
            return False
        return True

    @staticmethod
    def summary(p):
        lines = ['演练，不提交订单。' if p['dryRun'] else '真实下单，需本人付款。']
        for r in p['rows']:
            if r['enabled']:
                name = p['choices'][r['preset']] if r['preset'] >= 0 else r['custom']
                lines.append(f"{r['name']}    {name}    {r['slot']}")
        return '\n'.join(lines)

    def save(self):
        p = self.read()
        if not p['dryRun'] and not message(self.win, '确认保存真实预约计划？已启用的定时任务下次将按此计划下单。\n\n' + self.summary(p), True):
            return

        def saved(value):
            self.saved = value
            for item, (_, _, _, first, skip) in zip(value['rows'], self.rows):
                first.set_text(item['preferred'])
                skip.set_text(item['excluded'])
            self.refresh()
            self.changed()
            self.status.set_text('已保存。' + self.status.get_text())
        self.task('正在保存…', lambda: api.plan(p), saved)

    def login(self, action):
        if not self.ready():
            return

        def done(_):
            self.auth.set_text('登录已验证  ' + datetime.now().strftime('%H:%M'))
            self.status.set_text('认证信息已保存，可启用定时。')
        self.auth.set_text('登录状态未确认')
        self.task('请在 Edge 中完成校内登录或验证…', lambda: api.browser_action(action), done)

    def enable(self):
        if not self.ready():
            return
        if not (api.CORE / '.auth-state.json').is_file():
            return message(self.win, '请先点击「校内登录」，在专用 Edge 窗口完成验证。')
        warning = '将替换其他目录的同名任务。\n' if api.timer_status()[0].startswith('其他') else ''
        if message(self.win, warning + '启用每周定时？每天 11:59:45 检查计划，仅在所选日期启动预约。\n\n' + self.summary(self.saved), True):
            self.task('正在更新定时…', lambda: api.enable(self.saved['revision']),
                      lambda _: self.timer_done('已启用定时，保存修改后下次自动生效。'))

    def pause(self):
        if message(self.win, '暂停后续预约？已经开始的预约与日志清理不受影响。', True):
            self.task('正在暂停…', api.pause, lambda _: self.timer_done('已暂停后续预约。'))

    def timer_done(self, text):
        self.refresh()
        self.status.set_text(text)

    def history(self):
        def show(report):
            self.changed()
            dialog = Gtk.Dialog(title='近 90 天 · 预约记录', transient_for=self.win, modal=True)
            dialog.set_default_size(730, 430)
            scroll = Gtk.ScrolledWindow()
            view = Gtk.TextView(editable=False, wrap_mode=Gtk.WrapMode.WORD_CHAR,
                                left_margin=18, right_margin=18, top_margin=18, bottom_margin=18)
            view.get_buffer().set_text(report)
            scroll.add(view)
            pack(dialog.get_content_area(), scroll, True)
            dialog.add_button('关闭', Gtk.ResponseType.CLOSE)
            dialog.show_all()
            dialog.run()
            dialog.destroy()
        self.task('正在读取预约记录…', lambda: api.node('statistics.mjs'), show)


if __name__ == '__main__':
    try:
        window = Gtk.Window()
        app = Assistant(window)
        window.connect('destroy', Gtk.main_quit)
        window.show_all()
        Gtk.main()
    except Exception as error:
        message(None, '启动失败。\n' + str(error))
        sys.exit(1)
