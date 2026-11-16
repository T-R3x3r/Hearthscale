import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale｜在自己的裝置上執行本地 AI',
      description:
        '為每個人打造的本地 AI 平台，不只為開發者而生。文字、語音、影像、影片與音樂模型。免費、私密，無須設定。',
    },
    pricing: {
      title: '定價｜Hearthscale',
      description:
        'Hearthscale 與官方 App 皆免費，無須帳號。搶先體驗期間所有人皆可免費使用；Supporter 方案與 Enterprise 授權將於日後推出。',
    },
    download: {
      title: '下載 Windows 與 Linux 版 Hearthscale',
      description:
        'Windows 與 Linux 版 Hearthscale、Hearthscale Server，以及適用於無桌面環境機器的單行安裝指令。免費。macOS 版尚未推出。',
    },
    enterprise: {
      title: '企業與組織的地端私有 AI｜Hearthscale',
      description:
        '為企業與組織打造的地端私有 AI，讓本地模型進駐每張辦公桌。Enterprise 授權為每位使用者每月 20 USD，或每年 200 USD。',
    },
    about: {
      title: '關於 Hearthscale',
      description:
        'Hearthscale 是一款免費的桌面應用程式，可在你自己的裝置上執行 AI 模型，也是使用這些模型的 App 與代理程式的平台。',
    },
    contact: {
      title: '聯絡我們｜Hearthscale',
      description: '如何聯絡 Hearthscale。',
    },
    offline: {
      title: '離線 AI，在你自己的裝置上執行｜Hearthscale',
      description:
        '不需網路也能使用 AI。Hearthscale 在你自己的裝置上執行聊天、語音、影像、影片與音樂模型。免費，支援 Windows 與 Linux。',
    },
    private: {
      title: '私有 AI，在你自己的裝置上執行｜Hearthscale',
      description:
        '聊天、語音、圖片與音樂都能用的私有 AI。模型在你自己的裝置上執行，對話與檔案也都留在裝置上。免費，無須帳號。',
    },
    airGapped: {
      title: '實體隔離環境的地端 AI｜Hearthscale',
      description:
        '適用於實體隔離網路與地端環境的 AI。Hearthscale 不需網路連線即可運作，一台 Server 就能為整個團隊提供模型。',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: '網站',
    openMenu: '開啟選單',
    closeMenu: '關閉選單',
    download: '下載',
    pricing: '定價',
    marketplace: 'Marketplace',
    resources: '資源',
    docs: '說明文件',
    changelog: '更新紀錄',
    blog: '部落格',
    enterprise: 'Enterprise',
    account: '帳號',
  },
  get: {
    label: '取得 Hearthscale',
    labelFor: '取得 {0} 版 Hearthscale',
    more: '其他平台',
  },
  home: {
    h1: '你的 AI，由你作主。',
    lead: [
      '為每個人打造的本地 AI 平台，不只為開發者而生。',
      '文字、語音、影像、影片與音樂模型。免費、私密，無須設定。',
    ],
    carousel: '實際運作中的 App',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: '在 Music studio 輸入幾個字就能創作歌曲，可使用 {0}、{1} 和 {2} 等音樂模型。',
        alt: 'Music studio 中一首依描述生成的歌曲，鼓組與其他聲部各自拆分到獨立的音軌',
      },
      sideBySide: {
        app: 'Ash 與 Browser',
        line: '最多可並排四個 App：按一下 Split，或將分頁拖到畫面邊緣。Ash 能與旁邊的 App 協作，例如在這裡用 {0} 閱讀 Browser 中的網頁。',
        alt: 'Ash 與 Browser 並排：被問到「where are these from? could I make them at home?」時，Ash 根據旁邊 Browser 顯示的維基百科葡式蛋塔（pastel de nata）頁面作答',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: '將每場會議轉成逐字稿與條理清楚的筆記。Meeting notes 用來聆聽和撰寫的模型由你選擇，例如以 {0} 聆聽、以 {1} 撰寫。',
        alt: 'Meeting notes 中依錄音整理出的咖啡店開幕會議筆記，旁邊是 Tom 與 Anna 的逐字稿',
      },
      imageStudio: {
        app: 'Image studio',
        line: '在 Image studio 建立和編輯圖片。試試 {0}、{1}，或你安裝的任何其他影像模型。',
        alt: 'Image studio 中依描述生成的 Harbour Street Café 圖片，以及當天的其他圖片',
      },
      ash: {
        app: 'Ash',
        line: '用 Ash 聊天、規劃，並運用你的檔案完成工作。可搭配你選擇的任何聊天模型：在配備顯示卡的 PC 上用 {0} 和 {1}，在 {3} 上則用 {2}。',
        alt: 'Ash 依「Café opening」資料夾中的筆記製作出開幕日檢查清單，旁邊是專案與對話',
      },
    },
    statement: ['在這裡執行。', '就留在這裡。'],
    rows: {
      apps: {
        title: 'App，而不只是聊天視窗。',
        body: '從 Marketplace 安裝 App，或以本地模型為基礎打造自己的 App：AI 會議記錄工具、音樂或影片編輯器、內建 AI 的電子郵件用戶端。有了 App，各類開放模型都能輕鬆試用，你的資料也會留在自己的裝置上，保有隱私。',
        alt: 'Hearthscale 應用程式中的 Marketplace：大幅封面上的 Music studio，以及下方列出的 App',
      },
      server: {
        title: '透過 Hearthscale Server 擴展規模。',
        body: '在你效能最強的裝置上執行 Hearthscale Server，其他安裝了 Hearthscale 的裝置都能使用上面的模型。連線採端對端加密，即使沒有網際網路，也能在區域網路中運作。單一裝置就能為整個組織提供模型。',
        alt: 'Hearthscale Server 中用於聊天、視覺、語音轉文字、音樂、嵌入向量、語音合成與影像生成的模型',
      },
      secure: {
        title: '預設即安全。',
        body: '每個 App 都在沙箱中執行，只能存取你授權的檔案和資料夾。你可以為每個 App 設定權限等級；在 Auto 等級下，分類器會檢查工具呼叫，並封鎖有風險的操作。',
        alt: '要求 Ash 將菜單轉成 PDF：沙箱攔下一個需要連到 pypi.org 安裝 reportlab 的指令，並提供 Not now 與 Allow 兩個選項',
      },
      yours: {
        title: '打造你的專屬風格。',
        body: '自訂 Hearthscale 的淺色與深色模式、配色、主題和字型。你可以建立自己的主題，或從 Marketplace 下載，例如配合組織的企業識別。',
        alt: 'Appearance 設定：色彩模式、Hearthscale、Compact 與 Cupertino 三種主題，以及各種配色',
      },
    },
    faqNote: '關於 Hearthscale 的常見問題。',
    faq: [
      {
        question: 'Hearthscale 是什麼？',
        answer:
          'Hearthscale 是一款適用於 Windows 和 Linux 的免費應用程式，可在你自己的裝置上執行 AI 模型。macOS 版即將推出。安裝各種 App，就能聊天、做會議記錄、創作音樂、製作圖片等等。你完全不需要具備任何 AI 知識。',
      },
      {
        question: 'Hearthscale 安全嗎？',
        answer:
          '是的。你的 AI 模型在 Hearthscale Server 中執行，而 Server 可以裝在你正在使用的裝置上，也可以裝在一台效能更強、供其他裝置連線的裝置上。裝置之間的連線採用 iroh（一套開源網路函式庫）進行端對端加密，只有這兩台裝置能讀取內容。只有你核准的裝置才能連線，而且這些裝置絕對無法存取 Server 所在裝置上的檔案。',
      },
      {
        question: 'Hearthscale 可以離線使用嗎？',
        answer: '可以。模型下載完成後，不連網也能使用。只有下載模型、App 和更新時才需要網路連線。',
      },
      {
        question: '執行 Hearthscale 需要什麼？',
        answer:
          '一台搭載 Windows 10 或 11，或是 Linux 的 64 位元電腦。顯示卡能讓模型跑得更快，但並非必要。下載模型之前，Server 會顯示你的裝置能執行哪些模型。',
      },
      {
        question: '可以執行任何模型嗎？',
        answer:
          '可以，只要 Hearthscale Server 的執行環境能執行該模型。你可以在 Server 中搜尋 Hugging Face，或匯入手邊現有的 GGUF 檔案，也可以連接 Ollama、LM Studio 或雲端服務。',
      },
      {
        question: 'Hearthscale 只能使用單一執行環境嗎？',
        answer:
          '不是。Hearthscale Server 內建多種執行環境，例如 llama.cpp、stable-diffusion.cpp 和 whisper.cpp，並會安裝適合你裝置的建置版本。新的執行環境會隨更新推出。',
      },
      {
        question: 'Hearthscale Server 有什麼作用？',
        answer:
          'Hearthscale Server 負責為你所有的 App 執行模型。App 會指定所需的模型，再由 Server 下載、載入並執行。Server 隨 Hearthscale 一併提供，也可以單獨安裝。',
      },
      {
        question: 'Server 可以在其他裝置上執行嗎？',
        answer:
          '可以。在你效能最強的裝置上執行 Server，其他裝置就能使用上面的模型。在同一個網路中，不需要帳號，也不需要網際網路。每當有新裝置要連線，Server 都會先詢問你。',
      },
      {
        question: '我的資料會離開我的裝置嗎？',
        answer:
          '使用本地模型時，你的對話與檔案都會留在你的裝置上，我們也絕不會看到。預設情況下，使用資料會傳送給我們，你可以在 Settings → Privacy 中關閉。瀏覽網頁與連接器會將所需的資料傳送到所連線的網站與服務。',
      },
      {
        question: 'Hearthscale 是免費的嗎？',
        answer:
          '是的。Hearthscale 與官方 App 都免費，而且無須帳號。搶先體驗期間，所有人皆可免費使用；選用的 Supporter 方案與適用於組織的 Enterprise 授權將於日後推出。',
      },
      {
        question: '我可以使用哪些 App？',
        answer:
          '你可以從 Marketplace 安裝想要的 App。Hearthscale 官方 App 均為免費：能處理你檔案的 AI 助理 Ash，以及 Browser、Files、Diff、Terminal、Schedules 和 Artifacts。',
      },
      {
        question: '權限等級有什麼作用？',
        answer:
          '在預設的 Supervised 等級下，App 執行任何你尚未允許的動作前都會先詢問。在 Auto 等級下，模型會審查這些動作，並拒絕未通過審查的動作。在 Full access 等級下，這些動作會直接執行，不經審查。Bypass all permissions 會在顯示警告後，關閉單一 App 的所有檢查。',
      },
      {
        question: '我可以為 Hearthscale 開發 App 嗎？',
        answer:
          '可以。運用開發者說明文件和 npm 上的 SDK 開發 App、連接器與主題，並從 GitHub 發布。使用 OpenAI 的 Apps SDK 打造的 App 同樣可以執行，Server 也提供相容 OpenAI 的 API。',
      },
      {
        question: 'Hearthscale 有中文版嗎？',
        answer: 'Hearthscale 應用程式的介面為英文。你可以用中文與大多數聊天模型對話。',
      },
    ],
    close: '把 AI 帶回家。',
  },
  faq: '常見問題',
  footer: {
    product: '產品',
    models: '模型',
    offline: '離線 AI',
    private: '私有 AI',
    airGapped: '實體隔離 AI',
    run: 'What can I run?',
    developers: '開發者',
    build: '開發 App',
    publish: '發布',
    company: '公司',
    about: '關於',
    contact: '聯絡我們',
    legal: '法律資訊',
    privacy: '隱私權',
    terms: '使用條款',
    language: '語言',
    scheme: '切換淺色與深色模式',
  },
  pricing: {
    h1: '免費。',
    lead: ['沒有附帶條件。', '無須帳號。'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale 官方 App 均為免費：Ash 是專為 Hearthscale 與本地模型打造、功能強大的通用代理程式，此外還有 Browser、Files、Diff、Terminal、Schedules 和 Artifacts。其他 App 可在 App Marketplace 下載或購買。價格由開發者自訂，購買 App 即可支持第三方開發者。',
      browse: '瀏覽 Marketplace',
    },
    plans: {
      title: '100% 由使用者支持。',
      note: '搶先體驗期間免費。Supporter 方案與 Enterprise 授權將於日後推出。',
      soon: '即將推出',
      supporter: {
        name: 'Supporter',
        unit: '每月',
        points: ['支持獨立開發', '搶先使用新版本', '可隨時取消'],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: '每位使用者每年',
        perMonth: '每位使用者每月',
        points: ['商業用途必備', '列名為支持組織', '優先支援', '請款單付款'],
      },
      billing: '計費週期',
      yearly: '年繳',
      monthly: '月繳',
    },
    faqNote: '關於定價的常見問題。',
    faq: [
      {
        question: '商業用途需要付費嗎？',
        answer:
          '搶先體驗期間不需要：Hearthscale 對所有人免費，工作上使用也一樣。Enterprise 授權推出後，長期在工作上使用 Hearthscale 就需要購買授權：每位使用者每月 20 USD，或每年 200 USD。',
      },
      {
        question: 'Supporter 方案有什麼好處？',
        answer:
          'Supporter 方案能讓 Hearthscale 維持獨立。Supporter 可搶先使用新版本。此方案為選用，你可以隨時取消。',
      },
      {
        question: 'Marketplace 中的 App 是免費的嗎？',
        answer:
          '部分 App 免費，而 Hearthscale 官方 App 一律免費：Ash、Browser、Files、Diff、Terminal、Schedules 和 Artifacts。每位開發者自行為自己的 App 定價，購買款項會支付給該開發者。',
      },
      {
        question: '你們會儲存、存取或處理我的資料嗎？',
        answer:
          '我們絕不會看到你的對話、提示詞或檔案：Hearthscale 在你的裝置上執行，這些內容也都留在你的裝置上。預設情況下，應用程式和 Server 會傳送使用資料給我們，包括你使用哪些功能、模型的執行情況，以及執行模型的硬體。每筆事件送出前，你都可以先查看內容，也可以在 Settings → Privacy 中關閉。支持 Hearthscale 或購買授權需要帳號，而我們保留的個人資料，不會超出付款處理商與法律所要求的範圍。這不會改變模型在哪裡執行，也不會改變我們能看到什麼。你的工作階段始終保持私密。',
      },
    ],
  },
  download: {
    title: '下載 Hearthscale',
    lead: '一次安裝，全部到位。免費。',
    row: '{1} 版 {0}',
    otherBuilds: '{0} 的其他 {1} 建置版本',
    beta: 'Beta 版',
    armBeta: '此建置版本已停用影像、音樂與影片功能。',
    soon: '即將推出',
    systems: '支援 64 位元的 Windows 10、11 與 Linux。macOS 版即將推出。',
    server: {
      title: '下載 Hearthscale Server',
      lead: 'Hearthscale Server 的獨立安裝版本。* 可將任何裝置變成 Hearthscale 伺服器，為 Hearthscale 用戶端提供 AI 模型。',
      name: 'Server',
      note: '* 不安裝也能使用 Hearthscale。',
    },
    commandLine: {
      title: '從命令列安裝',
      lead: '適合進階使用者：以無介面（headless）方式安裝伺服器（hearthd）與用戶端後端（hearthp），適用於伺服器及雲端執行個體的部署。',
      server: '無介面伺服器（hearthd）',
      client: '無介面用戶端後端（hearthp）',
      macAndLinux: 'macOS 與 Linux',
    },
  },
  about: {
    title: '關於 Hearthscale',
    body: 'Hearthscale 是一款適用於 Windows 和 Linux 的桌面應用程式，可在你自己的裝置上執行 AI 模型，也是使用這些模型的 App 與代理程式的平台。Hearthscale 免費提供，而且無須帳號。App 來自 Marketplace，每個 App 都在沙箱中、依你設定的權限等級執行；透過 Hearthscale Server，一台機器上的模型就能供你所有的裝置使用。Hearthscale 由 {0} 開發。',
  },
  contact: {
    title: '聯絡我們',
    body: 'Hearthscale 由 {0} 營運。你可以在 {1} 上找到我們。組織可透過 {2} 頁面提交需求。',
  },
  enterprise: {
    h1: '唯有本地，才真正私密。',
    lead: '你的資料很珍貴，理應始終屬於你。透過 Hearthscale，組織可以輕鬆建置、使用並提供本地 AI 應用：包括代理程式，以及電子郵件、自動完成、語音輸入等日常工具中的 AI。Hearthscale 的設計以資料隱私、可稽核性與組織需求為核心。一台執行 Hearthscale Server 的高效能機器，就能為整個團隊提供推論服務。一切都以地端部署方式在你自己的硬體上執行，有無網際網路連線皆可。',
    supporting: {
      title: '支持 Hearthscale 的組織',
      note: [
        '組織讓 Hearthscale 維持 100% 由使用者支持。搶先體驗期間免費，工作上使用也一樣；Enterprise 授權將於日後推出。',
        '每位使用者每月 20 USD，或每年 200 USD。',
      ],
      licence: '查看授權條款',
    },
    request: {
      title: '告訴我們你的需求。',
      note: '無論是功能、部署，還是授權相關問題，都歡迎與我們聯絡。',
      thanks: '謝謝。我們會回覆至 {0}。',
      firstName: '名字',
      lastName: '姓氏',
      email: '公司電子郵件',
      organisation: '組織名稱',
      teamSize: '有多少人會使用 Hearthscale？',
      sizes: [
        '1 至 10 人',
        '11 至 50 人',
        '51 至 200 人',
        '201 至 1,000 人',
        '超過 1,000 人',
        '尚未確定',
      ],
      message: '訊息',
      placeholder: '你的組織需要什麼？',
      send: '送出',
      failed: '需求未能送出。',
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
    title: '找不到網頁｜Hearthscale',
    h1: '找不到網頁。',
    body: '這個網址沒有任何內容。',
    back: '返回首頁',
  },
  landing: {
    offline: {
      h1: '離線也能用的 AI。',
      lead: [
        '模型只要下載一次，之後不連網也能使用。',
        '聊天、語音、影像、影片與音樂模型，都在你自己的裝置上執行。',
      ],
      points: [
        {
          title: '不需網路連線。',
          body: 'Hearthscale 在你自己的裝置上執行 AI 模型，所以在飛機上、山中小屋裡，或無法連上網際網路的區域網路中都能使用。只有下載模型、App 和更新時才需要網路連線。',
        },
        {
          title: '離線可用的 App。',
          body: '從 Marketplace 安裝 App，就能聊天、做會議記錄、語音輸入，以及製作圖片、音樂和影片。只要模型在你的裝置上，這些 App 不連網也能運作。',
        },
        {
          title: '資料留在你的裝置上。',
          body: '你的對話、檔案與錄音絕不會傳送到雲端服務來取得回覆，而是留在你的裝置上。',
        },
        {
          title: '在區域網路中共用模型。',
          body: '在你效能最強的裝置上執行 Hearthscale Server，其他裝置就能使用上面的模型。在同一個網路中，不需要帳號，也不需要網際網路。',
        },
      ],
      faqNote: '關於離線 AI 的常見問題。',
      faq: [
        {
          question: 'Hearthscale 不連網也能使用嗎？',
          answer:
            '可以。安裝好 Hearthscale 和模型後，就能中斷網路連線，聊天、App 與模型都會照常運作。',
        },
        {
          question: '哪些功能需要網路連線？',
          answer:
            '安裝 Hearthscale，以及下載模型、App 和更新。瀏覽網頁、連接器與雲端服務也需要網路連線。',
        },
        {
          question: '哪些模型可以離線使用？',
          answer:
            'Hearthscale Server 的執行環境能執行的任何模型都可以：包括 Qwen 和 Gemma 等聊天模型，以及語音、圖片、音樂和影片模型。下載模型之前，Server 會顯示你的裝置能執行哪些模型。',
        },
        {
          question: '需要高效能的電腦嗎？',
          answer: '不需要。顯示卡能讓模型跑得更快，但並非必要。較小的模型在一般筆電上就能運作。',
        },
        {
          question: 'Hearthscale 是免費的嗎？',
          answer: '是的。Hearthscale 與官方 App 都免費，而且無須帳號。',
        },
      ],
    },
    private: {
      h1: '私有 AI，就在你自己的裝置上。',
      lead: ['使用 AI，不必把對話或檔案傳送給任何人。', '免費，而且無須帳號。'],
      points: [
        {
          title: '資料不會離開你的裝置。',
          body: '使用本地模型時，你的提示詞、檔案與錄音都會留在你的裝置上。沒有雲端服務會接收這些內容，我們也絕不會看到。',
        },
        {
          title: '無須帳號。',
          body: '下載 Hearthscale 即可開始使用。帳號為選用項目，用途是讓你的裝置能找到彼此。',
        },
        {
          title: '每個 App 都在沙箱中。',
          body: '每個 App 都在沙箱中執行，只能存取你授權的檔案和資料夾。你可以為每個 App 設定權限等級。',
        },
        {
          title: '裝置之間同樣私密。',
          body: '透過 Hearthscale Server，你的其他裝置可以使用效能最強的那台裝置上的模型。連線採端對端加密，而且只有你核准的裝置才能連線。',
        },
      ],
      faqNote: '關於私有 AI 的常見問題。',
      faq: [
        {
          question: '我的資料會被用來訓練 AI 模型嗎？',
          answer: '不會。使用本地模型時，你的對話與檔案都留在你的裝置上，我們也絕不會看到。',
        },
        {
          question: 'Hearthscale 會傳送任何資料嗎？',
          answer:
            '預設情況下，應用程式和 Server 會傳送使用資料給我們，包括你使用哪些功能、模型的執行情況，以及執行模型的硬體。其中絕不包含你的對話、提示詞或檔案。每筆事件送出前，你都可以先查看內容，也可以在 Settings → Privacy 中關閉。',
        },
        {
          question: 'Hearthscale 可以作為注重隱私的 ChatGPT 替代方案嗎？',
          answer:
            '可以。透過專為 Hearthscale 打造的助理 Ash，你可以用自己裝置上的模型聊天、規劃，並運用你的檔案完成工作。',
        },
        {
          question: '也可以使用雲端模型嗎？',
          answer: '可以，由你決定。你可以連接雲端服務，傳給它的內容會送到該服務。',
        },
        {
          question: '可以在工作上使用 Hearthscale 嗎？',
          answer:
            '可以。搶先體驗期間，所有人皆可免費使用，工作上使用也一樣。適用於組織的 Enterprise 授權將於日後推出。',
        },
      ],
    },
    airGapped: {
      h1: '適用於實體隔離網路的 AI。',
      lead: [
        '安裝好模型，就能中斷連線。',
        'Hearthscale 在你自己的硬體上執行，不需網際網路就能服務整個團隊。',
      ],
      points: [
        {
          title: '不需網路連線。',
          body: '安裝好 Hearthscale 和模型後，一切都不再需要網際網路。模型、App 與對話都留在你自己的裝置上。',
        },
        {
          title: '整個團隊共用一台 Server。',
          body: '在你效能最強的機器上執行 Hearthscale Server。其他裝置會在區域網路中找到 Server 並直接連線，不需要帳號，也不需要網際網路。每當有新裝置要連線，Server 都會先詢問你。',
        },
        {
          title: '裝置之間全程加密。',
          body: '裝置之間的連線採用 iroh（一套開源網路函式庫）進行端對端加密。已連線的裝置可以使用 Server 的模型，但絕對無法存取該機器上的檔案。',
        },
        {
          title: '使用你自己的模型。',
          body: '從磁碟機或共用資料夾匯入你已有的 GGUF 檔案。Hearthscale Server 的執行環境能執行的任何模型都受支援。',
        },
        {
          title: '推論與操作各自分離。',
          body: 'Server 只提供模型，不會開放任何檔案、處理程序或憑證的存取權。App 與代理程式在每個人自己的裝置上、於沙箱中執行動作，權限等級由該使用者自行設定。',
        },
      ],
      faqNote: '關於實體隔離 AI 的常見問題。',
      faq: [
        {
          question: '哪些功能需要網路連線？',
          answer: '安裝 Hearthscale，以及下載模型、App 和更新。之後不連網也能使用 Hearthscale。',
        },
        {
          question: '沒有網際網路，裝置要如何找到 Server？',
          answer:
            '在同一個網路中，Hearthscale 會透過區域網路探索（mDNS）找到 Server 並直接連線，不需要帳號，也不需要網際網路。',
        },
        {
          question: 'Hearthscale 會傳送使用資料嗎？',
          answer:
            '預設情況下，應用程式和 Server 會在連上網路時傳送使用資料。其中絕不包含對話、提示詞或檔案，你也可以在 Settings → Privacy 中關閉。',
        },
        {
          question: 'Server 可以在沒有螢幕的機器上執行嗎？',
          answer:
            '可以。在 Linux 或 Windows 上透過命令列安裝 Hearthscale Server，或使用 Docker 執行。',
        },
        {
          question: 'Enterprise 授權的費用是多少？',
          answer:
            '搶先體驗期間免費，工作上使用也一樣。Enterprise 授權將於日後推出：每位使用者每月 20 USD，或每年 200 USD。',
        },
      ],
    },
  },
};

export default messages;
