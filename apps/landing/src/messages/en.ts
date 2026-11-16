/**
 * The site's words in English. Every other locale's file has the same keys
 * and the same list lengths. A number in braces is a place the page fills:
 * a name, a link or a mark. A page title stays under 60 characters and a
 * description under 160.
 */
export const en = {
  pages: {
    home: {
      title: 'Hearthscale - Local AI on your own device',
      description:
        'The local AI platform, built for everyone, not just developers. Text, voice, image, video and music models. Free, private, no setup needed.',
    },
    pricing: {
      title: 'Pricing - Hearthscale',
      description:
        'Hearthscale and its own apps are free, with no account needed. Early access is free for everyone; the Supporter plan and the Enterprise licence come later.',
    },
    download: {
      title: 'Download Hearthscale for Windows and Linux',
      description:
        'Hearthscale for Windows and Linux, Hearthscale Server, and one-line installs for machines with no desktop. Free. The macOS build is not released yet.',
    },
    enterprise: {
      title: 'Hearthscale for organisations - Private, on-premises AI',
      description:
        'Private, on-premises AI for organisations: local models on every desk, and the Enterprise licence at 20 USD per user a month or 200 USD per user a year.',
    },
    about: {
      title: 'About - Hearthscale',
      description:
        'What Hearthscale is: a free desktop app for running AI models on your own device, and the platform for the apps and agents that use them.',
    },
    contact: {
      title: 'Contact - Hearthscale',
      description: 'How to reach Hearthscale.',
    },
    offline: {
      title: 'Offline AI on your own device - Hearthscale',
      description:
        'Use AI with no internet connection. Hearthscale runs chat, voice, image, video and music models on your own device. Free, for Windows and Linux.',
    },
    private: {
      title: 'Private AI on your own device - Hearthscale',
      description:
        'Private AI for chat, voice, pictures and music. Models run on your own device, and your conversations and files stay there. Free, no account needed.',
    },
    airGapped: {
      title: 'Air-gapped AI on your own hardware - Hearthscale',
      description:
        'AI for air-gapped and on-premises networks. Hearthscale works with no internet connection, and one Server serves models to a whole team.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'Site',
    openMenu: 'Open the menu',
    closeMenu: 'Close the menu',
    download: 'Download',
    pricing: 'Pricing',
    marketplace: 'Marketplace',
    resources: 'Resources',
    docs: 'Docs',
    changelog: 'Changelog',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Account',
  },
  get: {
    label: 'Get Hearthscale',
    // {0} is Windows, macOS or Linux.
    labelFor: 'Get Hearthscale for {0}',
    more: 'More platforms',
  },
  home: {
    h1: 'Own your Intelligence.',
    lead: [
      'The local AI platform, built for everyone, not just developers.',
      'Text, voice, image, video and music models. Free, private, no setup needed.',
    ],
    carousel: 'Apps at work',
    // Each slide: the app's name, the line under its picture, where each
    // number is the name of a model, and the words for a reader who cannot
    // see the picture.
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Make songs from a few words in Music studio, with music models like {0}, {1} and {2}.',
        alt: 'Music studio with a song made from a description, split into its drums and its other parts on their own tracks',
      },
      sideBySide: {
        app: 'Ash and the Browser',
        line: 'Put up to four apps side by side: click Split, or drag a tab to an edge. Ash works with the apps beside it; here it reads the Browser’s page with {0}.',
        alt: 'Ash and the Browser side by side: asked "where are these from? could I make them at home?", Ash answers from the Wikipedia page on pastel de nata that the Browser beside it shows',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Turn every meeting into a transcript and clear notes. Pick the models Meeting notes listens and writes with, such as {0} to listen and {1} to write.',
        alt: 'Meeting notes with the notes of a café opening meeting, written from its recording, beside the transcript of Tom and Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Create and edit pictures in Image studio. Try {0}, {1} or any other image model you install.',
        alt: 'Image studio with a picture of the Harbour Street Café made from a description, and the other pictures of the day',
      },
      ash: {
        app: 'Ash',
        line: 'Chat, plan and get work done on your files with Ash. It works with any chat model you choose: {0} and {1} on a PC with a graphics card, or {2} on an {3}.',
        alt: 'Ash with an opening-day checklist made from the notes in the Café opening folder, beside the projects and conversations',
      },
    },
    statement: ['Runs here.', 'Stays here.'],
    rows: {
      apps: {
        title: 'Apps, not a chat box.',
        body: 'Install apps from the Marketplace or build your own on top of local models: an AI notetaker for meetings, a music or video editor, an email client with AI built in. Apps make it easy to try open models of every kind, and your data stays private on your device.',
        alt: 'The Marketplace in the Hearthscale app: Music studio on a large cover, and the apps listed under it',
      },
      server: {
        title: 'Scale with Hearthscale Server.',
        body: 'Run Hearthscale Server on your most capable device, and every other device with Hearthscale can use the models there. Connections are end-to-end encrypted and work on a local network without internet access. A single device can serve models to an entire organisation.',
        alt: 'Hearthscale Server with models for chat, vision, transcription, music, embeddings, speech and image generation',
      },
      secure: {
        title: 'Secure by default.',
        body: 'Every app runs in a sandbox with access only to the files and folders you grant it. You set a permission level for each app, and on Auto, a classifier checks tool calls and blocks risky ones.',
        alt: 'Ash asked to turn the menu into a PDF: the sandbox holds a command that needs pypi.org to install reportlab, with the answers Not now and Allow',
      },
      yours: {
        title: 'Make it yours.',
        body: 'Customise Hearthscale with light and dark modes, colourways, themes and fonts. Create your own themes or download them from the Marketplace, for example to match an organisation’s corporate identity.',
        alt: 'The Appearance settings: the colour scheme, the themes Hearthscale, Compact and Cupertino, and the colourways',
      },
    },
    faqNote: 'Frequently asked questions about Hearthscale.',
    faq: [
      {
        question: 'What is Hearthscale?',
        answer:
          'Hearthscale is a free app for Windows and Linux for running AI models on your own device. macOS is coming soon. Install apps to chat, take meeting notes, make music, create pictures and more. You don’t need to know anything about AI.',
      },
      {
        question: 'Is Hearthscale secure?',
        answer:
          'Yes. Your AI models run in Hearthscale Server, on the device you work on or on a more powerful one that your other devices connect to. Between devices, the connection is end-to-end encrypted with iroh, an open-source network library, so only those two devices can read it. Only the devices you approve can connect, and they never get access to the files on the Server’s device.',
      },
      {
        question: 'Does Hearthscale work offline?',
        answer:
          'Yes. Once a model is downloaded, you can use it with no internet connection. You need a connection only to download models, apps and updates.',
      },
      {
        question: 'What do I need to run it?',
        answer:
          'A 64-bit computer with Windows 10 or 11, or Linux. A graphics card makes models faster, but you don’t need one. The Server shows which models your device can run before you download one.',
      },
      {
        question: 'Can I run any model?',
        answer:
          'Yes, as long as a runtime of Hearthscale Server can run it. Search Hugging Face from the Server, or import a GGUF file you already have. You can also connect Ollama, LM Studio or a cloud service.',
      },
      {
        question: 'Is Hearthscale tied to one runtime?',
        answer:
          'No. Hearthscale Server comes with several, such as llama.cpp, stable-diffusion.cpp and whisper.cpp, and installs the builds that suit your device. New runtimes come with updates.',
      },
      {
        question: 'What does Hearthscale Server do?',
        answer:
          'It runs the models for all your apps. Apps name the models they need, and the Server downloads, loads and runs them. It comes with Hearthscale and also installs standalone.',
      },
      {
        question: 'Can the Server run on another device?',
        answer:
          'Yes. Run it on your most capable device, and your other devices can use the models there. On the same network, you need no account and no internet. The Server asks you before each new device connects.',
      },
      {
        question: 'Does my data leave my device?',
        answer:
          'With local models, your conversations and files stay on your device, and we never see them. By default, usage data is sent to us, and you can turn it off in Settings → Privacy. Browsing and connectors send what they need to the services they use.',
      },
      {
        question: 'Is Hearthscale free?',
        answer:
          'Yes. Hearthscale and the apps made by Hearthscale are free, with no account needed. Early access is free for everyone; the optional Supporter plan and the Enterprise licence for organisations come later.',
      },
      {
        question: 'Which apps can I use?',
        answer:
          'You install the apps you want from the Marketplace. Hearthscale’s own apps are free: Ash, an AI assistant for your files, and the Browser, Files, Diff, Terminal, Schedules and Artifacts.',
      },
      {
        question: 'What do the permission levels do?',
        answer:
          'On Supervised, the default, an app asks before it does anything you haven’t allowed. On Auto, a model reviews those actions and refuses the ones it doesn’t approve. On Full access, they run without review. Bypass all permissions turns every check off for one app, after a warning.',
      },
      {
        question: 'Can I build apps for Hearthscale?',
        answer:
          'Yes. Build apps, connectors and themes with the developer docs and the SDK on npm, and publish them from GitHub. Apps made with OpenAI’s Apps SDK run too, and the Server has an OpenAI-compatible API.',
      },
      {
        question: 'Is Hearthscale available in my language?',
        answer:
          'The Hearthscale app is in English. You can write to most chat models in your own language.',
      },
    ],
    close: 'Bring your AI home.',
  },
  faq: 'FAQ',
  footer: {
    product: 'Product',
    models: 'Models',
    offline: 'Offline AI',
    private: 'Private AI',
    airGapped: 'Air-gapped AI',
    run: 'What can I run?',
    developers: 'Developers',
    build: 'Build an app',
    publish: 'Publish',
    company: 'Company',
    about: 'About',
    contact: 'Contact',
    legal: 'Legal',
    privacy: 'Privacy',
    terms: 'Terms',
    language: 'Language',
    scheme: 'Switch between light and dark',
  },
  pricing: {
    h1: 'Free.',
    lead: ['No strings attached.', 'No account needed.'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale’s own apps are free: Ash, a powerful general-purpose agent built for Hearthscale and local models, and the Browser, Files, Diff, Terminal, Schedules and Artifacts. Other apps can be downloaded or purchased from the App Marketplace. Pricing is up to the developer, and purchases support third-party developers.',
      browse: 'Browse the Marketplace',
    },
    plans: {
      title: '100% user-supported.',
      note: 'Early access is free. The Supporter plan and the Enterprise licence come later.',
      soon: 'Coming soon',
      supporter: {
        name: 'Supporter',
        unit: 'Per month',
        points: [
          'Funds independent development',
          'Early access to new releases',
          'Cancel any time',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Per user, per year',
        perMonth: 'Per user, per month',
        points: [
          'Required for commercial use',
          'Become a featured organisation',
          'Priority support',
          'Invoiced billing',
        ],
      },
      billing: 'Billing period',
      yearly: 'Yearly',
      monthly: 'Monthly',
    },
    faqNote: 'Frequently asked questions about pricing.',
    faq: [
      {
        question: 'Do I have to pay for commercial use?',
        answer:
          'Not during early access: Hearthscale is free for everyone, at work too. When the Enterprise licence comes, using Hearthscale at work for the long term will need it: 20 USD per user a month, or 200 USD per user a year.',
      },
      {
        question: 'What does the Supporter plan get me?',
        answer:
          'It keeps Hearthscale independent. Supporters get early access to new releases. The plan is optional, and you can cancel any time.',
      },
      {
        question: 'Are the apps in the Marketplace free?',
        answer:
          'Some are, and Hearthscale’s own apps always are: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts. Each developer sets the price of their own app, and a purchase pays that developer.',
      },
      {
        question: 'Do you store, access or process my data?',
        answer:
          'We never see your conversations, prompts or files: Hearthscale runs on your devices, and they stay there. By default, the app and the Server send us usage data: which features you use, how models run, and what hardware they run on. You can read each event before it leaves, and turn it off in Settings → Privacy. Supporting Hearthscale or buying a licence does need an account, and we keep no more about you than our payment processor and the law require. That changes nothing about where models run or what we can see. Your sessions stay private.',
      },
    ],
  },
  download: {
    title: 'Download Hearthscale',
    lead: 'Everything in one install. Free.',
    // {0} is Hearthscale or Server, {1} is Windows, macOS or Linux.
    row: '{0} for {1}',
    otherBuilds: 'Other builds of {0} for {1}',
    beta: 'Beta',
    armBeta: 'Image, music and video are off in this build.',
    soon: 'Coming soon',
    systems: 'Windows 10 or 11, and Linux, 64-bit. macOS is coming.',
    server: {
      title: 'Download Hearthscale Server',
      lead: 'The standalone Hearthscale Server install.* It turns any device into a Hearthscale server that serves AI models to Hearthscale clients.',
      name: 'Server',
      note: '* Not required to run Hearthscale.',
    },
    commandLine: {
      title: 'Install from the command line',
      lead: 'For technical users: headless installs of the server (hearthd) and the client backend (hearthp), for servers and cloud instance deployment.',
      server: 'Headless server (hearthd)',
      client: 'Headless client backend (hearthp)',
      macAndLinux: 'macOS and Linux',
    },
  },
  about: {
    title: 'About Hearthscale',
    // {0} is the name of the person who makes Hearthscale.
    body: 'Hearthscale is a desktop app for Windows and Linux for running AI models on your own device, and the platform for the apps and agents that use them. It is free and needs no account. Apps come from the Marketplace, each runs in a sandbox at the permission level you set, and with Hearthscale Server, a model runs on one machine for every device you own. Hearthscale is made by {0}.',
  },
  contact: {
    title: 'Contact',
    // {0} is the operator's name, {1} a link named "X / Twitter", {2} a
    // link to the Enterprise page that carries the nav's word for it.
    body: 'Hearthscale is operated by {0}. Find us on {1}. Organisations can send their requirements through the {2} page.',
  },
  enterprise: {
    h1: 'Only local is truly private.',
    lead: 'Your data is valuable and deserves to stay yours. With Hearthscale, an organisation can build, use and serve local AI applications with ease: agents, and the AI in everyday tools such as email, autocomplete and voice dictation. It is built with data privacy, auditability and organisations in mind. One capable machine running Hearthscale Server can serve inference to an entire team. Everything runs on your own hardware, on-premises, with or without internet access.',
    supporting: {
      title: 'Supporting organisations',
      note: [
        'Organisations keep Hearthscale 100% user-supported. Early access is free, at work too; the Enterprise licence comes later.',
        '20 USD per user a month, or 200 USD per user a year.',
      ],
      licence: 'See the licence',
    },
    request: {
      title: 'Tell us what you need.',
      note: 'A feature, a deployment, a question about the licence: write to us.',
      // {0} is the email address the visitor gave.
      thanks: 'Thank you. We reply to {0}.',
      firstName: 'First name',
      lastName: 'Last name',
      email: 'Work email',
      organisation: 'Organisation',
      teamSize: 'How many people will use Hearthscale?',
      sizes: [
        '1 to 10',
        '11 to 50',
        '51 to 200',
        '201 to 1,000',
        'More than 1,000',
        'Not sure yet',
      ],
      message: 'Message',
      placeholder: 'What does your organisation need?',
      send: 'Send',
      failed: 'The request was not sent.',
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
    title: 'Page not found - Hearthscale',
    h1: 'Page not found.',
    body: 'There is nothing at this address.',
    back: 'Back to the front page',
  },
  // The landing pages: each a headline, two lines under it, a few points
  // and the questions a visitor who searched for the page's subject asks.
  landing: {
    offline: {
      h1: 'AI that works offline.',
      lead: [
        'Download a model once, then use it with no internet connection.',
        'Chat, voice, image, video and music models, on your own device.',
      ],
      points: [
        {
          title: 'No connection needed.',
          body: 'Hearthscale runs AI models on your own device, so you can use them on a plane, in a cabin or on a network with no internet access. You need a connection only to download models, apps and updates.',
        },
        {
          title: 'Apps that work offline.',
          body: 'Install apps from the Marketplace to chat, take meeting notes, dictate, and make pictures, music and video. With the models on your device, the apps work without a connection too.',
        },
        {
          title: 'Your data stays on your device.',
          body: 'Your conversations, files and recordings are never sent to a cloud service for an answer. They stay on your device.',
        },
        {
          title: 'Share models on your network.',
          body: 'Run Hearthscale Server on your most capable device, and your other devices can use the models there. On the same network, you need no account and no internet access.',
        },
      ],
      faqNote: 'Frequently asked questions about offline AI.',
      faq: [
        {
          question: 'Does Hearthscale work without an internet connection?',
          answer:
            'Yes. Once Hearthscale and a model are installed, you can turn the connection off. Your chats, apps and models keep working.',
        },
        {
          question: 'What needs an internet connection?',
          answer:
            'Installing Hearthscale, and downloading models, apps and updates. Browsing the web, connectors and cloud services need one too.',
        },
        {
          question: 'Which models can I use offline?',
          answer:
            'Any model that a runtime of Hearthscale Server can run: chat models such as Qwen and Gemma, and models for speech, pictures, music and video. The Server shows which models your device can run before you download one.',
        },
        {
          question: 'Do I need a powerful computer?',
          answer:
            'No. A graphics card makes models faster, but you don’t need one. Smaller models work on an ordinary laptop.',
        },
        {
          question: 'Is Hearthscale free?',
          answer:
            'Yes. Hearthscale and the apps made by Hearthscale are free, with no account needed.',
        },
      ],
    },
    private: {
      h1: 'Private AI, on your own device.',
      lead: [
        'Use AI without sending your conversations or files to anyone.',
        'Free, with no account needed.',
      ],
      points: [
        {
          title: 'Nothing leaves your device.',
          body: 'With a local model, your prompts, files and recordings stay on your device. There is no cloud service to send them to, and we never see them.',
        },
        {
          title: 'No account needed.',
          body: 'Download Hearthscale and start. An account is optional: it lets your devices find each other.',
        },
        {
          title: 'Every app in a sandbox.',
          body: 'Every app runs in a sandbox with access only to the files and folders you grant it. You set a permission level for each app.',
        },
        {
          title: 'Private between your devices.',
          body: 'With Hearthscale Server, your other devices can use the models on your most capable one. The connection is end-to-end encrypted, and only the devices you approve can connect.',
        },
      ],
      faqNote: 'Frequently asked questions about private AI.',
      faq: [
        {
          question: 'Is my data used to train AI models?',
          answer:
            'No. With local models, your conversations and files stay on your device, and we never see them.',
        },
        {
          question: 'Does Hearthscale send any data?',
          answer:
            'By default, the app and the Server send us usage data: which features you use, how models run, and what hardware they run on. It never holds your conversations, prompts or files. You can read each event before it leaves, and turn it off in Settings → Privacy.',
        },
        {
          question: 'Is Hearthscale a private alternative to ChatGPT?',
          answer:
            'Yes. With Ash, the assistant made for Hearthscale, you chat, plan and get work done on your files with a model on your own device.',
        },
        {
          question: 'Can I use cloud models too?',
          answer:
            'Yes, if you choose to. You can connect a cloud service, and what you send to it goes to that service.',
        },
        {
          question: 'Can I use Hearthscale at work?',
          answer:
            'Yes. Early access is free for everyone, at work too. The Enterprise licence for organisations comes later.',
        },
      ],
    },
    airGapped: {
      h1: 'AI for air-gapped networks.',
      lead: [
        'Install your models, then disconnect.',
        'Hearthscale runs on your own hardware and serves a whole team with no internet access.',
      ],
      points: [
        {
          title: 'No internet connection needed.',
          body: 'Once Hearthscale and your models are installed, nothing needs the internet. Models, apps and conversations stay on your own devices.',
        },
        {
          title: 'One Server for the whole team.',
          body: 'Run Hearthscale Server on your most capable machine. Other devices find it on the local network and connect to it directly, with no account and no internet access. The Server asks you before each new device connects.',
        },
        {
          title: 'Encrypted between devices.',
          body: 'Connections between devices are end-to-end encrypted with iroh, an open-source network library. A connected device can use the models of the Server and never gets access to the files on that machine.',
        },
        {
          title: 'Bring your own models.',
          body: 'Import a GGUF file you already have, from a drive or a file share. Any model that a runtime of Hearthscale Server can run is supported.',
        },
        {
          title: 'Inference and action stay apart.',
          body: 'A Server provides models and nothing else: it gives no access to files, processes or credentials. Apps and agents act on each person’s own device, in a sandbox, at the permission level that person sets.',
        },
      ],
      faqNote: 'Frequently asked questions about air-gapped AI.',
      faq: [
        {
          question: 'What needs an internet connection?',
          answer:
            'Installing Hearthscale, and downloading models, apps and updates. After that, Hearthscale works without one.',
        },
        {
          question: 'How do devices find the Server with no internet access?',
          answer:
            'On the same network, Hearthscale finds the Server through local discovery (mDNS) and connects to it directly. You need no account and no internet access.',
        },
        {
          question: 'Does Hearthscale send usage data?',
          answer:
            'By default, the app and the Server send usage data when they have a connection. It never holds conversations, prompts or files, and you can turn it off in Settings → Privacy.',
        },
        {
          question: 'Can the Server run on a machine with no screen?',
          answer:
            'Yes. Install Hearthscale Server from the command line on Linux or Windows, or run it with Docker.',
        },
        {
          question: 'What does the Enterprise licence cost?',
          answer:
            'Early access is free, at work too. The Enterprise licence comes later: 20 USD per user a month, or 200 USD per user a year.',
        },
      ],
    },
  },
} as const;
