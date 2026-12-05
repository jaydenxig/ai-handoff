// 每家 AI 网站只需要配三样：网址、怎么判断是“新对话”、发送按钮长什么样（认不出也没关系，按回车照样能用）。
// clickFallback：这家网站不认插件模拟的回车，交接单放进去之后改为点发送按钮。
// 插件的主要逻辑是通用的：认“你正在打字的那个框”和“回复里的代码块”，不依赖具体网页结构。
// 想加一家新网站：在这里加一行，再在 manifest.json 的 matches 里加上网址。

/* eslint-disable no-unused-vars */
var HANDOFF_SITES = [
  {
    id: 'doubao',
    name: '豆包',
    hosts: ['www.doubao.com', 'doubao.com'],
    isNew: (u) => /^\/chat\/?$/.test(u.pathname),
    send: '[data-testid="chat_input_send_button"], #flow-end-msg-send',
    clickFallback: true, // 模拟的回车不认，要点发送按钮
  },
  {
    id: 'qianwen',
    name: '千问',
    hosts: ['www.qianwen.com', 'qianwen.com', 'www.tongyi.com', 'tongyi.com', 'tongyi.aliyun.com'],
    isNew: (u) => /^\/(chat|qianwen)?\/?$/.test(u.pathname),
    send: 'button[aria-label="发送消息"]',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    hosts: ['chat.deepseek.com'],
    isNew: (u) => !/\/chat\/s\//.test(u.pathname),
    send: '._7436101, [class*="send" i][role="button"]',
  },
  {
    id: 'yuanbao',
    name: '元宝',
    hosts: ['yuanbao.tencent.com'],
    isNew: (u) => /^\/chat(\/[^/]+)?\/?$/.test(u.pathname),
    send: '#yuanbao-send-btn',
  },
  {
    id: 'kimi',
    name: 'Kimi',
    hosts: ['www.kimi.com', 'kimi.com', 'kimi.moonshot.cn'],
    isNew: (u) => !/^\/chat\//.test(u.pathname),
    send: '.send-button-container, .send-button',
    // Kimi 不认任何模拟的回车或点击：交接单会放进输入框，提示你再按一次回车
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    isNew: (u) => !/\/c\//.test(u.pathname),
    send: '[data-testid="send-button"], #composer-submit-button',
  },
  {
    id: 'claude',
    name: 'Claude',
    hosts: ['claude.ai'],
    isNew: (u) => !/^\/chat\//.test(u.pathname),
    send: 'button[aria-label="Send message"], button[aria-label="发送消息"]',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    hosts: ['gemini.google.com'],
    isNew: (u) => /^\/(u\/\d+\/)?(app|gem\/[^/]+)\/?$/.test(u.pathname),
    send: 'button.send-button',
  },
];
