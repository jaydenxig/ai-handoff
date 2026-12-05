// 送给 AI 的文字，中英两套。

export const T = {
  zh: {
    intro: '以下是我的「交接单」，帮你接上我之前的进度。不用复述，直接结合这些背景回答我后面的话。',
    introEmpty: '我在用「交接单」帮各家 AI 接上我的进度，目前还没有记录。',
    introAfter: '———— 以下是我的「交接单」，帮你接上我之前的进度。不用复述，结合它回答我上面的话 ————',
    introAfterEmpty: '———— 我在用「交接单」帮各家 AI 接上我的进度，目前还没有记录 ————',
    profile: '【关于我】',
    project: (name) => `【项目：${name}】`,
    overview: '【我手上的项目】',
    updated: (at, src) => `（更新于 ${at}${src ? ` · 来自 ${src}` : ''}）`,
    labels: { progress: '进度', next: '下一步', blockers: '卡点', decisions: '定了的事' },
    nextShort: '下一步',
    sep: '；',
    rulesPaste: [
      '【规矩】如果这次聊天让某个项目有了实质进展（做完一步、定了一件事、换了方向），或者我说「收工」，请在回复最后用代码块附上交接单。格式如下，没有的项可以省略：',
      '【交接单】<项目名>',
      '进度：<现在做到哪了，一句话>',
      '下一步：<接下来做什么>',
      '卡点：<卡在哪，没有就写“无”>',
      '定了的事：<这次新定下的事，用；隔开>',
    ].join('\n'),
    rulesMcp:
      '【规矩】如果这次聊天让某个项目有了实质进展（做完一步、定了一件事、换了方向），或者我说「收工」，请调用 handoff_save 把进展存进交接单。',
    divider: '——以下是我这次要说的——',
    none: '无',
    sourceUnknown: '手动',
  },
  en: {
    intro: "Below is my Handoff sheet so you can pick up where I left off. Don't repeat it back — just use it as context for what I say next.",
    introEmpty: "I use Handoff to carry my progress between AI assistants. Nothing is recorded yet.",
    introAfter: "———— Below is my Handoff sheet so you can pick up where I left off. Don't repeat it — just use it to answer my message above ————",
    introAfterEmpty: '———— I use Handoff to carry my progress between AI assistants. Nothing is recorded yet ————',
    profile: '[About me]',
    project: (name) => `[Project: ${name}]`,
    overview: '[My projects]',
    updated: (at, src) => `(updated ${at}${src ? ` · from ${src}` : ''})`,
    labels: { progress: 'Progress', next: 'Next', blockers: 'Blockers', decisions: 'Decisions' },
    nextShort: 'next',
    sep: '; ',
    rulesPaste: [
      '[Rule] If this chat makes real progress on a project (a step done, a decision made, a change of direction), or when I say "wrap up", end your reply with a handoff block inside a code block. Format (skip empty lines):',
      '[HANDOFF] <project name>',
      'Progress: <where things stand, one line>',
      'Next: <what to do next>',
      'Blockers: <what is blocking, or "none">',
      'Decisions: <new decisions, separated by ;>',
    ].join('\n'),
    rulesMcp:
      '[Rule] If this chat makes real progress on a project, or when I say "wrap up", call handoff_save to record it.',
    divider: '— my message starts here —',
    none: 'none',
    sourceUnknown: 'manual',
  },
};

export const tr = (lang) => T[lang === 'en' ? 'en' : 'zh'];
