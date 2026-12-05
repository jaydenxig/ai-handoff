# 给 AI 的安装说明（Instructions for AI agents）

用户让你"安装 https://github.com/jaydenxig/ai-handoff"时，按下面做。
If the user asks you to install this project, follow these steps.

## 1. 运行安装命令 / Run the installer

macOS / Linux：

```bash
curl -fsSL https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.sh | sh
```

Windows（PowerShell）：

```powershell
irm https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.ps1 | iex
```

- 用户说英文就在 sh 后面加 `-s -- --en`。
- 不想接入 AI 软件加 `--no-mcp`，不想开机自启加 `--no-autostart`。
- 安装只会动这些地方：`~/.ai-handoff`（程序）、`~/AI-Handoff`（档案）、`~/.local/bin/handoff`、开机自启项，以及**已经装了的** AI 软件的 MCP 配置（改之前会备份成 `*.bak-ai-handoff-时间`）。不要另外手动改这些配置。

## 2. 确认装好了 / Verify

```bash
~/.ai-handoff/bin/handoff status
```

看到"正在运行"就行。没跑起来就运行 `~/.ai-handoff/bin/handoff start` 看报错。

## 3. 带用户装浏览器插件 / Walk the user through the extension

这一步浏览器不允许程序代劳，必须用户自己点。用大白话告诉用户：

1. 浏览器地址栏打开 `edge://extensions`（Chrome 是 `chrome://extensions`）
2. 打开"开发者模式"
3. 点"加载解压缩的扩展"，选文件夹：`~/.ai-handoff/app/extension`（把这个路径换成完整路径告诉用户，比如 `/Users/用户名/.ai-handoff/app/extension`）

## 4. 告诉用户怎么用 / Tell the user how to use it

- 档案柜：http://127.0.0.1:17171 ——先在"关于我"里写几句自我介绍，再建一两个项目。
- 网页版 AI：新对话发第一句话时自动带上；AI 写出【交接单】自动存回。
- 桌面软件：⌘/Ctrl + Shift + 1 复制开场包再粘贴。
- 刚接入的 AI 软件（Claude 桌面版、Cursor 等）要重启一次才生效。
