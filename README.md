<p align="center">
  <img src="./src/art/calf.png" width="96" height="96" alt="牛牛同屏小牛图标">
</p>
<h1 align="center">牛牛同屏</h1>
<p align="center">在一个 Windows 窗口里看多路虎牙直播，分别调整主播音量，合并阅读弹幕。</p>
<p align="center">
  <a href="https://github.com/jacky12138-cell/niuniu/releases/latest"><strong>下载 Windows 便携版</strong></a> ·
  <a href="./使用说明.md">使用说明与快捷键</a> ·
  <a href="#从源码构建">从源码构建</a> ·
  <a href="./src/rooms.txt">直播间名单</a>
</p>

## 开始观看

便携版解压后双击 `牛牛同屏.exe`。运行环境为 Windows 10/11 x64 和 Microsoft Edge WebView2 运行时。拿到源码的用户可按下方步骤构建。

首次启动默认四屏静音。想同时收看名单里所有正在直播的主播，先点顶部的 **全部**，再选 **全部收听**。在每个画面下方拖动音量条，软件会记住这位主播的音量。

**v1.3.0** 登录虎牙后，右侧底部直接显示输入框和「发送」。点击主播头像或画面，「发给」会跟随切换，合并阅读时也只向选中的房间发送。来回切换两个房间时，软件会复用刚才的发言区。点画面底栏的清晰度，可切换该房间开放的画质。

点击顶部设置旁的 **太阳或月亮** 切换浅色、深色主题。切换时直播继续播放，下次启动沿用上次选择。

按 **L** 把左侧名单收成一列头像。绿点表示正在直播，绿色亮边标出主画面。点头像切换主播，拖到画面上可以换位。再按一次 **L** 恢复名单。

| 功能 | 操作 |
| --- | --- |
| 画面布局 | 单、双、四、六、九屏或全部，最多 11 路。拖动主播名换位，双击画面放大 |
| 声音 | 单独收听跟随主画面，全部收听支持每路音量和临时静音。总音量按比例调节各路声音 |
| 弹幕 | 支持筛选、去重、字号和时间显示。需要额外验证时点「展开互动」进入虎牙原页 |
| 播放 | 智能画质会根据布局和播放状态调整。点击每个画面底栏的画质按钮，可查看虎牙实际提供的档位和权限提示 |

## 从源码构建

在 Windows x64 上准备 Node.js 24、npm 和 .NET Framework 4.8 的 C# 编译器。构建脚本会调用 Windows 的 `curl.exe` 和 `tar.exe`，首次构建需要联网下载固定版本的 WebView2 SDK 并校验文件。

在项目根目录打开 PowerShell，运行以下命令。

```powershell
npm.cmd ci --ignore-scripts --no-fund --no-audit
npm.cmd run check
npm.cmd run build
```

生成的程序是 `发布\牛牛同屏.exe`。日常使用无需 Node.js、编译器或本地服务器。分发便携版时请一并保留 `发布\第三方许可.txt` 和 `使用说明.md`。

## 项目结构

- [src/rooms.txt](./src/rooms.txt) 和 [src/roster.json](./src/roster.json) 定义 11 个房间的链接、房号、主播名和头像地址。两份文件按相同顺序排列。构建会校验名单并将它打包进程序。
- `src/native` 实现 Windows 窗口、WebView2、资源加载、状态请求和播放器适配。游客使用内嵌播放器，登录后由 `RoomViews.cs` 为各画面加载独立的虎牙顶层页面，使用同一个本机 WebView2 配置。
- `src/web` 实现分屏、音量控制、弹幕阅读、互动区布局及本地设置。`src/native/Account.cs` 管理独立的虎牙官方页面。登录和发言使用网页原有的控件，用户自行点击发送。
- `tests` 包含无需联网的状态与协议测试以及本机联机测试。联机测试使用临时的 WebView2 配置与静音窗口。

## 联机验证

<details>
<summary>运行可选的 WebView2 联机测试</summary>

在项目根目录用 PowerShell 运行下列命令。测试程序会连接名单中的直播间，使用独立的静音窗口，完成后自行退出。多路音量测试需要至少两位主播开播。截图和诊断只保存在 `dev/check/`，可能包含直播内容和弹幕，请勿提交到仓库。

```powershell
npm.cmd run verify
$test = (Resolve-Path 'dev\check').Path
Start-Process -FilePath "$test\TestLive.exe" -WorkingDirectory $test -WindowStyle Hidden -Wait
Get-Content -LiteralPath 'dev\check\stats-49.json' -Raw -Encoding UTF8
```

在上面的 `Start-Process` 命令末尾加上 `-ArgumentList '--direct'`，可在游客状态下测试登录后使用的独立页面播放器。它不会登录或发送弹幕。各播放器的截图另存为 `tile-*.png`，主窗口截图只包含底层界面。快照 57 记录画质菜单，58 记录头像栏，59 记录浅色主题。查看 `qualitySwitch` 可确认手动切换的档位及播放器实际返回的结果。

验证登录后的发言区时，在正式版用本人的虎牙账号登录。直接选中两个正在直播的房间并来回切换，核对右侧的「发给」、输入框和发送按钮。游客的登录提示不会被识别成可用的输入框。

测试构建才包含截图、调整测试窗口尺寸和输出诊断记录的控制命令。正式构建不包含这些命令。测试快照 40 至 42 记录四屏及单独收听，50 至 53 依次记录全部收听、单路静音、总静音和快速切回单独收听。43 和 44 记录所有开播房间的混音状态，45 至 49 记录六屏、暂停恢复、放大和小窗口状态。检查视频是否连续时，请比较同一房间的帧总数和丢帧计数，切换清晰度后计数可能重置。

快照 54 记录第二路调到 35% 后的独立音量，55 记录各路设置不同且总音量调到 60% 时的结果。每路输出按总音量除以同屏开播且未暂停的路数的平方根，再乘该路的音量比例计算。单路静音不会改变其他主播的音量。

</details>

## 数据与第三方组件

牛牛同屏是独立开发的非官方客户端。播放、发言和画质权限以虎牙和直播间的实际规则为准。登录后若个别画面仍显示「需登录」，可在该画质菜单点「重新同步此房间」。多个房间出现问题时，点击顶部昵称，重新同步登录和画质。

偏好设置和 WebView2 浏览数据位于 `%LOCALAPPDATA%\NiuNiuLive`。登录状态由本机 WebView2 配置维护。程序读取页面显示的昵称和登录状态，不读取密码、验证码或聊天输入框内容。共用电脑时请点击「退出本机登录」。这会清理本程序的站点数据，保留布局、音量等观看偏好。

程序使用 Microsoft Edge WebView2 和 Lucide 图标，相关许可见 [第三方许可](./THIRD-PARTY-NOTICES.txt)。构建脚本使用 `@resvg/resvg-js` 生成小牛图标。依赖版本见 [package-lock.json](./package-lock.json)。
