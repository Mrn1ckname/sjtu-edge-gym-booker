# 交大场馆预约助手 · Ubuntu x86_64

本机验证环境为 Ubuntu 22.04.5 LTS、GNOME Wayland、Microsoft Edge 155 和 GTK 3.24。便携包内含 Node.js 24.22.3 与 playwright-core 1.64.1。请使用普通桌面账号运行，保留整个文件夹。无需 npm 或管理员权限。

## 打开助手

已添加启动图标时，按 Super 键搜索「交大场馆预约助手」或「SJTU」。在新电脑上，请先解压到有写入权限的固定目录，在含有 start.sh 的目录右键选「在终端打开」，执行以下命令。

```bash
./start.sh --check
./start.sh --install-menu
./start.sh
```

第二条命令仅为当前用户添加菜单图标，也可以直接执行第三条。若解压工具没有保留可执行权限，在程序目录执行 `chmod +x start.sh ubuntu/runtime/bin/node`。需要系统已安装 Microsoft Edge 稳定版、Python 3、python3-gi 和 gir1.2-gtk-3.0，定时功能使用 systemd 用户服务。

## 第一次预约

1. 选择星期、项目和时段，确认优先和排除场地。多个编号用逗号隔开，可以留空。初次打开时所有星期均关闭，场馆、项目、时段和场地偏好均未选择。请至少启用一天。
2. 先保留「演练」，点「保存计划」。点「校内登录」，在弹出的独立 Edge 中本人完成登录和验证，等助手显示登录已验证。日常 Edge 的登录状态不共享。
3. 点「启用 / 更新定时」并确认。助手右上角会显示当前已保存的模式和定时状态。首次启用前不会自动预约。演练与正式预约使用相同时间表，演练只选场地，不提交订单。
4. 点「预约记录」查看演练结果。需要真实预约时选择「真实下单」并保存确认。已启用的定时任务下次直接采用新设置。到支付页停止，请本人付款。下单结果不明确时，先到校方网站核对「我的订单」。
5. 「暂停定时」停止后续预约，已开始的任务和日志清理继续运行。仅关闭助手窗口不会暂停定时。

每天北京时间 11:59:45 检查已保存的计划，仅在启用的星期启动 Edge。12:00 开始预约七天后的场地，12:03 停止新尝试。修改星期后只需保存。请保持开机、联网、已登录图形桌面且未休眠。错过的预约不补跑。网络环境变化后，建议提前点击「检查登录」，并在定时开始前关闭专用 Edge 的其他操作。登录可能过期，验证码需要本人处理。

## 数据和卸载

计划、专用浏览器、登录凭据、日志和统计在程序目录的 `outputs/edge-gym-booker/`。请勿分享使用过的目录，尤其是 .auth-state.json 和 .edge-profile。日志与截图保留 72 小时，统计保留 90 天。启用定时后每天 03:00 清理。请只分享原始压缩包。

查看定时状态或排查未启动的问题，可在终端执行以下命令。

```bash
systemctl --user list-timers 'sjtu-gym-booker*'
journalctl --user -u sjtu-gym-booker.service -n 30
```

移动或删除目录前，先在原目录移除两个定时器和菜单入口。以下命令会保留个人数据。移动后重新添加菜单并在助手里启用定时。

```bash
./start.sh --remove-timers
./start.sh --remove-menu
```

## 源码构建

基于 [Mrn1ckname/sjtu-edge-gym-booker](https://github.com/Mrn1ckname/sjtu-edge-gym-booker) 的 c81b601。原项目使用 MIT 许可。第三方许可随运行时和依赖附带。本工具非校方官方软件，请遵守学校预约规则，不保证有名额或预约成功。

在**完整源码**的根目录运行 `bash ubuntu/package.sh`，会校验并提取官方 Node 和 npm 依赖，在 dist 中生成不含个人数据的便携压缩包。构建需有 curl、Python 3、tar 和 xz。也可以使用已有的 Node.js 22+，在 outputs/edge-gym-booker 中执行 `npm ci` 和 `npm test`，再回到根目录运行 `./start.sh`。运行 `python3 -B ubuntu/test_backend.py` 可离线检查 Ubuntu 定时和入口逻辑。
