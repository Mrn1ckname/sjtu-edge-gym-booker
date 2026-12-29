# 上海交通大学场馆预约助手

## Ubuntu 桌面版

适用于 Ubuntu 22.04 x86_64 和 Microsoft Edge。下载 Ubuntu 便携包后解压运行 `./start.sh`，或在本仓库根目录执行 `bash ubuntu/package.sh` 自行构建。默认演练，使用 GTK 3 和 systemd 用户定时器。详见 [Ubuntu 使用与构建说明](ubuntu/README.md)。


**[直接下载 Windows 免安装版（x64，约 36 MB）](https://github.com/Mrn1ckname/sjtu-edge-gym-booker/releases/latest/download/VenueAssistant-win-x64.zip)**　·　[查看版本说明](https://github.com/Mrn1ckname/sjtu-edge-gym-booker/releases/latest)

按星期选择场馆、项目、时段和场地偏好，使用 Edge 定时预约七天后的场地。支持演练和真实下单，到支付页停止，由本人付款。请遵守学校预约规则，遇到验证码请自行完成。非学校官方软件，不保证预约成功。

![场馆预约助手首次使用界面，按星期设置场馆、时段和优先场地，默认选中演练模式](desktop/preview.png)

## Windows 免安装版

适用于 Windows x64，需要 Microsoft Edge 和 .NET Framework 4.8。已包含 Node.js 和浏览器自动化组件，无需安装编程工具。

1. 点击上方下载链接。若从 Release 页面下载，请在 **Assets** 下选择 **VenueAssistant-win-x64.zip**。标有 Source code 的文件只含源码。
2. 右键压缩包，选择「全部解压」，放到自己的固定文件夹。打开解压后的文件夹，双击 **VenueAssistant.exe**。请保留旁边的 outputs 文件夹。
3. 按下面的步骤设置即可。免安装版无需继续阅读后面的源码安装教程。

### 首次使用

1. 按星期打开需要的日期，选择场馆、项目、使用时段。优先场地可填 `10，9，8`，均无空位时会再考虑其他未排除的场地。更换项目后，请核对编号是否仍适用。
2. 第一次先选「演练」并点「保存计划」，接着点「校内登录」。在弹出的 Edge 中完成登录，必要时点「检查登录」确认。
3. 点「启用 / 更新定时」，核对星期、项目、时间和模式。显示「定时已启用」后即可关闭助手。电脑仍需开机、联网、登录 Windows 并保持可运行。
4. 确认演练结果后，选择「真实下单」并保存，下次运行会按保存的模式执行。付款由本人完成。可点「预约记录」查看 90 天统计。
5. 改场馆、使用时段或场地偏好只需保存。改变启用的星期后，再点「启用 / 更新定时」。暂停定时只影响后续预约，原有日志清理会继续运行。

**已有用户**可在原项目中构建并运行助手，沿用原有计划和登录。不同文件夹的登录和计划互相独立，启用其他目录的定时任务会替换同名任务。只分享原始压缩包，使用过的目录中有个人信息。详见[快速开始](desktop/Quickstart.txt)。

## Windows 源码版

<details>
<summary>点击展开源码安装、进阶配置和开发说明</summary>

GitHub 的 Code → Download ZIP 只含源码。需要预编译的程序时，请用上面的免安装包。已有 Node.js 的用户也可以按下面步骤运行原来的文字向导。

1. 在仓库页面点绿色 **Code → Download ZIP**。右键下载好的压缩包，选 **全部解压**，放到以后会保留的文件夹。
2. 打开解压后的文件夹，双击 **开始设置.cmd**（隐藏扩展名时显示为“开始设置”）。如果打开了 Node.js 下载页，选择 Windows 的 LTS 安装包，按默认选项安装，再双击一次。
3. 按窗口提示选择预约时段和模式。第一次建议选 **演练**，确认日程后按提示保存。周三休息，周日使用羽毛球配置。
4. 窗口会安装依赖并打开 Edge。按窗口提示完成校内登录，再选择是否启用每天的定时任务。看到安装成功提示后即可关闭窗口。
5. 以后要改时段或切换到真实预约，双击同一个文件重新设置。定时任务依赖这个文件夹，请保留原位置。

## 手动安装和高级设置

### 1. 准备电脑和账号

本教程适用于 Windows。你需要 Microsoft Edge、Node.js 22 或更新版本，以及有场馆预约资格的校内账号。普通使用者不需要安装 Python、Codex 或配置 MCP。

先安装 Node.js（从官网 https://nodejs.org/ 下载），安装时保留加入 PATH 的默认选项。安装完成后重新打开 PowerShell，输入：

```powershell
node --version
npm.cmd --version
```

两条命令都应显示版本号。如果提示“无法识别”，先重开终端；仍然失败则检查 Node.js 是否安装成功。下面统一使用 `npm.cmd`，避免 PowerShell 阻止执行 `npm.ps1`。

### 2. 下载项目并进入正确文件夹

不熟悉 Git 可以在本仓库页面点击绿色 **Code → Download ZIP**，解压到固定目录，例如 `D:\sjtu-edge-gym-booker`。不要直接在压缩包里运行，也不要安装定时任务后随意移动文件夹。

打开解压后的 `outputs` → `edge-gym-booker` 文件夹，点击资源管理器地址栏，输入 `powershell` 并回车。新窗口的当前目录应包含 `package.json`、`booker.mjs` 和 `config.example.json`。输入 `dir` 可以检查。

如果已安装 Git，也可以在 PowerShell 中执行：

```powershell
git clone https://github.com/Mrn1ckname/sjtu-edge-gym-booker.git
cd .\sjtu-edge-gym-booker\outputs\edge-gym-booker
```

以下所有命令都在这个 `edge-gym-booker` 文件夹中运行，每次复制一组并等待完成。

### 3. 安装依赖并创建个人配置

```powershell
npm.cmd ci
Copy-Item config.example.json config.json
notepad config.json
```

`npm.cmd ci` 需要联网，完成后会生成 `node_modules`。本工具使用已安装的 Edge，不需要另外下载 Chromium。

**复制配置只需做一次。** 已经配置过时不要再次复制，否则会覆盖个人设置。仓库中的示例默认 `dryRun` 为 `false`，因此首次使用请先在记事本中把它改为 `true`，保存后再运行预约。

JSON 配置注意：使用英文双引号，布尔值写 `true` / `false`，不能加注释，也不要在最后一项后多写逗号。

### 4. 登录并检查

```powershell
npm.cmd run login
```

等待 Edge 打开，在网页中完成校内登录及需要的验证。使用的是专用浏览器配置，你日常 Edge 已登录不代表这里也已登录。脚本确认登录和场地网格后会保存认证并关闭窗口；以终端成功提示为准。

随后执行：

```powershell
npm.cmd run auth
npm.cmd run check
npm.cmd run show-time
npm.cmd test
```

- `auth`：实际打开网站检查登录，必要时尝试恢复，不下单。
- `check`：检查配置是否合法。
- `show-time`：确认目标日期、场馆及开抢时间，以实际输出为准。
- `test`：本地代码自检，不代表网站当前有名额，也不会真实下单。

登录信息保存在本机 `.auth-state.json` 和 `.edge-profile`，不要发送给同学或上传到 GitHub。

### 5. 先做一次不提交的演练

再次用 `notepad config.json` 打开配置，确认 `dryRun` 为 `true`。如果想现在就演练，设置：

- `targetDate`：改为网站当前可预约的具体日期，例如 `"YYYY-MM-DD"`（必须替换为真实日期）。
- `releaseAt`：改为 `null`（不加引号），表示不等待开抢时间。
- `timeSlots`：选择该日期开放的单小时时段，例如 `["17:00-18:00"]`。
- `activityType`、`bookingUrl`：确认对应你想预约的场馆和项目；周日会应用 `sundayBooking` 的覆盖配置。

运行：

```powershell
npm.cmd run check
npm.cmd run book
```

观察 Edge 中选中的日期、项目和时段。`dryRun: true` 只选场，不提交订单；没有可用名额时会重试，不能用“没有下单”判断脚本故障。需要提前结束时，在终端按 `Ctrl+C`。

### 6. 恢复正式配置并安装定时任务

演练结束后，务必将配置恢复为：

```json
"targetDate": "auto",
"releaseAt": "auto",
"dryRun": false
```

上面仅展示要修改的三项，**不要用它替换整个配置文件**。确认时段、场馆正确，再执行：

```powershell
npm.cmd run check
npm.cmd run show-time
powershell -ExecutionPolicy Bypass -File .\install-schedule.ps1
```

看到 `Scheduled task created` 表示安装完成。脚本将按下面的默认计划自动运行；这会真实创建订单，但不会自动付款。Windows 会直接运行 Node.js，不需要打开 Codex 或保持 PowerShell 窗口打开。

在开始菜单搜索“任务计划程序”，进入“任务计划程序库”，找到 `SJTU-Gym-Booker-Recurring`，核对触发器、下次运行时间和任务是否启用。不要为了验证安装就点击“运行”进行真实预约；非启动窗口会跳过，可先使用上面的演练方法。

电脑应保持开机、登录和联网，系统时区设为北京时间 UTC+8。锁屏可以运行；关机不能运行，睡眠唤醒取决于电源设置。电池供电允许启动，但合盖导致睡眠仍可能错过任务。

### 7. 查看结果、停止和排查

- 成功进入支付界面后脚本停止操作，支付由本人完成；不要只凭浏览器打开就判断成功。
- 出现密码或验证码要求时，需要本人处理；登录不会永久有效。
- 运行记录在 `logs` 文件夹，可先查看最新的 `*-run.log`。日志与截图保留72小时，分享前应检查并遮盖个人信息。
- 停止长期自动预约：在任务计划程序中禁用 `SJTU-Gym-Booker-Recurring`。正在运行的窗口可用 `Ctrl+C` 停止。
- 提示找不到 `package.json`：当前目录不正确，请回到第2步。
- `npm.cmd ci` 下载失败：检查网络后重试；不要删除认证文件来解决依赖下载问题。
- 修改了项目位置或 Node.js 安装路径：在新位置重新运行安装定时任务的命令。
- 查看配置字段说明和完整流程：[详细使用文档](outputs/edge-gym-booker/README.md)。

## 修改场馆、时段和每周计划

使用 `notepad config.json` 修改配置并保存，再运行 `npm.cmd run check`。定时任务每次启动会重新读取配置，无须重新安装依赖。

| 配置项 | 填写方法 |
| --- | --- |
| `bookingUrl` / `activityType` | 普通日期使用的场馆详情链接和项目名，示例为学生中心、健身房 |
| `timeSlots` | 例如 `["17:00-18:00"]`；填写网站上的完整时段 |
| `preferredCourts` | 例如 `["场地10", "场地9"]`，按顺序尝试，均无名额时再选其他可用场地 |
| `excludedCourts` | 不希望选择的场地名称关键词；默认 `[]` |
| `enabledDays` | 每周启用的日期，周日为 0，周一至周六为 1 至 6。省略时为除周三外的六天。修改后要更新 Windows 任务 |
| `mondayBooking` 到 `sundayBooking` | 按星期覆盖基础配置，可独立填写场馆、项目、优先场地和时段 |
| `thursdayBooking` | 可选，只在周四覆盖基础配置，例如 `{ "timeSlots": ["16:00-17:00"] }`；示例文件未启用 |
| `keepOpenMinutes` | 完成或报错后保留预约浏览器的时间，默认60分钟 |

程序按**脚本执行当天**应用单日设置，自动预约日期为执行日的七天后。没有单日设置的字段沿用基础配置。桌面版支持选择一个整点时段，已有多时段在未修改时会保留。手动测试也会应用当天的单日设置。

## 更新已有安装

使用Git下载的用户，在仓库根目录执行：

```powershell
git pull --ff-only origin main
cd .\outputs\edge-gym-booker
npm.cmd ci
npm.cmd test
npm.cmd run check
powershell -ExecutionPolicy Bypass -File .\install-schedule.ps1
```

重新安装同名定时任务会更新启动时间，不会立即抢场。保留原有 `config.json`、`.auth-state.json` 和 `.edge-profile`，不要重新复制示例配置。使用ZIP下载的用户先关闭正在运行的预约脚本，再将新版源码解压到原目录，保留这些个人文件，并执行上述安装依赖、检查和安装任务命令。

## 查看近 90 天统计和自动诊断

双击根目录的 **查看预约统计.cmd**，即可查看健身房、羽毛球分别有多少次下单成功、到达支付页、在 20 秒内发出首次下单请求。每次运行结束时，窗口和文字日志也会显示本次诊断。进入支付页后，请本人完成付款。

- 看到“已下单，支付页未确认”或“已有订单待核对”，请及时打开场馆网站的 **我的订单** 查看目标时段。
- 看到“提交结果未知”，说明尚无明确回复。脚本会先查个人订单，未找到且仍在预约窗口内时再尝试。
- 统计按实际发出的下单请求计时，分母是有日志的真实定时运行。手动、演练和跳过记录单列。未启动的日子没有日志。
- 本地 `outputs/edge-gym-booker/statistics` 保存每次运行的摘要，保留 90 天。原始日志和截图保留 72 小时。查看统计或每天清理时会补录现有日志，重复查看不会增加次数。

## 如何确认预约结果

打开 `logs` 中最新的 `*-run.log`，查找“已到达支付界面并停止”；随后由本人支付。选中绿色格子、点击下单或仅打开订单详情都不能单独作为成功依据。`*-run.jsonl` 记录接口耗时、认证恢复、目标日期、选场及提交结果，排查失败时可与文字日志对照。`sinceReleaseMs` 表示提交时距计划开抢时间的毫秒数。

遇到网络变化或导航中断，程序会重试；正在登录回跳时先等待返回场馆网站。出现密码、滑块等人工验证要求时，请在页面完成。11:59:45启动只提供15秒准备时间，登录过期或网站响应较慢时可能错过最早名额。

## 默认计划

- 除周三外，每天 11:59:45 启动，12:00 开抢，12:03停止预约，随后保留Edge界面60分钟；预约七天后的 17:00–18:00。
- 周日：气膜体育中心羽毛球，优先场地10 → 9 → 8 → 7 → 6 → 5；均不可用时再选其他可用场地。
- 周一、周二、周四、周五、周六：学生中心健身房。
- 系统时区应设为北京时间 UTC+8；Windows 任务按本机时间启动。
- 允许电池供电；电脑需保持登录、联网及可运行状态，睡眠唤醒受系统电源设置影响。
- 正常通过点击目标日期获取新数据；登录失效或空页面时整页刷新恢复。无名额或明确被拒时，根据查询耗时和连续次数等待 0.3 至 3 秒。遇到限速提示时依次等待 5、10、20 秒。

## 数据与故障排查

认证文件 `.auth-state.json`、`.edge-profile` 含登录凭据，绝对不要分享。`config.json`、日志、截图和浏览器数据均不纳入 Git。日志保留72小时，独立清理任务每天03:00执行。登录过期可能需要手动登录，无法保证永久有效。

详细配置、认证恢复及运行说明见 [使用文档](outputs/edge-gym-booker/README.md)。主要代码为 `booker.mjs`（流程）、`grid-sync.mjs`（等待新数据）、`diagnostics.mjs`（日志）、`log-retention.mjs`（清理）。

停止自动预约可在 Windows 任务计划程序中禁用 `SJTU-Gym-Booker-Recurring`；清理任务名为 `SJTU-Gym-Booker-LogCleanup`。

## 维护记录

桌面界面由 `desktop/Assistant.cs` 和 `desktop/Plan.xaml` 构建。每周计划和配置读写见 `weekly.mjs`、`desktop.mjs`。离线测试与发布包范围见[桌面版任务记录](TASK-desktop.md)。

开发者在 Windows 上完成源码版依赖安装后，从项目根目录运行以下命令。第一条构建助手，第二条可选，生成内含运行环境的压缩包并下载对应版本的 Node.js 许可证，第三条在工作目录新副本中做离线检查。分发时使用干净的依赖目录，只发送生成的压缩包。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1 -Package
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\verify.ps1
```

当前预约流程在 `outputs/edge-gym-booker/booker.mjs`，查场同步、订单核对和统计分别见 `grid-sync.mjs`、`order-recovery.mjs`、`statistics.mjs`。换机后需重新登录并安装 Windows 任务。最近一次优化的验证范围见 [任务记录](TASK-2026-12-27.md)。

</details>

## 许可

[MIT](LICENSE)。本项目非学校官方软件，与学校无隶属关系。
