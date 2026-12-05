# 隐私政策 · Privacy Policy

**交接单（AI Handoff）** 是一款完全运行在你自己电脑上的开源工具。我们非常重视你的隐私，原则很简单：**你的数据只属于你，作者和任何第三方服务器都看不到。**

---

## 中文说明

### 1. 我们不收集任何数据
- 本工具及配套浏览器扩展 **不设作者服务器**，不会收集、统计、上传或出售你的任何个人信息、聊天内容、浏览记录、IP 地址或使用行为数据。
- 仓库完全开源（MIT 协议），所有代码均可在 GitHub 公开审计。

### 2. 数据存在哪里
- **交接单档案**：以纯文本 Markdown 文件的形式保存在你电脑的 `~/AI-Handoff` 目录中（Windows 为 `%USERPROFILE%\AI-Handoff`），由你直接控制。
- **浏览器扩展缓存**：扩展仅使用浏览器本地存储（`chrome.storage.local`）保存开关设置、上次开场包离线缓存及离线待同步队列，绝不同步到云端账户。

### 3. 扩展与本机/网站之间的通信
- 浏览器扩展仅向你本机运行的 `http://127.0.0.1:17171` 本地服务读写你的交接单数据，不向任何外部地址发起网络请求。
- 当你在受支持的 AI 网站（豆包、千问、Kimi、DeepSeek、腾讯元宝、ChatGPT、Claude、Gemini）开启新对话并主动发送第一条消息时，扩展会将你选择的交接单附在你的消息中一并发送给当前正在使用的该 AI 平台——这与你手动复制粘贴内容给该 AI 没有区别。
- 当 AI 回复末尾出现标准格式的 `【交接单】` 块时，扩展会将其提取并保存回你电脑上的 `~/AI-Handoff`。不读取、不存储聊天页面上的其他内容。

### 4. 浏览器扩展权限用途说明
| 权限 | 用途说明 |
| --- | --- |
| `storage` | 在本机浏览器保存插件设置、离线队列与开场包缓存 |
| `offscreen` | 通过后台离屏页面支持全局快捷键复制开场包到剪贴板 |
| `clipboardWrite` | 当你按快捷键或点击“复制开场包”时写入剪贴板 |
| `notifications` | 在桌面端全局快捷键复制完成或失败时弹出简短提示 |
| `http://127.0.0.1:17171/*` | 与你本机运行的交接单后台服务通信 |
| 受支持 AI 网站的页面脚本 | 仅在用户主动发送新对话首句时附带交接单，以及识别回复末尾的交接块自动存回 |

### 5. 局域网手机访问
- “手机访问”默认**关闭**，本地服务仅监听 `127.0.0.1`。
- 只有当你在设置中手动开启“手机访问”后，局域网内持有二维码随机密钥的设备才能在本地 Wi-Fi 下访问档案柜网页。你可以随时关闭开关或更换密钥。

### 6. 如何查看、修改与彻底删除数据
- 你可以随时用任何文本编辑器直接查看、修改或删除 `~/AI-Handoff` 里的全部文件。
- 运行 `handoff uninstall --purge` 可卸载后台程序并删除本地档案；浏览器扩展可在扩展管理页随时移除。

### 7. 联系方式
如有隐私问题或安全建议，请通过 GitHub Issues 联系：[https://github.com/jaydenxig/ai-handoff/issues](https://github.com/jaydenxig/ai-handoff/issues)

---

## English

**AI Handoff (交接单)** is an open-source, local-first tool that runs entirely on your own computer. **Your data stays on your device — the author and any third-party servers never see it.**

### 1. Zero Data Collection
- The local service and browser extension have **no author-operated backend server**. We do not collect, track, transmit, or sell personal information, chat logs, browsing history, IP addresses, or usage analytics.
- The entire project is open-source under the MIT license.

### 2. Where Data Is Stored
- **Handoff files**: Stored as plain Markdown files on your computer in `~/AI-Handoff` (`%USERPROFILE%\AI-Handoff` on Windows).
- **Extension local cache**: The extension uses `chrome.storage.local` solely to store user preferences, an offline cache of the last context snippet, and an offline capture queue when the local service is temporarily stopped.

### 3. Network & Site Interactions
- The browser extension only communicates with your local service at `http://127.0.0.1:17171`. It makes no external API calls.
- When you send the first message of a new chat on a supported AI site (Doubao, Qwen, Kimi, DeepSeek, Yuanbao, ChatGPT, Claude, Gemini), the extension attaches your selected handoff snippet to your message and sends it directly to the AI site you are currently using — identical to copying and pasting it yourself.
- When a reply ends with a formatted `[HANDOFF]` / `【交接单】` block, the extension saves it to your local `~/AI-Handoff` folder. No other page content is collected or stored.

### 4. Browser Extension Permissions
| Permission | Purpose |
| --- | --- |
| `storage` | Store extension settings, offline cache, and pending save queue locally |
| `offscreen` | Provide clipboard write support for the global copy shortcut in Manifest V3 |
| `clipboardWrite` | Copy your handoff context to the clipboard when requested |
| `notifications` | Show brief confirmation when using the global copy shortcut |
| `http://127.0.0.1:17171/*` | Communicate with the local AI Handoff service on your machine |
| Host permissions for supported AI sites | Attach handoff context to new chats and save `[HANDOFF]` blocks from AI replies |

### 5. Optional LAN Phone Access
- Phone access is **disabled by default**, and the local service binds only to `127.0.0.1`.
- Only when you explicitly enable Phone access in Settings can devices on the same Wi-Fi access the page using the generated secret token. You can disable it or rotate the token at any time.

### 6. Data Control & Deletion
- You can inspect, edit, or delete all files in `~/AI-Handoff` anytime.
- Run `handoff uninstall --purge` to remove the service and delete your local files; remove the extension anytime from your browser's extensions page.

### 7. Contact
For privacy questions or security reports, please open an issue at [https://github.com/jaydenxig/ai-handoff/issues](https://github.com/jaydenxig/ai-handoff/issues).
