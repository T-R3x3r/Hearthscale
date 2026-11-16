import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - 自分のデバイスで動くローカルAI',
      description:
        '開発者だけでなく、誰もが使えるローカルAIプラットフォーム。ローカルLLMをはじめ、音声、画像、動画、音楽のモデルに対応。無料、プライベート、セットアップ不要。',
    },
    pricing: {
      title: '料金 - Hearthscale',
      description:
        'Hearthscaleと純正アプリは無料で、アカウントも不要です。早期アクセスは誰でも無料です。SupporterプランとEnterpriseライセンスは今後提供予定です。',
    },
    download: {
      title: 'Hearthscaleをダウンロード（Windows・Linux）',
      description:
        'Windows・Linux版のHearthscaleとHearthscale Server。デスクトップ環境のないマシンにはコマンド1行でインストール。無料。macOS版は未公開。',
    },
    enterprise: {
      title: '法人向けHearthscale - オンプレミスのプライベートAI',
      description:
        '法人向けのオンプレミス型プライベートAI。すべてのデスクに、ローカルモデルを。Enterpriseライセンスは1ユーザーあたり月額20 USD、または年額200 USD。',
    },
    about: {
      title: 'Hearthscaleについて',
      description:
        'Hearthscaleは、自分のデバイスでAIモデルを動かす無料のデスクトップアプリです。そのモデルを使うアプリやエージェントのためのプラットフォームでもあります。',
    },
    contact: {
      title: 'お問い合わせ - Hearthscale',
      description: 'Hearthscaleへのお問い合わせ方法をご案内します。',
    },
    offline: {
      title: 'ネット接続なしで使えるオフラインAI - Hearthscale',
      description:
        'ネット接続なしでAIを使えます。Hearthscaleは、チャット、音声、画像、動画、音楽のモデルを自分のデバイスで実行します。Windows・Linux対応で無料です。',
    },
    private: {
      title: 'プライベートAIを自分のデバイスで - Hearthscale',
      description:
        'チャット、音声、画像、音楽に使えるプライベートAI。モデルは自分のデバイスで動き、会話やファイルもデバイスの外に出ません。無料、アカウント不要。',
    },
    airGapped: {
      title: '閉域網・エアギャップ環境で動くAI - Hearthscale',
      description:
        'エアギャップ環境やオンプレミスの閉域網で使えるAI。Hearthscaleはインターネット接続なしで動作し、1台のServerでチーム全体にモデルを提供できます。',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'サイト',
    openMenu: 'メニューを開く',
    closeMenu: 'メニューを閉じる',
    download: 'ダウンロード',
    pricing: '料金',
    marketplace: 'Marketplace',
    resources: 'リソース',
    docs: 'ドキュメント',
    changelog: '更新履歴',
    blog: 'ブログ',
    enterprise: 'Enterprise',
    account: 'アカウント',
  },
  get: {
    label: 'Hearthscaleを入手',
    labelFor: '{0}版Hearthscaleを入手',
    more: 'その他のプラットフォーム',
  },
  home: {
    h1: 'AIを、自分のものに。',
    lead: [
      '開発者だけでなく、すべての人のためのローカルAIプラットフォーム。',
      'テキスト、音声、画像、動画、音楽のモデルに対応。無料で、プライベート。セットアップも必要ありません。',
    ],
    carousel: 'アプリの活用例',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Music studioなら、短い言葉から曲を作れます。{0}、{1}、{2}などの音楽モデルに対応しています。',
        alt: 'Music studioの画面。説明文から作成した曲が、ドラムとその他のパートに分かれ、それぞれ別のトラックに並んでいる',
      },
      sideBySide: {
        app: 'AshとBrowser',
        line: '最大4つのアプリを並べて表示できます。Splitをクリックするか、タブを画面の端までドラッグします。Ashは隣のアプリと連携して動作し、この例では{0}でBrowserのページを読み取っています。',
        alt: 'AshとBrowserを並べて表示した画面。「where are these from? could I make them at home?」と尋ねると、Ashが隣のBrowserに表示されたパステル・デ・ナタのWikipediaページをもとに答えている',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'すべての会議を、文字起こしとわかりやすい議事録に。Meeting notesで使うモデルは自由に選べます。たとえば、文字起こしには{0}、議事録の作成には{1}。',
        alt: 'Meeting notesの画面。カフェ開店の打ち合わせの録音から作成した議事録と、TomとAnnaの会話の文字起こしが並んでいる',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Image studioで画像を作成・編集できます。{0}や{1}のほか、インストールした画像モデルならどれでも試せます。',
        alt: 'Image studioの画面。説明文から作成したHarbour Street Caféの画像と、その日に作成したほかの画像',
      },
      ash: {
        app: 'Ash',
        line: 'Ashなら、チャットや計画づくりから、ファイルを使った作業までこなせます。チャットモデルは自由に選べます。グラフィックボードを搭載したPCなら{0}や{1}、{3}なら{2}。',
        alt: 'Ashの画面。Café openingフォルダーのメモから作成した開店日のチェックリストと、プロジェクトや会話の一覧',
      },
    },
    statement: ['手元で動く。', '手元に残る。'],
    rows: {
      apps: {
        title: 'ただのチャットではなく、アプリを。',
        body: 'Marketplaceからアプリをインストールすることも、ローカルモデルを使ってアプリを自作することもできます。会議用のAI議事録ツール、音楽や動画の編集ソフト、AIを組み込んだメールアプリなど。アプリを使えば、あらゆる種類のオープンモデルを手軽に試せます。データは自分のデバイスの中で、プライベートに保たれます。',
        alt: 'HearthscaleアプリのMarketplace。大きなカバーで表示されたMusic studioと、その下に並ぶアプリの一覧',
      },
      server: {
        title: 'Hearthscale Serverで、すべてのデバイスに。',
        body: '最も高性能なデバイスでHearthscale Serverを動かせば、Hearthscaleを入れたほかのすべてのデバイスから、そのモデルを使えます。接続はエンドツーエンドで暗号化され、インターネットにつながっていないローカルネットワークでも使えます。1台のデバイスで、組織全体にモデルを提供することもできます。',
        alt: 'チャット、画像認識、文字起こし、音楽、埋め込み、音声合成、画像生成のモデルが入ったHearthscale Server',
      },
      secure: {
        title: '最初から安全。',
        body: 'すべてのアプリはサンドボックス内で動作し、許可したファイルやフォルダーにしかアクセスできません。権限レベルはアプリごとに設定できます。Autoでは、分類器がツールの呼び出しをチェックし、危険なものをブロックします。',
        alt: 'メニューをPDFにするよう頼まれたAsh。reportlabのインストールにpypi.orgへの接続が必要なコマンドをサンドボックスが保留し、Not nowとAllowの選択肢を表示している',
      },
      yours: {
        title: '自分好みに。',
        body: 'ライトモードとダークモード、カラーバリエーション、テーマ、フォントで、Hearthscaleをカスタマイズできます。テーマは自分で作ることも、Marketplaceからダウンロードすることもできるので、組織のコーポレートアイデンティティに合わせることも可能です。',
        alt: 'Appearanceの設定画面。カラースキーム、Hearthscale・Compact・Cupertinoの各テーマ、カラーバリエーション',
      },
    },
    faqNote: 'Hearthscaleに関するよくある質問。',
    faq: [
      {
        question: 'Hearthscaleとは何ですか？',
        answer:
          'Hearthscaleは、自分のデバイスでAIモデルを動かすための、Windows・Linux向けの無料アプリです。macOS版も近日公開予定です。アプリをインストールすれば、チャット、会議の議事録作成、音楽づくり、画像の作成などができます。AIの知識は一切必要ありません。',
      },
      {
        question: 'Hearthscaleは安全ですか？',
        answer:
          'はい。AIモデルはHearthscale Serverで動作します。Serverは、作業に使っているデバイスでも、ほかのデバイスから接続する高性能なデバイスでも動かせます。デバイス間の接続は、オープンソースのネットワークライブラリであるirohによってエンドツーエンドで暗号化されるため、内容を読めるのはその2台のデバイスだけです。接続できるのは承認したデバイスだけで、接続したデバイスがServerを動かしているデバイスのファイルにアクセスすることはできません。',
      },
      {
        question: 'Hearthscaleはオフラインでも使えますか？',
        answer:
          'はい。モデルを一度ダウンロードすれば、インターネットに接続しなくても使えます。接続が必要なのは、モデル、アプリ、アップデートをダウンロードするときだけです。',
      },
      {
        question: '動かすには何が必要ですか？',
        answer:
          'Windows 10または11、あるいはLinuxを搭載した64ビットのPCが必要です。グラフィックボードがあるとモデルの動作が速くなりますが、なくても使えます。ダウンロードする前に、お使いのデバイスで動かせるモデルをServerで確認できます。',
      },
      {
        question: 'どんなモデルでも動かせますか？',
        answer:
          'はい。Hearthscale Serverのランタイムが対応しているモデルなら動かせます。ServerからHugging Faceを検索することも、手元にあるGGUFファイルをインポートすることもできます。Ollama、LM Studio、クラウドサービスに接続することも可能です。',
      },
      {
        question: 'Hearthscaleは特定のランタイムに依存していますか？',
        answer:
          'いいえ。Hearthscale Serverにはllama.cpp、stable-diffusion.cpp、whisper.cppなど複数のランタイムが付属し、お使いのデバイスに合ったビルドがインストールされます。新しいランタイムはアップデートで追加されます。',
      },
      {
        question: 'Hearthscale Serverでは何ができますか？',
        answer:
          'すべてのアプリのためにモデルを動かします。アプリが必要なモデルを指定すると、Serverがそのモデルをダウンロードし、読み込んで実行します。Hearthscaleに同梱されているほか、単体でもインストールできます。',
      },
      {
        question: 'Serverは別のデバイスで動かせますか？',
        answer:
          'はい。最も高性能なデバイスで動かせば、ほかのデバイスからそのモデルを使えます。同じネットワーク内なら、アカウントもインターネット接続も必要ありません。新しいデバイスが接続する前には、毎回Serverが確認を求めます。',
      },
      {
        question: 'データがデバイスの外に送信されることはありますか？',
        answer:
          'ローカルモデルを使う場合、会話やファイルはデバイスの中にとどまり、私たちがそれを目にすることはありません。初期設定では利用状況データが私たちに送信されますが、Settings → Privacyでオフにできます。Webの閲覧やコネクタは、利用するサービスに必要な情報をそのサービスに送信します。',
      },
      {
        question: 'Hearthscaleは無料ですか？',
        answer:
          'はい。HearthscaleとHearthscale製のアプリは無料で、アカウントも必要ありません。早期アクセスは誰でも無料です。任意のSupporterプランと、組織向けのEnterpriseライセンスは今後提供予定です。',
      },
      {
        question: 'どんなアプリを使えますか？',
        answer:
          '使いたいアプリをMarketplaceからインストールできます。Hearthscale純正アプリは無料です。ファイルを扱うAIアシスタントのAshのほか、Browser、Files、Diff、Terminal、Schedules、Artifactsがあります。',
      },
      {
        question: '権限レベルで何が変わりますか？',
        answer:
          '初期設定のSupervisedでは、許可していない操作をする前に、アプリが確認を求めます。Autoでは、それらの操作をモデルが審査し、承認されなかったものは拒否されます。Full accessでは、審査なしで実行されます。Bypass all permissionsは、警告を表示したうえで、1つのアプリのすべてのチェックをオフにします。',
      },
      {
        question: 'Hearthscale向けのアプリは作れますか？',
        answer:
          'はい。開発者向けドキュメントとnpmで公開されているSDKを使って、アプリ、コネクタ、テーマを作成し、GitHubから公開できます。OpenAIのApps SDKで作られたアプリも動作し、ServerはOpenAI互換のAPIを備えています。',
      },
      {
        question: 'Hearthscaleは日本語に対応していますか？',
        answer:
          'Hearthscaleアプリの表示は英語です。ほとんどのチャットモデルとは、日本語でやりとりできます。',
      },
    ],
    close: 'AIを、手元に。',
  },
  faq: 'よくある質問',
  footer: {
    product: '製品',
    models: 'モデル',
    offline: 'オフラインAI',
    private: 'プライベートAI',
    airGapped: '閉域網向けAI',
    run: 'What can I run?',
    developers: '開発者',
    build: 'アプリの開発',
    publish: 'アプリの公開',
    company: '会社情報',
    about: '概要',
    contact: 'お問い合わせ',
    legal: '法的情報',
    privacy: 'プライバシー',
    terms: '利用規約',
    language: '言語',
    scheme: 'ライトモードとダークモードを切り替える',
  },
  pricing: {
    h1: '無料。',
    lead: ['条件は一切なし。', 'アカウントも不要。'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale純正アプリは無料です。Hearthscaleとローカルモデルのために作られた高機能な汎用エージェントのAshのほか、Browser、Files、Diff、Terminal、Schedules、Artifactsがあります。そのほかのアプリは、App Marketplaceからダウンロードまたは購入できます。価格は各開発者が決め、購入代金はサードパーティの開発者の支援になります。',
      browse: 'Marketplaceを見る',
    },
    plans: {
      title: '100%、ユーザーの支援で運営。',
      note: '早期アクセスは無料です。SupporterプランとEnterpriseライセンスは今後提供予定です。',
      soon: '近日公開',
      supporter: {
        name: 'Supporter',
        unit: '月額',
        points: ['独立した開発を支援', '新しいリリースへの早期アクセス', 'いつでも解約可能'],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: '1ユーザーあたり年額',
        perMonth: '1ユーザーあたり月額',
        points: ['商用利用に必要', '支援組織としてサイトに掲載', '優先サポート', '請求書払い'],
      },
      billing: '請求期間',
      yearly: '年払い',
      monthly: '月払い',
    },
    faqNote: '料金に関するよくある質問。',
    faq: [
      {
        question: '商用利用には料金がかかりますか？',
        answer:
          '早期アクセス期間中はかかりません。Hearthscaleは仕事での利用も含め、誰でも無料で使えます。Enterpriseライセンスの提供が始まると、仕事でHearthscaleを長期的に使うにはライセンスが必要になります。料金は1ユーザーあたり月額20 USD、または年額200 USDです。',
      },
      {
        question: 'Supporterプランには何が含まれますか？',
        answer:
          'Hearthscaleの独立性を支えるプランです。Supporterになると、新しいリリースをいち早く利用できます。プランは任意で、いつでも解約できます。',
      },
      {
        question: 'Marketplaceのアプリは無料ですか？',
        answer:
          '無料のものもあります。Hearthscale純正アプリのAsh、Browser、Files、Diff、Terminal、Schedules、Artifactsは常に無料です。アプリの価格はそれぞれの開発者が設定し、購入代金はその開発者に支払われます。',
      },
      {
        question: 'データを保存、閲覧、処理していますか？',
        answer:
          '会話、プロンプト、ファイルを私たちが目にすることはありません。Hearthscaleはお使いのデバイスで動作し、データもそこにとどまります。初期設定では、アプリとServerが利用状況データを私たちに送信します。内容は、使った機能、モデルの動作状況、モデルを動かしているハードウェアです。各イベントは送信前に内容を確認でき、Settings → Privacyでオフにできます。Hearthscaleの支援やライセンスの購入にはアカウントが必要ですが、保持する情報は決済代行会社と法令が求める範囲に限られます。それによって、モデルが動く場所や私たちが見られる情報が変わることはありません。セッションはプライベートなままです。',
      },
    ],
  },
  download: {
    title: 'Hearthscaleをダウンロード',
    lead: 'すべてが、ひとつのインストールに。無料です。',
    row: '{1}版{0}',
    otherBuilds: '{1}版{0}のその他のビルド',
    beta: 'ベータ',
    armBeta: 'このビルドでは、画像、音楽、動画の機能はオフになっています。',
    soon: '近日公開',
    systems: 'Windows 10または11、Linuxの64ビット版に対応。macOS版は今後公開予定です。',
    server: {
      title: 'Hearthscale Serverをダウンロード',
      lead: 'Hearthscale Serverの単体インストール版です*。どのデバイスでも、HearthscaleクライアントにAIモデルを提供するHearthscaleサーバーとして使えるようになります。',
      name: 'Server',
      note: '* Hearthscaleの利用に必須ではありません。',
    },
    commandLine: {
      title: 'コマンドラインからインストール',
      lead: '技術者向け：サーバー（hearthd）とクライアントバックエンド（hearthp）のヘッドレスインストール。サーバーやクラウドインスタンスへの導入に。',
      server: 'ヘッドレスサーバー（hearthd）',
      client: 'ヘッドレスクライアントバックエンド（hearthp）',
      macAndLinux: 'macOS・Linux',
    },
  },
  about: {
    title: 'Hearthscaleについて',
    body: 'Hearthscaleは、自分のデバイスでAIモデルを動かすためのWindows・Linux向けデスクトップアプリであり、そのモデルを使うアプリやエージェントのためのプラットフォームです。無料で、アカウントも必要ありません。アプリはMarketplaceから入手でき、各アプリは設定した権限レベルのもと、サンドボックス内で動作します。Hearthscale Serverを使えば、1台のマシンで動くモデルを、お持ちのすべてのデバイスから使えます。Hearthscaleは{0}が開発しています。',
  },
  contact: {
    title: 'お問い合わせ',
    body: 'Hearthscaleは{0}が運営しています。{1}もご覧ください。組織からのご要望は、{2}ページからお送りください。',
  },
  enterprise: {
    h1: '真のプライバシーは、ローカルにしかない。',
    lead: 'データは価値ある資産であり、自分たちの手元に置いておくべきものです。Hearthscaleなら、組織でローカルAIアプリケーションを手軽に構築、利用、提供できます。エージェントも、メール、オートコンプリート、音声入力といった日常のツールに組み込まれたAIも。データプライバシー、監査性、そして組織での利用を念頭に設計されています。Hearthscale Serverを動かす高性能なマシン1台で、チーム全体に推論を提供できます。すべてが自社のハードウェア上、オンプレミスで動作し、インターネット接続の有無は問いません。',
    supporting: {
      title: '支援組織',
      note: [
        '組織の皆さまのおかげで、Hearthscaleは100%ユーザーの支援で運営を続けられます。早期アクセスは仕事での利用も含めて無料で、Enterpriseライセンスは今後提供予定です。',
        '1ユーザーあたり月額20 USD、または年額200 USD。',
      ],
      licence: 'ライセンスを見る',
    },
    request: {
      title: 'ご要望をお聞かせください。',
      note: '機能のご要望、導入のご相談、ライセンスに関するご質問など、こちらからお送りください。',
      thanks: 'ありがとうございます。{0}宛てにご連絡します。',
      firstName: '名',
      lastName: '姓',
      email: '会社のメールアドレス',
      organisation: '組織名',
      teamSize: '何人でHearthscaleを使う予定ですか？',
      sizes: ['1〜10人', '11〜50人', '51〜200人', '201〜1,000人', '1,001人以上', '未定'],
      message: 'メッセージ',
      placeholder: '組織で必要としていることをお聞かせください。',
      send: '送信',
      failed: '送信できませんでした。',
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
    title: 'ページが見つかりません - Hearthscale',
    h1: 'ページが見つかりません。',
    body: 'このアドレスにはページがありません。',
    back: 'トップページに戻る',
  },
  landing: {
    offline: {
      h1: 'オフラインで使えるAI。',
      lead: [
        'モデルを一度ダウンロードすれば、あとはインターネットなしで使えます。',
        'チャット、音声、画像、動画、音楽のモデルを、自分のデバイスで。',
      ],
      points: [
        {
          title: 'ネット接続は不要。',
          body: 'HearthscaleはAIモデルを自分のデバイスで動かすので、飛行機の中でも、山小屋でも、インターネットにつながらないネットワークでも使えます。接続が必要なのは、モデル、アプリ、アップデートをダウンロードするときだけです。',
        },
        {
          title: 'オフラインで使えるアプリ。',
          body: 'Marketplaceからアプリをインストールすれば、チャット、会議の議事録作成、音声入力、画像・音楽・動画の作成ができます。モデルがデバイスにあるので、アプリもネットに接続せずに使えます。',
        },
        {
          title: 'データはデバイスの中に。',
          body: '会話、ファイル、録音が、回答を得るためにクラウドサービスへ送られることはありません。すべてデバイスの中にとどまります。',
        },
        {
          title: 'ネットワーク内でモデルを共有。',
          body: '最も高性能なデバイスでHearthscale Serverを動かせば、ほかのデバイスからそのモデルを使えます。同じネットワーク内なら、アカウントもインターネット接続も必要ありません。',
        },
      ],
      faqNote: 'オフラインAIに関するよくある質問。',
      faq: [
        {
          question: 'Hearthscaleはインターネットに接続しなくても使えますか？',
          answer:
            'はい。Hearthscaleとモデルをインストールしたら、接続を切っても構いません。チャット、アプリ、モデルはそのまま使えます。',
        },
        {
          question: 'インターネット接続が必要なのはどんなときですか？',
          answer:
            'Hearthscaleのインストールと、モデル、アプリ、アップデートのダウンロードです。Webの閲覧、コネクタ、クラウドサービスにも接続が必要です。',
        },
        {
          question: 'オフラインではどのモデルを使えますか？',
          answer:
            'Hearthscale Serverのランタイムが対応するモデルなら、どれでも使えます。QwenやGemmaなどのチャットモデルのほか、音声、画像、音楽、動画のモデルもあります。ダウンロードする前に、お使いのデバイスで動かせるモデルをServerで確認できます。',
        },
        {
          question: '高性能なPCが必要ですか？',
          answer:
            'いいえ。グラフィックボードがあるとモデルの動作が速くなりますが、なくても使えます。小さめのモデルなら、一般的なノートPCでも動きます。',
        },
        {
          question: 'Hearthscaleは無料ですか？',
          answer: 'はい。HearthscaleとHearthscale製のアプリは無料で、アカウントも必要ありません。',
        },
      ],
    },
    private: {
      h1: 'プライベートAIを、自分のデバイスで。',
      lead: ['会話やファイルを誰にも送らずに、AIを使えます。', '無料で、アカウントも不要です。'],
      points: [
        {
          title: 'デバイスの外には何も出ません。',
          body: 'ローカルモデルを使えば、プロンプト、ファイル、録音はデバイスの中にとどまります。送信先となるクラウドサービスはなく、私たちがそれを目にすることもありません。',
        },
        {
          title: 'アカウントは不要。',
          body: 'Hearthscaleをダウンロードすれば、すぐに使い始められます。アカウントは任意で、お持ちのデバイスが互いを見つけるために使います。',
        },
        {
          title: 'すべてのアプリをサンドボックスで。',
          body: 'すべてのアプリはサンドボックス内で動作し、許可したファイルやフォルダーにしかアクセスできません。権限レベルはアプリごとに設定できます。',
        },
        {
          title: 'デバイス間もプライベートに。',
          body: 'Hearthscale Serverを使えば、最も高性能なデバイスにあるモデルを、ほかのデバイスから使えます。接続はエンドツーエンドで暗号化され、承認したデバイスしか接続できません。',
        },
      ],
      faqNote: 'プライベートAIに関するよくある質問。',
      faq: [
        {
          question: 'データがAIモデルの学習に使われることはありますか？',
          answer:
            'いいえ。ローカルモデルを使う場合、会話やファイルはデバイスの中にとどまり、私たちがそれを目にすることはありません。',
        },
        {
          question: 'Hearthscaleは何かデータを送信しますか？',
          answer:
            '初期設定では、アプリとServerが利用状況データを私たちに送信します。内容は、使った機能、モデルの動作状況、モデルを動かしているハードウェアです。会話、プロンプト、ファイルが含まれることはありません。各イベントは送信前に内容を確認でき、Settings → Privacyでオフにできます。',
        },
        {
          question: 'HearthscaleはChatGPTに代わるプライベートな選択肢になりますか？',
          answer:
            'はい。Hearthscaleのために作られたアシスタントのAshを使えば、自分のデバイス上のモデルで、チャットや計画づくり、ファイルを使った作業ができます。',
        },
        {
          question: 'クラウドのモデルも使えますか？',
          answer:
            'はい、希望する場合は使えます。クラウドサービスに接続でき、その場合、送信した内容はそのサービスに渡ります。',
        },
        {
          question: '仕事でHearthscaleを使えますか？',
          answer:
            'はい。早期アクセスは、仕事での利用も含めて誰でも無料です。組織向けのEnterpriseライセンスは今後提供予定です。',
        },
      ],
    },
    airGapped: {
      h1: 'エアギャップ環境・閉域網で使えるAI。',
      lead: [
        'モデルをインストールしたら、ネットワークから切り離すだけ。',
        'Hearthscaleは自前のハードウェアで動作し、インターネットに接続せずにチーム全体にモデルを提供します。',
      ],
      points: [
        {
          title: 'インターネット接続は不要。',
          body: 'Hearthscaleとモデルをインストールしたあとは、インターネットが必要な処理は何もありません。モデル、アプリ、会話は、すべて自分たちのデバイスにとどまります。',
        },
        {
          title: 'チーム全体で、1台のServer。',
          body: '最も高性能なマシンでHearthscale Serverを動かします。ほかのデバイスはローカルネットワーク上でServerを見つけて直接接続するため、アカウントもインターネット接続も必要ありません。新しいデバイスが接続する前には、毎回Serverが確認を求めます。',
        },
        {
          title: 'デバイス間は暗号化。',
          body: 'デバイス間の接続は、オープンソースのネットワークライブラリであるirohによってエンドツーエンドで暗号化されます。接続したデバイスはServerのモデルを使えますが、そのマシン上のファイルにアクセスすることはできません。',
        },
        {
          title: '手持ちのモデルも使える。',
          body: '手元にあるGGUFファイルを、ドライブやファイル共有からインポートできます。Hearthscale Serverのランタイムが対応するモデルなら、どれでも使えます。',
        },
        {
          title: '推論と操作は分離。',
          body: 'Serverが提供するのはモデルだけです。ファイル、プロセス、認証情報へのアクセスは一切与えません。アプリやエージェントは、一人ひとりのデバイス上のサンドボックス内で、本人が設定した権限レベルで動作します。',
        },
      ],
      faqNote: 'エアギャップ環境・閉域網のAIに関するよくある質問。',
      faq: [
        {
          question: 'インターネット接続が必要なのはどんなときですか？',
          answer:
            'Hearthscaleのインストールと、モデル、アプリ、アップデートのダウンロードです。それ以降は、接続なしで使えます。',
        },
        {
          question: 'インターネットがない環境で、デバイスはどうやってServerを見つけるのですか？',
          answer:
            '同じネットワーク内では、Hearthscaleはローカル検出（mDNS）でServerを見つけ、直接接続します。アカウントもインターネット接続も必要ありません。',
        },
        {
          question: 'Hearthscaleは利用状況データを送信しますか？',
          answer:
            '初期設定では、アプリとServerは、インターネットに接続しているときに利用状況データを送信します。会話、プロンプト、ファイルが含まれることはなく、Settings → Privacyでオフにできます。',
        },
        {
          question: '画面のないマシンでServerを動かせますか？',
          answer:
            'はい。LinuxやWindowsではコマンドラインからHearthscale Serverをインストールできるほか、Dockerで動かすこともできます。',
        },
        {
          question: 'Enterpriseライセンスの料金はいくらですか？',
          answer:
            '早期アクセスは、仕事での利用も含めて無料です。Enterpriseライセンスは今後提供予定で、料金は1ユーザーあたり月額20 USD、または年額200 USDです。',
        },
      ],
    },
  },
};

export default messages;
