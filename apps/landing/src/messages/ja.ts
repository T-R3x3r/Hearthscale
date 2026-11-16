import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - PC向けの無料ローカルAIアプリ',
      description:
        'Windows・Linux向けの無料ローカルAIアプリ。開発者だけでなく、誰もが使えます。ローカルLLMをはじめ、音声、画像、動画、音楽のモデルを自分のデバイスでプライベートに。',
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
      title: 'オンプレミスで動く法人向け生成AI - Hearthscale',
      description:
        '法人向けのプライベートLLMとAIアプリを、自社のハードウェアで。1台のServerでチーム全体にモデルを提供でき、ネット接続の有無は問いません。1ユーザーあたり月額20 USD。',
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
      title: 'PCで使えるオフラインAIアプリ - Hearthscale',
      description:
        'ネット接続なしでAIを使えます。Hearthscaleは、チャット、音声、画像、動画、音楽のモデルを自分のデバイスで実行します。Windows・Linux対応で無料です。',
    },
    private: {
      title: 'ローカルで動くプライベートAIチャット - Hearthscale',
      description:
        'チャット、音声、画像、音楽に使えるプライベートAI。モデルは自分のデバイスで動き、会話やファイルもデバイスの外に出ません。無料、アカウント不要。',
    },
    airGapped: {
      title: '閉域網・エアギャップ環境のAIとLLM - Hearthscale',
      description:
        'エアギャップ環境やオンプレミスの閉域網で使えるAI。Hearthscaleはインターネット接続なしで動作し、1台のServerでチーム全体にモデルを提供できます。',
    },
    server: {
      title: 'すべてのデバイスで使える自宅AIサーバー - Hearthscale',
      description:
        '1台のデバイスでAIモデルを動かし、ほかのすべてのデバイスから使えます。無料のセルフホスト型LLMサーバーで、エンドツーエンドで暗号化。ポート開放も不要です。',
    },
    agent: {
      title: 'PCで動くローカルAIエージェント - Hearthscale',
      description:
        'Ashは、PCで使える無料のローカルAIエージェント兼パーソナルアシスタントです。ファイル、文書、コードの作業を、自分のPC上のモデルでAshに任せられます。',
    },
    dictation: {
      title: 'PCで使えるオフライン音声入力ソフト - Hearthscale',
      description:
        'Windows・Linuxで使える音声入力。キーを押しながら話すと、どのソフトにも整った文章が入ります。音声からテキストへの変換は自分のデバイスで。無料、アカウント不要。',
    },
    meetingNotes: {
      title: 'ボット不要の無料AI議事録アプリ - Hearthscale',
      description:
        'ボット不要のAI議事録アプリ。通話の双方の発言をリアルタイムで文字起こしし、わかりやすい議事録に。自分のデバイスで動作し、Windows・Linuxで無料で使えます。',
    },
    imageGenerator: {
      title: 'PCで動くローカル画像生成AI - Hearthscale',
      description:
        'Image studioとFLUX、Qwen-Image、Stable Diffusionなどのモデルで、自分のPCで画像を生成・編集。無料、オフライン、アカウント不要。',
    },
    musicGenerator: {
      title: 'PCで使える無料の音楽生成AI - Hearthscale',
      description:
        'Music studioなら、短い言葉から曲を作り、トラック上でミックスし、どんな曲もステムに分離できます。Windows・Linuxで、無料かつオフラインで使えます。',
    },
    files: {
      title: 'PDFや文書にAIで質問（オフライン） - Hearthscale',
      description:
        'PDF、Word、Excel、PowerPointのファイルについて、自分のデバイスでAIに質問できます。回答にはファイル名とページが示されます。無料でプライベート。',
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
        question: 'ローカルAIとは何ですか？',
        answer:
          'ローカルAIとは、企業のサーバーではなく、自分のデバイスで動くAIモデルのことです。プロンプトやファイルは手元にとどまり、モデルはインターネットに接続しなくても使えます。ローカルモデルのダウンロードと実行はHearthscale Serverが行い、お使いのデバイスで動かせるモデルも表示されます。',
      },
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
  landingApp: 'Marketplaceで{0}を見る',
  sources: '出典',
  footer: {
    product: '製品',
    server: 'Hearthscale Server',
    models: 'モデル',
    uses: '活用例',
    dictation: '音声入力',
    meetingNotes: 'AI議事録',
    imageGenerator: '画像生成AI',
    musicGenerator: '音楽生成AI',
    agent: 'ローカルAIエージェント',
    files: 'ファイルにAIで質問',
    offline: 'オフラインAI',
    private: 'プライベートAI',
    airGapped: '閉域網向けAI',
    compare: '比較',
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
    points: [
      {
        title: 'チーム全体で使えるプライベートLLM。',
        body: '最も高性能なマシンでHearthscale Serverを動かせば、Hearthscaleを入れたすべてのWindows PCやLinux PCから、そのモデルを使えます。一人ひとりがAshやほかのアプリをローカルモデルで使い、クラウドサービスに何かが送られるのは、クラウドサービスを追加した場合だけです。',
      },
      {
        title: 'オンプレミスで、ネット接続の有無を問わず。',
        body: '同じネットワーク内では、各PCがローカル検出でServerを見つけて直接接続するため、アカウントもインターネット接続も必要ありません。別のネットワークからは、ServerのエンドポイントIDを使って接続します。',
      },
      {
        title: 'デバイスごとに、暗号化と承認。',
        body: '接続はirohによってエンドツーエンドで暗号化され、新しいデバイスが接続する前には、毎回Serverが確認を求めます。接続したデバイスはモデルを使えますが、Serverを動かしているマシンのファイル、プロセス、認証情報にアクセスすることはできません。',
      },
      {
        title: 'データは社内に。',
        body: 'ローカルモデルを使えば、プロンプト、ファイル、録音は自分たちのデバイスにとどまり、私たちがそれを目にすることはありません。利用状況データにコンテンツは含まれず、デバイスごとにSettings → Privacyでオフにできます。',
      },
      {
        title: '導入方法は自由に。',
        body: '各デスクトップPCにはインストーラーを、画面のないサーバーにはコマンド1行のインストールを使えます。Dockerイメージは、NVIDIA、AMD、Intelのグラフィックボードで使えます。',
      },
      {
        title: 'すべてのアプリをサンドボックスで。',
        body: 'エージェントやアプリは、一人ひとりのPC上のサンドボックス内で動作します。アクセスできるのは本人が許可したフォルダーだけで、アプリごとに設定した権限レベルに従います。',
      },
    ],
    faqNote: '法人向けHearthscaleに関するよくある質問。',
    faq: [
      {
        question: 'インターネットに接続せず、オンプレミスでHearthscaleを運用できますか？',
        answer:
          'はい。Hearthscaleをインストールし、ランタイムをダウンロードするために、接続した状態でHearthscale Serverを一度起動してから、モデルをダウンロードします。それ以降はインターネットが必要な処理は何もなく、同じネットワーク内のPCはローカル検出でServerを見つけます。',
      },
      {
        question: 'どのモデルを使えますか？',
        answer:
          'Hearthscale Serverのランタイムが対応するモデルなら、Hugging Faceのものでも手元のファイルでも使えます。QwenやGemmaなどのチャットモデルのほか、文字起こし、音声合成、画像、音楽のモデルもあります。',
      },
      {
        question: 'HearthscaleはGDPRに準拠していますか？',
        answer:
          '準拠しているかどうかは、組織でのHearthscaleの使い方によって異なります。ローカルモデルを使えば、プロンプト、ファイル、録音は自分たちのデバイスにとどまり、私たちがそれを受け取ることはありません。利用状況データにコンテンツは含まれず、デバイスごとにSettings → Privacyでオフにできます。',
      },
      {
        question: 'HearthscaleはMacで使えますか？',
        answer:
          '現時点では使えません。Hearthscaleは、64ビット版のWindows 10・11とLinuxで動作します。macOS版は今後公開予定です。',
      },
      {
        question: 'Enterpriseライセンスの料金はいくらですか？',
        answer:
          '早期アクセスは、仕事での利用も含めて無料です。Enterpriseライセンスは今後提供予定で、料金は1ユーザーあたり月額20 USD、または年額200 USDです。',
      },
    ],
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
      h1: 'PCで使えるオフラインAI。',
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
          question: 'ChatGPTはオフラインで使えますか？',
          answer:
            'いいえ。ChatGPTはOpenAIのサーバーで動いているため、インターネット接続が必要です。Hearthscaleなら、自分のPCで動くQwenやGemmaなどのモデルと、接続なしでチャットできます。',
        },
        {
          question: 'インターネット接続が必要なのはどんなときですか？',
          answer:
            'Hearthscaleのインストールと初回の起動、そしてモデル、アプリ、アップデートのダウンロードです。Webの閲覧、コネクタ、クラウドサービスにも接続が必要です。',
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
      h1: 'プライベートAIチャットを、自分のデバイスで。',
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
          question: 'ローカルAIは安全ですか？',
          answer:
            'データはデバイスの中にとどまり、アプリができることはHearthscaleが制限します。すべてのアプリはサンドボックス内で動作し、許可したファイルやフォルダーにしかアクセスできません。権限レベルもアプリごとに設定できます。Serverのモデルを使うデバイスが、Serverを動かしているマシンのファイルにアクセスすることはできません。',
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
            'Hearthscaleのインストール、ハードウェアに合ったランタイムをダウンロードするHearthscale Serverの初回起動、そしてモデル、アプリ、アップデートのダウンロードです。それ以降は、接続なしで使えます。',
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
    server: {
      h1: 'すべてのデバイスで使える、自宅のAIサーバー。',
      lead: [
        '最も高性能なデバイスでAIモデルを動かし、ほかのすべてのデバイスから使えます。',
        '無料で、エンドツーエンドで暗号化。ポート開放も不要です。',
      ],
      points: [
        {
          title: 'ポート開放は不要。',
          body: 'デバイスはエンドツーエンドの暗号化でServerに接続するため、送信した内容を読めるのはその2台のデバイスだけです。ルーターのポートを開放する必要はありません。自宅では、デバイスがローカルネットワーク上でServerを見つけるので、アカウントもインターネット接続も必要ありません。それ以外の場所からは、公開リレーを経由して接続します。リレーは、通過する内容を読み取れません。',
        },
        {
          title: '新しいデバイスは、すべて承認制。',
          body: 'Hearthscaleアカウントにサインインしたデバイスは、ブラウザで一度承認すれば、あとは何も設定せずにServerを使えます。それ以外のデバイスは、まず許可を求める必要があります。Serverのウインドウにデバイス名とIDの先頭と末尾が表示されるので、AllowかDenyを選びます。Revokeを選ぶと、そのデバイスのアクセスはすぐに終了します。',
        },
        {
          title: '共有するのはモデルだけ。',
          body: '接続したデバイスにできるのは、Serverのモデルを一覧表示し、プロンプトを送ることです。Serverを動かしているデバイスのファイル、コマンド、パスワードなどの認証情報にはアクセスできません。アプリと、そのエージェントが使うツールは、常に作業中のデバイスで動作します。',
        },
        {
          title: 'あらゆる種類のモデルを、1か所に。',
          body: 'Hearthscale Serverは、すべてのアプリのためにモデルをダウンロードし、読み込んで実行します。チャット、画像認識、文字起こし、音声合成、画像、音楽、動画のモデルに対応しています。ExploreではHugging Faceを検索でき、各ファイルがグラフィックボードに収まるかどうかが表示されます。ランタイム（モデルを実行するプログラム）は、ハードウェアに合ったビルドをServerがインストールします。',
        },
        {
          title: '画面のない自宅サーバーでも。',
          body: 'LinuxやWindowsでは、コマンド1つでServerとターミナルコマンドのhearthdがインストールされます。hearthdでは、サインインのたびにServerを起動するように設定することもできます。自宅サーバーやNASでは、DockerでServerを動かせます。NVIDIA、AMD、Intelのグラフィックボードでも、CPUだけでも動作します。設定はブラウザで一度行うだけです。',
        },
        {
          title: 'どのデバイスからでも管理。',
          body: 'ノートPCのHearthscaleで、自宅サーバーのServerウインドウを開けます。Serverを動かしているデバイスのウインドウと同じように、モデルのダウンロード、読み込み、削除や、ランタイムのビルドの変更ができます。ほかのデバイスのアプリがモデルを必要とするときも、Serverウインドウでリクエストを承認するまで、何もダウンロードされません。',
        },
      ],
      steps: {
        title: '自宅AIサーバーを構築する。',
        items: [
          {
            title: 'Serverをインストール。',
            body: '最も高性能なグラフィックボードと最も多くのメモリを搭載したデバイスに、HearthscaleかHearthscale Server単体をインストールします。画面のないデバイスでは、コマンド1行のインストールかDockerを使います。初回の起動時にこのデバイス用のランタイムをダウンロードするため、一度だけインターネット接続が必要です。',
          },
          {
            title: 'モデルをダウンロード。',
            body: 'ServerウインドウでExploreを開きます。Recommendedでは、このデバイス向けのモデルが先に表示されます。モデルとファイルを選び、Downloadを選びます。',
          },
          {
            title: 'ほかのデバイスを接続。',
            body: '各デバイスで同じHearthscaleアカウントにサインインするか、Settings → Providers → Add a deviceでServerを追加し、Server側でAllowを選びます。モデルの選択メニューでは、Serverのモデルに「On」とデバイス名が表示されます（例：On homelab）。',
          },
        ],
      },
      faqNote: 'Hearthscale Serverに関するよくある質問。',
      faq: [
        {
          question: '自宅AIサーバーとは何ですか？',
          answer:
            '自宅AIサーバーとは、自宅に置いて、ほかのデバイスのためにAIモデルを動かすデバイスのことです。これにより、ノートPCでも、単体では動かせない大きなモデルを使えます。セルフホスト型のLLMサーバーとも呼ばれます。LLM（大規模言語モデル）は、チャットに使われる種類のモデルです。Hearthscaleなら、Hearthscale Serverを入れた64ビットのWindowsまたはLinuxのデバイスであれば、高性能なグラフィックボードを搭載したデスクトップPCでも、ミニPCでも、NASでも自宅AIサーバーになります。',
        },
        {
          question: 'ローカルLLMを別のPCから使うには？',
          answer:
            'もう一方のPCにHearthscaleをインストールします。両方で同じHearthscaleアカウントにサインインするか、ServerウインドウにあるエンドポイントIDでServerを追加し、Serverウインドウで新しいデバイスを許可します。あとは会話でServerのモデルを選べば、Serverから返答が届きます。',
        },
        {
          question: '外出先から自宅AIサーバーを使えますか？',
          answer:
            'はい。アカウントに登録されたデバイスなら、どのネットワークからでもServerに接続できます。ポート開放もVPNの設定も必要ありません。アカウントにないデバイスには、ServerウインドウのAPI & accessにあるServerのエンドポイントID（アドレスと鍵を1つにまとめたもの）が必要です。Serverを動かすデバイスは、電源を入れたまま、スリープさせずに、ネットワークにつないでおく必要があります。',
        },
        {
          question: 'ServerにはローカルLLMのAPIがありますか？',
          answer:
            'はい。Serverを動かしているデバイス上のほかのプログラムは、API & accessのトークンを使って、OpenAI互換API（http://127.0.0.1:7283/v1）からモデルを使えます。このアドレスはそのデバイス上でしか使えないため、ほかのデバイスはHearthscaleを通じてServerを使います。APIが提供するのはChat Completionsで、OpenAIのResponses APIには対応していません。',
        },
        {
          question: 'ServerはDockerで動かせますか？',
          answer:
            'はい。hearthscale/serverイメージは64ビットのx86（x64）デバイスで動作し、モデルと設定を1つのボリュームに保存します。NVIDIAのグラフィックボードを使う場合はホストにNVIDIA Container Toolkitをインストールし、AMDやIntelの場合はコンテナに/dev/driを渡します。グラフィックボードがない場合、モデルはCPUで動作します。',
        },
        {
          question: '自宅AIサーバーには、どんなスペックが必要ですか？',
          answer:
            '電源を入れたままにできる、Windows 10または11、あるいはLinuxを搭載した64ビットのデバイスが必要です。スリープ中のデバイスは応答できません。グラフィックボードのメモリが多いほど、より大きなモデルを載せられます。Exploreでは、ダウンロードする前に各ファイルが収まるかどうかを確認できます。グラフィックボードがない場合、モデルはCPUで動作します。',
        },
        {
          question: 'Hearthscale ServerはMacで使えますか？',
          answer:
            '現時点では使えません。Hearthscale Serverは、64ビット版のWindows 10・11とLinuxで動作します。',
        },
        {
          question: 'Hearthscale Serverは無料ですか？',
          answer:
            'はい。Hearthscaleと同じく無料で、アカウントも必要ありません。早期アクセス期間中は、仕事での利用も無料です。',
        },
      ],
    },
    agent: {
      h1: 'PCで動く、ローカルAIエージェント。',
      lead: [
        '無料のAIエージェントAshに、ファイルや文書、コードの作業を任せられます。',
        '自分のPC上のモデルで、プライベートに。',
      ],
      points: [
        {
          title: 'ローカルで動くAIエージェント。',
          body: 'Ashが使うのは、ファイルの読み取りやコマンドの実行などのツールを使えるチャットモデルです。モデルはこのPCでも、Hearthscale Serverを入れた別のデバイスでも動かせます。ローカルモデルなら、プロンプトとファイルは自分のデバイスにとどまり、インターネットに接続せずに作業できます。接続が必要なのは、Webリサーチとオンラインサービスへのコネクタだけです。',
        },
        {
          title: 'ファイルや数字について質問。',
          body: 'Ashは、ホームフォルダーと、会話に添付したフォルダーにあるファイルを読み取ります。合計、平均、グラフが必要なときは、CSVファイルやスプレッドシートを読み取る短いPythonプログラムを書き、その数字を、対象期間と元になった行数とともに示します。たとえば「先月の食料品代はいくら？　データはダウンロードフォルダーに書き出してあります」と頼んでみてください。',
        },
        {
          title: '書類を作り、フォルダーを整理。',
          body: 'Word、Excel、PowerPointのファイルを頼むと、Ashが作成し、保存したファイルを読み直して依頼どおりかを確認します。フォルダーの整理では、ファイルを種類ごとに分け、内容から重複を見つけ、最後にファイル数を数えて、なくなったファイルがないことを確かめます。重複したファイルは、指示しない限り削除されません。たとえば「ダウンロードフォルダーの請求書を、『請求書』という名前のフォルダーにまとめて」と頼んでみてください。',
        },
        {
          title: '出典付きでWebをリサーチ。',
          body: 'Ashと一緒にインストールされるBrowserアプリを使うと、1つの質問が2〜5個の小さな質問に分けられ、それぞれについてAshがWebページを読みます。レポートに残るのは、根拠となる引用がAshの読んだページに実際にある結果だけで、各結果にはそのページへのリンクが付きます。たとえば「ラジエーター暖房の古い家で、ヒートポンプがどのくらい効果的か調べて」と頼んでみてください。',
        },
        {
          title: 'ローカルのコーディングエージェント。',
          body: 'リポジトリのフォルダーへの読み書きアクセスをAshに与え、変更内容とその確認方法を伝えます。変更はDiffで確認でき、行にコメントを付けて次のメッセージに含められます。会話の隣のTerminalでは、自分でコマンドを実行できます。たとえば「リクエストのタイムアウトを設定している箇所を見つけて、エラーメッセージを改善し、変更したファイルを見せて」と頼んでみてください。',
        },
        {
          title: 'サンドボックスと、選べる権限レベル。',
          body: 'コマンドはサンドボックス内で実行され、Ashが作業するフォルダーの外には及びません。インストール直後の設定であるSupervisedでは、許可した範囲を超える操作の前に、毎回Ashが確認を求めます。Autoでは、その操作が審査され、通らなかったものは拒否されます。Full accessでは、そのまま実行されます。',
        },
      ],
      steps: {
        title: 'インストールから最初のタスクまで。',
        items: [
          {
            title: 'Hearthscaleをインストール。',
            body: 'Windows版またはLinux版のHearthscaleをダウンロードし、最初の手順に従います。セットアップで推奨モデルが表示されたらダウンロードします。あとからモデルの選択メニューでダウンロードすることもできます。',
          },
          {
            title: 'Ashをインストール。',
            body: 'レールでMarketplaceを選び、Ashを開いてInstallを選びます。Webリサーチ用のBrowserがAshと一緒にインストールされます。不要な場合は、インストールカードでオフにしてください。',
          },
          {
            title: 'Ashにタスクを頼む。',
            body: '入力欄の右下でモデルを選び、依頼を入力してEnterキーを押します。まずは「米、ほうれん草、レモン、ひよこ豆を使った夕食を3日分考えて」のように、結果を確かめやすいタスクから始めてみてください。',
          },
        ],
      },
      faqNote: 'AshとローカルAIエージェントに関するよくある質問。',
      faq: [
        {
          question: 'Windowsで使える無料のAIエージェントはありますか？',
          answer:
            'はい。AshはHearthscaleやほかのHearthscale製アプリと同じく無料で、Windows 10・11とLinuxで動作します。アカウントは不要で、早期アクセスは仕事での利用も含めて誰でも無料です。',
        },
        {
          question: 'Ashではどのモデルを使えますか？',
          answer:
            'ツールを使えるチャットモデルなら、どれでも使えます。このPC上のモデル、Hearthscale Serverを入れた別のデバイスのモデル、OllamaやLM Studioのモデル、追加したクラウドサービスのモデルに対応しています。ServerウインドウのExploreでは、各モデルのアイコンでツールを使えるかどうかがわかります。クラウドサービスを使う場合、送信した内容はそのサービスに渡ります。',
        },
        {
          question: 'ローカルAIエージェントを動かすには何が必要ですか？',
          answer:
            'Windows 10または11、あるいはLinuxを搭載した64ビットのPCが必要です。グラフィックボードは必須ではありませんが、あると返答が速くなります。Windowsでコマンドのサンドボックスを使うには、2026年8月以降の更新プログラムを適用したWindows 11 24H2が必要です。それより古いバージョンでは、Settings → PermissionsにNot enforcedと表示され、コマンドはユーザー自身の権限で実行されます。',
        },
        {
          question: 'Ashはオフラインでも使えますか？',
          answer:
            'はい、ローカルモデルを使えば。ファイル、数字、文書、コードについては、インターネットに接続しなくても質問できます。Webリサーチのほか、オンラインサービスへのコネクタやクラウドモデルには接続が必要です。',
        },
        {
          question: 'Ashはマウスやほかのプログラムを操作できますか？',
          answer:
            'いいえ。Ashがマウスを動かしたり、ほかのプログラムのウインドウを操作したりすることはありません。Ashが使うのは、ファイル、サンドボックス内のコマンド、そしてBrowserアプリです。Browserでは、会話の隣に開けるタブの中で、AshがWebページをクリックしたり、文字を入力したりできます。',
        },
        {
          question: 'AshはMacで使えますか？',
          answer:
            '現時点では使えません。HearthscaleとAshは、64ビット版のWindows 10・11とLinuxで動作します。',
        },
        {
          question: 'Ashにタスクを定期的に実行させられますか？',
          answer:
            'はい。無料のSchedulesアプリを使えば可能です。会話で「毎週金曜日の17時に、ドキュメントフォルダーのメモから未完了のタスクを一覧にして」のように頼むか、Schedulesでタスクを作成します。タスクは、Hearthscaleが起動している間なら、ウインドウを閉じていても実行されます。',
        },
        {
          question: 'Ashは会話をまたいで内容を覚えていますか？',
          answer:
            'はい、プロジェクトの中であれば。Ashはプロジェクトでの作業についてメモを残し、そのプロジェクトの各会話の始めにメモを読みます。メモの確認、編集、オフはSettings → Memoryで行えます。',
        },
      ],
    },
    dictation: {
      h1: 'オフラインで使える音声入力。',
      lead: [
        'キーを押しながら話すと、入力中の場所に文字が入ります。',
        'Windows・Linux向けの無料の音声入力を、自分のデバイスで。',
      ],
      points: [
        {
          title: 'どのソフトでも、話して入力。',
          body: '文書、メール、チャット、ターミナルで、Ctrl+Shift+Spaceを押しながら話します。キーを離すと、入力していた場所に文字が入ります。ストリーミング対応の音声モデルなら、話している間に文字が表示されます。Settingsでは、ほかのキーや、右Ctrlのような単独のキーも選べます。',
        },
        {
          title: 'オフラインで、音声をテキストに。',
          body: 'Hearthscale Serverが音声モデルを自分のデバイスで実行するため、インターネットに接続しなくても音声入力できます。音声は、次のテキストが表示されるまでメモリ上にとどまります。クラウドのモデルが使われるのは、Dictationにクラウドのモデルを選んだ場合だけです。',
        },
        {
          title: '書き起こしそのままではなく、整った文章に。',
          body: 'Clean upは、デバイス上のチャットモデルを使って、つなぎ言葉や言いよどみを取り除き、最後に言い直した内容を残し、句読点を整えます。文体は、チャット、メール、コーディングツールなど、入力先のソフトに合わせて変わります。チャットモデルがなくても、「えー」「あー」のような音は取り除かれます。',
        },
        {
          title: '名前や用語も、正しい表記で。',
          body: 'よく話す名前や用語を辞書に追加できます。何度も誤って変換される言葉には、「Parakeet = para keet」のような行を書き込みます。翻訳機能のある音声モデルなら、Translate to Englishで、どの言語の音声からも英語のテキストを得られます。',
        },
        {
          title: '音声モデルを選ぶ。',
          body: '言語を選ぶと、WhisperやParakeetなど、その言語に対応した音声モデルが一覧に表示されます。各行には、誤りの少なさを示すAからFの評価と、基準となるハードウェアで30秒の音声の処理にかかった時間が表示されます。Get more modelsを選ぶと、選んだ言語の音声モデルを表示した状態でHearthscale Serverが開きます。',
        },
        {
          title: 'Linuxでの音声入力。',
          body: 'DictationはX11とWaylandで動作します。初回は、Hearthscaleにキーボードへのアクセスを許可するため、パスワードを入力します。テキストはクリップボードを経由して入力され、クリップボードの内容は少しあとに元に戻ります。ターミナルでは、何も入力されない右Ctrlやマウスボタンをキーにすると便利です。',
        },
      ],
      steps: {
        title: '3つのステップで、音声入力を始める。',
        items: [
          {
            title: 'Hearthscaleをインストール。',
            body: 'Windows 10・11版またはLinux版のHearthscaleをダウンロードします。無料でアカウントも不要です。音声モデルを実行するHearthscale Serverも付属しています。',
          },
          {
            title: 'Dictationをインストール。',
            body: 'HearthscaleでMarketplaceを開き、Dictationを選んでInstallを選びます。Dictationは無料で、開くウインドウはありません。キー操作はどのソフトでも使えます。',
          },
          {
            title: 'モデルをダウンロードして話す。',
            body: '最初の案内で表示される、使う言語向けの音声モデルをダウンロードします。必要なら、文章を整えるためのチャットモデルもダウンロードします。あとはCtrl+Shift+Spaceを押しながら話し、キーを離すだけです。',
          },
        ],
      },
      compare: {
        title: 'Dictationとほかの音声入力の比較。',
        note: '各社の公式ページをもとに、2026年11月16日に確認した内容です。音声入力はWindowsに標準で付属し、Wispr FlowはMacやスマートフォンでも使えます。Dragonでは、音声でPCを操作することもできます。',
        columns: ['Dictation', 'Windowsの音声入力', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: '音声を文字に変換する場所',
            cells: ['自分のデバイス上', 'Microsoftのオンラインサービス', 'Wisprのクラウド', 'PC上'],
          },
          {
            label: 'インターネット接続がない場合',
            cells: ['使える', '使えない', '使えない', 'アクティベーション後は使える'],
          },
          {
            label: '対応OS',
            cells: ['Windows・Linux', 'Windows', 'Mac・Windows・iPhone・Android', 'Windows'],
          },
          {
            label: '価格',
            cells: [
              '無料',
              'Windowsに付属',
              '無料（週あたりの単語数に上限あり）、または月額15 USD',
              '有料ライセンス',
            ],
          },
          {
            label: '音声コマンド',
            cells: [
              'なし',
              '「delete that」などの編集',
              'Proでは選択したテキストを書き換え',
              'あらゆるソフトで使えるコマンドとマクロ',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft：PCで音声入力を使う',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow：料金', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow：データ管理', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow：Command Modeの使い方',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance：Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance：Dragon Professional v16 データシート',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: '音声入力に関するよくある質問。',
      faq: [
        {
          question: 'Windowsで使える無料の音声入力ソフトはありますか？',
          answer:
            'はい。DictationもHearthscaleも無料で、アカウントも不要です。どちらも64ビット版のWindows 10・11とLinuxで動作します。',
        },
        {
          question: 'Windows 11で、音声入力をオフラインで使えますか？',
          answer:
            'Dictationなら使えます。音声モデルをダウンロードしたあとは、インターネット接続を切っても構いません。Windowsキー+Hで起動するWindowsの音声入力は、Microsoftのオンライン音声認識を使うため、接続が必要です。',
        },
        {
          question: 'PCで音声入力するには？',
          answer:
            'ワープロソフトからブラウザ、ターミナルまで、文字を入力できる場所ならどこでも、Ctrl+Shift+Spaceを押しながら話し、キーを離します。パスワード欄が読み取られることはなく、パスワード欄に向けて話した言葉はHistoryに残りません。',
        },
        {
          question: 'どの言語で音声入力できますか？',
          answer:
            '選んだ音声モデルが対応する言語で入力できます。Settings → Apps → DictationのModelsで言語を選ぶと、その言語に対応したモデルが一覧に表示されます。Hearthscaleアプリ自体の表示は英語です。',
        },
        {
          question: '音声入力にグラフィックボードは必要ですか？',
          answer:
            'いいえ。Hearthscale ServerはWhisperモデルをCPUで実行します。グラフィックボードがあると、チャットモデルで文章を整える処理が速くなります。',
        },
        {
          question: 'Waylandでも音声入力できますか？',
          answer:
            'はい。キー操作はX11でもWaylandでも同じです。Waylandでは前面のソフトを判別できないため、テキストの文体はそのソフトに合わせて調整されません。',
        },
        {
          question: '音声入力の履歴はどこに保存されますか？',
          answer:
            'お使いのデバイスです。Historyには入力した内容が1件ずつ保存され、あとからもう一度コピーできます。HistoryはSettingsかトレイアイコンから開きます。Keep historyをオフにすると、履歴は削除されます。',
        },
        {
          question: 'Mac版はありますか？',
          answer:
            '現時点ではありません。Hearthscaleは、64ビット版のWindows 10・11とLinuxに対応しています。',
        },
      ],
    },
    meetingNotes: {
      h1: 'ボットが参加しない、AI議事録。',
      lead: [
        '発言をその場で一言残らず文字に起こし、会議が終われば、わかりやすい議事録に。',
        '自分のデバイスで、Windows・Linuxに対応。無料で、アカウントも不要です。',
      ],
      points: [
        {
          title: 'ボット不要のAI議事録。',
          body: '通話の双方の音声は、マイクと、デバイスで再生される音から取り込まれます。会議には何も参加しないため、どの通話ソフトでも、会議室での打ち合わせでも使えます。通話ソフトがマイクを使い始めると、議事録を取るかどうかの確認が表示されます。',
        },
        {
          title: '会議の種類に合わせた議事録。',
          body: '話を聞きながらMy notesに短いメモを書き、終わったらStopを選びます。メモと文字起こしが、1on1や商談など、会議の種類ごとのセクションに沿った議事録になります。自分で書いた言葉はそのまま残り、追加された各行の後ろにある時刻を選ぶと、文字起こしのその場面が開きます。',
        },
        {
          title: '話者名付きの、リアルタイム文字起こし。',
          body: '発言はその場で1行ずつ表示され、誰がいつ話したかもわかります。話者に一度名前を付ければ、その人のすべての行に名前が付きます。声を聞き分けるには、話者分離（ダイアライゼーション）モデルと呼ばれる話者モデルが必要です。このモデルは任意です。',
        },
        {
          title: '1つの会議にも、すべての会議にも質問。',
          body: 'Askでは、1つの会議について、またはスタートページからすべての会議について質問できます。フォローアップのメールや次のアクションなど、よく使う依頼は保存しておき、/を入力して呼び出せます。Searchでは、タイトル、メモ、文字起こしから会議を検索できます。',
        },
        {
          title: '会議の録音を文字起こし。',
          body: '録音済みのファイルがある場合は、Transcribe a recordingを選んで音声ファイルを指定します。ほかの会議と同じように、文字起こしと議事録が付いた会議になります。',
        },
        {
          title: 'ローカルで、オフラインで文字起こし。',
          body: '文字起こしモデルとチャットモデルがデバイスにあれば、文字起こしにも議事録の作成にもインターネット接続は不要です。音声は保存されず、各会議はデバイス上のテキストファイル（Markdown）のフォルダーとして残ります。クラウドのモデルを選ばない限り、デバイスの外には何も出ません。',
        },
      ],
      steps: {
        title: '3つのステップで、最初の議事録を。',
        items: [
          {
            title: 'Hearthscaleを入手。',
            body: 'HearthscaleはWindows 10・11とLinuxに対応し、無料でアカウントも不要です。一緒にインストールされるHearthscale Serverが、モデルを実行します。',
          },
          {
            title: 'Meeting notesを追加。',
            body: 'MarketplaceからMeeting notesをインストールします。最初の案内に、お使いのデバイスに推奨される文字起こしモデルとチャットモデルが表示されるので、両方をダウンロードします。',
          },
          {
            title: '会議を録音。',
            body: 'レールからMeeting notesを開き、Recordを選びます。会議が終わったらStopを選ぶと、議事録が表示されます。',
          },
        ],
      },
      compare: {
        title: 'Meeting notesとほかのAI議事録ツールの比較。',
        note: '各社の公式ページをもとに、2026年11月16日に確認した内容です。Otter、Granola、FirefliesはMacやスマートフォンでも使え、チームで議事録を共有できます。',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'ボットなしで録音',
            cells: ['可', '可（デスクトップアプリ）', '可', '可（デスクトップアプリ）'],
          },
          {
            label: '音声を文字に変換する場所',
            cells: ['自分のデバイス上', 'クラウド', 'クラウド', 'クラウド'],
          },
          {
            label: 'インターネット接続がない場合',
            cells: [
              '使える',
              '録音でき、文字起こしは接続後',
              '文字起こしには接続が必要',
              '文字起こしには接続が必要',
            ],
          },
          {
            label: '対応OS',
            cells: [
              'Windows・Linux',
              'Mac・Windows・iPhone・Android・Chrome',
              'Mac・Windows・iPhone・Android',
              'Mac・Windows・iPhone・Android・Chrome',
            ],
          },
          {
            label: '無料プラン',
            cells: [
              '無料、時間の制限なし',
              '月300分、1会議30分まで',
              '30日より前の議事録は有料プランが必要',
              'AI要約に制限あり、保存は400分まで',
            ],
          },
          { label: 'アカウント', cells: ['不要', '必要', '必要', '必要'] },
        ],
        sources: [
          { label: 'Otter：料金', url: 'https://otter.ai/pricing' },
          { label: 'Otter：トップページ', url: 'https://otter.ai/' },
          { label: 'Otter：デスクトップアプリ', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otterヘルプ：オフラインで録音',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola：トップページ', url: 'https://www.granola.ai/' },
          { label: 'Granola：料金', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola：セキュリティ', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies：料金', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies：デスクトップアプリ', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies：デスクトップアプリの公開',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Firefliesガイド：モバイルアプリでのファイルのアップロード',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'AI議事録に関するよくある質問。',
      faq: [
        {
          question: '会議にボットが参加しますか？',
          answer:
            'いいえ。通話には何も参加しないため、ほかの参加者にボットや余分な参加者が見えることはありません。会議は自分のデバイスで録音されます。',
        },
        {
          question: 'Zoom、Microsoft Teams、Google Meetで使えますか？',
          answer:
            'はい。ブラウザ版でもアプリ版でも、そのほかの通話ソフトでも使えます。音声は通話サービスからではなく、自分のデバイスから取り込まれます。',
        },
        {
          question: '会議の録音に同意は必要ですか？',
          answer:
            '必ず確認してください。録音から議事録を作ることを全員に伝え、Recordを選ぶ前に同意を得てください。通話にボットが参加しないため、ほかの参加者には録音していることがわかりません。録音に関するルールは国によって異なります。',
        },
        {
          question: '患者や顧客との面談にも使えますか？',
          answer:
            'デバイス上のモデルを使えば、音声、文字起こし、議事録はそのデバイスにとどまり、音声は保存されません。自分の別のデバイスにあるモデルを使う場合、そのモデルが必要とするデータは、暗号化された接続でそのデバイスに送られます。クラウドのモデルを使う場合は、そのプロバイダーに送られます。利用状況データに会話やファイルが含まれることはなく、Settings → Privacyでオフにできます。',
        },
        {
          question: '無料で制限のないAI議事録ツールはありますか？',
          answer:
            'Meeting notesは無料で、アカウントも不要です。処理は自分のデバイスで行われるため、利用時間の制限も会議数の上限もありません。',
        },
        {
          question: 'どの言語を文字起こしできますか？',
          answer:
            '選んだ文字起こしモデルが対応する言語です。Settings → Apps → Meeting notesのModelsで言語を選び、その言語に対応したモデルを選びます。Hearthscale自体のメニューは英語です。',
        },
        {
          question: '使うには何が必要ですか？',
          answer:
            'Windows 10または11、あるいはLinuxを搭載した64ビットのPCが必要です。最初の案内に、お使いのデバイスに推奨されるモデルが表示されます。パラメータ数（モデルの大きさを表す指標）が約40億未満のチャットモデルでは、議事録が文字起こしの繰り返しになりがちです。デバイスで動かせるなら、より大きなモデルを選んでください。',
        },
        {
          question: 'Mac版はありますか？',
          answer:
            '現時点ではありません。HearthscaleとMeeting notesは、Windows 10・11とLinuxで動作します。',
        },
      ],
    },
    imageGenerator: {
      h1: 'ローカルAIで、画像を生成・編集。',
      lead: [
        '見たいものを言葉で書くと、自分のPCで画像が生成されます。',
        'Windows・Linuxで無料。クレジットもアカウントも不要です。',
      ],
      points: [
        {
          title: '短い言葉から、画像を。',
          body: '画像の内容を言葉で説明し、Makeを選びます。縦横比とサイズを選び、必要ならPhoto、Watercolour、Pixel artなどのスタイルを加えます。できた画像を少しだけ、または大きく変化させることも、似た画像をさらに作ることもできます。',
        },
        {
          title: '言葉で写真を編集。',
          body: '自分の写真や作成した画像を開き、季節や光の具合など、変えたい点を伝えます。一部だけを変えるときは、ブラシや四角形でその部分を指定し、そこに何を入れるかを伝えます。指定した部分の外側はそのまま残ります。Qwen-Image-EditやFLUX.1 Kontextなど編集用のモデルなら、ボタン1つで文字をすべて消すことも、背景を消すこともできます。画像を枠の外まで広げることも、より大きく鮮明な画像に拡大することもできます。',
        },
        {
          title: 'Stable DiffusionとFLUXをローカルで。',
          body: 'Hearthscale Serverは、Stable Diffusion、FLUX、Qwen-Image、Z-Imageなどの画像モデルファミリーに対応し、FLUX.3 Image KleinやQwen-Image 2.1といったモデルを実行できます。プロンプトの下にある選択メニューでモデルを選ぶことも、オープンモデルが共有されているサイトであるHugging FaceをServerから検索することもできます。同じプロンプトで2〜4個のモデルを並べて比較し、気に入ったモデルを選べます。',
        },
        {
          title: 'オフラインで使える画像生成AI。',
          body: '最初のダウンロードが終われば、Image studioにインターネット接続は必要ありません。入力した言葉や画像が送られるのは自分のHearthscale Serverだけで、クラウドサービスに送られることはありません。画像はImage studio専用のフォルダーに保存されます。',
        },
        {
          title: 'PCで動かせるモデルがわかる。',
          body: 'PCにとって大きすぎるモデルが推奨されることはありません。Serverでファイルをダウンロードする前に、その下のマークで、モデル全体がグラフィックボードに収まるか、一部だけが収まるか、あるいはファイルがPCには大きすぎる可能性があるかを確認できます。',
        },
        {
          title: '別のPCのグラフィックボードを使う。',
          body: '画像は、このPCか、このPCとペアリングしたHearthscale Serverで生成されます。ノートPCをデスクトップPCのServerとペアリングすれば、デスクトップPCのグラフィックボードを使って、ノートPCで画像を生成できます。その間の接続は、エンドツーエンドで暗号化されます。',
        },
      ],
      steps: {
        title: '3つのステップで、最初の1枚を。',
        items: [
          {
            title: 'Hearthscaleをインストール。',
            body: 'Windows 10・11版または64ビットLinux版のHearthscaleをダウンロードして開きます。Hearthscale Serverが付属しており、画像モデルを実行するプログラムもServerがインストールするため、セットアップ作業は必要ありません。初回の起動にはインターネット接続が必要です。',
          },
          {
            title: 'Image studioをインストール。',
            body: 'MarketplaceでImage studioを開き、Installを選びます。Image studioは無料で、アカウントも不要です。',
          },
          {
            title: 'モデルをダウンロードして、Makeを選ぶ。',
            body: 'Image studioを初めて開いたら、お使いのPCに推奨される画像モデルをダウンロードします。あとは見たいものを書いて、Makeを選びます。',
          },
        ],
      },
      faqNote: 'ローカルAIでの画像生成に関するよくある質問。',
      faq: [
        {
          question: 'この画像生成AIは無料ですか？',
          answer:
            'はい。HearthscaleとImage studioは無料で、アカウントも不要です。画像は自分のPCで生成されるため、購入するクレジットはなく、生成できる枚数にも制限はありません。',
        },
        {
          question: 'オフラインでAI画像を生成できますか？',
          answer:
            'はい。インターネット接続が必要なのは、HearthscaleとImage studioのインストールと、モデルのダウンロードのときだけです。そのあとは接続を切っても、画像の生成と編集を続けられます。',
        },
        {
          question: 'グラフィックボード（GPU）は必要ですか？',
          answer:
            'いいえ。ただし、あると画像の生成にかかる時間が短くなります。グラフィックボードがない場合、画像はCPUで生成されます。NVIDIAのグラフィックボードを搭載したWindowsでは、そのグラフィックボード向けの高速なビルドを、Serverがバックグラウンドでインストールします。',
        },
        {
          question: 'どの画像モデルを使えますか？',
          answer:
            'Stable Diffusion 1.x、2.x、XL、3、FLUX.1、FLUX.1 Kontext、FLUX.2、Qwen-Image、Qwen-Image-Edit、Z-Image Turboのほか、Hearthscale Serverで画像モデルを実行するプログラムであるstable-diffusion.cppが対応する、ほかのファミリーも使えます。テキストエンコーダーなど、各モデルに必要な追加ファイルはServerが見つけ、モデルと一緒にダウンロードします。',
        },
        {
          question: 'WindowsでStable Diffusionをローカルで動かすには？',
          answer:
            'HearthscaleとImage studioをインストールします。次に、Image studioのモデルの選択メニューでGet more modelsを選び、ServerでHugging FaceからStable Diffusionのモデルをダウンロードします。モデルを実行するプログラムはHearthscale Serverがインストールするため、手動でインストールするものはなく、ノードを組む必要もありません。.ckptファイルは読み込めないため、モデルの.safetensorsかGGUFのファイルを選んでください。',
        },
        {
          question: '生成した画像は商用利用できますか？',
          answer:
            '画像の生成に使ったモデルのライセンスによって異なります。商用利用を認めるライセンスもあれば、制限するライセンスもあります。モデルのライセンスが商用利用を制限している場合は、モデルの選択メニューにそのライセンス名が注記されます。画像を販売・公開する前に、Hugging Faceのモデルページでライセンスを確認してください。',
        },
        {
          question: 'LinuxやMacでも使えますか？',
          answer:
            'Linuxでは使えます。Macでは現時点では使えません。HearthscaleはWindows 10・11と64ビット版のLinuxで動作し、Image studioはその両方で使えます。ただし、Windows on Arm版では、画像、音楽、動画の機能がオフになっています。',
        },
      ],
    },
    musicGenerator: {
      h1: 'AIで作曲を、自分のPCで。',
      lead: [
        '作りたい曲を短い言葉で伝え、Music studioのトラックで仕上げます。',
        '無料でオフライン。アカウントも不要です。',
      ],
      points: [
        {
          title: '無料の作曲AI。',
          body: '曲のイメージを説明し、スタイルを選んでMakeを選びます。新しい曲は最大4テイクまで生成でき、それぞれを聴いて気に入ったものを残せます。ボーカル入りの曲なら、セクションごとに歌詞を書くか、Write lyricsでチャットモデルによる下書きを作成できます。',
        },
        {
          title: '曲のどの部分も変更。',
          body: 'クリップのスタイルを変えたり、一部の小節を作り直したり、曲を延長したり、楽器を追加したりできます。できることは音楽モデルごとに異なり、選んだモデルで使える機能だけが表示されます。チャットモデルがあれば、タイムラインの横に変更内容を入力することもでき、各変更は1回の操作で取り消せます。',
        },
        {
          title: 'トラックでミックス。',
          body: 'クリップの移動、ループ、トリミング、カット、フェードができ、トラックごとに音量とパンを設定できます。録音を読み込むことも、カウントイン付きでマイクから録音することもできます。クリップをスニペットとして保存すれば、別の曲にドロップしたとき、その曲のテンポとキーに合わせられます。曲はWAVファイルとして、またはトラックごとに個別のファイルとして書き出せます。',
        },
        {
          title: '曲をステムに分離。',
          body: 'WAV、MP3、FLAC、OGG、M4AのファイルをMusic studioにドロップし、クリップのメニューからSplit into stemsを選びます。ボーカル、ドラム、ベース、その他のパートがそれぞれ別のトラックに分かれるので、ボーカルだけをミュートしたり、ボーカルだけを書き出したりできます。分離は、Settings → AppsのMusic studioのページで選んだHTDemucsなどの分離モデルを使って自分のPCで行われ、時間の制限はありません。',
        },
        {
          title: 'ACE-Step 1.5などの音楽モデルを実行。',
          body: 'ACE-Step 1.5、Stable Audio 3、MiniMax Music 3などのモデルで曲を作れます。Makeの横の選択メニューでは、各モデルに必要なメモリ量を確認でき、まだPCにないモデルをダウンロードできます。',
        },
        {
          title: 'ローカルで動く音楽生成AI。',
          body: '曲は、自分のPCか、そのPCとペアリングしたHearthscale Serverの音楽モデルで作られ、クラウドサービスで作られることはありません。曲、バージョン、スニペットは、PC上のMusic studioのデータベースに保存されます。',
        },
      ],
      steps: {
        title: 'ゼロから、1曲を完成させるまで。',
        items: [
          {
            title: 'Hearthscaleをインストール。',
            body: 'Hearthscaleをダウンロードし、WindowsまたはLinuxのPCにインストールします。音楽モデルを実行するHearthscale Serverも付属しています。',
          },
          {
            title: 'Music studioをインストール。',
            body: 'MarketplaceでMusic studioを見つけ、Installを選びます。Music studioが開いたら、お使いのPCに推奨される音楽モデルのカードでDownloadを選びます。',
          },
          {
            title: '曲を説明して、Makeを選ぶ。',
            body: '「やわらかなピアノと雨音の、温かいローファイビート」のように短い言葉を入力し、スタイルを選んでMakeを選びます。気に入ったテイクを残したら、曲をミックスして書き出します。',
          },
        ],
      },
      compare: {
        title: 'Music studioとSunoの比較。',
        note: 'Sunoは、Macを含むブラウザと、iPhone・Android向けアプリで使えるオンラインサービスです。Music studioでは、曲は自分のPCで作られます。Sunoに関する情報は、2026年11月16日時点のsuno.comに基づいています。',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: '価格', cells: ['無料', '無料', '月額10 USD、または年額96 USD'] },
          { label: '曲数', cells: ['クレジットも上限もなし', '1日最大10曲', '月500曲'] },
          {
            label: '曲が作られる場所',
            cells: ['自分のPC', 'Sunoのオンラインサービス', 'Sunoのオンラインサービス'],
          },
          { label: 'オフラインでの利用', cells: ['可', '不可', '不可'] },
          {
            label: '使える環境',
            cells: ['Windows・Linux', 'ブラウザ・iPhone・Android', 'ブラウザ・iPhone・Android'],
          },
          {
            label: '商用利用',
            cells: ['モデルのライセンスによる', '不可', '可（ダウンロードした曲）'],
          },
          { label: 'ステム分離', cells: ['あり', 'なし', 'あり'] },
        ],
        sources: [
          { label: 'Suno：料金', url: 'https://suno.com/pricing' },
          { label: 'Suno：トップページとよくある質問', url: 'https://suno.com/' },
          { label: 'Suno：利用規約', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'ローカルAIでの音楽生成に関するよくある質問。',
      faq: [
        {
          question: 'この音楽生成AIは無料ですか？',
          answer:
            'はい。HearthscaleとMusic studioは無料で、アカウントも不要です。購入するクレジットはなく、作れる曲数を左右するのは、PCの処理にかかる時間だけです。',
        },
        {
          question: 'オフラインでAI音楽を作れますか？',
          answer:
            'はい。Hearthscale、Music studio、モデルをダウンロードしたあとは、インターネットに接続しなくても、曲の作成、変更、分離、ミックスができます。',
        },
        {
          question: 'ボーカル入りの曲も作れますか？',
          answer:
            'はい。歌声用に作られたモデルを使えば作れますが、PCによっては足りないほどのメモリが必要です。ボーカルのない曲にするには、Instrumentalをオンにします。',
        },
        {
          question: '作った曲は商用利用できますか？',
          answer:
            '音楽モデルのライセンスが認める範囲に限られます。ライセンスはモデルごとに異なり、商用利用が制限されているモデルには、モデルの選択メニューで印が付きます。曲を公開・販売する前に、Hugging Faceのモデルページでライセンスを確認してください。',
        },
        {
          question: '無料でオープンソースのSuno代替ツールはありますか？',
          answer:
            'Music studioは無料で、アプリのコードはMITライセンスのオープンソースです。曲は、オンラインサービスではなく自分のPCで、ACE-Step 1.5などのダウンロードした音楽モデルを使って作られます。Music studioとSunoの違いは、このページの比較表をご覧ください。',
        },
        {
          question: '無料のボーカル分離ツールとして使えますか？',
          answer:
            'はい。曲をステムに分離して、ボーカルだけを書き出したり、ボーカルをミュートして残りのパートに合わせて練習したりできます。Music studioは無料で、分離も何度でも無料です。時間や曲数の制限もありません。',
        },
        {
          question: '音楽を作るのにグラフィックボードは必要ですか？',
          answer:
            'いいえ。ただし、あると曲の生成にかかる時間が短くなります。Hearthscale Serverは、ACE-StepとStable Audio 3をaudio.cppで実行します。audio.cppは音楽モデル用のプログラムで、グラフィックボード向けのビルドとCPUだけで動くビルドがあります。',
        },
        {
          question: 'Music studioはMacで使えますか？',
          answer:
            '現時点では使えません。Music studioにはHearthscaleが必要で、HearthscaleはWindows 10・11と64ビット版のLinuxで動作します。Windows on Arm版では、音楽の機能はオフになっています。',
        },
      ],
    },
    files: {
      h1: '自分のデバイスで、文書についてAIとチャット。',
      lead: [
        'PDF、Wordファイル、スプレッドシートの内容を質問でき、回答ごとに根拠のページを確認できます。',
        '無料でプライベート。モデルをダウンロードすれば、オフラインで使えます。',
      ],
      points: [
        {
          title: 'ふだんの言葉で質問。',
          body: 'Hearthscaleに組み込まれたAI検索のFile searchにフォルダーを追加し、Hearthscaleの無料アシスタントであるAshに質問します。Ashはファイルを語句と意味の両方で検索し、質問に答える箇所を読んで、ファイル名とページを示します。たとえば「賃貸契約書には、ペットについて何と書いてある？」と聞いてみてください。',
        },
        {
          title: 'すべての回答に、出典を表示。',
          body: '各回答の下のSourcesに、Ashが読んだすべてのファイルが、ページごとのチップ付きで一覧表示されます。ページをクリックすると、会話の隣のFilesアプリでそのページが開くので、回答を自分で確かめられます。',
        },
        {
          title: 'PDF、Word、Excel、PowerPointなどに対応。',
          body: 'HearthscaleはPDF、Word、Excel、PowerPoint、OpenDocumentスプレッドシートのファイルと、MarkdownやCSVなどのテキストファイルの文字を読み取ります。スキャンしたページなど文字データのないページは、このPCのServerにある画像認識モデル（画像を読み取るモデル）で読み取ります。写真やそのほかのファイルは、名前、フォルダー、サイズ、日付で検索できます。',
        },
        {
          title: '1つのフォルダーから、PC全体まで。',
          body: 'フォルダーを1つ追加することも、このPCのすべての固定ドライブを追加することもできます。システムやプログラムのフォルダー、隠しファイル、パスワードやブラウザのプロファイルを保存するフォルダーは、Hearthscaleの対象外です。Ashが検索するのは、ホームフォルダー内の場所と、添付したフォルダーです。別のドライブにある場所を検索するには、Attach → Search inを選びます。',
        },
        {
          title: '設定不要で、意味から検索。',
          body: '埋め込みモデル（テキストを、その意味を表す数値に変換するモデル）を使うと、語句が完全に一致しなくても、内容から該当箇所を見つけられます。最初の場所を追加すると、Serverが推奨の埋め込みモデルをダウンロードします。グラフィックボードのあるデバイスでは、最適な箇所を上位に並べるリランクモデルもダウンロードします。データベースの設定もコードの記述も必要ありません。',
        },
      ],
      steps: {
        title: '最初の質問をしてみる。',
        items: [
          {
            title: 'HearthscaleとAshをインストール。',
            body: 'Windows版またはLinux版のHearthscaleをダウンロードします。レールのMarketplaceからAshをインストールし、入力欄でチャットモデルを選びます。',
          },
          {
            title: 'File searchにフォルダーを追加。',
            body: 'Settings → File searchを開き、Add → Folder…を選んでフォルダーを指定します。数分で語句による検索が使えるようになり、意味による検索もそのあとに続きます。',
          },
          {
            title: '質問して、出典を確認。',
            body: 'Ashとの会話を始めて質問します。回答の下のSourcesでページをクリックすると、ファイルのそのページを読めます。',
          },
        ],
      },
      faqNote: '文書についてのAIチャットに関するよくある質問。',
      faq: [
        {
          question: 'PDFの内容を、オフラインでAIに質問できますか？',
          answer:
            'はい。Ashとの会話にPDFを添付するか、PDFのあるフォルダーをFile searchに追加して質問します。ローカルモデルなら、PDFはデバイス上で1ページずつ読み取られ、どの段階でもインターネット接続は必要ありません。',
        },
        {
          question: 'ローカルRAGとは何ですか？',
          answer:
            'RAG（検索拡張生成）とは、まず質問に合う文書の箇所を検索し、その箇所をもとに回答を作成する仕組みです。ローカルRAGでは検索も回答も自分のデバイスで行うため、文書がオンラインサービスに送られることはありません。Hearthscaleでは、File searchが該当箇所を見つけ、Ashがそれをもとに回答します。',
        },
        {
          question: '文書がデバイスの外に出ることはありますか？',
          answer:
            'ローカルモデルを使う場合はありません。ファイルのテキストが送られるのは、このデバイスまたは自分の別のデバイスでモデルを動かしているServerだけで、デバイス間の接続は暗号化されます。Ashのモデルとしてクラウドサービスを選んだ場合は、Ashが読んだ箇所がそのサービスに送られます。',
        },
        {
          question: '読み取られないのはどんなファイルですか？',
          answer:
            '写真など文字データのないファイルは、写っている内容ではなく、名前、フォルダー、サイズ、日付で検索されます。OneDriveがオンラインにだけ保存しているファイルはダウンロードされず、200 MiBを超える文書と20 MiBを超えるテキストファイルはスキップされます。最後まで読み取れなかったファイルは、Settings → File searchに理由とともに一覧表示されます。',
        },
        {
          question: 'HearthscaleはローカルでNotebookLMの代わりになりますか？',
          answer:
            '自分のファイルについての質問なら、なります。NotebookLM（現在の名称はGemini Notebook）はオンラインサービスで、Googleアカウントにログインしてブラウザかモバイルアプリで使い、無料プランでは1つのノートブックに最大50個のソースを追加できます。Hearthscaleでは、File searchがフォルダー全体をその場所のまま、デバイス上で読み取ります。アカウントは必要ありません。Gemini Notebookには音声解説やマインドマップなど、ソースを活用する機能がより多くあり、Macでも使えますが、HearthscaleはまだMacに対応していません。',
        },
        {
          question: 'ファイルの読み取りには、どのくらい時間がかかりますか？',
          answer:
            '語句による検索は、フォルダーを追加して数分で使えるようになります。意味の処理にはもっと時間がかかり、グラフィックボードのないデバイスで大きなフォルダーを扱う場合は、数時間かかることもあります。エージェントが返答を書いている間と、デバイスがバッテリーで動作している間は、読み取りが一時停止します。各場所の読み取りの進み具合は、Settings → File searchのStatusで確認できます。',
        },
        {
          question: '1つのフォルダーだけを検索できますか？',
          answer:
            'はい。入力欄でAttach → Search inを選び、場所を選びます。その会話での検索は、All placesを選ぶまで、その場所だけが対象になります。',
        },
        {
          question: '無料ですか？',
          answer: 'はい。Hearthscale、File search、Ashは無料で、アカウントも必要ありません。',
        },
      ],
    },
  },
};

export default messages;
