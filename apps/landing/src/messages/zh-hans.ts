import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - 在你自己的设备上运行本地 AI',
      description:
        '本地 AI 平台，为每个人打造，不只面向开发者。在你的设备上运行文本、语音、图像、视频和音乐模型。免费、私密，开箱即用。',
    },
    pricing: {
      title: '价格 - Hearthscale',
      description:
        'Hearthscale 及官方 App 均可免费使用，无需账户。抢先体验阶段对所有人免费；Supporter 方案和 Enterprise 许可证将于稍后推出。',
    },
    download: {
      title: '下载 Hearthscale：Windows 和 Linux 版',
      description:
        'Windows 和 Linux 版 Hearthscale、Hearthscale Server，以及适用于无图形界面服务器的一行命令安装。免费。macOS 版尚未发布。',
    },
    enterprise: {
      title: '面向企业和机构的 Hearthscale - 私有化部署 AI',
      description:
        '面向企业和机构的私有化本地部署 AI：每个工位都能用上本地模型。Enterprise 许可证每用户每月 20 USD，或每用户每年 200 USD。',
    },
    about: {
      title: '关于 Hearthscale',
      description:
        '了解 Hearthscale：一款免费的桌面 App，用于在你自己的设备上运行 AI 模型，也是基于这些模型的 App 和智能体平台。',
    },
    contact: {
      title: '联系我们 - Hearthscale',
      description: '如何联系 Hearthscale。',
    },
    offline: {
      title: '离线 AI，在你自己的设备上运行 - Hearthscale',
      description:
        '无需联网即可使用 AI。Hearthscale 在你自己的设备上运行聊天、语音、图像、视频和音乐模型。免费，支持 Windows 和 Linux。',
    },
    private: {
      title: '私有 AI，在你自己的设备上运行 - Hearthscale',
      description:
        '私有 AI，支持聊天、语音、图片和音乐。模型在你自己的设备上运行，你的对话和文件也都留在设备上。免费，无需账户。',
    },
    airGapped: {
      title: '物理隔离内网 AI，部署在自有硬件上 - Hearthscale',
      description:
        '面向内网、物理隔离网络和私有化部署环境的 AI。Hearthscale 无需联网即可使用，一台 Server 就能为整个团队提供模型。',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: '网站',
    openMenu: '打开菜单',
    closeMenu: '关闭菜单',
    download: '下载',
    pricing: '价格',
    marketplace: 'Marketplace',
    resources: '资源',
    docs: '文档',
    changelog: '更新日志',
    blog: '博客',
    enterprise: 'Enterprise',
    account: '账户',
  },
  get: {
    label: '获取 Hearthscale',
    labelFor: '获取 {0} 版 Hearthscale',
    more: '更多平台',
  },
  home: {
    h1: '你的 AI，归你所有。',
    lead: [
      '本地 AI 平台，为每个人打造，不只面向开发者。',
      '文本、语音、图像、视频和音乐模型。免费、私密，开箱即用。',
    ],
    carousel: 'App 实际运行效果',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: '只需几句话，就能在 Music studio 中创作歌曲，可选用 {0}、{1} 和 {2} 等音乐模型。',
        alt: 'Music studio 中一首根据描述生成的歌曲，鼓声和其他声部被拆分到各自的音轨上',
      },
      sideBySide: {
        app: 'Ash 和 Browser',
        line: '最多可将四个 App 并排放置：点击 Split，或将标签页拖到边缘。Ash 可与旁边的 App 协同工作；在这里，Ash 借助 {0} 读取 Browser 中的网页。',
        alt: 'Ash 和 Browser 并排显示：被问到“where are these from? could I make them at home?”时，Ash 根据旁边 Browser 中显示的维基百科 Pastel de nata（葡式蛋挞）页面作答',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: '将每场会议转为文字稿和条理清晰的纪要。你可以为 Meeting notes 选择转写和撰写所用的模型，例如用 {0} 转写，用 {1} 撰写纪要。',
        alt: 'Meeting notes 中一场咖啡馆开业会议的纪要，根据录音整理而成，旁边是 Tom 和 Anna 的对话文字稿',
      },
      imageStudio: {
        app: 'Image studio',
        line: '在 Image studio 中创作和编辑图片。试试 {0}、{1}，或你安装的任何其他图像模型。',
        alt: 'Image studio 中一张根据描述生成的 Harbour Street Café 图片，以及当天生成的其他图片',
      },
      ash: {
        app: 'Ash',
        line: '和 Ash 聊天、做计划，基于你的文件完成工作。Ash 可搭配你选择的任何聊天模型：在配有显卡的 PC 上可用 {0} 和 {1}，在 {3} 上可用 {2}。',
        alt: 'Ash 根据 Café opening 文件夹中的笔记整理出开业当天的清单，旁边是项目和对话列表',
      },
    },
    statement: ['在这里运行。', '也留在这里。'],
    rows: {
      apps: {
        title: 'App，不只是聊天框。',
        body: '从 Marketplace 安装 App，或基于本地模型开发你自己的 App：AI 会议记录工具、音乐或视频编辑器、内置 AI 的电子邮件客户端。借助 App，你可以轻松试用各类开放模型，你的数据也始终留在你的设备上，私密无虞。',
        alt: 'Hearthscale App 中的 Marketplace：大幅封面上是 Music studio，下方列出其他 App',
      },
      server: {
        title: '用 Hearthscale Server 服务更多设备。',
        body: '在你性能最强的设备上运行 Hearthscale Server，其他装有 Hearthscale 的设备都能使用上面的模型。连接采用端到端加密，在无法访问互联网的局域网中也能正常使用。一台设备即可为整个机构提供模型。',
        alt: 'Hearthscale Server 中的模型，涵盖聊天、视觉、语音转写、音乐、嵌入、语音合成和图像生成',
      },
      secure: {
        title: '默认即安全。',
        body: '每个 App 都在沙盒中运行，只能访问你授权的文件和文件夹。你可以为每个 App 设置权限级别；在 Auto 级别下，分类器会检查工具调用，并拦截有风险的调用。',
        alt: 'Ash 被要求把菜单做成 PDF：沙盒拦下了一条需要访问 pypi.org 来安装 reportlab 的命令，并给出 Not now 和 Allow 两个选项',
      },
      yours: {
        title: '专属于你。',
        body: '自定义 Hearthscale 的浅色和深色模式、配色、主题与字体。你可以自己创建主题，也可以从 Marketplace 下载，比如让外观与机构的品牌形象保持一致。',
        alt: 'Appearance 设置：颜色模式，Hearthscale、Compact 和 Cupertino 三款主题，以及多种配色',
      },
    },
    faqNote: '关于 Hearthscale 的常见问题。',
    faq: [
      {
        question: 'Hearthscale 是什么？',
        answer:
          'Hearthscale 是一款适用于 Windows 和 Linux 的免费 App，用于在你自己的设备上运行 AI 模型。macOS 版即将推出。安装 App，就能聊天、记录会议纪要、创作音乐、生成图片等等。你不需要任何 AI 知识。',
      },
      {
        question: 'Hearthscale 安全吗？',
        answer:
          '安全。你的 AI 模型在 Hearthscale Server 中运行，可以在你正在使用的设备上，也可以在一台性能更强、供你其他设备连接的设备上。设备之间的连接通过开源网络库 iroh 进行端到端加密，只有这两台设备能读取其中的内容。只有你批准的设备才能连接，而且它们永远无法访问 Server 所在设备上的文件。',
      },
      {
        question: 'Hearthscale 能离线使用吗？',
        answer: '可以。模型下载完成后，你无需联网即可使用。只有下载模型、App 和更新时才需要联网。',
      },
      {
        question: '运行 Hearthscale 需要什么配置？',
        answer:
          '一台 64 位电脑，系统为 Windows 10、Windows 11 或 Linux。显卡能让模型运行得更快，但不是必需的。在你下载模型之前，Server 会显示你的设备能运行哪些模型。',
      },
      {
        question: '可以运行任何模型吗？',
        answer:
          '可以，只要 Hearthscale Server 的某个推理引擎能运行它。你可以在 Server 中搜索 Hugging Face，或导入已有的 GGUF 文件。你也可以连接 Ollama、LM Studio 或云服务。',
      },
      {
        question: 'Hearthscale 只能使用一种推理引擎吗？',
        answer:
          '不是。Hearthscale Server 自带多个推理引擎，例如 llama.cpp、stable-diffusion.cpp 和 whisper.cpp，并会安装适合你设备的版本。新的推理引擎会随更新推出。',
      },
      {
        question: 'Hearthscale Server 有什么作用？',
        answer:
          'Hearthscale Server 为你的所有 App 运行模型。App 会指定所需的模型，由 Server 负责下载、加载和运行。Server 随 Hearthscale 一起提供，也可以单独安装。',
      },
      {
        question: 'Server 可以在其他设备上运行吗？',
        answer:
          '可以。把 Server 运行在你性能最强的设备上，你的其他设备就能使用上面的模型。在同一网络中，无需账户，也无需联网。每台新设备连接前，Server 都会先询问你。',
      },
      {
        question: '我的数据会离开我的设备吗？',
        answer:
          '使用本地模型时，你的对话和文件都留在你的设备上，我们永远看不到。默认情况下，使用数据会发送给我们，你可以在 Settings → Privacy 中关闭。浏览网页和使用连接器时，请求所需的数据会发送到相应的网站和服务。',
      },
      {
        question: 'Hearthscale 免费吗？',
        answer:
          '是的。Hearthscale 和 Hearthscale 官方 App 均免费，无需账户。抢先体验阶段对所有人免费；可选的 Supporter 方案和面向机构的 Enterprise 许可证将于稍后推出。',
      },
      {
        question: '我可以使用哪些 App？',
        answer:
          '你可以从 Marketplace 安装想要的 App。Hearthscale 官方 App 均免费：Ash（用于处理文件的 AI 助手），以及 Browser、Files、Diff、Terminal、Schedules 和 Artifacts。',
      },
      {
        question: '权限级别有什么作用？',
        answer:
          '在默认的 Supervised 级别下，App 执行任何你未允许的操作前都会先询问你。在 Auto 级别下，由一个模型审查这些操作，并拒绝未通过审查的操作。在 Full access 级别下，这些操作无需审查即可执行。Bypass all permissions 会在警告后为单个 App 关闭所有检查。',
      },
      {
        question: '我可以为 Hearthscale 开发 App 吗？',
        answer:
          '可以。借助开发者文档和 npm 上的 SDK，你可以开发 App、连接器和主题，并从 GitHub 发布。使用 OpenAI 的 Apps SDK 开发的 App 也能运行，Server 还提供与 OpenAI 兼容的 API。',
      },
      {
        question: 'Hearthscale 支持中文吗？',
        answer: 'Hearthscale App 的界面为英文。你可以用中文与大多数聊天模型对话。',
      },
    ],
    close: '把 AI 带回家。',
  },
  faq: '常见问题',
  footer: {
    product: '产品',
    models: '模型',
    offline: '离线 AI',
    private: '私有 AI',
    airGapped: '物理隔离 AI',
    run: 'What can I run?',
    developers: '开发者',
    build: '开发 App',
    publish: '发布',
    company: '公司',
    about: '关于',
    contact: '联系我们',
    legal: '法律信息',
    privacy: '隐私',
    terms: '条款',
    language: '语言',
    scheme: '切换浅色和深色模式',
  },
  pricing: {
    h1: '免费。',
    lead: ['无附加条件。', '无需账户。'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale 官方 App 均免费：Ash 是一款专为 Hearthscale 和本地模型打造的强大通用智能体，另有 Browser、Files、Diff、Terminal、Schedules 和 Artifacts。其他 App 可从 App Marketplace 下载或购买。价格由开发者决定，你的每次购买都会支持第三方开发者。',
      browse: '浏览 Marketplace',
    },
    plans: {
      title: '100% 由用户资助。',
      note: '抢先体验阶段免费。Supporter 方案和 Enterprise 许可证将于稍后推出。',
      soon: '即将推出',
      supporter: {
        name: 'Supporter',
        unit: '每月',
        points: ['资助独立开发', '抢先获取新版本', '随时取消'],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: '每用户每年',
        perMonth: '每用户每月',
        points: ['商业用途所必需', '在官网展示你的机构', '优先支持', '对公账单结算'],
      },
      billing: '计费周期',
      yearly: '按年',
      monthly: '按月',
    },
    faqNote: '关于价格的常见问题。',
    faq: [
      {
        question: '商业用途需要付费吗？',
        answer:
          '抢先体验阶段不需要：Hearthscale 对所有人免费，工作中使用也是如此。Enterprise 许可证推出后，在工作中长期使用 Hearthscale 将需要购买：每用户每月 20 USD，或每用户每年 200 USD。',
      },
      {
        question: 'Supporter 方案能为我带来什么？',
        answer:
          '它让 Hearthscale 保持独立。Supporter 可以抢先体验新版本。该方案为可选，你可以随时取消。',
      },
      {
        question: 'Marketplace 中的 App 是免费的吗？',
        answer:
          '有些是，Hearthscale 官方 App 则始终免费：Ash、Browser、Files、Diff、Terminal、Schedules 和 Artifacts。每位开发者自行为自己的 App 定价，购买款项归该开发者所有。',
      },
      {
        question: '你们会存储、访问或处理我的数据吗？',
        answer:
          '我们永远看不到你的对话、提示词或文件：Hearthscale 在你的设备上运行，这些内容也都留在你的设备上。默认情况下，Hearthscale App 和 Server 会向我们发送使用数据：你使用了哪些功能、模型的运行情况，以及运行模型的硬件。每个事件发出前你都可以查看，也可以在 Settings → Privacy 中关闭。支持 Hearthscale 或购买许可证确实需要账户，除支付服务商和法律要求的信息外，我们不会保留你的任何其他信息。这不会改变模型的运行位置，也不会改变我们能看到的内容。你的会话始终私密。',
      },
    ],
  },
  download: {
    title: '下载 Hearthscale',
    lead: '一次安装，应有尽有。免费。',
    row: '{0} {1} 版',
    otherBuilds: '{0} 的其他 {1} 版本',
    beta: 'Beta 版',
    armBeta: '此版本中的图像、音乐和视频功能已关闭。',
    soon: '即将推出',
    systems: '支持 64 位 Windows 10、Windows 11 和 Linux。macOS 版即将推出。',
    server: {
      title: '下载 Hearthscale Server',
      lead: 'Hearthscale Server 独立安装包。* 它能把任何设备变成 Hearthscale 服务器，为 Hearthscale 客户端提供 AI 模型。',
      name: 'Server',
      note: '* 运行 Hearthscale 无需安装此项。',
    },
    commandLine: {
      title: '通过命令行安装',
      lead: '适合技术用户：以无界面方式安装服务器（hearthd）和客户端后端（hearthp），用于服务器和云实例部署。',
      server: '无界面服务器（hearthd）',
      client: '无界面客户端后端（hearthp）',
      macAndLinux: 'macOS 和 Linux',
    },
  },
  about: {
    title: '关于 Hearthscale',
    body: 'Hearthscale 是一款适用于 Windows 和 Linux 的桌面 App，用于在你自己的设备上运行 AI 模型，也是一个平台，承载使用这些模型的 App 和智能体。Hearthscale 免费使用，无需账户。App 来自 Marketplace，每个 App 都在沙盒中按你设定的权限级别运行；借助 Hearthscale Server，一台机器上运行的模型可供你的所有设备使用。Hearthscale 由 {0} 打造。',
  },
  contact: {
    title: '联系我们',
    body: 'Hearthscale 由 {0} 运营。你可以在 {1} 上找到我们。机构可以通过 {2} 页面提交需求。',
  },
  enterprise: {
    h1: '只有本地，才是真正的私密。',
    lead: '你的数据很宝贵，理应始终归你所有。借助 Hearthscale，机构可以轻松构建、使用和部署本地 AI 应用：智能体，以及电子邮件、自动补全、语音输入等日常工具中的 AI。Hearthscale 在设计之初就充分考虑了数据隐私、可审计性和机构的需求。一台运行 Hearthscale Server 的高性能机器，即可为整个团队提供推理服务。一切都在你自己的硬件上本地部署运行，联网或断网均可。',
    supporting: {
      title: '支持我们的机构',
      note: [
        '有了机构的支持，Hearthscale 才能保持 100% 由用户资助。抢先体验阶段免费，工作中使用也是如此；Enterprise 许可证将于稍后推出。',
        '每用户每月 20 USD，或每用户每年 200 USD。',
      ],
      licence: '查看许可证',
    },
    request: {
      title: '告诉我们你的需求。',
      note: '无论是功能、部署，还是关于许可证的问题，欢迎联系我们。',
      thanks: '感谢你的来信。我们将回复至 {0}。',
      firstName: '名',
      lastName: '姓',
      email: '工作邮箱',
      organisation: '机构名称',
      teamSize: '将有多少人使用 Hearthscale？',
      sizes: [
        '1 至 10 人',
        '11 至 50 人',
        '51 至 200 人',
        '201 至 1,000 人',
        '超过 1,000 人',
        '尚不确定',
      ],
      message: '留言',
      placeholder: '你的机构需要什么？',
      send: '发送',
      failed: '请求未能发送。',
    },
  },
  // The page of the models a computer can run: the form and its answer, what
  // decides which models run, the chat models for the usual graphics memory,
  // how the speeds are measured, and the questions of a visitor who searched
  // for it.
  run: {
    h1: 'What AI models can your computer run?',
    lead: 'Choose the memory of your graphics card and of your computer to see the recommended models, with their size and speed.',
    form: {
      label: 'Your computer',
      graphics: 'Graphics memory',
      none: 'None or integrated graphics',
      memory: 'Memory',
      cards: 'Graphics cards',
      // {0} is a number.
      gigabytes: '{0} GB',
      // {0} is the name of a graphics card, {1} its memory in gigabytes.
      card: '{0}, {1}',
      system: 'System memory',
    },
    kinds: {
      chat: 'Chat models',
      transcription: 'Transcription models',
      speech: 'Speech models',
      image: 'Image models',
      music: 'Music models',
      video: 'Video models',
    },
    fit: {
      whole: {
        label: 'All on the graphics card',
        tip: 'Your graphics card holds the whole model and room for its work.',
      },
      part: {
        label: 'Partly on the graphics card',
        tip: 'Your graphics card holds part of the model, and the rest is in system memory, which is slower.',
      },
      processor: {
        label: 'On the processor',
        tip: 'The model is in system memory, and the processor does the work.',
      },
    },
    // {0} is a number.
    speed: '{0} tokens a second',
    // {0} is a number of computers, five or more.
    measured: 'Measured on {0} computers',
    estimated: 'Estimated',
    open: 'Open in Hearthscale',
    failed: 'The recommended models could not be loaded. Try again later.',
    explain: {
      title: 'What decides which models your computer can run',
      body: [
        'Memory. While you use a model, its weights, the files you download, stay in memory. A chat model also keeps its context there: the conversation and the files you give it.',
        'A graphics card does the work fastest from its own memory, also called VRAM. Hearthscale Server keeps 512 MB of it for other programs, and a chat model’s context takes 15% of the size of its files, at least 1.5 GB. Where the graphics card cannot hold the whole model, the rest goes to system memory, which is slower.',
        'With no graphics card, the processor does the work, and half of system memory is the most a model can use. Integrated graphics share system memory, so they count as no graphics card.',
        'Quantization stores the weights at lower precision. A smaller quantization needs less memory and disk space, with some loss of quality.',
        'The models are recommended by the same estimate as the Recommended list of Hearthscale Server. Before it loads a model, the Server plans the memory from what is free at that moment.',
      ],
      more: 'How the Server plans a load',
    },
    // Each section: the chat models recommended for one computer, filled in
    // by the browser under words that state that computer.
    sections: {
      '8-gb': {
        title: 'Chat models for 8 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 8 GB of memory and 16 GB of system memory. The card holds a chat model of up to 6 GB whole, with room for its context.',
      },
      '12-gb': {
        title: 'Chat models for 12 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 12 GB of memory and 32 GB of system memory. The card holds a chat model of up to 10 GB whole, with room for its context.',
      },
      '16-gb': {
        title: 'Chat models for 16 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 16 GB of memory and 32 GB of system memory. The card holds a chat model of up to about 13 GB whole, with room for its context.',
      },
      '24-gb': {
        title: 'Chat models for 24 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 24 GB of memory and 64 GB of system memory. The card holds a chat model of up to about 20 GB whole, with room for its context.',
      },
      'no-graphics-card': {
        title: 'Chat models without a graphics card',
        body: 'The local LLMs recommended for a computer with no graphics card, or with integrated graphics, and 16 GB of system memory. Half of system memory, 8 GB, holds the model, and the processor does the work.',
      },
    },
    speeds: {
      title: 'How the speeds are measured',
      body: [
        'Hearthscale Server measures the writing speed of each chat model, and sends the median of the day in a daily performance report while Share usage data is on.',
        'A speed is shown as measured where at least five computers with the same graphics memory, or the same graphics card, reported the model in the last 30 days. It is the median of their speeds. A report names no device, so two computers count as different where their processor, system memory or largest graphics device differ. Elsewhere, the speed is estimated from the size of the model and the memory it is in.',
      ],
      more: 'What a daily report holds',
    },
    faqNote: 'Frequently asked questions about running AI on your computer.',
    faq: [
      {
        question: 'Can I run AI without a graphics card?',
        answer:
          'Yes. Without a graphics card, the processor does the work in system memory, which is slower. Choose None or integrated graphics above to see the models recommended for your memory.',
      },
      {
        question: 'How much VRAM do I need for a local LLM?',
        answer:
          'Your graphics card must hold the model’s files and its context, which takes 15% of the size of the files and at least 1.5 GB. Hearthscale Server also keeps 512 MB of the card for other programs. So an 8 GB card holds a chat model of up to 6 GB whole, and a 24 GB card one of about 20 GB. Where the card holds less, the rest goes to system memory, which is slower.',
      },
      {
        question: 'Does it work with AMD graphics cards?',
        answer:
          'Yes. On Windows and Linux, Hearthscale Server runs models on AMD, Intel and NVIDIA graphics cards with the Vulkan build of each runtime. On Windows with an NVIDIA graphics card, the Server then moves to the faster CUDA builds.',
      },
      {
        question: 'Can I run AI on a laptop?',
        answer:
          'Yes. Integrated graphics share system memory, so a laptop with integrated graphics gets the recommendations for no graphics card. A laptop with a graphics card of its own gets those for the memory of that card.',
      },
      {
        question: 'What does tokens a second mean?',
        answer:
          'A token is a short piece of text, often part of a word. An answer is written one token at a time, so the tokens a second tell you how fast it appears.',
      },
      {
        question: 'Can I run a model that is not on this page?',
        answer:
          'Yes. Explore in Hearthscale Server searches all of Hugging Face, and the mark below each file shows whether your graphics card holds it. Any model that a runtime of Hearthscale Server can run is supported.',
      },
      {
        question: 'Which systems does Hearthscale run on?',
        answer: 'A 64-bit computer with Windows 10 or 11, or Linux. macOS is coming soon.',
      },
    ],
  },
  missing: {
    title: '找不到页面 - Hearthscale',
    h1: '找不到该页面。',
    body: '此地址没有任何内容。',
    back: '返回首页',
  },
  landing: {
    offline: {
      h1: '离线也能用的 AI。',
      lead: [
        '模型只需下载一次，之后无需联网即可使用。',
        '聊天、语音、图像、视频和音乐模型，都在你自己的设备上运行。',
      ],
      points: [
        {
          title: '无需联网。',
          body: 'Hearthscale 在你自己的设备上运行 AI 模型，所以无论是在飞机上、山间小屋里，还是在无法访问互联网的网络中，你都能使用。只有下载模型、App 和更新时才需要联网。',
        },
        {
          title: '离线可用的 App。',
          body: '从 Marketplace 安装 App，即可聊天、记录会议纪要、语音输入，还能创作图片、音乐和视频。模型就在你的设备上，这些 App 在没有网络时同样可用。',
        },
        {
          title: '数据留在你的设备上。',
          body: '你的对话、文件和录音永远不会发送到云服务来获取回答，它们始终留在你的设备上。',
        },
        {
          title: '在局域网中共享模型。',
          body: '在你性能最强的设备上运行 Hearthscale Server，你的其他设备就能使用上面的模型。在同一网络中，无需账户，也无需联网。',
        },
      ],
      faqNote: '关于离线 AI 的常见问题。',
      faq: [
        {
          question: 'Hearthscale 可以在没有网络的情况下使用吗？',
          answer:
            '可以。安装好 Hearthscale 和模型后，你可以断开网络，聊天、App 和模型都能继续使用。',
        },
        {
          question: '哪些操作需要联网？',
          answer:
            '安装 Hearthscale，以及下载模型、App 和更新。浏览网页、连接器和云服务也需要联网。',
        },
        {
          question: '离线时可以使用哪些模型？',
          answer:
            'Hearthscale Server 的推理引擎能运行的任何模型都可以：Qwen、Gemma 等聊天模型，以及用于语音、图片、音乐和视频的模型。在你下载模型之前，Server 会显示你的设备能运行哪些模型。',
        },
        {
          question: '需要高性能电脑吗？',
          answer:
            '不需要。显卡能让模型运行得更快，但不是必需的。较小的模型在普通笔记本电脑上也能运行。',
        },
        {
          question: 'Hearthscale 免费吗？',
          answer: '是的。Hearthscale 和 Hearthscale 官方 App 均免费，无需账户。',
        },
      ],
    },
    private: {
      h1: '私有 AI，就在你自己的设备上。',
      lead: ['使用 AI，无需把你的对话或文件发送给任何人。', '免费，无需账户。'],
      points: [
        {
          title: '数据不离开你的设备。',
          body: '使用本地模型时，你的提示词、文件和录音都留在你的设备上。没有云服务会接收它们，我们也永远看不到。',
        },
        {
          title: '无需账户。',
          body: '下载 Hearthscale 即可开始使用。账户为可选项，有了账户，你的各台设备可以相互发现。',
        },
        {
          title: '每个 App 都在沙盒中运行。',
          body: '每个 App 都在沙盒中运行，只能访问你授权的文件和文件夹。你可以为每个 App 设置权限级别。',
        },
        {
          title: '设备之间同样私密。',
          body: '借助 Hearthscale Server，你的其他设备可以使用你性能最强的设备上的模型。连接采用端到端加密，只有你批准的设备才能连接。',
        },
      ],
      faqNote: '关于私有 AI 的常见问题。',
      faq: [
        {
          question: '我的数据会被用来训练 AI 模型吗？',
          answer: '不会。使用本地模型时，你的对话和文件都留在你的设备上，我们永远看不到。',
        },
        {
          question: 'Hearthscale 会发送任何数据吗？',
          answer:
            '默认情况下，Hearthscale App 和 Server 会向我们发送使用数据：你使用了哪些功能、模型的运行情况，以及运行模型的硬件。其中绝不包含你的对话、提示词或文件。每个事件发出前你都可以查看，也可以在 Settings → Privacy 中关闭。',
        },
        {
          question: 'Hearthscale 是注重隐私的 ChatGPT 替代方案吗？',
          answer:
            '是的。借助专为 Hearthscale 打造的助手 Ash，你可以用自己设备上的模型聊天、做计划，并基于你的文件完成工作。',
        },
        {
          question: '也可以使用云端模型吗？',
          answer: '可以，只要你愿意。你可以连接云服务，你发给它的内容会传到该服务。',
        },
        {
          question: '可以在工作中使用 Hearthscale 吗？',
          answer:
            '可以。抢先体验阶段对所有人免费，工作中使用也是如此。面向机构的 Enterprise 许可证将于稍后推出。',
        },
      ],
    },
    airGapped: {
      h1: '为物理隔离内网打造的 AI。',
      lead: [
        '先安装模型，再断开网络。',
        'Hearthscale 运行在你自己的硬件上，无需联网即可为整个团队提供服务。',
      ],
      points: [
        {
          title: '无需互联网连接。',
          body: '安装好 Hearthscale 和模型后，任何功能都不再需要互联网。模型、App 和对话都留在你自己的设备上。',
        },
        {
          title: '一台 Server，服务整个团队。',
          body: '在你性能最强的机器上运行 Hearthscale Server。其他设备会在局域网中发现它并直接连接，无需账户，也无需联网。每台新设备连接前，Server 都会先询问你。',
        },
        {
          title: '设备之间加密传输。',
          body: '设备之间的连接通过开源网络库 iroh 进行端到端加密。已连接的设备可以使用 Server 上的模型，但永远无法访问那台机器上的文件。',
        },
        {
          title: '自带模型。',
          body: '从硬盘或共享文件夹导入你已有的 GGUF 文件。只要 Hearthscale Server 的推理引擎能运行，任何模型都受支持。',
        },
        {
          title: '推理与操作彼此分离。',
          body: 'Server 只提供模型，不提供其他任何东西：它不会开放对文件、进程或凭据的访问。App 和智能体在每个人自己的设备上、在沙盒中、按本人设定的权限级别执行操作。',
        },
      ],
      faqNote: '关于物理隔离网络 AI 的常见问题。',
      faq: [
        {
          question: '哪些操作需要联网？',
          answer:
            '安装 Hearthscale，以及下载模型、App 和更新。此后，Hearthscale 无需联网即可使用。',
        },
        {
          question: '没有互联网，设备如何找到 Server？',
          answer:
            '在同一网络中，Hearthscale 通过本地发现（mDNS）找到 Server 并直接连接。无需账户，也无需联网。',
        },
        {
          question: 'Hearthscale 会发送使用数据吗？',
          answer:
            '默认情况下，Hearthscale App 和 Server 在联网时会发送使用数据。其中绝不包含对话、提示词或文件，你可以在 Settings → Privacy 中关闭。',
        },
        {
          question: 'Server 能在没有显示器的机器上运行吗？',
          answer:
            '可以。在 Linux 或 Windows 上通过命令行安装 Hearthscale Server，或使用 Docker 运行。',
        },
        {
          question: 'Enterprise 许可证的价格是多少？',
          answer:
            '抢先体验阶段免费，工作中使用也是如此。Enterprise 许可证将于稍后推出：每用户每月 20 USD，或每用户每年 200 USD。',
        },
      ],
    },
  },
};

export default messages;
