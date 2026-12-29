using System;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Reflection;
using System.Runtime.InteropServices;

public class Row {
    public string name, custom, slot, preferred, excluded;
    public int day, preset;
    public bool enabled;
}
public class Plan {
    public string revision;
    public bool dryRun, fresh;
    public Row[] rows;
    public string[] choices;
}
public class Assistant {
    static readonly string folder = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string root = File.Exists(Path.Combine(folder,"booker.mjs")) ?
        folder : Path.Combine(folder, "outputs", "edge-gym-booker");
    static readonly string node = File.Exists(Path.Combine(root,"node.exe")) ? Path.Combine(root,"node.exe") : "node.exe";
    static readonly string ps = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
    const string taskName = "SJTU-Gym-Booker-Recurring";
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Window win;
    Plan plan;
    readonly List<Func<Row>> readers = new List<Func<Row>>();
    bool busy, dirty, updating, owned, other, taskEnabled;
    int mask;
    string authText;
    T Find<T>(string key) where T:class { return (T)win.FindName(key); }
    Button Btn(string key) { return Find<Button>(key); }
    RadioButton Dry { get { return Find<RadioButton>("Dry"); } }
    RadioButton Real { get { return Find<RadioButton>("Real"); } }
    TextBlock Status { get { return Find<TextBlock>("Status"); } }
    TextBlock Auth { get { return Find<TextBlock>("AuthInfo"); } }
    static Brush Color(string value) { return (Brush)new BrushConverter().ConvertFromString(value); }
    static string Run(string exe, string args, string input = null) {
        var info = new ProcessStartInfo(exe, args) {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = input != null,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        using (var proc = Process.Start(info)) {
            var stdout = proc.StandardOutput.ReadToEndAsync();
            var stderr = proc.StandardError.ReadToEndAsync();
            if (input != null) {
                byte[] bytes = Encoding.UTF8.GetBytes(input);
                proc.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
                proc.StandardInput.Close();
            }
            proc.WaitForExit();
            string output = stdout.Result.Trim();
            string err = stderr.Result.Trim();
            if (proc.ExitCode != 0) {
                if (err.Length == 0) err = output.Length == 0 ? "操作未完成，请检查文件是否完整。" : output;
                throw new Exception(err.Length < 650 ? err : err.Substring(0,650));
            }
            return output;
        }
    }
    static string Node(string args, string input = null) { return Run(node, args, input); }
    void Tell(string text) { MessageBox.Show(win, text, "场馆预约助手", MessageBoxButton.OK, MessageBoxImage.Information); }
    bool Confirm(string text) {
        return MessageBox.Show(win, text, "请确认", MessageBoxButton.YesNo, MessageBoxImage.Question,
            MessageBoxResult.No) == MessageBoxResult.Yes;
    }
    void Mark() {
        if (updating) return;
        dirty = true;
        Status.Text = "计划尚未保存。改变星期后，请记得更新定时任务。";
    }
    static string Slot(int i) { return i.ToString("00") + ":00-" + (i+1).ToString("00") + ":00"; }

    Grid AddLine(bool heading) {
        var grid = new Grid { Height = heading ? 37 : 47, Margin = new Thickness(14,0,10,0) };
        foreach (int width in new[]{96,235,153,198,139}) {
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(width, GridUnitType.Star) });
        }
        var border = new Border { Child = grid, BorderBrush = Color("#EBF0F4"), BorderThickness = new Thickness(0,0,0,1) };
        if (heading) { border.CornerRadius = new CornerRadius(10,10,0,0); border.Background = Color("#F7FAFC"); }
        Find<StackPanel>("Table").Children.Add(border);
        return grid;
    }
    static void Cell(Grid grid, int col, FrameworkElement field) {
        field.VerticalAlignment = VerticalAlignment.Center;
        field.Margin = new Thickness(4,0,8,0);
        Grid.SetColumn(field, col);
        grid.Children.Add(field);
    }
    void AddDay(Row row) {
        var grid = AddLine(false);
        var toggle = new CheckBox { Content = row.name, IsChecked = row.enabled, Style = (Style)win.FindResource("Day") };
        var venue = new ComboBox();
        foreach (var label in plan.choices) venue.Items.Add(label);
        if (row.preset < 0) venue.Items.Add(String.IsNullOrEmpty(row.custom) ? "请选择场馆与项目" : "原场馆 · " + row.custom);
        venue.SelectedIndex = row.preset < 0 ? plan.choices.Length : row.preset;
        var slot = new ComboBox();
        for (int i = 7; i < 22; i++) slot.Items.Add(Slot(i));
        string displaySlot = String.IsNullOrEmpty(row.slot) ? "请选择时段" : row.slot;
        if (!slot.Items.Contains(displaySlot)) slot.Items.Add(displaySlot);
        slot.SelectedItem = displaySlot;
        var first = new TextBox {Text = row.preferred, MaxLength=512};
        var skip = new TextBox {Text = row.excluded, MaxLength=512};
        var fields = new Control[]{toggle,venue,slot,first,skip};
        for (int n=0;n<fields.Length;n++) {
            Cell(grid,n,fields[n]);
            System.Windows.Automation.AutomationProperties.SetName(fields[n], row.name +
                new[]{"启用","场馆与项目","时段","优先场地","排除场地"}[n]);
        }
        Action show = () => {
            foreach(var field in fields.Skip(1)) field.IsEnabled = toggle.IsChecked == true;
        };
        show();
        toggle.Click += delegate { show(); Mark(); };
        venue.SelectionChanged += delegate { Mark(); };
        slot.SelectionChanged += delegate { Mark(); };
        first.TextChanged += delegate { Mark(); };
        skip.TextChanged += delegate { Mark(); };
        readers.Add(() => new Row { name=row.name, day=row.day, enabled=toggle.IsChecked==true,
            preset=venue.SelectedIndex==plan.choices.Length ? -1 : venue.SelectedIndex,
            slot=slot.SelectedIndex==15 ? row.slot : (string)slot.SelectedItem, preferred=first.Text, excluded=skip.Text });
    }
    void Render(Plan value) {
        updating = true;
        plan = value;
        readers.Clear();
        Find<StackPanel>("Table").Children.Clear();
        var grid = AddLine(true);
        var headers = new[]{"预约日","场馆与项目","使用时段","优先场地","排除场地"};
        for(int i=0; i<headers.Length; i++) Cell(grid,i,new TextBlock { Text=headers[i], Foreground=Color("#4D667E"), FontSize=13 });
        foreach (var row in plan.rows) AddDay(row);
        Dry.IsChecked = plan.dryRun;
        Real.IsChecked = !plan.dryRun;
        authText = File.Exists(Path.Combine(root,".auth-state.json")) ? "已保存登录信息，可检查有效性" : "首次使用，请先完成校内登录";
        Auth.Text = authText;
        dirty = false;
        updating = false;
    }
    Plan ReadForm() {
        return new Plan { revision=plan.revision, dryRun=Dry.IsChecked==true, rows=readers.Select(get => get()).ToArray() };
    }
    static int Days(Plan p) { return p.rows.Where(row=>row.enabled).Sum(row=>1<<row.day); }
    string Summary(Plan p) {
        return string.Join("\n",p.rows.Where(row=>row.enabled).Select(row => row.name + "    " +
            (row.preset < 0 ? "原场馆 · " + plan.rows.First(r=>r.day==row.day).custom : plan.choices[row.preset]) +
            "    " + row.slot + (row.preferred.Length > 0 ? "    优先 " + row.preferred : "") +
            (row.excluded.Length > 0 ? "    排除 " + row.excluded : "")));
    }
    // Read the installed task instead of inferring its state from config.json.
    dynamic ReadTask() {
        dynamic service = Activator.CreateInstance(Type.GetTypeFromProgID("Schedule.Service"));
        service.Connect();
        dynamic tasks = service.GetFolder(@"\");
        try { return tasks.GetTask(taskName); }
        catch(FileNotFoundException) { return null; }
        catch(COMException e) { if ((uint)e.ErrorCode == 0x80070002u) return null; throw; }
    }
    bool IsOurs(dynamic task) {
        dynamic action = task.Definition.Actions.Item(1);
        string directory = action.WorkingDirectory;
        string args = action.Arguments;
        return string.Equals(directory.TrimEnd('\\'),root.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase)
            && string.Equals(args,"\"" + Path.Combine(root,"booker.mjs") + "\" --scheduled",StringComparison.OrdinalIgnoreCase);
    }
    void RefreshTask() {
        owned = other = taskEnabled = false;
        mask = 0;
        string label = "定时未启用";
        try {
            dynamic task = ReadTask();
            if (task != null) {
                owned = IsOurs(task);
                other = !owned;
                taskEnabled = task.Enabled;
                if (other) label = "另一个目录已配置定时";
                else if (!taskEnabled) label = "定时已暂停";
                else {
                    dynamic trigger = task.Definition.Triggers.Item(1);
                    string start = trigger.StartBoundary;
                    if (start.Contains("T11:59:45") && trigger.Enabled && trigger.WeeksInterval == 1)
                        mask = trigger.DaysOfWeek;
                    label = mask == Days(plan) ? "定时已启用   ·   11:59:45" : "定时需要更新";
                }
            }
        } catch { label = "无法读取定时状态"; }
        Find<TextBlock>("TaskInfo").Text = label;
        Find<System.Windows.Shapes.Ellipse>("Lamp").Fill = Color(owned && taskEnabled && Days(plan)==mask ? "#55DDC3" : "#FFD28B");
        Btn("Pause").IsEnabled = owned && taskEnabled;
        if (plan.fresh) Status.Text = "先选好每周计划并保存，再登录和启用定时。首次建议演练。";
        else if (other) Status.Text = "本目录的计划不会影响另一份程序。启用定时前请确认使用哪个目录。";
        else if (owned && taskEnabled && mask != Days(plan)) Status.Text = "计划与系统触发日期或时间不一致，请点「启用 / 更新定时」。";
        else if (owned && taskEnabled) Status.Text = plan.dryRun ? "演练已启用，只选场，不提交订单。" : "真实预约已启用。电脑需开机、联网并登录 Windows。";
        else Status.Text = "保存后点击「启用 / 更新定时」。关闭窗口不影响已启用的任务。";
    }
    async Task Save() {
        var p = ReadForm();
        if (p.rows.Any(r=>r.enabled && (String.IsNullOrEmpty(r.slot) || (r.preset<0 && String.IsNullOrEmpty(plan.rows.First(old=>old.day==r.day).custom))))) { Tell("请为每个开启的星期选择场馆和时段。"); return; }
        if (Days(p)==0) { Tell("请至少选一天。如果想停止自动预约，请点「暂停定时」。"); return; }
        if (!p.dryRun && !Confirm("保存以下真实预约计划？已启用的任务下次运行时会按新配置下单，付款由你完成。\n\n"+Summary(p))) return;
        var data = await Task.Run(()=>Node("desktop.mjs save",json.Serialize(p)));
        Render(json.Deserialize<Plan>(data));
        RefreshTask();
        Status.Text = "保存成功。 " + Status.Text;
    }
    async Task Enable() {
        if (dirty || plan.fresh) { Tell("请先保存计划。"); return; }
        if (!File.Exists(Path.Combine(root,".auth-state.json"))) { Tell("请先点击「校内登录」，在 Edge 里完成验证。"); return; }
        dynamic existing = ReadTask();
        string warning = existing != null && !IsOurs(existing) ? "将替换另一个目录的同名预约和清理任务。\n\n" : "";
        if (!Confirm(warning + "启用下面的每周定时任务？11:59:45 启动，预约七天后，关闭助手后仍会执行。\n\n" +
            (plan.dryRun ? "演练，不会提交订单。" : "真实下单，需要本人支付。") + "\n\n" + Summary(plan))) return;
        var current = await Task.Run(()=>Node("desktop.mjs load"));
        if (json.Deserialize<Plan>(current).revision != plan.revision) throw new Exception("配置已更新，请重新打开助手再启用。");
        await Task.Run(()=>Run(ps, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + Path.Combine(root,"install-schedule.ps1") + "\""));
        RefreshTask();
        if (owned && taskEnabled && mask==Days(plan)) Tell("定时任务已更新，下一次将在所选日期启动。");
    }
    void Pause() {
        if (!Confirm("暂停后续自动预约？已开始的预约不会被中断，日志清理仍会运行。")) return;
        dynamic task = ReadTask();
        if (task==null || !IsOurs(task)) throw new Exception("定时任务已变化，请重新打开助手。");
        task.Enabled = false;
        RefreshTask();
        Status.Text = "已暂停后续预约，点击「启用 / 更新定时」可以恢复。";
    }
    async Task Login(bool check) {
        if (dirty || plan.fresh) { Tell("请先保存计划，再登录或检查登录。"); return; }
        Auth.Text = "请在 Edge 窗口完成验证…";
        try {
            await Task.Run(()=>Node(check ? "booker.mjs --check-auth" : "booker.mjs --login"));
            Auth.Text = "登录已验证  " + DateTime.Now.ToString("HH:mm");
        } catch { Auth.Text="未能验证，请重试校内登录"; throw; }
    }
    async Task Stats() {
        var report = await Task.Run(()=>Node("statistics.mjs"));
        new Window { Owner=win, Title="近 90 天 · 预约与诊断", Width=Math.Min(810,win.ActualWidth),
            Height=Math.Min(555,win.ActualHeight), WindowStartupLocation=WindowStartupLocation.CenterOwner,
            Content=new TextBox{Text=report,IsReadOnly=true,TextWrapping=TextWrapping.Wrap,Padding=new Thickness(20),
              FontFamily=win.FontFamily, FontSize=14,VerticalScrollBarVisibility=ScrollBarVisibility.Auto} }.ShowDialog();
    }
    void Bind(string button, Func<Task> action) {
        Btn(button).Click += async delegate {
            if(busy) return;
            busy = true;
            Find<StackPanel>("Panel").IsEnabled=false;
            try { await action(); }
            catch(Exception e) { Tell("操作未完成。\n\n"+ e.Message); }
            finally { busy=false; Find<StackPanel>("Panel").IsEnabled=true; }
        };
    }
    Assistant() {
        using(var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Plan.xaml"))
            win = (Window)XamlReader.Load(stream);
        win.MaxHeight=SystemParameters.WorkArea.Height;
        win.MaxWidth=SystemParameters.WorkArea.Width;
        Dry.Checked += delegate { Mark(); };
        Real.Checked += delegate { Mark(); };
        win.Closing += (sender,e) => {
            if (busy) { e.Cancel=true; Tell("正在操作中，请等待完成。登录时可关闭专用 Edge 窗口来取消。"); }
            else if (dirty && !Confirm("还有未保存的修改。放弃修改并关闭吗？")) e.Cancel=true;
        };
        Bind("Login",()=>Login(false));
        Bind("Check",()=>Login(true));
        Bind("Save",Save);
        Bind("Enable",Enable);
        Bind("Pause",()=>{ Pause(); return Task.FromResult(0); });
        Bind("Stats",Stats);
        Render(json.Deserialize<Plan>(Node("desktop.mjs load")));
        RefreshTask();
    }
    // Offline UI regression. No click on login, scheduler or order actions.
    void Test(string output) {
        var panel=Find<StackPanel>("Panel");
        panel.Measure(new Size(990,Double.PositiveInfinity));
        panel.Arrange(new Rect(0,0,990,panel.DesiredSize.Height));
        panel.UpdateLayout();
        if (json.Serialize(plan.rows.Select(r=>new {r.day,r.preset,r.enabled,r.slot,r.preferred,r.excluded})) !=
            json.Serialize(ReadForm().rows.Select(r=>new {r.day,r.preset,r.enabled,r.slot,r.preferred,r.excluded})))
            throw new Exception("界面读取失败");
        var bitmap = new RenderTargetBitmap(990,(int)Math.Ceiling(panel.ActualHeight),96,96,PixelFormats.Pbgra32);
        bitmap.Render(panel);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using(var f=File.Create(output)) encoder.Save(f);
    }
    [STAThread] public static int Main(string[] args) {
        bool test = args.Length==2 && args[0]=="--preview";
        try {
            var app=new Assistant();
            if (test) app.Test(args[1]); else app.win.ShowDialog();
            return 0;
        } catch(Exception e) {
            if(test) Console.Error.WriteLine(e);
            else MessageBox.Show("无法打开预约助手。请确认已完整解压软件，并且配置文件有效。\n\n"+e.Message,"场馆预约助手");
            return 1;
        }
    }
}
