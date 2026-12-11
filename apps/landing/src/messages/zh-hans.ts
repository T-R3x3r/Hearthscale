import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - 免费的本地 AI 软件',
      description:
        '免费的本地 AI 软件，适用于 Windows 和 Linux，为每个人打造，不只面向开发者。在你的设备上私密运行大模型，以及语音、图像、视频和音乐模型。',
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
      title: '企业 AI 大模型私有化部署 - Hearthscale',
      description:
        '面向企业的私有化大模型和 AI 应用，运行在你自己的硬件上。一台 Server 即可服务整个团队，联网或断网均可。每用户每月 20 USD。',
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
      title: '离线 AI 软件，在设备上本地运行 - Hearthscale',
      description:
        '无需联网即可使用 AI。Hearthscale 在你自己的设备上运行聊天、语音、图像、视频和音乐模型。免费，支持 Windows 和 Linux。',
    },
    private: {
      title: '私密 AI 聊天，就在你自己的设备上 - Hearthscale',
      description:
        '私有 AI，支持聊天、语音、图片和音乐。模型在你自己的设备上运行，你的对话和文件也都留在设备上。免费，无需账户。',
    },
    airGapped: {
      title: '物理隔离内网 AI 与大模型本地部署 - Hearthscale',
      description:
        '面向内网、物理隔离网络和私有化部署环境的 AI。Hearthscale 无需联网即可使用，一台 Server 就能为整个团队提供模型。',
    },
    server: {
      title: '家用 AI 服务器，供你的所有设备使用 - Hearthscale',
      description:
        '在一台设备上运行 AI 模型，在其他所有设备上使用。免费的自建大模型服务器，端到端加密，无需开放端口。',
    },
    agent: {
      title: '本地 AI 智能体，在你的设备上运行 - Hearthscale',
      description:
        'Ash 是一款免费的本地 AI 智能体和个人助理，适用于你的设备。让 Ash 用你自己设备上的模型处理你的文件、文档和代码。',
    },
    codingTools: {
      title: 'Claude Code 接入本地大模型 - Hearthscale',
      description:
        '用本地模型免费运行 Claude Code 或 Codex，模型可以在这台设备上，也可以在你的其他设备上。Windows 和 Linux 上一条命令即可，两款工具的文件均不改动。',
    },
    dictation: {
      title: '离线语音转文字与语音输入 - Hearthscale',
      description:
        '适用于 Windows 和 Linux 的语音输入：按住一个键说话，整理好的文字就会出现在任何程序中。在你自己的设备上语音转文字。免费，无需账户。',
    },
    meetingNotes: {
      title: '免费 AI 会议纪要工具，无需机器人入会 - Hearthscale',
      description:
        '无需机器人入会的 AI 会议记录工具：实时转写通话双方的发言，并生成条理清晰的纪要，全在你自己的设备上完成。免费，适用于 Windows 和 Linux。',
    },
    imageGenerator: {
      title: '本地 AI 绘图软件，在设备上生成图片 - Hearthscale',
      description:
        '在你自己的设备上，用 Image studio 以及 FLUX、Qwen-Image 和 Stable Diffusion 等模型生成和编辑图片。免费、离线，无需账户。',
    },
    imageEditor: {
      title: '本地 AI 修图软件，免费离线编辑图片 - Hearthscale',
      description:
        '在自己的设备上用 AI 修图：去除物体、文字或背景，修改局部，扩展和放大图片。免费、离线，无需账户。',
    },
    musicGenerator: {
      title: '免费 AI 音乐生成软件，在设备上写歌 - Hearthscale',
      description:
        '用 Music studio 根据几句描述生成歌曲，在多条音轨上混音，还能将任意歌曲分离为分轨。免费且离线可用，支持 Windows 和 Linux。',
    },
    files: {
      title: '离线用 AI 与文档和 PDF 对话 - Hearthscale',
      description:
        '在你自己的设备上，就你的 PDF、Word、Excel 和 PowerPoint 文件提问。每个回答都会注明出自哪个文件、哪一页。免费且私密。',
    },
    run: {
      title: '本地大模型配置要求：你的设备能跑什么 - Hearthscale',
      description:
        '选择显存和内存容量，查看为你的设备推荐的本地 AI 模型，以及它们在真实设备上实测的运行速度。',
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
      dictation: {
        app: 'Dictation',
        line: '在任何程序中按住一个键说话，文字就会出现在你输入的位置。语音模型由你选择，例如 {0} 或 {1}。',
        alt: 'Dictation 正在工作：说出的话先显示在屏幕底部的小窗口中，再进入你输入的位置',
      },
      ash: {
        app: 'Ash',
        line: '和 Ash 聊天、做计划，基于你的文件完成工作。Ash 可搭配你选择的任何聊天模型：在配有显卡的设备上可用 {0} 和 {1}，在 {3} 上可用 {2}。',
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
        question: '本地 AI 是什么？',
        answer:
          '本地 AI 指在你自己的设备上运行的 AI 模型，而不是在某家公司的服务器上运行。你的提示词和文件都留在你手中，模型无需联网也能使用。Hearthscale Server 会为你下载和运行本地模型，并显示你的设备能运行哪些模型。',
      },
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
          '一台 64 位设备，系统为 Windows 10、Windows 11 或 Linux。显卡能让模型运行得更快，但不是必需的。在你下载模型之前，Server 会显示你的设备能运行哪些模型。',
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
  landingApp: '在 Marketplace 中查看 {0}',
  landingGuide: '阅读完整指南',
  pictures: {
    modelApi:
      'Hearthscale 的 Settings → Model API：模型 API 已开启，显示地址和令牌、这台设备上的两个模型，以及都设为 Qwen 3.5 9B 的 Claude Code 和 Codex',
    imageEditor:
      '在 Image studio 中打开的图片：上方是标记和扩展图片的工具，下方是说明要修改什么的文字',
  },
  sources: '来源',
  footer: {
    product: '产品',
    server: 'Hearthscale Server',
    models: '模型',
    uses: '使用场景',
    dictation: '语音输入',
    meetingNotes: 'AI 会议纪要',
    imageGenerator: 'AI 绘图',
    imageEditor: 'AI 修图',
    musicGenerator: 'AI 音乐生成',
    agent: '本地 AI 智能体',
    codingTools: 'Claude Code 接入本地模型',
    files: '与文件对话',
    offline: '离线 AI',
    private: '私有 AI',
    airGapped: '物理隔离 AI',
    compare: '对比',
    run: '能运行哪些模型？',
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
    points: [
      {
        title: '整个团队共用的私有大模型。',
        body: '在你性能最强的机器上运行 Hearthscale Server，每台装有 Hearthscale 的 Windows 或 Linux 设备都能使用上面的模型。每个人都可以用 Ash 和其他 App 搭配本地模型工作；除非你添加云服务，否则任何内容都不会发送到云服务。',
      },
      {
        title: '本地部署，联网或断网均可。',
        body: '在同一网络中，设备通过本地发现找到 Server 并直接连接，无需账户，也无需联网。在其他网络中，设备可以通过 Server 的 endpoint ID 连接。',
      },
      {
        title: '逐台设备加密，逐台设备批准。',
        body: '连接通过 iroh 进行端到端加密，不在你账户中的设备需要你在 Server 上批准。已连接的设备可以使用模型，但永远无法访问 Server 所在机器上的文件、进程或凭据。',
      },
      {
        title: '数据留在企业内部。',
        body: '使用本地模型时，提示词、文件和录音都留在你自己的设备上，我们永远看不到。使用数据不包含任何内容，每台设备都可以在 Settings → Privacy 中关闭。',
      },
      {
        title: '按你的方式安装。',
        body: '在每台台式机上使用安装程序，在没有显示器的服务器上使用一行命令安装，或搭配 NVIDIA、AMD 或 Intel 显卡使用 Docker 镜像。',
      },
      {
        title: '每个 App 都在沙盒中运行。',
        body: '智能体和 App 在每个人自己的设备上、在沙盒中执行操作，只能访问本人授权的文件夹，并遵循为每个 App 设置的权限级别。在 Windows 上，沙盒需要 Windows 11 24H2，并安装 2026 年 8 月的更新。',
      },
    ],
    faqNote: '关于企业使用 Hearthscale 的常见问题。',
    faq: [
      {
        question: '可以在不联网的环境中本地部署 Hearthscale 吗？',
        answer:
          '可以。安装 Hearthscale，在联网状态下启动一次 Hearthscale Server，让 Server 下载推理引擎，然后下载你的模型。此后，任何功能都不再需要互联网，同一网络中的设备会通过本地发现找到 Server。',
      },
      {
        question: '我们可以使用哪些模型？',
        answer:
          'Hearthscale Server 的推理引擎能运行的任何模型都可以，无论来自 Hugging Face 还是你自己的文件：Qwen、Gemma 等聊天模型，以及用于语音转写、语音合成、图片和音乐的模型。',
      },
      {
        question: 'Hearthscale 符合 GDPR 吗？',
        answer:
          '是否合规取决于你的机构如何使用 Hearthscale。使用本地模型时，提示词、文件和录音都留在你自己的设备上，我们永远不会收到。使用数据不包含任何内容，并且可以在每台设备的 Settings → Privacy 中关闭。',
      },
      {
        question: 'Hearthscale 支持 Mac 吗？',
        answer:
          '暂不支持。Hearthscale 支持 64 位 Windows 10、Windows 11 和 Linux。macOS 版即将推出。',
      },
      {
        question: 'Enterprise 许可证的价格是多少？',
        answer:
          '抢先体验阶段免费，工作中使用也是如此。Enterprise 许可证将于稍后推出：每用户每月 20 USD，或每用户每年 200 USD。',
      },
    ],
  },
  run: {
    h1: '你的设备能运行哪些 AI 模型？',
    lead: '选择显卡的显存和设备的内存容量，即可查看推荐的模型，以及它们的大小和实测速度。',
    form: {
      label: '你的设备',
      graphics: '显存',
      none: '无显卡或集成显卡',
      memory: '显存容量',
      cards: '显卡',
      gigabytes: '{0} GB',
      card: '{0}（{1}）',
      system: '内存',
    },
    kinds: {
      chat: '聊天模型',
      transcription: '转写模型',
      speech: '语音合成模型',
      image: '图像模型',
      music: '音乐模型',
      video: '视频模型',
    },
    fit: {
      whole: {
        label: '全部装入显卡',
        tip: '你的显卡能装下整个模型，并留有运行所需的空间。',
      },
      part: {
        label: '部分装入显卡',
        tip: '你的显卡能装下模型的一部分，其余部分放在内存中，速度较慢。',
      },
      processor: {
        label: '在处理器上运行',
        tip: '模型放在内存中，由处理器运行。',
      },
    },
    speed: '每秒 {0} 个 token',
    measured: '在 {0} 台设备上实测',
    open: '在 Hearthscale 中打开',
    failed: '无法加载推荐的模型。请稍后再试。',
    explain: {
      title: '你的设备能运行哪些模型，取决于什么',
      body: [
        '关键在于显存和内存。使用模型时，模型的权重，也就是你下载的那些文件，会一直留在显存或内存中。聊天模型还会在其中保存上下文：对话内容以及你提供给它的文件。',
        '显卡使用自己的内存，也就是显存（VRAM）时，运行速度最快。Hearthscale Server 会预留 512 MB 显存给其他程序；聊天模型的上下文占用的空间为模型文件大小的 15%，至少 1.5 GB。如果显卡装不下整个模型，其余部分会放入内存，速度较慢。',
        '没有显卡时，由处理器运行模型，Hearthscale 只推荐一半内存装得下的模型。集成显卡与系统共用内存，因此视同没有显卡。',
        '量化以较低的精度存储权重。量化位数越低，所需的显存、内存和磁盘空间就越少，但质量会有所损失。',
        '这里推荐模型所用的估算方法，与 Hearthscale Server 中的 Recommended 列表相同。加载模型前，Server 会根据当时空闲的显存和内存进行规划。',
      ],
      more: 'Server 如何规划模型加载',
    },
    sections: {
      '8-gb': {
        title: '适合 8 GB 显存的本地大模型',
        body: '以下是为配备 8 GB 显存的显卡和 16 GB 内存推荐的本地大模型。这样的显卡能完整装下最大 6 GB 的聊天模型，并为上下文留出空间。',
      },
      '12-gb': {
        title: '适合 12 GB 显存的本地大模型',
        body: '以下是为配备 12 GB 显存的显卡和 32 GB 内存推荐的本地大模型。这样的显卡能完整装下最大 10 GB 的聊天模型，并为上下文留出空间。',
      },
      '16-gb': {
        title: '适合 16 GB 显存的本地大模型',
        body: '以下是为配备 16 GB 显存的显卡和 32 GB 内存推荐的本地大模型。这样的显卡能完整装下最大约 13 GB 的聊天模型，并为上下文留出空间。',
      },
      '24-gb': {
        title: '适合 24 GB 显存的本地大模型',
        body: '以下是为配备 24 GB 显存的显卡和 64 GB 内存推荐的本地大模型。这样的显卡能完整装下最大约 20 GB 的聊天模型，并为上下文留出空间。',
      },
      'no-graphics-card': {
        title: '没有显卡也能运行的本地大模型',
        body: '以下是为没有显卡或只有集成显卡、配备 16 GB 内存的设备推荐的本地大模型。一半的内存，即 8 GB，用于存放模型，由处理器运行。',
      },
    },
    speeds: {
      title: '速度是如何测量的',
      body: [
        'Hearthscale Server 会测量每个聊天模型的生成速度，并在 Share usage data 开启时，通过每日性能报告发送当天的中位数。',
        '如果过去 30 天内，至少有五台设备报告了某个模型，并且这些设备都没有显卡、显存都在同一区间（不超过 8、12、16 或 24 GB，或更大），或者显卡都相同，就会显示速度，即这些设备速度的中位数。报告不会标明设备，因此只要处理器、内存或显存最大的显卡不同，两台设备就算作不同的设备。报告某个模型的设备不足这个数量时，暂不显示该模型的速度。',
      ],
      more: '每日报告包含哪些内容',
    },
    faqNote: '关于在设备上运行 AI 的常见问题。',
    faq: [
      {
        question: '没有显卡能运行 AI 吗？',
        answer:
          '可以。没有显卡时，由处理器在内存中运行模型，速度较慢。在本页的表单中选择“无显卡或集成显卡”，即可查看为你的内存容量推荐的模型。',
      },
      {
        question: '运行本地大模型，显存多少才够？',
        answer:
          '显卡必须装下模型文件及其上下文，上下文占用的空间为文件大小的 15%，至少 1.5 GB。Hearthscale Server 还会预留 512 MB 显存给其他程序。因此，8 GB 显存的显卡能完整装下最大 6 GB 的聊天模型，24 GB 显存的显卡则能装下约 20 GB 的模型。如果显卡只能装下一部分，其余部分会放入内存，速度较慢。',
      },
      {
        question: '支持 AMD 显卡吗？',
        answer:
          '支持。在 Windows 和 Linux 上，Hearthscale Server 使用各推理引擎的 Vulkan 版本（如有），在 AMD 和 Intel 显卡上运行模型。在 Linux 上，Server 还可以为 AMD 显卡安装 llama.cpp 的 ROCm 版本。',
      },
      {
        question: '笔记本能运行 AI 吗？',
        answer:
          '可以。集成显卡与系统共用内存，因此只有集成显卡的笔记本，得到的是没有显卡时的推荐。配有独立显卡的笔记本，得到的是适合该显卡显存的推荐。',
      },
      {
        question: '每秒 token 数是什么意思？',
        answer:
          '一个 token 就是一小段文本，通常是一个词的一部分。回答是逐个 token 生成的，所以每秒 token 数表示回答出现的速度。',
      },
      {
        question: '可以运行本页没有列出的模型吗？',
        answer:
          '可以。Hearthscale Server 中的 Explore 可以搜索整个 Hugging Face，每个文件下方的标记会显示你的显卡能否装下它。只要 Hearthscale Server 的推理引擎能运行，任何模型都受支持。',
      },
      {
        question: 'Hearthscale 支持哪些系统？',
        answer: '一台 64 位设备，系统为 Windows 10、Windows 11 或 Linux。macOS 版即将推出。',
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
      h1: '离线 AI，就在你的设备上。',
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
          title: '查看你的设备能运行哪些模型。',
          body: '在你下载模型之前，Hearthscale Server 会显示该模型需要多少内存，以及你的显卡能否完整装下它。NVIDIA、AMD 和 Intel 显卡均可使用；没有显卡时，由处理器运行模型。',
        },
        {
          title: '在局域网中共享模型。',
          body: '在你性能最强的设备上运行 Hearthscale Server，你的其他设备就能使用上面的模型。在同一网络中，无需账户，也无需联网。',
        },
      ],
      steps: {
        title: '从下载到离线使用。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载 Hearthscale，并安装到你的 Windows 或 Linux 设备上。运行模型的 Hearthscale Server 随附其中。',
          },
          {
            title: '下载模型。',
            body: '从 Marketplace 安装用于聊天的 Ash，以及你想要的其他 App，例如 Dictation 或 Image studio。选择为你的设备推荐的模型，趁仍在联网时下载。',
          },
          {
            title: '断开网络连接。',
            body: '关闭 Wi-Fi 或拔掉网线，然后向 Ash 提一个问题。回答来自你设备上的模型。',
          },
        ],
      },
      faqNote: '关于离线 AI 的常见问题。',
      faq: [
        {
          question: 'Hearthscale 可以在没有网络的情况下使用吗？',
          answer:
            '可以。安装好 Hearthscale 和模型后，你可以断开网络，聊天、App 和模型都能继续使用。',
        },
        {
          question: '有适用于 Windows 的离线 AI 软件吗？',
          answer:
            '有。Hearthscale 可在 Windows 10、Windows 11 和 64 位 Linux 上运行。下载好模型后，你无需联网即可聊天、语音输入、转写录音，以及创作图片和音乐。',
        },
        {
          question: 'ChatGPT 可以离线使用吗？',
          answer:
            '不可以。ChatGPT 在 OpenAI 的服务器上运行，需要联网。借助 Hearthscale，你可以与你自己设备上的 Qwen、Gemma 等模型聊天，完全无需联网。',
        },
        {
          question: '哪些操作需要联网？',
          answer:
            '安装 Hearthscale 并首次启动，以及下载模型、App 和更新。浏览网页、连接器和云服务也需要联网。',
        },
        {
          question: '离线时可以使用哪些模型？',
          answer:
            'Hearthscale Server 的推理引擎能运行的任何模型都可以：Qwen、Gemma 等聊天模型，以及用于语音、图片、音乐和视频的模型。在你下载模型之前，Server 会显示你的设备能运行哪些模型。',
        },
        {
          question: '离线 AI 模型需要多少内存？',
          answer:
            '聊天模型的文件和对话都要占用显存或内存。按 4 位量化计算，每 10 亿参数的文件约占 0.6 GB，因此 8 GB 显存的显卡能完整装下约 90 亿参数的聊天模型。如果没有显卡，内存为 16 GB，则由处理器运行最大 8 GB 的模型。',
        },
        {
          question: '需要高性能设备吗？',
          answer:
            '不需要。显卡能让模型运行得更快，但不是必需的。较小的模型在普通笔记本上也能运行。',
        },
        {
          question: '可以离线生成图片和音乐吗？',
          answer:
            '可以。从 Marketplace 安装 Image studio 或 Music studio，并在联网时为每个 App 下载一个模型。之后，即使没有网络，你也能在自己的设备上生成和编辑图片与歌曲。',
        },
        {
          question: 'Hearthscale 免费吗？',
          answer: '是的。Hearthscale 和 Hearthscale 官方 App 均免费，无需账户。',
        },
      ],
    },
    private: {
      h1: '私密 AI 聊天，就在你自己的设备上。',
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
          question: '本地 AI 安全吗？',
          answer:
            '你的数据留在你的设备上，Hearthscale 也会限制 App 能做的事。每个 App 都在沙盒中运行，只能访问你授权的文件和文件夹，你可以为每个 App 设置权限级别。在 Windows 上，沙盒需要 Windows 11 24H2，并安装 2026 年 8 月的更新。使用你 Server 上模型的设备，永远无法访问那台机器上的文件。',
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
            '安装 Hearthscale、首次启动 Hearthscale Server（此时它会下载适合你硬件的推理引擎），以及下载模型、App 和更新。此后，Hearthscale 无需联网即可使用。',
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
    server: {
      h1: '家用 AI 服务器，供你的所有设备使用。',
      lead: [
        '在性能最强的设备上运行 AI 模型，在其他所有设备上使用。',
        '免费，端到端加密，无需开放端口。',
      ],
      points: [
        {
          title: '无需开放端口。',
          body: '你的设备通过端到端加密连接到 Server，只有这两台设备能读取传输的内容。你无需在路由器上开放任何端口。在家中，设备可以在局域网中找到 Server，无需账户，也无需联网。在其他任何地方，设备都通过公共中继连接，中继无法读取经过它的内容。',
        },
        {
          title: '每台新设备都由你批准。',
          body: '每台登录你 Hearthscale 账户的设备，只需在浏览器中批准一次，之后即可使用 Server，无需其他设置。其他设备必须先发出请求：Server 窗口会显示设备名称以及设备 ID 的开头和结尾，由你选择 Allow 或 Deny。Revoke 会立即终止设备的访问权限。',
        },
        {
          title: '共享模型，绝不共享文件。',
          body: '已连接的设备可以列出 Server 上的模型并向它们发送提示词，但无法访问 Server 所在设备上的文件、命令、密码或其他凭据。App 及其智能体的工具始终在你正在使用的设备上运行。',
        },
        {
          title: '各类模型，集于一处。',
          body: 'Hearthscale Server 为你的所有 App 下载、加载和运行模型：聊天、视觉、语音转写、语音合成、图片、音乐和视频。Explore 会搜索 Hugging Face，并标出你的显卡能否装下每个文件。Server 会为每个推理引擎（运行模型的程序）安装适合你硬件的版本。',
        },
        {
          title: '无需显示器的家用服务器。',
          body: '在 Linux 或 Windows 上，一条命令即可安装 Server 和终端命令 hearthd，hearthd 还能在你每次登录时启动 Server。在家用服务器或 NAS 上，可以在 Docker 中运行 Server，搭配 NVIDIA、AMD 或 Intel 显卡，或只用处理器。你只需在浏览器中设置一次。',
        },
        {
          title: '在任何设备上管理。',
          body: '在笔记本的 Hearthscale 中打开家用服务器的 Server 窗口，用法与 Server 所在设备上的窗口完全相同：下载、加载和删除模型，以及更换推理引擎的版本。当另一台设备上的 App 需要某个模型时，只有你在 Server 窗口中批准请求后，才会开始下载。',
        },
      ],
      steps: {
        title: '搭建你的家用 AI 服务器。',
        items: [
          {
            title: '安装 Server。',
            body: '在显卡最强、内存最大的设备上安装 Hearthscale，或单独安装 Hearthscale Server。在没有显示器的设备上，使用一行命令安装或 Docker。首次启动会下载适用于这台设备的推理引擎，因此需要联网一次。',
          },
          {
            title: '下载模型。',
            body: '在 Server 窗口中打开 Explore。Recommended 会优先列出适合这台设备的模型。选择一个模型和一个文件，然后选择 Download。',
          },
          {
            title: '连接你的其他设备。',
            body: '在每台设备上登录同一个 Hearthscale 账户，或在 Settings → Providers → Add a device 中添加 Server，并在 Server 上选择 Allow。在模型选择器中，Server 上的模型会显示 On 和设备名称，例如 On homelab。',
          },
        ],
      },
      faqNote: '关于 Hearthscale Server 的常见问题。',
      faq: [
        {
          question: '什么是家用 AI 服务器？',
          answer:
            '家用 AI 服务器是放在家里、为你的其他设备运行 AI 模型的设备，让笔记本也能使用它自己运行不了的大型模型。它也叫自建大模型服务器：大模型即大语言模型（LLM），是聊天背后的那类模型。借助 Hearthscale，任何装有 Hearthscale Server 的 64 位 Windows 或 Linux 设备都可以充当家用 AI 服务器，例如配备强劲显卡的台式机、迷你主机或 NAS。',
        },
        {
          question: '如何在另一台设备上使用本地大模型？',
          answer:
            '在另一台设备上安装 Hearthscale。在两台设备上登录同一个 Hearthscale 账户，或使用 Server 窗口中的 endpoint ID 添加 Server，并在 Server 窗口中允许新设备。然后在对话中选择 Server 上的某个模型，回复就会来自 Server。',
        },
        {
          question: '离开家时也能使用家用 AI 服务器吗？',
          answer:
            '可以。你账户中的设备可以从任何网络访问 Server，无需开放端口，也无需设置 VPN。不在你账户中的设备需要 Server 的 endpoint ID，它集地址和密钥于一体，可在 Server 窗口的 API & access 中找到。Server 所在设备必须保持开机、不休眠并联网。',
        },
        {
          question: 'Server 提供本地大模型 API 吗？',
          answer:
            '提供。Server 所在设备上的其他程序可以通过 http://127.0.0.1:7283/v1 上与 OpenAI 兼容的 API 使用模型，令牌可在 API & access 中获取。该地址仅在这台设备上有效，因此其他设备需通过 Hearthscale 使用 Server。该 API 响应 OpenAI 的 Chat Completions 和 Responses API，以及 Anthropic 的 Messages API。',
        },
        {
          question: '可以在 Docker 中运行 Server 吗？',
          answer:
            '可以。镜像 hearthscale/server 可在 64 位 x86（x64）设备上运行，并将模型和设置保存在一个卷中。如果使用 NVIDIA 显卡，请在主机上安装 NVIDIA Container Toolkit；如果使用 AMD 或 Intel 显卡，请将 /dev/dri 提供给容器。没有显卡时，模型在处理器上运行。',
        },
        {
          question: '家用 AI 服务器需要什么硬件？',
          answer:
            '一台运行 Windows 10、Windows 11 或 Linux 的 64 位设备，并且要保持开机：处于睡眠状态的设备无法响应。显卡的显存越大，能装下的模型就越大；在你下载之前，Explore 会标出显卡能否装下每个文件。没有显卡时，模型在处理器上运行。',
        },
        {
          question: 'Hearthscale Server 支持 Mac 吗？',
          answer: '暂不支持。Hearthscale Server 支持 64 位 Windows 10、Windows 11 和 Linux。',
        },
        {
          question: 'Hearthscale Server 免费吗？',
          answer:
            '是的，与 Hearthscale 一样免费，无需账户。抢先体验阶段，在工作中使用 Server 也免费。',
        },
      ],
    },
    agent: {
      h1: '本地 AI 智能体，就在你的设备上。',
      lead: [
        '让免费的 AI 智能体 Ash 处理你的文件、文档和代码。',
        '模型在你自己的设备上运行，数据保持私密。',
      ],
      points: [
        {
          title: '在本地运行的 AI 智能体。',
          body: 'Ash 使用能调用工具（例如读取文件或运行命令）的聊天模型，模型可以在这台设备上，也可以在另一台装有 Hearthscale Server 的设备上。使用本地模型时，你的提示词和文件都留在你的设备上，你也可以在不联网的情况下工作。只有网络调研和连接在线服务的连接器需要联网。',
        },
        {
          title: '就你的文件和数字提问。',
          body: 'Ash 会读取你主文件夹中的文件，以及你附加到对话中的文件夹里的文件。需要计算总数、平均值或制作图表时，Ash 会编写一个简短的 Python 程序来读取 CSV 文件或电子表格，然后给出数字，并注明所依据的时间段和行数。试试问：“上个月我在买菜上花了多少钱？导出的文件在‘下载’文件夹里。”',
        },
        {
          title: '制作文档，整理文件夹。',
          body: '让 Ash 制作 Word、Excel 或 PowerPoint 文件，Ash 做好后会再次读取保存的文件，对照你的要求进行检查。整理文件夹时，Ash 会按类型分类文件，根据内容查找重复文件，并在最后清点文件数量，确保一个不少。只有在你要求时，Ash 才会删除重复文件。试试说：“把‘下载’文件夹里的发票整理到名为‘发票’的文件夹中。”',
        },
        {
          title: '网络调研，附带来源。',
          body: '借助随 Ash 一起安装的 Browser App，一个问题会被拆分成两到五个更小的问题，Ash 会针对每个问题阅读网页。只有当某条发现背后的引文出现在 Ash 读过的网页上时，它才会留在报告中，并且每条发现都会链接到对应网页。试试问：“调研一下热泵在装有暖气片的老房子里效果如何。”',
        },
        {
          title: '本地编程智能体。',
          body: '给 Ash 一个仓库文件夹并授予读写权限，然后描述要做的修改以及如何验证。在 Diff 中审查更改，对代码行添加评论以用于下一条消息，并在对话旁的 Terminal 中运行你自己的命令。试试说：“找到配置请求超时的位置，改进错误提示，并列出修改过的文件。”',
        },
        {
          title: '沙盒，以及由你选择的权限级别。',
          body: '命令在沙盒中运行，只能作用于 Ash 工作的文件夹。在 Supervised 级别（新安装的初始级别）下，Ash 在执行超出你所授予访问权限的每一步之前都会先询问。在 Auto 级别下，审查会检查这一步并拒绝未通过的操作；在 Full access 级别下，这一步会直接执行。',
        },
      ],
      steps: {
        title: '从安装到第一项任务。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载 Windows 或 Linux 版 Hearthscale，并按照初始步骤操作。设置过程中会推荐一个模型，你可以当时下载，也可以稍后在模型选择器中下载。',
          },
          {
            title: '安装 Ash。',
            body: '在侧边栏中选择 Marketplace，打开 Ash 并选择 Install。Browser 会随 Ash 一起安装，用于网络调研；如果不需要，可以在安装卡片上关闭。',
          },
          {
            title: '给 Ash 一项任务。',
            body: '在输入框右下角选择一个模型，输入请求并按 Enter 键。先从结果容易检验的任务开始，例如：“帮我用大米、菠菜、柠檬和鹰嘴豆规划三顿晚餐。”',
          },
        ],
      },
      faqNote: '关于 Ash 和本地 AI 智能体的常见问题。',
      faq: [
        {
          question: 'Windows 上有免费的 AI 智能体吗？',
          answer:
            '有。Ash 免费，就像 Hearthscale 和 Hearthscale 的其他官方 App 一样，可在 Windows 10、Windows 11 和 Linux 上运行。无需账户，抢先体验阶段对所有人免费，工作中使用也是如此。',
        },
        {
          question: 'Ash 可以使用哪些模型？',
          answer:
            '任何能调用工具的聊天模型都可以：在这台设备上、在另一台装有 Hearthscale Server 的设备上、在 Ollama 或 LM Studio 中，或在你添加的云服务中。在 Server 窗口的 Explore 中，每个模型上的图标会显示它能否调用工具。使用云服务时，你发送的内容会传到该服务。',
        },
        {
          question: '运行本地 AI 智能体需要什么配置？',
          answer:
            '一台 64 位设备，系统为 Windows 10、Windows 11 或 Linux。显卡为可选项，有显卡时回复更快。在 Windows 上，命令沙盒需要 Windows 11 24H2，并安装 2026 年 8 月或之后发布的更新。在更早的版本上，Settings → Permissions 会显示 Not enforced，命令将以你自己的权限运行。',
        },
        {
          question: 'Ash 能离线使用吗？',
          answer:
            '可以，搭配本地模型即可。关于你的文件、数字、文档和代码的问题，都无需联网。网络调研需要联网，连接在线服务的连接器和云端模型也需要。',
        },
        {
          question: 'Ash 能控制我的鼠标或其他程序吗？',
          answer:
            '不能。Ash 不会移动鼠标，也不会操作其他程序的窗口。Ash 通过文件、沙盒中的命令以及 Browser App 工作；在 Browser 中，Ash 可以在网页上点击和输入，你可以在对话旁的标签页中打开它。',
        },
        {
          question: 'Ash 支持 Mac 吗？',
          answer: '暂不支持。Hearthscale 和 Ash 支持 64 位 Windows 10、Windows 11 和 Linux。',
        },
        {
          question: 'Ash 能按计划运行任务吗？',
          answer:
            '可以，借助免费的 Schedules App。你可以在对话中提出，例如“每周五 17:00，列出我‘文档’文件夹笔记中未完成的任务”，也可以在 Schedules 中创建任务。只要 Hearthscale 在运行，即使关闭了窗口，任务也会运行。',
        },
        {
          question: 'Ash 能在不同对话之间记住信息吗？',
          answer:
            '可以，在项目中。Ash 会在项目里记录关于你工作的笔记，并在该项目每次开始新对话时读取这些笔记。你可以在 Settings → Memory 中查看、编辑或关闭这些笔记。',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code 和 Codex，接入本地大模型。',
      lead: [
        '让编程智能体使用这台设备上的模型，或你其他设备上的模型。',
        '免费，一条命令即可，你自己的配置保持不变。',
      ],
      points: [
        {
          title: '用本地模型代替云端模型。',
          body: 'Claude Code 和 Codex 将请求发送到你的 Hearthscale Server 上的模型，而不是发给 Anthropic 或 OpenAI。你的提示词、文件和模型的回答都留在你的设备上。工具发送的是模型 API 的令牌，而不是你的 Claude 或 ChatGPT 登录信息，因此不受你的套餐用量限制。',
        },
        {
          title: '模型在一台设备上，工具在另一台上。',
          body: '把模型放在配备强劲显卡的台式机上，在笔记本上工作。工具在你工作的设备上读取和修改文件、运行命令。只有发给模型的请求会传到另一台设备，经由 Hearthscale 已在你的设备之间使用的加密连接，无需开放端口。那台设备无法访问你的文件、命令或凭据。',
        },
        {
          title: '在设置中操作，或只用一条命令。',
          body: '在 Settings → Model API 中，在 Claude Code 或 Codex 的卡片上选择一个模型，然后选择 Open in a folder…，并选择你的项目文件夹。你的默认终端应用会在该文件夹中打开，工具使用的就是这个模型。在终端中，hearthscale launch claude 和 hearthscale launch codex 的作用相同。',
        },
        {
          title: '你自己的配置保持不变。',
          body: 'Hearthscale 不改动这两款工具的任何文件，只配置由 Hearthscale 启动的工具。单独启动 claude 或 codex 时，它们仍使用你平常的配置和账户。',
        },
        {
          title: '每次启动，都告知模型的上下文长度。',
          body: '工具启动时，Hearthscale 会把模型的上下文长度告诉它：模型加载时的上下文长度，或 Server 按空闲内存规划的上下文长度。这样，工具会在 Server 拒绝之前压缩过长的对话。',
        },
        {
          title: '适用于任何可设置 base URL 的程序。',
          body: '模型 API 在 http://127.0.0.1:7286 上响应 OpenAI 的 Chat Completions 和 Responses API，以及 Anthropic 的 Messages API，需使用令牌。任何能为其中一种 API 设置 base URL 的程序，都可以在 Hearthscale 运行期间通过模型 API 使用你的模型。',
        },
      ],
      steps: {
        title: '从安装到第一项任务。',
        items: [
          {
            title: '安装 Hearthscale 和模型。',
            body: '下载 Windows 或 Linux 版 Hearthscale，并按照初始步骤操作。然后下载一个能调用工具的聊天模型：在 Server 窗口的 Explore 中，搜索结果上的图标表示该模型能调用工具。',
          },
          {
            title: '安装 Claude Code 或 Codex。',
            body: '按照各工具开发商的说明进行安装。Hearthscale 通过命令 claude 或 codex 找到对应的工具。安装后，请打开一个新的终端。',
          },
          {
            title: '在你的项目中启动工具。',
            body: '打开 Settings → Model API，开启 Let programs on this device use your models。在工具的卡片上选择一个模型，然后选择 Open in a folder…，并选择你的项目文件夹。也可以在该文件夹中运行 hearthscale launch claude。',
          },
        ],
      },
      faqNote: '关于 Claude Code、Codex 和本地模型的常见问题。',
      faq: [
        {
          question: 'Claude Code 能使用本地模型吗？',
          answer:
            '能。Hearthscale Server 支持 Claude Code 所用的 Anthropic Messages API。在 Settings → Model API 中开启模型 API，然后从该页面或用 hearthscale launch claude 启动 Claude Code，它的请求就会发送到你选择的模型。',
        },
        {
          question: 'Claude Code 用本地模型是免费的吗？',
          answer:
            'Hearthscale、Hearthscale Server 和模型 API 都是免费的，本地模型也不会按请求收费。Claude Code 发送的是模型 API 的令牌，而不是你的 Claude 登录信息，因此不受你的套餐用量限制。',
        },
        {
          question: 'Claude Code 应该搭配哪个本地模型？',
          answer:
            '选择能调用工具、上下文长度约为 64,000 token 或以上的聊天模型。Claude Code 和 Codex 通过工具调用来工作，每次请求都会发送很长的指令。选择更小的模型，或同一模型更小的量化版本，可以在同一块显卡上留出更长上下文的空间。',
        },
        {
          question: '可以使用另一台设备上的模型吗？',
          answer:
            '可以。模型 API 提供这台设备所用的每个 Hearthscale Server 上的聊天模型：你账户中的 Server，以及你添加的、已允许这台设备的 Server。另一台设备上的模型，其 ID 带有那台设备的名称，例如 qwen3.6-35b-a3b@desk。那台设备必须开机，且其 Server 正在运行。',
        },
        {
          question: 'Codex 也能用本地模型吗？',
          answer:
            '能。Codex 使用模型 API 的 Responses API，通过名为 hearthscale 的提供商接入，该提供商由 hearthscale launch codex 以 --config 选项传入。这些选项只对本次运行有效，单独启动的 codex 仍使用你平常的配置。',
        },
        {
          question: 'Claude Code 还会向 Anthropic 发送数据吗？',
          answer:
            '你的提示词、文件和模型的回答只会发送到你的 Server。Claude Code 仍会发出一些自己的请求，例如使用指标和更新检查。完整指南介绍了关闭这些请求的两项设置。',
        },
        {
          question: 'Claude Code 的权限确认提示还有效吗？',
          answer:
            '有效。Claude Code 和 Codex 作为你自己的程序运行，不受 Hearthscale 的沙盒和权限级别约束，它们自己的权限确认提示照常生效。',
        },
        {
          question: '支持 Mac 吗？',
          answer: '暂不支持。Hearthscale 支持 64 位 Windows 10、Windows 11 和 Linux。',
        },
      ],
    },
    dictation: {
      h1: '离线也能用的语音输入。',
      lead: [
        '按住一个键说话，文字就会出现在你输入的位置。',
        '在你自己的设备上免费将语音转为文字，适用于 Windows 和 Linux。',
      ],
      points: [
        {
          title: '在任何程序中语音转文字。',
          body: '在文档、邮件、聊天或终端中按住 Ctrl+Shift+Space 并说话。松开按键，文字就会出现在你输入的位置。使用流式语音模型时，文字会在你说话的同时出现。你可以在 Settings 中选择其他按键，或单独使用一个键，例如右 Ctrl 键。',
        },
        {
          title: '离线语音转文字。',
          body: 'Hearthscale Server 在你自己的设备上运行语音模型，因此你可以在不联网的情况下进行语音输入。声音只保存在内存中，直到下一段文字出现为止。只有当你为 Dictation 选择了云端模型时，才会使用云端模型。',
        },
        {
          title: '整理好的文字，而非原始转写。',
          body: 'Clean up 会借助你设备上的聊天模型，去除语气词和说错重来的部分，保留你最后的更正，并修正标点。文字风格会贴合你正在使用的程序：聊天、邮件或编程工具。即使没有聊天模型，“嗯”“呃”之类的声音也会被去掉。',
        },
        {
          title: '人名和术语，准确无误。',
          body: '把你常说的人名和术语添加到词典中。对于总是识别错误的词，可以写一行规则，例如“Parakeet = para keet”。如果语音模型支持翻译，Translate to English 可以把任何语言的语音转为英文文字。',
        },
        {
          title: '选择你的语音模型。',
          body: '选择你的语言，列表就会显示适用于这些语言的语音模型，例如 Whisper 和 Parakeet。每一行都会显示从 A 到 F 的错误率等级，以及在参考硬件上转写 30 秒语音所用的时间。Get more models 会打开 Hearthscale Server，并列出适用于你所选语言的语音模型。',
        },
        {
          title: 'Linux 上的语音输入。',
          body: 'Dictation 支持 X11 和 Wayland。首次使用时，输入你的密码，为 Hearthscale 授予键盘访问权限。文字通过剪贴板输入，剪贴板内容随后会恢复。在终端中，适合用右 Ctrl 键或鼠标按键作为快捷键，因为它们在终端中不会输入任何字符。',
        },
      ],
      steps: {
        title: '三步开始语音输入。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载适用于 Windows 10、Windows 11 或 Linux 的 Hearthscale。Hearthscale 免费、无需账户，并附带运行语音模型的 Hearthscale Server。',
          },
          {
            title: '安装 Dictation。',
            body: '在 Hearthscale 中打开 Marketplace，选择 Dictation，然后选择 Install。Dictation 免费，而且没有需要打开的窗口：快捷键在每个程序中都能使用。',
          },
          {
            title: '下载模型，开始说话。',
            body: '下载引导页为你的语言推荐的语音模型；如果需要 Clean up，再下载一个聊天模型。然后按住 Ctrl+Shift+Space，说话，再松开。',
          },
        ],
      },
      compare: {
        title: 'Dictation 与同类工具对比。',
        note: '信息来自各厂商自己的页面，核对于 2026 年 11 月 16 日。Windows 语音输入是系统自带的功能，Wispr Flow 还可在 Mac 和手机上运行，使用 Dragon 还可以用语音控制设备。',
        columns: ['Dictation', 'Windows 语音输入', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: '语音在哪里转为文字',
            cells: ['在你的设备上', '在 Microsoft 的在线服务中', '在 Wispr 的云端', '在设备上'],
          },
          {
            label: '不联网时',
            cells: ['可用', '不可用', '不可用', '激活后可用'],
          },
          {
            label: '系统',
            cells: ['Windows 和 Linux', 'Windows', 'Mac、Windows、iPhone 和 Android', 'Windows'],
          },
          {
            label: '价格',
            cells: ['免费', 'Windows 自带', '免费版每周有字数限制，或每月 15 USD', '付费许可证'],
          },
          {
            label: '语音命令',
            cells: [
              '无',
              '编辑命令，例如“delete that”',
              'Pro 版可改写选中的文字',
              '适用于任何程序的命令和宏',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft：在电脑上使用语音输入',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow：价格', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow：数据控制', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow：如何使用 Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance：Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance：Dragon Professional v16 产品资料',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: '关于语音输入的常见问题。',
      faq: [
        {
          question: 'Windows 上有免费的语音输入软件吗？',
          answer:
            '有。Dictation 免费，Hearthscale 也免费，且无需账户。两者都支持 64 位 Windows 10、Windows 11 和 Linux。',
        },
        {
          question: 'Windows 11 上的语音转文字可以离线使用吗？',
          answer:
            '使用 Dictation 可以：语音模型下载完成后，你就可以断开网络。通过 Windows 徽标键 + H 启动的 Windows 语音输入需要联网，因为它使用 Microsoft 的在线语音识别。',
        },
        {
          question: '如何在设备上用语音输入文字？',
          answer:
            '在任何可以输入文字的地方按住 Ctrl+Shift+Space，无论是文字处理软件、浏览器还是终端，然后说话并松开。密码框永远不会被读取，你对着密码框说的话也不会记录到 History 中。',
        },
        {
          question: '可以用哪些语言进行语音输入？',
          answer:
            '取决于你所选语音模型支持的语言。在 Settings → Apps → Dictation 的 Models 下选择你的语言，列表就会显示适用的模型。Hearthscale App 本身的界面为英文。',
        },
        {
          question: '语音转文字需要显卡吗？',
          answer:
            '不需要。Hearthscale Server 在处理器上运行 Whisper 模型。显卡可以让 Clean up 所用的聊天模型运行得更快。',
        },
        {
          question: '语音输入支持 Wayland 吗？',
          answer:
            '支持。快捷键在 X11 和 Wayland 上的用法相同。在 Wayland 上，无法获知当前在前台的程序，因此文字不会针对该程序调整风格。',
        },
        {
          question: '语音输入的历史记录保存在哪里？',
          answer:
            '保存在你的设备上。History 会保留每次语音输入的内容，方便你再次复制，可从 Settings 或托盘图标打开。关闭 Keep history 后，历史记录会被删除。',
        },
        {
          question: '有 Mac 版吗？',
          answer: '暂时没有。Hearthscale 支持 64 位 Windows 10、Windows 11 和 Linux。',
        },
      ],
    },
    meetingNotes: {
      h1: 'AI 会议纪要，无需机器人入会。',
      lead: [
        '实时记录每一句发言，会议结束时生成条理清晰的纪要。',
        '在你自己的设备上运行，适用于 Windows 和 Linux。免费，无需账户。',
      ],
      points: [
        {
          title: '无需机器人的 AI 会议记录工具。',
          body: '通过你的麦克风和设备播放的声音，收录通话双方的发言。没有任何东西加入会议，所以任何通话软件都能用，线下会议室里的会议也可以。当通话软件开始使用你的麦克风时，你会收到提示，询问是否记录会议纪要。',
        },
        {
          title: '纪要贴合你的会议类型。',
          body: '在大家发言时，在 My notes 下写下简短要点，然后选择 Stop。你的要点和文字稿会按会议类型（例如一对一沟通或销售电话）的各个部分整理成纪要。你自己写的内容会原样保留，每条补充内容后面的时间可直接跳转到文字稿中的对应时刻。',
        },
        {
          title: '实时文字稿，标明发言人。',
          body: '每一句话都会在发言时实时显示，并标明发言人和时间。为发言人命名一次，此人的所有发言都会使用这个名字。区分不同的声音需要一个说话人模型，即说话人分离（diarization）模型，该模型为可选项。',
        },
        {
          title: '询问一场会议，或所有会议。',
          body: 'Ask 可以回答关于某一场会议的问题，在起始页上还可以回答关于所有会议的问题。把常用的请求保存下来，例如跟进邮件或后续步骤，输入 / 即可使用。Search 可以按标题、纪要或文字稿查找会议。',
        },
        {
          title: '转写会议录音。',
          body: '已经有录音了？选择 Transcribe a recording 并选取音频文件。它会像其他会议一样，生成文字稿和纪要。',
        },
        {
          title: '本地离线会议转写。',
          body: '转写模型和聊天模型都在你的设备上时，生成文字稿和纪要无需联网。声音不会被保存：每场会议都是你设备上的一个文件夹，里面是文本文件（Markdown）。除非你选择云端模型，否则任何内容都不会离开你的设备。',
        },
      ],
      steps: {
        title: '三步生成你的第一份纪要。',
        items: [
          {
            title: '获取 Hearthscale。',
            body: 'Hearthscale 免费，适用于 Windows 10、Windows 11 和 Linux，无需账户。随之安装的 Hearthscale Server 负责运行模型。',
          },
          {
            title: '添加 Meeting notes。',
            body: '从 Marketplace 安装 Meeting notes。引导页会推荐适合你设备的转写模型和聊天模型：两个都下载。',
          },
          {
            title: '录制会议。',
            body: '从侧边栏打开 Meeting notes，选择 Record。会议结束时选择 Stop，你的纪要就会出现。',
          },
        ],
      },
      compare: {
        title: 'Meeting notes 与同类工具对比。',
        note: '信息来自各厂商自己的页面，核对于 2026 年 11 月 16 日。Otter、Granola 和 Fireflies 还可在 Mac 和手机上运行，并支持团队共享纪要。',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: '无需机器人入会即可录制',
            cells: ['是', '是，在桌面 App 中', '是', '是，在桌面 App 中'],
          },
          {
            label: '语音在哪里转为文字',
            cells: ['在你的设备上', '在云端', '在云端', '在云端'],
          },
          {
            label: '不联网时',
            cells: ['可用', '可以录音，联网后再转写', '转写需要联网', '转写需要联网'],
          },
          {
            label: '系统',
            cells: [
              'Windows 和 Linux',
              'Mac、Windows、iPhone、Android 和 Chrome',
              'Mac、Windows、iPhone 和 Android',
              'Mac、Windows、iPhone、Android 和 Chrome',
            ],
          },
          {
            label: '免费方案',
            cells: [
              '免费，不限分钟数',
              '每月 300 分钟，每场会议 30 分钟',
              '超过 30 天的纪要需要付费方案',
              'AI 摘要次数有限，存储 400 分钟',
            ],
          },
          { label: '账户', cells: ['不需要', '需要', '需要', '需要'] },
        ],
        sources: [
          { label: 'Otter：价格', url: 'https://otter.ai/pricing' },
          { label: 'Otter：首页', url: 'https://otter.ai/' },
          { label: 'Otter：桌面 App', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter 帮助：离线使用 Otter 录音',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola：首页', url: 'https://www.granola.ai/' },
          { label: 'Granola：价格', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola：安全', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies：价格', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies：桌面 App', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies：桌面 App 发布',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies 指南：在移动 App 中上传文件',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: '关于 AI 会议纪要的常见问题。',
      faq: [
        {
          question: '会有机器人加入我的会议吗？',
          answer:
            '不会。没有任何东西加入通话，所以其他人看不到机器人，也不会多出一个参会者。会议由你自己的设备录制。',
        },
        {
          question: '支持 Zoom、Microsoft Teams 和 Google Meet 吗？',
          answer:
            '支持。Webex、Zoho Meeting、Jitsi Meet、Slack、Discord、WhatsApp 等其他任何通话软件也都支持，无论是在浏览器中使用还是作为 App 使用。声音取自你自己的设备，而不是通话服务。',
        },
        {
          question: '线下会议、讲座和电话也能用吗？',
          answer:
            '可以。在同一个房间里，你的设备的麦克风会录下附近每个说话的人，所以线下会议或讲座也能像通话一样记录。用设备上的通话软件打电话时，对方的声音也会完整收录。用另一部电话通话时，只会录下设备麦克风听到的声音。',
        },
        {
          question: '录制会议需要征得同意吗？',
          answer:
            '请务必征得同意。告诉所有人你会根据录音记录纪要，并在选择 Record 之前获得他们的同意。由于没有机器人加入通话，其他人看不到任何录制迹象。各个国家和地区关于录音的规定不尽相同。',
        },
        {
          question: '可以用于与患者或客户的会谈吗？',
          answer:
            '模型在你的设备上时，声音、文字稿和纪要都留在设备上，声音也不会被保存。如果模型在你的另一台设备上，该模型所需的内容会通过加密连接发送到那台设备。如果使用云端模型，内容会发送给服务提供商。使用数据永远不会包含你的对话或文件，你可以在 Settings → Privacy 中关闭。',
        },
        {
          question: '有没有免费且不限时长的 AI 会议记录工具？',
          answer:
            'Meeting notes 免费，无需账户。由于所有处理都在你自己的设备上完成，不计分钟数，也不限会议数量。',
        },
        {
          question: '支持转写哪些语言？',
          answer:
            '取决于你所选转写模型支持的语言。在 Settings → Apps → Meeting notes 的 Models 下选择你的语言，再为这些语言选择一个模型。Hearthscale 自身的菜单为英文。',
        },
        {
          question: '运行它需要什么配置？',
          answer:
            '一台 64 位设备，系统为 Windows 10、Windows 11 或 Linux。引导页会推荐适合你设备的模型。参数量是衡量模型大小的指标，参数量低于约 40 亿的聊天模型生成的纪要常常只是重复文字稿，所以如果你的设备能运行，请选择更大的模型。',
        },
        {
          question: '有 Mac 版吗？',
          answer: '暂时没有。Hearthscale 和 Meeting notes 支持 Windows 10、Windows 11 和 Linux。',
        },
      ],
    },
    imageGenerator: {
      h1: '用本地 AI 生成和编辑图片。',
      lead: [
        '写下你想看到的画面，图片就会在你自己的设备上生成。',
        '免费，适用于 Windows 和 Linux，无需积分，也无需账户。',
      ],
      points: [
        {
          title: '几句话，生成一张图。',
          body: '描述画面，然后选择 Make。选择画面比例和尺寸，如果愿意，还可以添加 Photo、Watercolour 或 Pixel art 等风格。然后让图片做些细微或大幅的变化，或生成更多类似的图片。',
        },
        {
          title: '用文字编辑你的照片。',
          body: '打开你自己的照片或你生成的图片，说出要修改的地方，例如季节或光线。要修改局部，可以用画笔或方框标出该区域，并说明那里要放什么；标记以外的部分保持不变。使用专为编辑打造的模型（例如 Qwen-Image-Edit 或 FLUX.1 Kontext）时，按一下即可去除所有文字或背景。你还可以向外扩展图片的边缘，或将图片放大为更大、更清晰的版本。',
        },
        {
          title: '在本地运行 Stable Diffusion 和 FLUX。',
          body: 'Hearthscale Server 可运行 Stable Diffusion、FLUX、Qwen-Image 和 Z-Image 等图像模型系列，包括 FLUX 3 Image Klein 和 Qwen-Image 2.1 等模型。在提示词下方的选择器中选择模型，或在 Server 中搜索 Hugging Face（分享开放模型的网站）。用同一段描述并排比较两到四个模型，选出你喜欢的那个。',
        },
        {
          title: '离线 AI 绘图工具。',
          body: '完成首次下载后，Image studio 无需联网即可使用。你的描述和图片只会发送到你自己的 Hearthscale Server，绝不会发送到云服务，图片保存在 Image studio 自己的文件夹中。',
        },
        {
          title: '看看你的设备能运行什么。',
          body: '对你的设备来说过大的模型，永远不会出现在推荐中。在 Server 中下载文件之前，文件下方的标记会显示你的显卡能装下整个模型还是部分模型，或者该文件可能对你的设备来说过大。',
        },
        {
          title: '借用另一台设备的显卡。',
          body: '图片在这台设备上生成，或在与之配对的 Hearthscale Server 上生成。把笔记本与台式机上的 Server 配对，就能在笔记本上借助台式机的显卡生成图片。两者之间的连接采用端到端加密。',
        },
      ],
      steps: {
        title: '三步生成你的第一张图片。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载适用于 Windows 10、Windows 11 或 64 位 Linux 的 Hearthscale 并打开。Hearthscale Server 随附其中，并会安装运行图像模型的程序，你无需按步骤进行任何设置。首次启动需要联网。',
          },
          {
            title: '安装 Image studio。',
            body: '在 Marketplace 中打开 Image studio，然后选择 Install。Image studio 免费，无需账户。',
          },
          {
            title: '下载模型，然后选择 Make。',
            body: '首次打开 Image studio 时，下载为你的设备推荐的图像模型。然后写下你想看到的画面，选择 Make。',
          },
        ],
      },
      faqNote: '关于使用本地 AI 生成图片的常见问题。',
      faq: [
        {
          question: '这款 AI 绘图工具免费吗？',
          answer:
            '免费。Hearthscale 和 Image studio 均免费，无需账户。图片在你自己的设备上生成，所以无需购买积分，生成数量也不受限制。',
        },
        {
          question: '可以离线用 AI 生成图片吗？',
          answer:
            '可以。只有安装 Hearthscale 和 Image studio 以及下载模型时才需要联网。之后断开网络，生成和编辑图片仍可正常进行。',
        },
        {
          question: '需要显卡（GPU）吗？',
          answer:
            '不需要，但有显卡时生成图片更快。没有显卡时，图片在处理器上生成。在配有 NVIDIA 显卡的 Windows 设备上，Server 会在后台为该显卡安装更快的版本。',
        },
        {
          question: '可以使用哪些图像模型？',
          answer:
            'Stable Diffusion 1.x、2.x、XL 和 3，FLUX.1、FLUX.1 Kontext 和 FLUX.2，Qwen-Image 和 Qwen-Image-Edit，Z-Image Turbo，以及 stable-diffusion.cpp（Hearthscale Server 中运行图像模型的程序）支持的其他模型系列。Server 会找到每个模型所需的额外文件（例如文本编码器），并一并下载。',
        },
        {
          question: '如何在 Windows 上本地运行 Stable Diffusion？',
          answer:
            '安装 Hearthscale 和 Image studio。然后在 Image studio 的模型选择器中选择 Get more models，并在 Server 中从 Hugging Face 下载 Stable Diffusion 模型。Hearthscale Server 会安装运行它的程序，所以无需手动安装任何东西，也无需搭建节点图。请选择模型的 .safetensors 或 GGUF 文件，因为 .ckpt 文件无法读取。',
        },
        {
          question: '生成的图片可以商用吗？',
          answer:
            '这取决于你生成图片时所用模型的许可证。有些许可证允许商业用途，有些则有限制。如果某个模型的许可证限制商业用途，模型选择器中会有一条注释注明该许可证。出售或发布图片前，请在该模型的 Hugging Face 页面上阅读许可证。',
        },
        {
          question: '支持 Linux 或 Mac 吗？',
          answer:
            '支持 Linux，暂不支持 Mac。Hearthscale 可在 Windows 10、Windows 11 和 64 位 Linux 上运行，Image studio 在这两个系统上都能使用，但 Windows on Arm 版除外，该版本中的图像、音乐和视频功能已关闭。',
        },
      ],
    },
    imageEditor: {
      h1: '用 AI 修图，就在你自己的设备上。',
      lead: [
        '说出要修改的地方，或标出一个区域，说明那里要放什么。',
        '免费，适用于 Windows 和 Linux，无需积分，也无需账户。',
      ],
      points: [
        {
          title: '用文字编辑照片。',
          body: '打开你自己的照片或你生成的图片，写下要修改的内容，例如“巨浪滔天的暴风雨之夜”。修改后的图片会与原图一起保存在图库中。选择 Before and after，在图片上滑动分隔线，即可对比修改前后的效果。',
        },
        {
          title: '只改局部，其余不变。',
          body: '用画笔或方框标出区域，最多可用四种颜色，并分别说明每种颜色处要放什么。按一下，各个区域就会依次修改，标记以外的每个像素都保持不变。Soft edge 让修改自然融入图片，Invert 则会标出所有未标记的部分。',
        },
        {
          title: '去除物体、文字和背景。',
          body: '要去除某样东西，例如海滩上的路人，标出它，什么都不用写。使用专为编辑打造的模型时，按一下即可去除所有文字、游戏或应用的界面，或者背景；去除背景后，主体会留在纯白背景上。',
        },
        {
          title: '加入另一张照片中的元素。',
          body: '使用专为编辑打造的模型时，你可以添加图片供文字引用：给标出的人物换上某张照片中的衬衫，或在空着的角落放上某张照片中的台灯。图片可以用于整张图，也可以只用于一个标记区域。',
        },
        {
          title: '扩展和放大照片。',
          body: '选择要扩展的方向，把图片延伸到边缘之外，例如将竖幅照片变成宽幅桌面壁纸。Enlarge 使用 Real-ESRGAN 等放大模型，生成更大、更清晰的版本。如果你还没有放大模型，可以下载为你的设备推荐的模型。',
        },
        {
          title: '选择专为编辑打造的模型。',
          body: 'FLUX.2 klein、FLUX.1 Kontext、Qwen-Image-Edit 和 Qwen-Image 2.1 等模型专为编辑打造。在提示词下方的选择器中选择一个，或在 Hugging Face（分享开放模型的网站）上查找更多。在笔记本上，你还可以使用与之配对的另一台设备的显卡。',
        },
        {
          title: '离线 AI 修图工具。',
          body: '完成首次下载后，Image studio 无需联网即可使用。你的照片和文字只会发送到你自己的 Hearthscale Server，绝不会发送到云服务，因此无需排队，也没有每日次数限制。',
        },
      ],
      steps: {
        title: '三步完成第一次修图。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载适用于 Windows 10、Windows 11 或 64 位 Linux 的 Hearthscale 并打开。Hearthscale Server 随附其中，并会安装运行图像模型的程序，你无需按步骤进行任何设置。首次启动需要联网。',
          },
          {
            title: '安装 Image studio 和模型。',
            body: '在 Marketplace 中打开 Image studio，然后选择 Install。接着在模型选择器中选择 Get more models，下载专为编辑打造的模型，例如 FLUX.2 klein 4B。',
          },
          {
            title: '打开照片，说出要修改什么。',
            body: '选择提示词旁的 Open a picture。写下要修改的内容，例如“去掉墙边的自行车”，然后选择 Change the picture。选择 Save as…，即可将结果保存到任意位置。',
          },
        ],
      },
      faqNote: '关于使用本地 AI 修图的常见问题。',
      faq: [
        {
          question: '这款 AI 修图软件免费吗？',
          answer:
            '免费。Hearthscale 和 Image studio 均免费，无需账户。照片在你自己的设备上编辑，所以无需购买积分，修改次数也不受限制。',
        },
        {
          question: '可以离线用 AI 修图吗？',
          answer:
            '可以。只有安装 Hearthscale 和 Image studio 以及下载模型时才需要联网。之后断开网络，修图仍可正常进行。',
        },
        {
          question: '我的照片会上传吗？',
          answer:
            '不会。照片只会发送到你自己设备上的 Hearthscale Server，或通过端到端加密的连接发送到与之配对的另一台设备上的 Server。副本保存在 Image studio 自己的文件夹中，你打开的原照片不会改变。',
        },
        {
          question: '如何去除照片中的人物或物体？',
          answer:
            '在 Image studio 中打开照片，用画笔涂抹要去除的人物或物体，或用方框框住。该区域什么都不用写，然后选择 Remove 1 area。',
        },
        {
          question: '如何去除照片背景？',
          answer:
            '打开照片，选择专为编辑打造的模型（例如 FLUX.2 klein），然后选择 Remove the background。主体会保留下来，背景变为纯白，而不是透明。',
        },
        {
          question: '有没有可替代 Photoshop 生成式填充的免费本地工具？',
          answer:
            '有。在 Image studio 中标出照片的一个区域，说明那里要放什么，只有该区域会改变，而且就在你自己的设备上完成。Image studio 免费，应用代码以 MIT 许可证开源。所有修改都通过 AI 模型完成，没有专业修图软件中的图层和调色工具。',
        },
        {
          question: '可以打开哪些图片文件？',
          answer:
            'PNG、JPEG 和 WebP。照片会以最大约一百万像素的副本打开（例如 1024 × 1024，这是图像模型适用的尺寸），所有图片都保存为 PNG 文件。要放大图片，请选择 Enlarge。',
        },
        {
          question: '需要显卡（GPU）吗？',
          answer:
            '不需要，但有显卡时生成图片更快。没有显卡时，图片在处理器上生成。在配有 NVIDIA 显卡的 Windows 设备上，Server 会在后台为该显卡安装更快的版本。',
        },
        {
          question: '支持 Linux 或 Mac 吗？',
          answer:
            '支持 Linux，暂不支持 Mac。Hearthscale 可在 Windows 10、Windows 11 和 64 位 Linux 上运行，Image studio 在这两个系统上都能使用，但 Windows on Arm 版除外，该版本中的图像、音乐和视频功能已关闭。',
        },
      ],
    },
    musicGenerator: {
      h1: '用 AI 写歌，就在你自己的设备上。',
      lead: [
        '用几句话描述一首歌，然后在 Music studio 中用多条音轨进行编排。',
        '免费，可离线使用，无需账户。',
      ],
      points: [
        {
          title: '免费的 AI 写歌工具。',
          body: '描述一首歌，选择一种风格，然后选择 Make。每段新音乐最多可生成四个版本：逐一试听，留下你喜欢的那个。如果是有人声的歌曲，可以按段落填写歌词，或选择 Write lyrics，用你的聊天模型生成一份草稿。',
        },
        {
          title: '修改歌曲的任何部分。',
          body: '更改片段的风格，重做其中几个小节，延长片段或添加一种乐器。不同的音乐模型能做的事情不同，只有所选模型支持的操作才会显示。搭配聊天模型时，你还可以在时间线旁输入要修改的内容，并且每项修改都能一步撤销。',
        },
        {
          title: '在多条音轨上混音。',
          body: '移动、循环、修剪和切分片段，添加淡入淡出，并设置每条音轨的音量和声像。导入录音，或通过麦克风录音（带预备拍）。把片段保存为素材片段，然后拖入另一首歌，放入后会采用那首歌的速度和调性。将歌曲导出为 WAV 文件，或将每条音轨分别导出为单独的文件。',
        },
        {
          title: '将歌曲分离为分轨。',
          body: '把 WAV、MP3、FLAC、OGG 或 M4A 文件拖到 Music studio 上，打开片段菜单并选择 Split into stems。人声、鼓、贝斯和其余部分会分别放到各自的音轨上，你可以将人声静音，也可以单独导出人声。分离在你的设备上完成，不限时长，使用的是你在 Settings → Apps 中 Music studio 页面上选择的分离模型，例如 HTDemucs。',
        },
        {
          title: '运行 ACE-Step 1.5 等音乐模型。',
          body: '使用 ACE-Step 1.5、Stable Audio 3 和 MiniMax Music 3 等模型创作歌曲。在 Make 旁边的选择器中，可以查看每个模型需要多少内存，并下载设备上还没有的模型。',
        },
        {
          title: '本地 AI 音乐生成工具。',
          body: '歌曲由你自己设备上的音乐模型生成，或在与之配对的 Hearthscale Server 上生成，绝不会在云服务中生成。你的歌曲、版本和素材片段都保存在你设备上 Music studio 的数据库中。',
        },
      ],
      steps: {
        title: '从零开始，完成一首歌。',
        items: [
          {
            title: '安装 Hearthscale。',
            body: '下载 Hearthscale，并安装到你的 Windows 或 Linux 设备上。运行音乐模型的 Hearthscale Server 随附其中。',
          },
          {
            title: '安装 Music studio。',
            body: '在 Marketplace 中找到 Music studio，选择 Install。打开后，在为你的设备推荐的音乐模型卡片上选择 Download。',
          },
          {
            title: '描述一首歌，然后选择 Make。',
            body: '输入几个词，例如“温暖的 lo-fi 节拍，配上轻柔的钢琴和雨声”，选择一种风格，然后选择 Make。留下你喜欢的版本，然后混音并导出歌曲。',
          },
        ],
      },
      compare: {
        title: 'Music studio 与 Suno 对比。',
        note: 'Suno 是一项在线服务，可在浏览器中使用（包括 Mac 上的浏览器），也有 iPhone 和 Android App。使用 Music studio 时，歌曲在你自己的设备上生成。关于 Suno 的信息来自 2026 年 12 月 1 日的 suno.com。',
        columns: ['Music studio', 'Suno 免费版', 'Suno Pro'],
        rows: [
          { label: '价格', cells: ['免费', '免费', '每月 10 USD，或每年 96 USD'] },
          { label: '歌曲积分', cells: ['无需积分', '每天 50 积分', '每月 2,500 积分'] },
          { label: '歌曲下载', cells: ['导出不受限制', '无', '每月 20 首'] },
          {
            label: '歌曲在哪里生成',
            cells: ['在你的设备上', '在 Suno 的在线服务中', '在 Suno 的在线服务中'],
          },
          { label: '离线可用', cells: ['是', '否', '否'] },
          {
            label: '使用平台',
            cells: ['Windows 和 Linux', '浏览器、iPhone 和 Android', '浏览器、iPhone 和 Android'],
          },
          {
            label: '商业用途',
            cells: ['取决于模型的许可证', '否', '是，适用于已下载的歌曲'],
          },
          { label: '分轨分离', cells: ['是', '否', '是'] },
        ],
        sources: [
          { label: 'Suno 价格', url: 'https://suno.com/pricing' },
          { label: 'Suno 首页与常见问题', url: 'https://suno.com/' },
          { label: 'Suno 服务条款', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: '关于使用本地 AI 创作音乐的常见问题。',
      faq: [
        {
          question: '这款 AI 音乐生成工具免费吗？',
          answer:
            '免费。Hearthscale 和 Music studio 不收取任何费用，也无需账户。无需购买积分：你能生成多少首歌，只取决于你的设备需要多少时间。',
        },
        {
          question: '可以离线用 AI 生成音乐吗？',
          answer:
            '可以。下载好 Hearthscale、Music studio 和模型后，你就可以在不联网的情况下生成、修改、分离和混音歌曲。',
        },
        {
          question: '能生成带人声的歌曲吗？',
          answer:
            '可以，但需要使用专为演唱打造的模型，这类模型所需的内存超出了部分设备的配置。如果要生成没有人声的音乐，请打开 Instrumental。',
        },
        {
          question: '生成的歌曲可以商用吗？',
          answer:
            '仅限于音乐模型许可证允许的范围。不同模型的许可证各不相同，许可证限制商业用途的模型会在模型选择器中标出。发布或出售歌曲前，请在该模型的 Hugging Face 页面上阅读许可证。',
        },
        {
          question: '有免费开源的 Suno 替代品吗？',
          answer:
            'Music studio 免费，App 的代码以 MIT 许可证开源。歌曲由你下载的音乐模型（例如 ACE-Step 1.5）在你自己的设备上生成，而不是在在线服务中生成。本页的对比表展示了 Music studio 与 Suno 的区别。',
        },
        {
          question: '可以把它当作免费的人声分离工具吗？',
          answer:
            '可以。将歌曲分离为分轨，然后单独导出人声，或将人声静音，跟着其余部分练习。Music studio 免费，每次分离也都免费，不限时长，也不限歌曲数量。',
        },
        {
          question: '创作音乐需要显卡吗？',
          answer:
            '不需要，但有显卡时生成歌曲更快。Hearthscale Server 使用 audio.cpp 运行 ACE-Step 和 Stable Audio 3。audio.cpp 是一个用于音乐模型的程序，提供适用于显卡的版本，也提供只用处理器的版本。',
        },
        {
          question: 'Music studio 有 Mac 版吗？',
          answer:
            '暂时没有。Music studio 需要 Hearthscale，而 Hearthscale 可在 Windows 10、Windows 11 和 64 位 Linux 上运行。Windows on Arm 版已关闭音乐功能。',
        },
      ],
    },
    files: {
      h1: '与你的文档对话，就在你自己的设备上。',
      lead: [
        '询问你的 PDF、Word 文件和电子表格里写了什么，并查看每个回答出自哪一页。',
        '免费、私密，模型下载完成后即可离线使用。',
      ],
      points: [
        {
          title: '用你自己的话提问。',
          body: '把文件夹添加到 File search（Hearthscale 内置的 AI 搜索），然后询问 Hearthscale 的免费助手 Ash。Ash 会按字词和语义搜索你的文件，阅读能回答问题的段落，并注明文件和页码。试试问：“我的租房合同里关于宠物是怎么规定的？”',
        },
        {
          title: '每个回答都注明来源。',
          body: '在每个回答下方，Sources 会列出 Ash 读过的每个文件，每一页都有一个标签。点击某一页，文件就会在对话旁的 Files App 中打开到该页，方便你亲自核对答案。',
        },
        {
          title: 'PDF、Word、Excel、PowerPoint 等格式。',
          body: 'Hearthscale 可以读取 PDF、Word、Excel、PowerPoint 和 OpenDocument 电子表格文件中的文字，以及 Markdown 和 CSV 等文本文件。没有文字的页面（例如扫描件）由这台设备上 Server 的视觉模型读取，视觉模型是一种专为图片设计的模型。照片和其他文件则按名称、文件夹、大小和日期查找。',
        },
        {
          title: '一个文件夹，或整台设备。',
          body: '添加一个文件夹，或这台设备的所有固定磁盘。Hearthscale 会排除系统和程序文件夹、隐藏文件，以及保存密码和浏览器配置文件的文件夹。Ash 会搜索你主文件夹中和你附加的文件夹中的位置；如果要搜索其他磁盘上的位置，请选择 Attach → Search in。',
        },
        {
          title: '按语义搜索，无需任何设置。',
          body: '嵌入模型能把文字转换成代表其含义的数字，让搜索可以根据段落的意思找到它，而不只是匹配确切的字词。添加第一个位置时，你的 Server 会下载推荐的嵌入模型；在配有显卡的设备上，还会下载一个重排序（rerank）模型，以便最相关的段落排在前面。你无需搭建数据库，也无需编写代码。',
        },
      ],
      steps: {
        title: '提出你的第一个问题。',
        items: [
          {
            title: '安装 Hearthscale 和 Ash。',
            body: '下载 Windows 或 Linux 版 Hearthscale。从侧边栏的 Marketplace 安装 Ash，并在输入框中选择一个聊天模型。',
          },
          {
            title: '把文件夹添加到 File search。',
            body: '打开 Settings → File search，选择 Add → Folder…，然后选取文件夹。按字词搜索几分钟内即可使用，语义索引会随后完成。',
          },
          {
            title: '提问，然后核对来源。',
            body: '与 Ash 开始对话并提出问题。在回答下方，点击 Sources 中的某一页，即可在文件中阅读该页。',
          },
        ],
      },
      faqNote: '关于与文档对话的常见问题。',
      faq: [
        {
          question: '可以离线与 PDF 对话吗？',
          answer:
            '可以。把 PDF 附加到与 Ash 的对话中，或把 PDF 所在的文件夹添加到 File search，然后提问。使用本地模型时，PDF 会在你的设备上逐页读取，任何步骤都无需联网。',
        },
        {
          question: '什么是本地 RAG？',
          answer:
            'RAG 即检索增强生成，指先找到文档中与问题相关的段落，再根据这些段落写出回答。本地 RAG 在你自己的设备上完成搜索和回答，文档绝不会发送到在线服务。在 Hearthscale 中，File search 负责查找段落，Ash 根据这些段落作答。',
        },
        {
          question: '我的文档会离开我的设备吗？',
          answer:
            '使用本地模型时不会。你的文件内容只会发送到运行你模型的 Server，它们位于这台设备或你的另一台设备上，设备之间的连接经过加密。如果你选择云服务作为 Ash 的模型，Ash 读取的段落会发送到该服务。',
        },
        {
          question: '哪些文件不会被读取？',
          answer:
            '照片和其他没有文字的文件，会按名称、文件夹、大小和日期查找，而不是按画面内容。OneDrive 仅保存在线上的文件不会被下载，超过 200 MiB 的文档和超过 20 MiB 的文本文件会被跳过。Settings → File search 会列出每个未完整读取的文件及原因。',
        },
        {
          question: 'Hearthscale 是 NotebookLM 的本地替代品吗？',
          answer:
            '就你自己文件的问题而言，是的。NotebookLM（现名 Gemini Notebook）是 Google 的一项在线服务，你需要通过 Google 账号使用。使用 Hearthscale 时，File search 会直接在你的设备上读取整个文件夹，无需账户。',
        },
        {
          question: '读取我的文件需要多长时间？',
          answer:
            '添加文件夹后几分钟内，就可以按字词搜索。语义索引需要更长时间；在没有显卡的设备上，大型文件夹可能需要数小时。在智能体撰写回复时以及设备使用电池供电时，读取会暂停。Settings → File search 中的 Status 会显示每个位置的读取进度。',
        },
        {
          question: '可以只搜索一个文件夹吗？',
          answer:
            '可以。在输入框中选择 Attach → Search in，然后选择该位置。在这次对话中，搜索只会读取该位置，直到你选择 All places。',
        },
        {
          question: '免费吗？',
          answer: '免费。Hearthscale、File search 和 Ash 均免费，无需账户。',
        },
      ],
    },
  },
};

export default messages;
