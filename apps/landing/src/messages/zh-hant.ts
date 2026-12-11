import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale｜Windows、Linux 免費本地 AI',
      description:
        '適用於 Windows 與 Linux 的免費本地 AI 軟體，為每個人打造，不只為開發者而生。文字、語音、影像、影片與音樂模型，在你的裝置上保有隱私。',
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
      title: '企業私有 AI 與地端部署｜Hearthscale',
      description:
        '為企業打造的私有 LLM 與 AI 應用，在自有硬體上地端部署。一台 Server 就能服務整個團隊，有無網路皆可。每位使用者每月 20 USD。',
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
      title: 'Windows、Linux 離線 AI 軟體｜Hearthscale',
      description:
        '不需網路也能使用 AI。Hearthscale 在你自己的裝置上執行聊天、語音、影像、影片與音樂模型。免費，支援 Windows 與 Linux。',
    },
    private: {
      title: '私有 AI 聊天，在你自己的裝置上｜Hearthscale',
      description:
        '聊天、語音、圖片與音樂都能用的私有 AI。模型在你自己的裝置上執行，對話與檔案也都留在裝置上。免費，無須帳號。',
    },
    airGapped: {
      title: '實體隔離的地端 AI 與 LLM｜Hearthscale',
      description:
        '適用於實體隔離網路與地端環境的 AI。Hearthscale 不需網路連線即可運作，一台 Server 就能為整個團隊提供模型。',
    },
    server: {
      title: '自架家用 AI 伺服器，所有裝置共用｜Hearthscale',
      description:
        '在一台裝置上執行 AI 模型，其他所有裝置都能使用。免費的自架 LLM 伺服器，端對端加密，無須開放連接埠。',
    },
    agent: {
      title: '裝置上的本地 AI Agent｜Hearthscale',
      description:
        'Ash 是免費的本地 AI 代理人與個人助理，適用於你的裝置。請 Ash 處理你的檔案、文件和程式碼，模型就在你自己的裝置上執行。',
    },
    codingTools: {
      title: 'Claude Code 搭配本地模型使用｜Hearthscale',
      description:
        '用本地模型免費執行 Claude Code 或 Codex，模型可以在這台裝置上，也可以在你的其他裝置上。Windows 與 Linux 只需一行指令，不會更動兩項工具的檔案。',
    },
    dictation: {
      title: 'Windows、Linux 離線語音轉文字｜Hearthscale',
      description:
        'Windows 與 Linux 的語音輸入：按住按鍵說話，整理好的文字就會出現在任何程式中。在你自己的裝置上語音轉文字。免費，無須帳號。',
    },
    meetingNotes: {
      title: '免費 AI 會議記錄與逐字稿，無須機器人｜Hearthscale',
      description:
        '無須機器人加入的 AI 會議記錄工具：在你自己的裝置上產生通話雙方的即時逐字稿和清楚的筆記。免費，支援 Windows 與 Linux。',
    },
    imageGenerator: {
      title: 'Windows、Linux 本地 AI 繪圖｜Hearthscale',
      description:
        '用 Image studio 搭配 FLUX、Qwen-Image、Stable Diffusion 等模型，在自己的裝置上生成和編輯圖片。免費、離線，無須帳號。',
    },
    imageEditor: {
      title: 'AI 修圖軟體，免費離線編輯圖片｜Hearthscale',
      description:
        '在自己的裝置上用 AI 修圖：移除物件、文字或背景，修改局部，延伸與放大圖片。免費、離線，無須帳號。',
    },
    musicGenerator: {
      title: 'Windows、Linux 免費 AI 作曲｜Hearthscale',
      description:
        '在 Music studio 輸入幾個字就能創作歌曲，再於音軌上混音，並將任何歌曲拆分成分軌。免費、離線，支援 Windows 與 Linux。',
    },
    files: {
      title: '離線用 AI 讀 PDF，與文件對話｜Hearthscale',
      description:
        '在你自己的裝置上，用 AI 詢問 PDF、Word、Excel 和 PowerPoint 檔案的內容。每個回答都會註明檔案和頁碼。免費，保有隱私。',
    },
    run: {
      title: '我的裝置能跑哪些本地 AI 模型？｜Hearthscale',
      description:
        '選擇顯示卡記憶體（VRAM）與系統記憶體，查看推薦給你裝置的本地 AI 模型，以及模型在實際裝置上實測的速度。',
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
      dictation: {
        app: 'Dictation',
        line: '在任何程式中按住按鍵說話，文字就會出現在你輸入的地方。語音模型由你選擇，例如 {0} 或 {1}。',
        alt: 'Dictation 運作中：說出的話先顯示在螢幕底部的小視窗，再進入你輸入的地方',
      },
      ash: {
        app: 'Ash',
        line: '用 Ash 聊天、規劃，並運用你的檔案完成工作。可搭配你選擇的任何聊天模型：在配備顯示卡的裝置上用 {0} 和 {1}，在 {3} 上則用 {2}。',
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
        question: '本地 AI 是什麼？',
        answer:
          '本地 AI 是指在你自己的裝置上執行的 AI 模型，而不是在某家公司的伺服器上執行。你的提示詞和檔案都留在你身邊，模型不連網也能運作。Hearthscale Server 會為你下載並執行本地模型，並顯示你的裝置能執行哪些模型。',
      },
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
          '一台搭載 Windows 10 或 11，或是 Linux 的 64 位元裝置。顯示卡能讓模型跑得更快，但並非必要。下載模型之前，Server 會顯示你的裝置能執行哪些模型。',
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
  landingApp: '在 Marketplace 查看 {0}',
  landingGuide: '閱讀完整指南',
  pictures: {
    modelApi:
      'Hearthscale 的 Settings → Model API：模型 API 已開啟，顯示位址和權杖、這台裝置上的兩個模型，以及都設為 Qwen 3.5 9B 的 Claude Code 與 Codex',
    imageEditor:
      '在 Image studio 中開啟的圖片：上方是標記和延伸圖片的工具，下方是說明要變更什麼的文字',
  },
  sources: '資料來源',
  footer: {
    product: '產品',
    server: 'Hearthscale Server',
    models: '模型',
    uses: '使用情境',
    dictation: '語音輸入',
    meetingNotes: 'AI 會議記錄',
    imageGenerator: 'AI 繪圖',
    imageEditor: 'AI 修圖',
    musicGenerator: 'AI 音樂生成',
    agent: '本地 AI 代理人',
    codingTools: 'Claude Code 搭配本地模型',
    files: '與檔案對話',
    offline: '離線 AI',
    private: '私有 AI',
    airGapped: '實體隔離 AI',
    compare: '比較',
    run: '我能跑哪些模型？',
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
    points: [
      {
        title: '整個團隊共用的私有 LLM。',
        body: '在效能最強的機器上執行 Hearthscale Server，每台安裝了 Hearthscale 的 Windows 或 Linux 裝置都會使用上面的模型。每個人都以本地模型搭配 Ash 和其他 App 工作；除非你自行加入雲端服務，否則任何內容都不會送往雲端服務。',
      },
      {
        title: '地端部署，有無網路皆可。',
        body: '在同一個網路中，裝置會透過區域網路探索找到 Server 並直接連線，不需要帳號，也不需要網際網路。從其他網路連線時，則使用 Server 的 endpoint ID。',
      },
      {
        title: '逐台核准，全程加密。',
        body: '連線採用 iroh 進行端對端加密，未登入你帳號的裝置需要你在 Server 上核准。已連線的裝置可以使用模型，但絕對無法存取 Server 所在機器上的檔案、處理程序或憑證。',
      },
      {
        title: '資料留在公司內部。',
        body: '使用本地模型時，提示詞、檔案與錄音都留在你自己的裝置上，我們也絕不會看到。使用資料不含任何內容，每台裝置都可以在 Settings → Privacy 中關閉。',
      },
      {
        title: '安裝方式由你決定。',
        body: '在每台桌機使用安裝程式，在沒有螢幕的伺服器上使用單行安裝指令，或搭配 NVIDIA、AMD 或 Intel 顯示卡使用 Docker 映像檔。',
      },
      {
        title: '每個 App 都在沙箱中。',
        body: '代理程式與 App 在每個人自己的裝置上、於沙箱中執行動作，只能存取該使用者授權的資料夾，並依各 App 設定的權限等級運作。在 Windows 上，沙箱需要 Windows 11 24H2，並安裝 2026 年 8 月的更新。',
      },
    ],
    faqNote: '關於企業使用 Hearthscale 的常見問題。',
    faq: [
      {
        question: '可以在沒有網際網路的環境中地端部署 Hearthscale 嗎？',
        answer:
          '可以。安裝 Hearthscale，在連網狀態下啟動一次 Hearthscale Server，讓 Server 下載執行環境，再下載你的模型。之後一切都不再需要網際網路，同一個網路中的裝置會透過區域網路探索找到 Server。',
      },
      {
        question: '可以使用哪些模型？',
        answer:
          'Hearthscale Server 的執行環境能執行的任何模型都可以，無論來自 Hugging Face 還是你自己的檔案：包括 Qwen 和 Gemma 等聊天模型，以及語音轉文字、語音、圖片和音樂模型。',
      },
      {
        question: 'Hearthscale 符合 GDPR 嗎？',
        answer:
          '是否符合規範，取決於你的組織如何使用 Hearthscale。使用本地模型時，提示詞、檔案與錄音都留在你自己的裝置上，我們絕不會收到。使用資料不含任何內容，並可在每台裝置的 Settings → Privacy 中關閉。',
      },
      {
        question: 'Hearthscale 可以在 Mac 上執行嗎？',
        answer:
          '目前還不行。Hearthscale 可在 64 位元的 Windows 10、11 與 Linux 上執行。macOS 版即將推出。',
      },
      {
        question: 'Enterprise 授權的費用是多少？',
        answer:
          '搶先體驗期間免費，工作上使用也一樣。Enterprise 授權將於日後推出：每位使用者每月 20 USD，或每年 200 USD。',
      },
    ],
  },
  run: {
    h1: '你的裝置能跑哪些 AI 模型？',
    lead: '選擇顯示卡和裝置的記憶體容量，即可查看推薦的模型，以及模型的大小和實測速度。',
    form: {
      label: '你的裝置',
      graphics: '顯示卡記憶體',
      none: '無或內建顯示卡',
      memory: '記憶體容量',
      cards: '顯示卡',
      gigabytes: '{0} GB',
      card: '{0}（{1}）',
      system: '系統記憶體',
    },
    kinds: {
      chat: '聊天模型',
      transcription: '語音轉文字模型',
      speech: '語音合成模型',
      image: '影像模型',
      music: '音樂模型',
      video: '影片模型',
    },
    fit: {
      whole: {
        label: '完全在顯示卡上',
        tip: '你的顯示卡能容納整個模型，並保留模型運作所需的空間。',
      },
      part: {
        label: '部分在顯示卡上',
        tip: '你的顯示卡能容納模型的一部分，其餘部分放在系統記憶體中，速度較慢。',
      },
      processor: {
        label: '在處理器上',
        tip: '模型放在系統記憶體中，由處理器執行運算。',
      },
    },
    speed: '每秒 {0} 個 token',
    measured: '在 {0} 台裝置上實測',
    open: '在 Hearthscale 中開啟',
    failed: '無法載入推薦的模型。請稍後再試。',
    explain: {
      title: '本地 AI 模型的硬體需求',
      body: [
        '關鍵在於記憶體。使用模型時，模型的權重，也就是你下載的檔案，會一直放在記憶體中。聊天模型還會將上下文放在記憶體中，也就是對話內容和你提供的檔案。',
        '顯示卡使用自己的記憶體（又稱 VRAM）運算時速度最快。Hearthscale Server 會保留其中 512 MB 給其他程式使用，而聊天模型的上下文會占用模型檔案大小的 15%，至少 1.5 GB。顯示卡無法容納整個模型時，其餘部分會放到系統記憶體中，速度較慢。',
        '沒有顯示卡時，由處理器執行運算，Hearthscale 只推薦一半系統記憶體放得下的模型。內建顯示卡與系統共用記憶體，因此視同沒有顯示卡。',
        '量化是以較低的精度儲存權重。位元數越低的量化，所需的記憶體和磁碟空間越少，但品質會有些損失。',
        '這裡的推薦模型，與 Hearthscale Server 的 Recommended 清單採用相同的估算方式。載入模型前，Server 會依據當下可用的記憶體規劃配置。',
      ],
      more: 'Server 如何規劃模型載入',
    },
    sections: {
      '8-gb': {
        title: '8 GB VRAM 適用的聊天模型',
        body: '以下本地 LLM 推薦用於 8 GB 記憶體的顯示卡，搭配 16 GB 系統記憶體。顯示卡能完整容納最大 6 GB 的聊天模型，並保留上下文所需的空間。',
      },
      '12-gb': {
        title: '12 GB VRAM 適用的聊天模型',
        body: '以下本地 LLM 推薦用於 12 GB 記憶體的顯示卡，搭配 32 GB 系統記憶體。顯示卡能完整容納最大 10 GB 的聊天模型，並保留上下文所需的空間。',
      },
      '16-gb': {
        title: '16 GB VRAM 適用的聊天模型',
        body: '以下本地 LLM 推薦用於 16 GB 記憶體的顯示卡，搭配 32 GB 系統記憶體。顯示卡能完整容納最大約 13 GB 的聊天模型，並保留上下文所需的空間。',
      },
      '24-gb': {
        title: '24 GB VRAM 適用的聊天模型',
        body: '以下本地 LLM 推薦用於 24 GB 記憶體的顯示卡，搭配 64 GB 系統記憶體。顯示卡能完整容納最大約 20 GB 的聊天模型，並保留上下文所需的空間。',
      },
      'no-graphics-card': {
        title: '沒有顯示卡時適用的聊天模型',
        body: '以下本地 LLM 推薦用於沒有顯示卡或只有內建顯示卡、配備 16 GB 系統記憶體的裝置。一半的系統記憶體，也就是 8 GB，用來存放模型，並由處理器執行運算。',
      },
    },
    speeds: {
      title: '速度的測量方式',
      body: [
        'Hearthscale Server 會測量每個聊天模型的生成速度，並在 Share usage data 開啟時，於每日效能報告中傳送當天的中位數。',
        '如果過去 30 天內，至少有五台裝置回報了某個模型，而且這些裝置都沒有顯示卡、顯示卡記憶體都在同一區間（不超過 8、12、16 或 24 GB，或更大），或顯示卡都相同，就會顯示該模型的速度，也就是這些裝置速度的中位數。報告不會指明是哪台裝置，因此處理器、系統記憶體或最大的 GPU 不同的兩台裝置，會視為不同的裝置。回報某個模型的裝置不足這個數量時，暫不顯示該模型的速度。',
      ],
      more: '每日報告包含哪些內容',
    },
    faqNote: '關於在裝置上執行 AI 的常見問題。',
    faq: [
      {
        question: '沒有顯示卡可以跑 AI 嗎？',
        answer:
          '可以。沒有顯示卡時，由處理器在系統記憶體中執行運算，速度較慢。在本頁的表單中選擇「無或內建顯示卡」，即可查看推薦給你記憶體容量的模型。',
      },
      {
        question: '本地 LLM 需要多少 VRAM？',
        answer:
          '你的顯示卡必須容納模型的檔案和上下文，上下文會占用檔案大小的 15%，至少 1.5 GB。Hearthscale Server 也會保留顯示卡的 512 MB 給其他程式使用。因此，8 GB 的顯示卡能完整容納最大 6 GB 的聊天模型，24 GB 的顯示卡則能容納約 20 GB 的模型。顯示卡容納不下的部分會放到系統記憶體中，速度較慢。',
      },
      {
        question: '可以用 AMD 顯示卡跑 AI 嗎？',
        answer:
          '可以。在 Windows 和 Linux 上，Hearthscale Server 會使用各執行環境的 Vulkan 建置版本（若有提供），在 AMD 和 Intel 顯示卡上執行模型。在 Linux 上，Server 也能為 AMD 顯示卡安裝 llama.cpp 的 ROCm 建置版本。',
      },
      {
        question: '筆電可以跑 AI 嗎？',
        answer:
          '可以。內建顯示卡與系統共用記憶體，因此配備內建顯示卡的筆電，取得的推薦與沒有顯示卡時相同。配備獨立顯示卡的筆電，則會依該顯示卡的記憶體取得推薦。',
      },
      {
        question: '「每秒 token 數」是什麼意思？',
        answer:
          'Token 是一小段文字，通常是詞的一部分。回答是一次一個 token 逐步寫出的，因此每秒 token 數代表回答出現的速度。',
      },
      {
        question: '可以執行這個頁面上沒有的模型嗎？',
        answer:
          '可以。Hearthscale Server 的 Explore 可以搜尋整個 Hugging Face，每個檔案下方的標記會顯示你的顯示卡能否容納該檔案。Hearthscale Server 的執行環境能執行的任何模型都受支援。',
      },
      {
        question: 'Hearthscale 可以在哪些系統上執行？',
        answer: '一台搭載 Windows 10 或 11，或是 Linux 的 64 位元裝置。macOS 版即將推出。',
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
      h1: '裝置上的離線 AI。',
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
          title: '查看你的裝置能執行哪些模型。',
          body: '下載模型之前，Hearthscale Server 會顯示模型需要多少記憶體，以及你的顯示卡能否完整容納。NVIDIA、AMD 和 Intel 顯示卡都能使用；沒有顯示卡時，由處理器執行運算。',
        },
        {
          title: '在區域網路中共用模型。',
          body: '在你效能最強的裝置上執行 Hearthscale Server，其他裝置就能使用上面的模型。在同一個網路中，不需要帳號，也不需要網際網路。',
        },
      ],
      steps: {
        title: '從下載到離線使用。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載 Hearthscale，並安裝在你的 Windows 或 Linux 裝置上。執行模型的 Hearthscale Server 會隨附安裝。',
          },
          {
            title: '下載模型。',
            body: '從 Marketplace 安裝用來聊天的 Ash，以及你想要的其他 App，例如 Dictation 或 Image studio。選擇推薦給你裝置的模型，趁著仍有網路連線時下載。',
          },
          {
            title: '中斷網路連線。',
            body: '關閉 Wi-Fi 或拔除網路線，然後向 Ash 提問。回答來自你裝置上的模型。',
          },
        ],
      },
      faqNote: '關於離線 AI 的常見問題。',
      faq: [
        {
          question: 'Hearthscale 不連網也能使用嗎？',
          answer:
            '可以。安裝好 Hearthscale 和模型後，就能中斷網路連線，聊天、App 與模型都會照常運作。',
        },
        {
          question: '有適用於 Windows 的離線 AI 軟體嗎？',
          answer:
            '有。Hearthscale 可在 Windows 10、11 與 64 位元 Linux 上執行。下載好模型後，不需網路連線也能聊天、語音輸入、把錄音轉成逐字稿，以及製作圖片和音樂。',
        },
        {
          question: 'ChatGPT 可以離線使用嗎？',
          answer:
            '不行。ChatGPT 在 OpenAI 的伺服器上執行，需要網路連線。使用 Hearthscale，你可以和自己裝置上的 Qwen 或 Gemma 等模型聊天，完全不需要網路連線。',
        },
        {
          question: '哪些功能需要網路連線？',
          answer:
            '安裝並首次啟動 Hearthscale，以及下載模型、App 和更新。瀏覽網頁、連接器與雲端服務也需要網路連線。',
        },
        {
          question: '哪些模型可以離線使用？',
          answer:
            'Hearthscale Server 的執行環境能執行的任何模型都可以：包括 Qwen 和 Gemma 等聊天模型，以及語音、圖片、音樂和影片模型。下載模型之前，Server 會顯示你的裝置能執行哪些模型。',
        },
        {
          question: '離線 AI 模型需要多少記憶體？',
          answer:
            '聊天模型的檔案和對話都需要占用記憶體。以 4 位元量化計算，每 10 億個參數的檔案約占 0.6 GB，因此 8 GB 的顯示卡能完整容納約 90 億個參數的聊天模型。如果沒有顯示卡，系統記憶體為 16 GB，則由處理器執行最大 8 GB 的模型。',
        },
        {
          question: '需要高效能的裝置嗎？',
          answer: '不需要。顯示卡能讓模型跑得更快，但並非必要。較小的模型在一般筆電上就能運作。',
        },
        {
          question: '可以離線製作圖片和音樂嗎？',
          answer:
            '可以。從 Marketplace 安裝 Image studio 或 Music studio，並在連網時為每個 App 下載一個模型。之後，不需網路連線，也能在你的裝置上製作和編輯圖片與歌曲。',
        },
        {
          question: 'Hearthscale 是免費的嗎？',
          answer: '是的。Hearthscale 與官方 App 都免費，而且無須帳號。',
        },
      ],
    },
    private: {
      h1: '私有 AI 聊天，就在你自己的裝置上。',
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
          question: '本地 AI 安全嗎？',
          answer:
            '你的資料留在你的裝置上，而 Hearthscale 會限制 App 能做的事。每個 App 都在沙箱中執行，只能存取你授權的檔案和資料夾，你也可以為每個 App 設定權限等級。在 Windows 上，沙箱需要 Windows 11 24H2，並安裝 2026 年 8 月的更新。使用你 Server 上模型的裝置，絕對無法存取那台機器上的檔案。',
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
          answer:
            '安裝 Hearthscale、首次啟動 Hearthscale Server（此時會下載適合你硬體的執行環境），以及下載模型、App 和更新。之後不連網也能使用 Hearthscale。',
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
    server: {
      h1: '家用 AI 伺服器，所有裝置共用。',
      lead: [
        '在效能最強的裝置上執行 AI 模型，其他每台裝置都能使用。',
        '免費、端對端加密，無須開放連接埠。',
      ],
      points: [
        {
          title: '無須開放連接埠。',
          body: '你的裝置以端對端加密連線到 Server，所以只有這兩台裝置能讀取傳送的內容。你不必在路由器上開放任何連接埠。在家中，裝置會在區域網路中找到 Server，不需要帳號，也不需要網路連線。在其他任何地方，裝置則透過公共中繼伺服器連線，而中繼伺服器無法讀取經過的內容。',
        },
        {
          title: '每台新裝置都由你核准。',
          body: '每台登入你 Hearthscale 帳號的裝置，只需在瀏覽器中核准一次，之後無須其他設定就能使用 Server。其他裝置則必須先提出請求：Server 視窗會顯示該裝置的名稱，以及裝置 ID 的開頭與結尾，由你選擇 Allow 或 Deny。Revoke 會立即終止裝置的存取權。',
        },
        {
          title: '只分享模型，絕不分享檔案。',
          body: '已連線的裝置可以列出 Server 的模型並傳送提示詞給這些模型，但無法觸及 Server 所在裝置上的檔案、指令、密碼或其他憑證。App 及其代理程式的工具，一律在你正在使用的裝置上執行。',
        },
        {
          title: '各類模型集中一處。',
          body: 'Hearthscale Server 會為你所有的 App 下載、載入並執行模型：聊天、視覺、語音轉文字、語音、圖片、音樂和影片。Explore 會搜尋 Hugging Face，並標示你的顯示卡能否容納每個檔案。執行環境是執行模型的程式，Server 會為每種執行環境安裝適合你硬體的建置版本。',
        },
        {
          title: '沒有螢幕的家用伺服器。',
          body: '在 Linux 或 Windows 上，一行指令就能安裝 Server 和終端機指令 hearthd，hearthd 也能在你每次登入時啟動 Server。在家用伺服器或 NAS 上，可用 Docker 執行 Server，搭配 NVIDIA、AMD 或 Intel 顯示卡，或只用處理器。只需在瀏覽器中設定一次。',
        },
        {
          title: '從任何裝置管理。',
          body: '在筆電上的 Hearthscale 中開啟家用伺服器的 Server 視窗，操作方式和 Server 所在裝置上的視窗完全相同：下載、載入和刪除模型，以及變更執行環境的建置版本。其他裝置上的 App 需要模型時，必須等你在 Server 視窗中核准請求，才會開始下載。',
        },
      ],
      steps: {
        title: '設定你的家用 AI 伺服器。',
        items: [
          {
            title: '安裝 Server。',
            body: '在顯示卡最強、記憶體最多的裝置上，安裝 Hearthscale，或只安裝 Hearthscale Server。沒有螢幕的裝置，請使用單行安裝指令或 Docker。首次啟動時會下載這台裝置適用的執行環境，因此需要連網一次。',
          },
          {
            title: '下載模型。',
            body: '在 Server 視窗中開啟 Explore。Recommended 會優先列出適合這台裝置的模型。選擇模型和檔案，然後選擇 Download。',
          },
          {
            title: '連接你的其他裝置。',
            body: '在每台裝置上登入同一個 Hearthscale 帳號，或在 Settings → Providers → Add a device 中加入 Server，再於 Server 上選擇 Allow。在模型選擇器中，Server 的模型會顯示 On 加上裝置名稱，例如 On homelab。',
          },
        ],
      },
      faqNote: '關於 Hearthscale Server 的常見問題。',
      faq: [
        {
          question: '什麼是家用 AI 伺服器？',
          answer:
            '家用 AI 伺服器是放在家中、為你其他裝置執行 AI 模型的裝置，讓筆電也能使用它本身跑不動的大型模型。它也稱為自架 LLM 伺服器：LLM（大型語言模型）是聊天背後的那類模型。使用 Hearthscale，任何安裝了 Hearthscale Server 的 64 位元 Windows 或 Linux 裝置都能擔任，例如配備強大顯示卡的桌機、迷你電腦或 NAS。',
        },
        {
          question: '如何從另一台裝置使用本地 LLM？',
          answer:
            '在另一台裝置上安裝 Hearthscale。在兩台裝置上登入同一個 Hearthscale 帳號，或使用 Server 視窗中的 endpoint ID 加入 Server，並在 Server 視窗中允許新裝置。接著在對話中選擇 Server 的模型，回覆就會來自 Server。',
        },
        {
          question: '出門在外也能使用家用 AI 伺服器嗎？',
          answer:
            '可以。登入你帳號的裝置可從任何網路連上 Server，無須開放連接埠，也不必設定 VPN。未登入你帳號的裝置則需要 Server 的 endpoint ID，它同時包含位址與金鑰，可在 Server 視窗的 API & access 中取得。Server 所在的裝置必須保持開機、不進入睡眠，並維持連線。',
        },
        {
          question: 'Server 有本地 LLM API 嗎？',
          answer:
            '有。Server 所在裝置上的其他程式，可以透過相容 OpenAI 的 API（http://127.0.0.1:7283/v1），搭配 API & access 中的權杖使用模型。這個位址只在該裝置上有效，因此其他裝置要透過 Hearthscale 使用 Server。此 API 回應 OpenAI 的 Chat Completions 和 Responses API，以及 Anthropic 的 Messages API。',
        },
        {
          question: '可以用 Docker 執行 Server 嗎？',
          answer:
            '可以。hearthscale/server 映像檔可在 64 位元 x86（x64）裝置上執行，並將模型與設定保存在同一個磁碟區（volume）中。使用 NVIDIA 顯示卡時，請在主機上安裝 NVIDIA Container Toolkit；使用 AMD 或 Intel 顯示卡時，請將 /dev/dri 提供給容器。沒有顯示卡時，模型會在處理器上執行。',
        },
        {
          question: '家用 AI 伺服器需要什麼硬體？',
          answer:
            '一台搭載 Windows 10 或 11，或是 Linux，並保持開機的 64 位元裝置：進入睡眠的裝置無法回應。顯示卡的記憶體越大，能放進的模型就越大；下載前，Explore 會標示顯示卡能否容納每個檔案。沒有顯示卡時，模型會在處理器上執行。',
        },
        {
          question: 'Hearthscale Server 可以在 Mac 上執行嗎？',
          answer: '目前還不行。Hearthscale Server 可在 64 位元的 Windows 10、11 與 Linux 上執行。',
        },
        {
          question: 'Hearthscale Server 是免費的嗎？',
          answer:
            '是的，和 Hearthscale 一樣免費，而且無須帳號。搶先體驗期間，在工作上使用 Server 也免費。',
        },
      ],
    },
    agent: {
      h1: '裝置上的本地 AI 代理人。',
      lead: [
        '請免費的 AI 代理人 Ash 處理你的檔案、文件和程式碼。',
        '模型就在你自己的裝置上，保有隱私。',
      ],
      points: [
        {
          title: '在本地執行的 AI 代理人。',
          body: 'Ash 使用能運用工具（例如讀取檔案或執行指令）的聊天模型，模型可以在這台裝置上，也可以在另一台裝有 Hearthscale Server 的裝置上。使用本地模型時，你的提示詞和檔案都留在你的裝置上，不連網也能工作。只有網路研究和連接線上服務的連接器需要網路連線。',
        },
        {
          title: '詢問你的檔案與數據。',
          body: 'Ash 會讀取你個人資料夾中的檔案，以及你附加到對話的資料夾中的檔案。需要總計、平均或圖表時，Ash 會寫一段簡短的 Python 程式來讀取 CSV 檔或試算表，再提供數字，並註明期間和計算所依據的資料列數。試試「我上個月買菜花了多少錢？匯出檔在下載資料夾裡。」',
        },
        {
          title: '製作文件、整理資料夾。',
          body: '要求一份 Word、Excel 或 PowerPoint 檔案，Ash 就會製作，然後重新讀取儲存的檔案，對照你的要求進行檢查。整理資料夾時，Ash 會依類型分類檔案、依內容找出重複的檔案，並在最後清點檔案數量，確保沒有遺漏。只有在你要求時，Ash 才會刪除重複的檔案。試試「把下載資料夾裡的發票整理到名為『發票』的資料夾。」',
        },
        {
          title: '研究網路資訊，附上來源。',
          body: '透過隨 Ash 一起安裝的 Browser App，一個問題會拆成兩到五個較小的問題，Ash 會為每個問題閱讀網頁。只有當佐證的引文確實出自 Ash 讀過的網頁，該項發現才會保留在報告中，而且每項發現都會連結到該網頁。試試「研究熱泵在使用暖氣片的老房子裡效果如何。」',
        },
        {
          title: '本地程式開發代理人。',
          body: '給 Ash 一個具讀寫權限的儲存庫資料夾，再描述要做的變更以及檢查方式。在 Diff 中檢視變更，在程式碼行上留下註解，讓註解隨下一則訊息送出，並在對話旁的 Terminal 中執行你自己的指令。試試「找出設定請求逾時的位置，改善錯誤訊息，並列出變更的檔案。」',
        },
        {
          title: '沙箱，以及由你選擇的權限等級。',
          body: '指令在沙箱中執行，只能作用於 Ash 工作的資料夾。新安裝時預設為 Supervised，在此等級下，凡是超出你所授權限的步驟，Ash 都會先詢問。在 Auto 等級下，審查會檢查該步驟，並拒絕未通過的步驟；在 Full access 等級下，該步驟會直接執行。',
        },
      ],
      steps: {
        title: '從安裝到第一個任務。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載 Windows 或 Linux 版 Hearthscale，並依照初始步驟操作。設定過程中提供推薦模型時即可下載，也可以之後再從模型選擇器下載。',
          },
          {
            title: '安裝 Ash。',
            body: '在左側欄選擇 Marketplace，開啟 Ash 並選擇 Install。Browser 會隨 Ash 一起安裝，用於網路研究；如果不需要，可在安裝卡片上關閉。',
          },
          {
            title: '交給 Ash 一項任務。',
            body: '在輸入框右下角選擇模型，輸入要求後按下 Enter。先從結果容易確認的任務開始，例如「用米、菠菜、檸檬和鷹嘴豆幫我規劃三頓晚餐。」',
          },
        ],
      },
      faqNote: '關於 Ash 與本地 AI 代理人的常見問題。',
      faq: [
        {
          question: '有免費的 Windows AI 代理人嗎？',
          answer:
            '有。Ash 和 Hearthscale 及其他官方 App 一樣免費，可在 Windows 10、11 與 Linux 上執行。不需要帳號，搶先體驗期間所有人皆可免費使用，工作上使用也一樣。',
        },
        {
          question: 'Ash 可以使用哪些模型？',
          answer:
            '任何能運用工具的聊天模型都可以：無論在這台裝置上、在另一台裝有 Hearthscale Server 的裝置上、在 Ollama 或 LM Studio 中，還是在你加入的雲端服務上。在 Server 視窗的 Explore 中，每個模型上的圖示會顯示該模型能否運用工具。使用雲端服務時，你傳送的內容會送到該服務。',
        },
        {
          question: '執行本地 AI 代理人需要什麼？',
          answer:
            '一台搭載 Windows 10 或 11，或是 Linux 的 64 位元裝置。顯示卡為選配；有顯示卡時，回覆速度更快。在 Windows 上，指令沙箱需要 Windows 11 24H2，並安裝 2026 年 8 月或之後的更新。在較舊的版本上，Settings → Permissions 會顯示 Not enforced，指令會以你自己的權限執行。',
        },
        {
          question: 'Ash 可以離線使用嗎？',
          answer:
            '可以，只要使用本地模型。關於你的檔案、數據、文件和程式碼的問題，不連網也能處理。網路研究需要網路連線，連接線上服務的連接器和雲端模型也一樣。',
        },
        {
          question: 'Ash 能控制我的滑鼠或其他程式嗎？',
          answer:
            '不能。Ash 不會移動滑鼠，也不會操作其他程式的視窗。Ash 透過檔案、沙箱中的指令和 Browser App 工作；在 Browser App 中，Ash 可以在網頁上點按和輸入，而這個分頁可以開在對話旁邊。',
        },
        {
          question: 'Ash 可以在 Mac 上執行嗎？',
          answer: '目前還不行。Hearthscale 與 Ash 可在 64 位元的 Windows 10、11 與 Linux 上執行。',
        },
        {
          question: 'Ash 可以排程執行任務嗎？',
          answer:
            '可以，透過免費的 Schedules App。你可以在對話中提出要求，例如「每週五 17:00，從我文件資料夾的筆記中列出未完成的工作」，或在 Schedules 中建立任務。只要 Hearthscale 在執行中，即使關閉視窗，任務也會執行。',
        },
        {
          question: 'Ash 能記住不同對話之間的內容嗎？',
          answer:
            '可以，在專案中。Ash 會在專案中記下關於你工作的筆記，並在該專案每次對話開始時讀取。你可以在 Settings → Memory 中查看、編輯或關閉這些筆記。',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code 與 Codex，搭配本地模型。',
      lead: [
        '讓程式開發代理人使用這台裝置上的模型，或你其他裝置上的模型。',
        '免費，只需一行指令，你自己的設定維持不變。',
      ],
      points: [
        {
          title: '以本地模型取代雲端模型。',
          body: 'Claude Code 與 Codex 會把請求傳送到你的 Hearthscale Server 上的模型，而不是傳給 Anthropic 或 OpenAI。你的提示詞、檔案和模型的回答都留在你的裝置上。工具傳送的是模型 API 的權杖，而非你的 Claude 或 ChatGPT 登入資訊，因此不受你方案的用量限制。',
        },
        {
          title: '模型在一台裝置上，工具在另一台。',
          body: '把模型放在配備強大顯示卡的桌機上，在筆電上工作。工具會在你工作的裝置上讀取和變更檔案，並執行指令。只有傳給模型的請求會送到另一台裝置，經由 Hearthscale 原本就在你的裝置之間使用的加密連線，無須開放連接埠。那台裝置無法存取你的檔案、指令或憑證。',
        },
        {
          title: '從設定開啟，或只用一行指令。',
          body: '在 Settings → Model API 中，於 Claude Code 或 Codex 的卡片上選擇模型，再選擇 Open in a folder…，並選取你的專案資料夾。你預設的終端機應用程式會在該資料夾開啟，工具使用的就是這個模型。在終端機中，hearthscale launch claude 與 hearthscale launch codex 也能做到同樣的事。',
        },
        {
          title: '你自己的設定維持不變。',
          body: 'Hearthscale 不會更動這兩項工具的任何檔案，只會設定由 Hearthscale 啟動的工具。單獨啟動 claude 或 codex 時，它們會沿用你平常的設定和帳號。',
        },
        {
          title: '每次啟動，都提供模型的上下文長度。',
          body: '工具啟動時，Hearthscale 會把模型的上下文長度告訴工具：也就是模型載入時的上下文長度，或 Server 依可用記憶體規劃的上下文長度。這樣一來，工具就會在 Server 拒絕之前，先壓縮過長的對話。',
        },
        {
          title: '適用於任何可設定 base URL 的程式。',
          body: '模型 API 在 http://127.0.0.1:7286 上回應 OpenAI 的 Chat Completions 和 Responses API，以及 Anthropic 的 Messages API，並需使用權杖。任何能為其中一種 API 設定 base URL 的程式，都能在 Hearthscale 執行期間，透過模型 API 使用你的模型。',
        },
      ],
      steps: {
        title: '從安裝到第一個任務。',
        items: [
          {
            title: '安裝 Hearthscale 和模型。',
            body: '下載 Windows 或 Linux 版 Hearthscale，並依照初始步驟操作。接著下載能運用工具的聊天模型：在 Server 視窗的 Explore 中，搜尋結果上的圖示表示該模型能運用工具。',
          },
          {
            title: '安裝 Claude Code 或 Codex。',
            body: '請依照各工具開發商的說明安裝。Hearthscale 會依指令名稱 claude 或 codex 找到各工具。安裝之後，請開啟新的終端機。',
          },
          {
            title: '在你的專案中啟動工具。',
            body: '開啟 Settings → Model API，並開啟 Let programs on this device use your models。在工具的卡片上選擇模型，再選擇 Open in a folder…，並選取你的專案資料夾。或者，在該資料夾中執行 hearthscale launch claude。',
          },
        ],
      },
      faqNote: '關於 Claude Code、Codex 與本地模型的常見問題。',
      faq: [
        {
          question: 'Claude Code 可以使用本地模型嗎？',
          answer:
            '可以。Hearthscale Server 會回應 Claude Code 所使用的 Anthropic Messages API。在 Settings → Model API 中開啟模型 API，再從該頁面或用 hearthscale launch claude 啟動 Claude Code，它的請求就會送到你選擇的模型。',
        },
        {
          question: 'Claude Code 搭配本地模型是免費的嗎？',
          answer:
            'Hearthscale、Hearthscale Server 和模型 API 都是免費的，本地模型的每個請求也不需任何費用。Claude Code 傳送的是模型 API 的權杖，而非你的 Claude 登入資訊，因此不受你方案的用量限制。',
        },
        {
          question: 'Claude Code 該搭配哪個本地模型？',
          answer:
            '請選擇能運用工具、上下文長度約 64,000 個 token 以上的聊天模型。Claude Code 與 Codex 透過工具呼叫來工作，每個請求都會送出很長的指示。較小的模型，或同一模型較小的量化版本，能在同一張顯示卡上留出更長上下文的空間。',
        },
        {
          question: '可以使用另一台裝置上的模型嗎？',
          answer:
            '可以。模型 API 會提供這台裝置所使用的每個 Hearthscale Server 上的聊天模型：包括你帳號中的 Server，以及你加入且已允許這台裝置的 Server。另一台裝置上的模型，其 ID 會帶有該裝置的名稱，例如 qwen3.6-35b-a3b@desk。那台裝置必須開機，且 Server 正在執行。',
        },
        {
          question: 'Codex 也能搭配本地模型嗎？',
          answer:
            '可以。Codex 會使用模型 API 的 Responses API，透過名為 hearthscale 的供應商連線，這個供應商由 hearthscale launch codex 以 --config 選項傳入。這些選項只套用於該次執行，單獨啟動的 codex 會維持你平常的設定。',
        },
        {
          question: 'Claude Code 還會傳送任何資料給 Anthropic 嗎？',
          answer:
            '你的提示詞、檔案和模型的回答只會送到你的 Server。Claude Code 仍會發出一些自己的請求，例如使用量指標和更新檢查。完整指南說明了關閉這些請求的兩項設定。',
        },
        {
          question: 'Claude Code 的權限確認提示仍然適用嗎？',
          answer:
            '是的。Claude Code 與 Codex 以你自己的程式身分執行，不受 Hearthscale 的沙箱與權限等級約束，並適用它們自己的權限確認提示。',
        },
        {
          question: '可以在 Mac 上使用嗎？',
          answer: '目前還不行。Hearthscale 可在 64 位元的 Windows 10、11 與 Linux 上執行。',
        },
      ],
    },
    dictation: {
      h1: '離線也能用的語音輸入。',
      lead: [
        '按住按鍵說話，文字就會出現在你輸入的地方。',
        '適用於 Windows 與 Linux 的免費語音轉文字，就在你自己的裝置上。',
      ],
      points: [
        {
          title: '在任何程式中，用說的代替打字。',
          body: '在文件、電子郵件、聊天或終端機中按住 Ctrl+Shift+Space 並說話。放開按鍵，文字就會出現在你原本輸入的位置。使用串流語音模型時，文字會在你說話的同時出現。你可以在 Settings 中選擇其他按鍵，或只用單一按鍵，例如 Right Ctrl。',
        },
        {
          title: '離線語音轉文字。',
          body: 'Hearthscale Server 在你自己的裝置上執行語音模型，所以不連網也能語音輸入。聲音只會暫存在記憶體中，直到下一段文字出現為止。只有在你為 Dictation 選擇雲端模型時，才會使用雲端模型。',
        },
        {
          title: '整理好的文字，而不是原始逐字稿。',
          body: 'Clean up 會使用你裝置上的聊天模型，刪除贅字和說錯重來的部分，保留你最後的更正，並修正標點符號。文字風格會配合你正在書寫的程式：聊天、電子郵件或程式開發工具。沒有聊天模型時，「um」、「uh」等聲音仍會被移除。',
        },
        {
          title: '人名與術語，都能正確寫出。',
          body: '將你常說的人名和術語加入字典。對於一再辨識錯誤的字詞，可以寫一行像「Parakeet = para keet」這樣的規則。使用具備翻譯功能的語音模型時，Translate to English 可將任何語言轉成英文文字。',
        },
        {
          title: '選擇你的語音模型。',
          body: '選擇你的語言，清單就會列出支援這些語言的語音模型，例如 Whisper 和 Parakeet。每一列都會顯示從 A 到 F 的錯誤率等級，以及在參考硬體上處理 30 秒語音所花的時間。Get more models 會開啟 Hearthscale Server，並顯示適用於你語言的語音模型。',
        },
        {
          title: '在 Linux 上語音輸入。',
          body: 'Dictation 可在 X11 和 Wayland 上運作。第一次使用時，請輸入密碼，讓 Hearthscale 取得鍵盤存取權。文字會透過剪貼簿輸入，剪貼簿隨後很快就會還原。在終端機中，建議以 Right Ctrl 或滑鼠按鍵作為觸發鍵，因為它們在終端機中不會輸入任何字元。',
        },
      ],
      steps: {
        title: '三個步驟，開始語音輸入。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載適用於 Windows 10、11 或 Linux 的 Hearthscale。Hearthscale 免費、無須帳號，並隨附執行語音模型的 Hearthscale Server。',
          },
          {
            title: '安裝 Dictation。',
            body: '在 Hearthscale 中開啟 Marketplace，選擇 Dictation，然後選擇 Install。Dictation 免費，而且不需要開啟任何視窗：按鍵在每個程式中都能使用。',
          },
          {
            title: '下載模型，開始說話。',
            body: '下載介紹畫面為你的語言提供的語音模型；如有需要，也可以下載用於 Clean up 的聊天模型。然後按住 Ctrl+Shift+Space，說話，再放開。',
          },
        ],
      },
      compare: {
        title: 'Dictation 與其他工具的比較。',
        note: '資料取自各開發商的官方網頁，查核日期為 2026 年 11 月 16 日。語音輸入是 Windows 內建功能，Wispr Flow 也能在 Mac 和手機上執行，而 Dragon 還能讓你用語音控制裝置。',
        columns: ['Dictation', 'Windows 語音輸入', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: '語音轉成文字的地方',
            cells: ['在你的裝置上', '在 Microsoft 的線上服務', '在 Wispr 的雲端', '在裝置上'],
          },
          {
            label: '沒有網路連線時',
            cells: ['可以使用', '無法使用', '無法使用', '啟用後即可使用'],
          },
          {
            label: '系統',
            cells: ['Windows 與 Linux', 'Windows', 'Mac、Windows、iPhone 與 Android', 'Windows'],
          },
          {
            label: '價格',
            cells: ['免費', 'Windows 內建', '免費版每週有字數限制，或每月 15 USD', '付費授權'],
          },
          {
            label: '語音指令',
            cells: [
              '無',
              '編輯指令，例如「delete that」',
              'Pro 方案可改寫選取的文字',
              '適用於任何程式的指令與巨集',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft：在電腦上使用語音輸入',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow：價格', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow：資料控管', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow：如何使用 Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance：Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance：Dragon Professional v16 產品規格表',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: '關於語音輸入的常見問題。',
      faq: [
        {
          question: '有免費的 Windows 語音輸入軟體嗎？',
          answer:
            '有。Dictation 免費，Hearthscale 也一樣，而且無須帳號。兩者都可在 64 位元的 Windows 10、11 與 Linux 上使用。',
        },
        {
          question: 'Windows 11 的語音轉文字可以離線使用嗎？',
          answer:
            '使用 Dictation 就可以：語音模型下載完成後，即可中斷網路連線。以 Windows 標誌鍵+H 啟動的 Windows 語音輸入則需要網路連線，因為它使用 Microsoft 的線上語音辨識。',
        },
        {
          question: '如何在裝置上用說的打字？',
          answer:
            '在任何可以輸入文字的地方，從文書處理軟體到瀏覽器或終端機，按住 Ctrl+Shift+Space，說話後放開即可。密碼欄位的內容絕不會被讀取，你在密碼欄位中說出的字詞也不會記錄到 History。',
        },
        {
          question: '可以用哪些語言語音輸入？',
          answer:
            '取決於你選擇的語音模型支援的語言。在 Settings → Apps → Dictation 的 Models 下選擇你的語言，清單就會列出支援這些語言的模型。Hearthscale 應用程式本身的介面為英文。',
        },
        {
          question: '語音轉文字需要顯示卡嗎？',
          answer:
            '不需要。Hearthscale Server 可在處理器上執行 Whisper 模型。顯示卡能讓使用聊天模型的 Clean up 更快。',
        },
        {
          question: '語音輸入可以在 Wayland 上使用嗎？',
          answer:
            '可以。按鍵在 X11 和 Wayland 上的運作方式相同。在 Wayland 上，無法得知目前在前景的程式，因此文字不會依該程式調整風格。',
        },
        {
          question: '語音輸入的紀錄存放在哪裡？',
          answer:
            '存放在你的裝置上。History 會保留每次語音輸入的內容，方便你再次複製，可從 Settings 或系統匣圖示開啟。關閉 Keep history，紀錄就會刪除。',
        },
        {
          question: '有 Mac 版嗎？',
          answer: '目前還沒有。Hearthscale 提供 64 位元的 Windows 10、11 與 Linux 版本。',
        },
      ],
    },
    meetingNotes: {
      h1: 'AI 會議記錄，通話中沒有機器人。',
      lead: [
        '即時記下與會者說的每一句話，會議結束時產出條理清楚的筆記。',
        '在你自己的裝置上執行，支援 Windows 與 Linux。免費，無須帳號。',
      ],
      points: [
        {
          title: '不需機器人的 AI 會議記錄工具。',
          body: '通話雙方的聲音，透過你的麥克風和裝置播放的音訊收錄。沒有任何東西加入會議，因此任何通話程式都適用，實體會議室裡的會議也一樣。當通話程式開始使用你的麥克風時，你會收到詢問，決定是否要做會議記錄。',
        },
        {
          title: '依會議類型整理的筆記。',
          body: '在大家發言時，於 My notes 下寫下簡短重點，然後選擇 Stop。你的重點和逐字稿會依會議類型（例如一對一會談或業務電話）的段落整理成筆記。你自己寫的文字會原樣保留，每一行補充內容後面的時間，可開啟逐字稿中的對應時刻。',
        },
        {
          title: '標示姓名的即時逐字稿。',
          body: '每一句話都會在說出時即時顯示，並標示是誰在什麼時候說的。只要為說話者命名一次，他說的每一句話都會套用這個名字。區分不同說話者的聲音需要說話者模型，也就是語者分離（diarization）模型，此模型為選用。',
        },
        {
          title: '詢問單場會議，或所有會議。',
          body: 'Ask 可回答關於單場會議的問題，也可以從起始頁回答關於所有會議的問題。將常用的要求（例如後續追蹤郵件或下一步行動）儲存起來，輸入 / 即可使用。Search 會依標題、筆記或逐字稿尋找會議。',
        },
        {
          title: '將會議錄音轉成逐字稿。',
          body: '已經有錄音了嗎？選擇 Transcribe a recording，再挑選音訊檔。它會和其他會議一樣，產生逐字稿和筆記。',
        },
        {
          title: '本地離線的會議逐字稿。',
          body: '轉錄模型和聊天模型都在你的裝置上時，逐字稿和筆記都不需要網路連線。聲音不會保留：每場會議都是你裝置上一個存放文字檔（Markdown）的資料夾。除非你選擇雲端模型，否則任何內容都不會離開你的裝置。',
        },
      ],
      steps: {
        title: '三個步驟，完成第一份會議記錄。',
        items: [
          {
            title: '取得 Hearthscale。',
            body: 'Hearthscale 免費提供 Windows 10、11 與 Linux 版本，無須帳號。隨 Hearthscale 一起安裝的 Hearthscale Server 負責執行模型。',
          },
          {
            title: '加入 Meeting notes。',
            body: '從 Marketplace 安裝 Meeting notes。介紹畫面會提供推薦給你裝置的轉錄模型和聊天模型：兩個都要下載。',
          },
          {
            title: '錄製會議。',
            body: '從左側欄開啟 Meeting notes，然後選擇 Record。會議結束時選擇 Stop，筆記就會出現。',
          },
        ],
      },
      compare: {
        title: 'Meeting notes 與其他工具的比較。',
        note: '資料取自各開發商的官方網頁，查核日期為 2026 年 11 月 16 日。Otter、Granola 和 Fireflies 也能在 Mac 和手機上執行，並可讓團隊共用筆記。',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: '不需機器人加入通話即可錄音',
            cells: ['是', '是，限桌面版 App', '是', '是，限桌面版 App'],
          },
          {
            label: '語音轉成文字的地方',
            cells: ['在你的裝置上', '在雲端', '在雲端', '在雲端'],
          },
          {
            label: '沒有網路連線時',
            cells: ['可以使用', '可錄音，連線後再轉錄', '轉錄需要網路連線', '轉錄需要網路連線'],
          },
          {
            label: '系統',
            cells: [
              'Windows 與 Linux',
              'Mac、Windows、iPhone、Android 與 Chrome',
              'Mac、Windows、iPhone 與 Android',
              'Mac、Windows、iPhone、Android 與 Chrome',
            ],
          },
          {
            label: '免費方案',
            cells: [
              '免費，不限分鐘數',
              '每月 300 分鐘，每場會議 30 分鐘',
              '超過 30 天的筆記需付費方案',
              'AI 摘要次數有限，可儲存 400 分鐘',
            ],
          },
          { label: '帳號', cells: ['不需要', '需要', '需要', '需要'] },
        ],
        sources: [
          { label: 'Otter：價格', url: 'https://otter.ai/pricing' },
          { label: 'Otter：首頁', url: 'https://otter.ai/' },
          { label: 'Otter：桌面版 App', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter 說明：離線使用 Otter 錄音',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola：首頁', url: 'https://www.granola.ai/' },
          { label: 'Granola：價格', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola：安全性', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies：價格', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies：桌面版 App', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies：桌面版 App 發表',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies 指南：在行動 App 上傳檔案',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: '關於 AI 會議記錄的常見問題。',
      faq: [
        {
          question: '會有機器人加入我的會議嗎？',
          answer:
            '不會。沒有任何東西加入通話，因此其他與會者看不到機器人，也不會多出參與者。會議由你自己的裝置錄製。',
        },
        {
          question: '可以搭配 Zoom、Microsoft Teams 和 Google Meet 使用嗎？',
          answer:
            '可以。Webex、Zoho Meeting、Jitsi Meet、Slack、Discord、WhatsApp 等其他任何通話程式也都適用，無論是在瀏覽器中還是以 App 形式使用。聲音是從你自己的裝置擷取，而不是從通話服務取得。',
        },
        {
          question: '實體會議、講座和電話也能使用嗎？',
          answer:
            '可以。在同一個空間裡，你的裝置的麥克風會錄下附近每位說話的人，因此實體會議或講座也能像通話一樣記錄。用裝置上的通話程式打電話時，對方的聲音也會完整收錄。用另一支電話通話時，只會錄下裝置麥克風聽到的聲音。',
        },
        {
          question: '錄製會議需要取得同意嗎？',
          answer:
            '請務必先詢問。告訴所有人你會從錄音整理筆記，並在選擇 Record 前取得他們的同意。由於沒有機器人加入通話，其他人看不到任何正在錄音的跡象。各國對錄音的規定不盡相同。',
        },
        {
          question: '可以用在與病患或客戶的會談嗎？',
          answer:
            '模型在你的裝置上時，聲音、逐字稿和筆記都會留在裝置上，而且聲音不會保留。模型在你的另一台裝置上時，該模型所需的內容會透過加密連線傳送過去。使用雲端模型時，這些內容會傳送給服務供應商。使用資料絕不包含你的對話或檔案，你也可以在 Settings → Privacy 中關閉。',
        },
        {
          question: '有沒有免費又沒有限制的 AI 會議記錄工具？',
          answer:
            'Meeting notes 免費，而且無須帳號。由於所有處理都在你自己的裝置上進行，因此不計算分鐘數，會議數量也沒有上限。',
        },
        {
          question: '可以轉錄哪些語言？',
          answer:
            '取決於你選擇的轉錄模型支援的語言。在 Settings → Apps → Meeting notes 的 Models 下選擇你的語言，再選擇支援這些語言的模型。Hearthscale 本身的選單為英文。',
        },
        {
          question: '需要什麼才能使用？',
          answer:
            '一台搭載 Windows 10 或 11，或是 Linux 的 64 位元裝置。介紹畫面會提供推薦給你裝置的模型。參數量（衡量模型大小的指標）低於約 40 億的聊天模型產生的筆記，常會重複逐字稿內容，因此如果你的裝置能執行，請選擇較大的模型。',
        },
        {
          question: '有 Mac 版嗎？',
          answer: '目前還沒有。Hearthscale 與 Meeting notes 可在 Windows 10、11 與 Linux 上執行。',
        },
      ],
    },
    imageGenerator: {
      h1: '用本地 AI 生成與編輯圖片。',
      lead: [
        '寫下你想看到的畫面，圖片就會在你自己的裝置上生成。',
        '支援 Windows 與 Linux，免費使用，不需點數，也無須帳號。',
      ],
      points: [
        {
          title: '幾個字就能生成圖片。',
          body: '描述你想要的圖片，然後選擇 Make。挑選比例和尺寸，也可以加上 Photo、Watercolour 或 Pixel art 等風格。接著可以對圖片做些微或大幅的變化，或生成更多類似的圖片。',
        },
        {
          title: '用文字編輯你的相片。',
          body: '開啟你自己的相片或生成的圖片，說明要變更的地方，例如季節或光線。若只想變更某個部分，用筆刷或方框標出該處，再說明要放什麼；標記以外的部分都會維持原樣。使用專為編輯打造的模型（例如 Qwen-Image-Edit 或 FLUX.1 Kontext）時，按一下就能移除所有文字或背景。你也可以將圖片延伸到原本的邊界之外，或放大成更大、更清晰的版本。',
        },
        {
          title: '在本地執行 Stable Diffusion 與 FLUX。',
          body: 'Hearthscale Server 可執行 Stable Diffusion、FLUX、Qwen-Image 和 Z-Image 等影像模型系列，包括 FLUX 3 Image Klein 和 Qwen-Image 2.1 等模型。你可以在提示詞下方的選擇器中選擇模型，或從 Server 搜尋 Hugging Face（分享開放模型的網站）。用相同的文字並排比較兩到四個模型，選出你喜歡的那一個。',
        },
        {
          title: '離線 AI 繪圖工具。',
          body: '完成初次下載後，Image studio 就不需要網路連線。你的文字和圖片只會傳送到你自己的 Hearthscale Server，絕不會傳送到雲端服務，圖片也會留在 Image studio 專屬的資料夾中。',
        },
        {
          title: '了解你的裝置能執行什麼。',
          body: '對你的裝置來說太大的模型，絕不會列為推薦。在 Server 中下載檔案之前，檔案下方的標記會顯示你的顯示卡能容納整個模型還是一部分，或是這個檔案對你的裝置來說可能太大。',
        },
        {
          title: '使用另一台裝置的顯示卡。',
          body: '圖片可以在這台裝置上生成，也可以在與它配對的 Hearthscale Server 上生成。將筆電與桌機上的 Server 配對，就能在筆電上用桌機的顯示卡生成圖片。兩者之間的連線採端對端加密。',
        },
      ],
      steps: {
        title: '三個步驟，生成第一張圖片。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載適用於 Windows 10、11 或 64 位元 Linux 的 Hearthscale 並開啟。Hearthscale Server 會隨附安裝，並安裝執行影像模型所需的程式，因此不必依照任何設定步驟。首次啟動時需要網路連線。',
          },
          {
            title: '安裝 Image studio。',
            body: '在 Marketplace 中開啟 Image studio，然後選擇 Install。Image studio 免費，而且無須帳號。',
          },
          {
            title: '下載模型，然後選擇 Make。',
            body: '第一次開啟 Image studio 時，下載推薦給你裝置的影像模型。接著寫下你想看到的畫面，然後選擇 Make。',
          },
        ],
      },
      faqNote: '關於用本地 AI 生成圖片的常見問題。',
      faq: [
        {
          question: '這個 AI 繪圖工具是免費的嗎？',
          answer:
            '是的。Hearthscale 和 Image studio 都免費，而且無須帳號。圖片在你自己的裝置上生成，所以不必購買點數，生成數量也沒有限制。',
        },
        {
          question: '可以離線用 AI 生成圖片嗎？',
          answer:
            '可以。只有安裝 Hearthscale 和 Image studio，以及下載模型時才需要網路連線。之後即可中斷連線，生成和編輯圖片都會照常運作。',
        },
        {
          question: '需要顯示卡（GPU）嗎？',
          answer:
            '不需要，但有顯示卡時生成速度更快。沒有顯示卡時，圖片會在處理器上生成。在配備 NVIDIA 顯示卡的 Windows 裝置上，Server 會在背景為該顯示卡安裝速度更快的建置版本。',
        },
        {
          question: '可以使用哪些影像模型？',
          answer:
            'Stable Diffusion 1.x、2.x、XL 和 3，FLUX.1、FLUX.1 Kontext 和 FLUX.2，Qwen-Image 和 Qwen-Image-Edit，Z-Image Turbo，以及 stable-diffusion.cpp（Hearthscale Server 中執行影像模型的程式）支援的其他模型系列。Server 會找出每個模型需要的額外檔案（例如文字編碼器），並一併下載。',
        },
        {
          question: '如何在 Windows 上本地執行 Stable Diffusion？',
          answer:
            '安裝 Hearthscale 和 Image studio。接著在 Image studio 的模型選擇器中選擇 Get more models，並在 Server 中從 Hugging Face 下載 Stable Diffusion 模型。Hearthscale Server 會安裝執行模型的程式，所以不需要手動安裝任何東西，也不必建立節點圖。請選擇模型的 .safetensors 或 GGUF 檔案，因為 .ckpt 檔案無法讀取。',
        },
        {
          question: '生成的圖片可以商用嗎？',
          answer:
            '這取決於生成該圖片所用模型的授權條款。有些授權允許商業用途，有些則有所限制。如果模型的授權限制商業用途，模型選擇器中會有附註列出該授權。在販售或發布圖片之前，請先閱讀該模型 Hugging Face 頁面上的授權條款。',
        },
        {
          question: '可以在 Linux 或 Mac 上使用嗎？',
          answer:
            'Linux 可以，Mac 目前還不行。Hearthscale 可在 Windows 10、11 與 64 位元 Linux 上執行，Image studio 在這兩種系統上都能使用，但 Windows on Arm 建置版本除外，該版本已停用影像、音樂與影片功能。',
        },
      ],
    },
    imageEditor: {
      h1: '用 AI 修圖，就在你自己的裝置上。',
      lead: [
        '說明要變更的地方，或標出一個區域，再說明要放什麼。',
        '支援 Windows 與 Linux，免費使用，不需點數，也無須帳號。',
      ],
      points: [
        {
          title: '用文字編輯相片。',
          body: '開啟你自己的相片或生成的圖片，寫下要變更的內容，例如「巨浪洶湧的暴風雨夜」。變更後的圖片會和原圖一起存放在圖庫中。選擇 Before and after，在圖片上滑動分隔線，就能比較前後差異。',
        },
        {
          title: '只改局部，其他維持原樣。',
          body: '用筆刷或方框標出區域，最多可用四種顏色，並分別說明每種顏色處要放什麼。按一下，各個區域就會依序變更，標記以外的每個像素都維持原樣。Soft edge 會讓變更自然融入圖片，Invert 則會標出所有未標記的部分。',
        },
        {
          title: '移除物件、文字和背景。',
          body: '要移除某樣東西，例如海灘上的路人，標出它，什麼都不用寫。使用專為編輯打造的模型時，按一下就能移除所有文字、遊戲或 App 的介面，或是背景；移除背景後，主體會留在純白背景上。',
        },
        {
          title: '加入另一張相片中的元素。',
          body: '使用專為編輯打造的模型時，你可以加入圖片供文字參照：替標出的人物換上某張相片中的襯衫，或在空著的角落放上某張相片中的檯燈。圖片可以套用到整張圖，也可以只套用到一個標記區域。',
        },
        {
          title: '延伸與放大相片。',
          body: '選擇要延伸的方向，將圖片延伸到邊界之外，例如把直式相片變成寬幅桌布。Enlarge 會使用 Real-ESRGAN 等放大模型，製作更大、更清晰的版本。如果你還沒有放大模型，可以下載推薦給你裝置的模型。',
        },
        {
          title: '選擇專為編輯打造的模型。',
          body: 'FLUX.2 klein、FLUX.1 Kontext、Qwen-Image-Edit 和 Qwen-Image 2.1 等模型專為編輯打造。在提示詞下方的選擇器中選擇一個，或在 Hugging Face（分享開放模型的網站）上尋找更多。在筆電上，你也可以使用與它配對的另一台裝置的顯示卡。',
        },
        {
          title: '離線 AI 修圖工具。',
          body: '完成初次下載後，Image studio 就不需要網路連線。你的相片和文字只會傳送到你自己的 Hearthscale Server，絕不會傳送到雲端服務，因此不必排隊，也沒有每日次數限制。',
        },
      ],
      steps: {
        title: '三個步驟，完成第一次修圖。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載適用於 Windows 10、11 或 64 位元 Linux 的 Hearthscale 並開啟。Hearthscale Server 會隨附安裝，並安裝執行影像模型所需的程式，因此不必依照任何設定步驟。首次啟動時需要網路連線。',
          },
          {
            title: '安裝 Image studio 和模型。',
            body: '在 Marketplace 中開啟 Image studio，然後選擇 Install。接著在模型選擇器中選擇 Get more models，下載專為編輯打造的模型，例如 FLUX.2 klein 4B。',
          },
          {
            title: '開啟相片，說出要變更什麼。',
            body: '選擇提示詞旁的 Open a picture。寫下要變更的內容，例如「移除牆邊的腳踏車」，然後選擇 Change the picture。選擇 Save as…，就能將結果儲存到任何位置。',
          },
        ],
      },
      faqNote: '關於用本地 AI 修圖的常見問題。',
      faq: [
        {
          question: '這個 AI 修圖軟體是免費的嗎？',
          answer:
            '是的。Hearthscale 和 Image studio 都免費，而且無須帳號。相片在你自己的裝置上編輯，所以不必購買點數，變更次數也沒有限制。',
        },
        {
          question: '可以離線用 AI 修圖嗎？',
          answer:
            '可以。只有安裝 Hearthscale 和 Image studio，以及下載模型時才需要網路連線。之後即可中斷連線，修圖會照常運作。',
        },
        {
          question: '我的相片會上傳嗎？',
          answer:
            '不會。相片只會傳送到你自己裝置上的 Hearthscale Server，或透過端對端加密的連線傳送到與它配對的另一台裝置上的 Server。副本會留在 Image studio 專屬的資料夾中，你開啟的原始相片不會改變。',
        },
        {
          question: '如何移除相片中的人物或物件？',
          answer:
            '在 Image studio 中開啟相片，用筆刷塗抹要移除的人物或物件，或用方框框住。該區域什麼都不用寫，然後選擇 Remove 1 area。',
        },
        {
          question: '如何移除相片背景？',
          answer:
            '開啟相片，選擇專為編輯打造的模型（例如 FLUX.2 klein），然後選擇 Remove the background。主體會保留下來，背景變成純白，而不是透明。',
        },
        {
          question: '有沒有可以取代 Photoshop 生成填色的免費本地工具？',
          answer:
            '有。在 Image studio 中標出相片的一個區域，說明要放什麼，只有該區域會改變，而且就在你自己的裝置上完成。Image studio 免費，App 的程式碼以 MIT 授權開源。所有變更都由 AI 模型完成，沒有專業修圖軟體中的圖層和調色工具。',
        },
        {
          question: '可以開啟哪些圖片檔案？',
          answer:
            'PNG、JPEG 和 WebP。相片會以最大約一百萬像素的副本開啟（例如 1024 × 1024，也就是影像模型適用的尺寸），所有圖片都會儲存為 PNG 檔案。要放大圖片，請選擇 Enlarge。',
        },
        {
          question: '需要顯示卡（GPU）嗎？',
          answer:
            '不需要，但有顯示卡時生成速度更快。沒有顯示卡時，圖片會在處理器上生成。在配備 NVIDIA 顯示卡的 Windows 裝置上，Server 會在背景為該顯示卡安裝速度更快的建置版本。',
        },
        {
          question: '可以在 Linux 或 Mac 上使用嗎？',
          answer:
            'Linux 可以，Mac 目前還不行。Hearthscale 可在 Windows 10、11 與 64 位元 Linux 上執行，Image studio 在這兩種系統上都能使用，但 Windows on Arm 建置版本除外，該版本已停用影像、音樂與影片功能。',
        },
      ],
    },
    musicGenerator: {
      h1: '用 AI 作曲，就在你自己的裝置上。',
      lead: [
        '用幾個字描述一首歌，再到 Music studio 的音軌上細修。',
        '免費、可離線使用，而且無須帳號。',
      ],
      points: [
        {
          title: '免費的 AI 歌曲生成器。',
          body: '描述一首歌，挑選風格，然後選擇 Make。每首新作品最多可產生四個版本：逐一試聽，保留你喜歡的那個。製作有人聲的歌曲時，可按段落填寫歌詞，或選擇 Write lyrics，取得聊天模型產生的草稿。',
        },
        {
          title: '修改歌曲的任何部分。',
          body: '變更片段的風格、重做其中幾個小節、延長片段，或加入樂器。每個音樂模型的功能各不相同，畫面上只會出現所選模型能做的操作。搭配聊天模型時，你也可以在時間軸旁輸入要修改的內容，並一步復原每項變更。',
        },
        {
          title: '在音軌上混音。',
          body: '對片段進行移動、循環、修剪、剪切和淡入淡出，並設定每條音軌的音量和聲像。匯入錄音，或透過麥克風在預備拍後錄音。將片段儲存為素材，再放進另一首歌，素材會配合那首歌的速度與調性。將歌曲匯出為 WAV 檔，或將每條音軌各自匯出成獨立檔案。',
        },
        {
          title: '將歌曲拆分成分軌。',
          body: '將 WAV、MP3、FLAC、OGG 或 M4A 檔案拖放到 Music studio，開啟片段的選單並選擇 Split into stems。人聲、鼓、貝斯和其他部分會分別放到各自的音軌，讓你可以將人聲靜音或單獨匯出。分離作業在你的裝置上進行，沒有分鐘數限制，使用的是你在 Settings → Apps 的 Music studio 頁面中選擇的分離模型，例如 HTDemucs。',
        },
        {
          title: '執行 ACE-Step 1.5 等音樂模型。',
          body: '使用 ACE-Step 1.5、Stable Audio 3 和 MiniMax Music 3 等模型創作歌曲。在 Make 旁邊的選擇器中，可以查看每個模型需要多少記憶體，並下載裝置上還沒有的模型。',
        },
        {
          title: '本地 AI 音樂生成器。',
          body: '歌曲由你自己裝置上的音樂模型生成，或在與裝置配對的 Hearthscale Server 上生成，絕不會在雲端服務中生成。你的歌曲、版本和素材都保存在你裝置上 Music studio 的資料庫中。',
        },
      ],
      steps: {
        title: '從零到完成一首歌。',
        items: [
          {
            title: '安裝 Hearthscale。',
            body: '下載 Hearthscale，並安裝在你的 Windows 或 Linux 裝置上。執行音樂模型的 Hearthscale Server 會隨附安裝。',
          },
          {
            title: '安裝 Music studio。',
            body: '在 Marketplace 中找到 Music studio，然後選擇 Install。開啟後，在推薦給你裝置的音樂模型卡片上選擇 Download。',
          },
          {
            title: '描述一首歌，然後選擇 Make。',
            body: '輸入幾個字，例如「溫暖的 lo-fi 節奏，搭配輕柔鋼琴與雨聲」，挑選風格，然後選擇 Make。保留你喜歡的版本，再混音並匯出歌曲。',
          },
        ],
      },
      compare: {
        title: 'Music studio 與 Suno 的比較。',
        note: 'Suno 是線上服務，可在瀏覽器中使用（Mac 也可以），也有 iPhone 和 Android App。使用 Music studio，歌曲會在你自己的裝置上生成。關於 Suno 的資訊取自 2026 年 12 月 1 日的 suno.com。',
        columns: ['Music studio', 'Suno 免費版', 'Suno Pro'],
        rows: [
          { label: '價格', cells: ['免費', '免費', '每月 10 USD，或每年 96 USD'] },
          { label: '歌曲點數', cells: ['不需點數', '每天 50 點', '每月 2,500 點'] },
          { label: '歌曲下載', cells: ['匯出不受限制', '無', '每月 20 首'] },
          {
            label: '歌曲在哪裡生成',
            cells: ['在你的裝置上', '在 Suno 的線上服務', '在 Suno 的線上服務'],
          },
          { label: '可離線使用', cells: ['是', '否', '否'] },
          {
            label: '使用平台',
            cells: ['Windows 與 Linux', '瀏覽器、iPhone 與 Android', '瀏覽器、iPhone 與 Android'],
          },
          {
            label: '商業用途',
            cells: ['取決於模型的授權', '否', '是，限已下載的歌曲'],
          },
          { label: '音軌分離', cells: ['是', '否', '是'] },
        ],
        sources: [
          { label: 'Suno 價格', url: 'https://suno.com/pricing' },
          { label: 'Suno 首頁與常見問題', url: 'https://suno.com/' },
          { label: 'Suno 服務條款', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: '關於用本地 AI 創作音樂的常見問題。',
      faq: [
        {
          question: '這個 AI 音樂生成器是免費的嗎？',
          answer:
            '是的。Hearthscale 和 Music studio 完全免費，而且無須帳號。不必購買點數：你能創作多少首歌，唯一的限制是裝置所需的時間。',
        },
        {
          question: '可以離線用 AI 創作音樂嗎？',
          answer:
            '可以。下載好 Hearthscale、Music studio 和模型後，不連網也能創作、修改、分離和混音歌曲。',
        },
        {
          question: '可以製作有人聲的歌曲嗎？',
          answer:
            '可以，但需要專為歌唱打造的模型，這類模型需要的記憶體比部分裝置所具備的更多。製作沒有人聲的音樂時，請開啟 Instrumental。',
        },
        {
          question: '歌曲可以商用嗎？',
          answer:
            '僅限於音樂模型授權條款允許的範圍。各模型的授權條款不同，授權限制商業用途的模型會在模型選擇器中標示。在發布或販售歌曲之前，請先閱讀該模型 Hugging Face 頁面上的授權條款。',
        },
        {
          question: '有免費、開源的 Suno 替代方案嗎？',
          answer:
            'Music studio 是免費的，App 的程式碼也以 MIT 授權開源。歌曲是用你下載的音樂模型（例如 ACE-Step 1.5）在你自己的裝置上生成，而不是在線上服務中生成。本頁的比較表列出了 Music studio 與 Suno 的差異。',
        },
        {
          question: '可以當作免費的人聲分離工具嗎？',
          answer:
            '可以。將歌曲拆分成分軌後，單獨匯出人聲，或將人聲靜音，跟著其他部分練習。Music studio 免費，每次分離也都免費，分鐘數和歌曲數都沒有限制。',
        },
        {
          question: '創作音樂需要顯示卡嗎？',
          answer:
            '不需要，但有顯示卡時生成速度更快。Hearthscale Server 使用 audio.cpp 執行 ACE-Step 和 Stable Audio 3；audio.cpp 是執行音樂模型的程式，提供適用於顯示卡和只用處理器的建置版本。',
        },
        {
          question: 'Music studio 有 Mac 版嗎？',
          answer:
            '目前還沒有。Music studio 需要 Hearthscale，而 Hearthscale 可在 Windows 10、11 與 64 位元 Linux 上執行。Windows on Arm 建置版本已停用音樂功能。',
        },
      ],
    },
    files: {
      h1: '與你的文件對話，就在你自己的裝置上。',
      lead: [
        '詢問 PDF、Word 檔和試算表的內容，並查看每個回答依據的頁面。',
        '免費、保有隱私，模型下載後即可離線使用。',
      ],
      points: [
        {
          title: '用你自己的話提問。',
          body: '將資料夾加入 Hearthscale 內建的 AI 搜尋 File search，然後詢問 Hearthscale 的免費助理 Ash。Ash 會依字詞和語意搜尋你的檔案，閱讀能回答問題的段落，並註明檔案和頁碼。試試「我的租約對養寵物有什麼規定？」',
        },
        {
          title: '每個回答都附上來源。',
          body: '每個回答下方的 Sources 會列出 Ash 讀過的每個檔案，每一頁都有一個標籤。按一下頁面，檔案就會在對話旁的 Files App 中開啟到該頁，讓你自行核對答案。',
        },
        {
          title: 'PDF、Word、Excel、PowerPoint 等格式。',
          body: 'Hearthscale 可讀取 PDF、Word、Excel、PowerPoint 和 OpenDocument 試算表檔案的文字，以及 Markdown、CSV 等文字檔。沒有文字的頁面（例如掃描檔），會由這台裝置上 Server 的視覺模型（專為圖片設計的模型）讀取。相片和其他檔案則依名稱、資料夾、大小和日期尋找。',
        },
        {
          title: '一個資料夾，或整台裝置。',
          body: '加入一個資料夾，或這台裝置的所有固定磁碟機。Hearthscale 會略過系統與程式資料夾、隱藏檔案，以及存放密碼和瀏覽器設定檔的資料夾。Ash 會搜尋你個人資料夾中的位置和你附加的資料夾；若要搜尋其他磁碟機上的位置，請選擇 Attach → Search in。',
        },
        {
          title: '依語意搜尋，無須任何設定。',
          body: '嵌入模型會將文字轉換成代表其意義的數字，讓搜尋能依內容找到段落，而不只是比對完全相同的字詞。加入第一個位置時，你的 Server 會下載推薦的嵌入模型；在配備顯示卡的裝置上，還會下載重新排序（rerank）模型，以便最相關的段落排在最前面。你不需要設定資料庫，也不必撰寫程式碼。',
        },
      ],
      steps: {
        title: '提出你的第一個問題。',
        items: [
          {
            title: '安裝 Hearthscale 和 Ash。',
            body: '下載 Windows 或 Linux 版 Hearthscale。從左側欄的 Marketplace 安裝 Ash，並在輸入框中選擇聊天模型。',
          },
          {
            title: '將資料夾加入 File search。',
            body: '開啟 Settings → File search，選擇 Add → Folder…，然後挑選資料夾。依字詞搜尋幾分鐘內就能使用，語意搜尋隨後跟上。',
          },
          {
            title: '提問，再核對來源。',
            body: '與 Ash 開始對話並提出問題。在回答下方，按一下 Sources 中的頁面，即可在檔案中閱讀該頁。',
          },
        ],
      },
      faqNote: '關於與文件對話的常見問題。',
      faq: [
        {
          question: '可以離線讓 AI 讀 PDF 嗎？',
          answer:
            '可以。將 PDF 附加到與 Ash 的對話中，或將 PDF 所在的資料夾加入 File search，然後提問。使用本地模型時，PDF 會在你的裝置上逐頁讀取，任何步驟都不需要網路連線。',
        },
        {
          question: '什麼是本地 RAG？',
          answer:
            'RAG（檢索增強生成）是指先找出文件中與問題相關的段落，再根據這些段落撰寫答案。本地 RAG 在你自己的裝置上完成搜尋與回答，所以文件絕不會傳送到線上服務。在 Hearthscale 中，File search 負責找出段落，Ash 再根據這些段落回答。',
        },
        {
          question: '我的文件會離開我的裝置嗎？',
          answer:
            '使用本地模型時不會。檔案的文字只會傳送到執行你模型的 Server，無論是在這台裝置上還是你的另一台裝置上，而且裝置之間的連線經過加密。如果你選擇雲端服務作為 Ash 的模型，Ash 讀取的段落就會傳送到該服務。',
        },
        {
          question: '哪些檔案不會被讀取？',
          answer:
            '相片和其他沒有文字的檔案，會依名稱、資料夾、大小和日期尋找，而不是依畫面內容。OneDrive 僅保存在線上的檔案不會被下載，超過 200 MiB 的文件和超過 20 MiB 的文字檔會被略過。Settings → File search 會列出每個未完整讀取的檔案及原因。',
        },
        {
          question: 'Hearthscale 可以作為本地版 NotebookLM 的替代方案嗎？',
          answer:
            '如果是針對你自己檔案的問題，可以。NotebookLM（現已更名為 Gemini Notebook）是 Google 的線上服務，需搭配 Google 帳戶使用。使用 Hearthscale 時，File search 會在你的裝置上直接讀取整個資料夾，無須帳號。',
        },
        {
          question: '讀取我的檔案需要多久？',
          answer:
            '加入資料夾後，依字詞搜尋幾分鐘內就能使用。語意需要較長時間，在沒有顯示卡的裝置上處理大型資料夾，可能需要數小時。代理程式撰寫回覆時，以及裝置使用電池供電時，讀取作業會暫停。Settings → File search 中的 Status 會顯示每個位置的讀取進度。',
        },
        {
          question: '可以只搜尋一個資料夾嗎？',
          answer:
            '可以。在輸入框中選擇 Attach → Search in，再選擇位置。在你選擇 All places 之前，該對話中的搜尋只會讀取那個位置。',
        },
        {
          question: '這是免費的嗎？',
          answer: '是的。Hearthscale、File search 和 Ash 都免費，而且無須帳號。',
        },
      ],
    },
  },
};

export default messages;
