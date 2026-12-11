/**
 * The site's words in English. Every other locale's file has the same keys
 * and the same list lengths. A number in braces is a place the page fills:
 * a name, a link or a mark. A page title stays under 60 characters and a
 * description under 160.
 */
export const en = {
  pages: {
    home: {
      title: 'Hearthscale - Free local AI app for Windows and Linux',
      description:
        'The free local AI app for Windows and Linux, built for everyone, not just developers. Text, voice, image, video and music models, private on your device.',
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
      title: 'Private, on-premises AI for business - Hearthscale',
      description:
        'Private LLMs and AI apps for business, on your own hardware. One Server serves the whole team, with or without internet. 20 USD per user a month.',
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
      title: 'Offline AI app for Windows and Linux - Hearthscale',
      description:
        'Use AI with no internet connection. Hearthscale runs chat, voice, image, video and music models on your own device. Free, for Windows and Linux.',
    },
    private: {
      title: 'Private AI chat on your own device - Hearthscale',
      description:
        'Private AI for chat, voice, pictures and music. Models run on your own device, and your conversations and files stay there. Free, no account needed.',
    },
    airGapped: {
      title: 'Air-gapped AI and LLMs on your own hardware - Hearthscale',
      description:
        'AI for air-gapped and on-premises networks. Hearthscale works with no internet connection, and one Server serves models to a whole team.',
    },
    server: {
      title: 'Home AI server for all your devices - Hearthscale',
      description:
        'Run AI models on one device and use them from every other one. A free, self-hosted LLM server, end-to-end encrypted, with no port to open.',
    },
    agent: {
      title: 'Local AI agent for Windows and Linux - Hearthscale',
      description:
        'Ash is a free local AI agent and personal assistant for your device. Ask Ash to work on your files, documents and code, with a model on your own device.',
    },
    codingTools: {
      title: 'Claude Code and Codex with local models - Hearthscale',
      description:
        'Run Claude Code or Codex on a local model, free, on this device or another of your devices. One command on Windows and Linux; no file of either tool changes.',
    },
    dictation: {
      title: 'Offline speech to text for Windows and Linux - Hearthscale',
      description:
        'Dictation for Windows and Linux: hold a key, speak, and clean text appears in any program. Speech to text on your own device. Free, with no account.',
    },
    meetingNotes: {
      title: 'Free AI note taker for meetings, with no bot - Hearthscale',
      description:
        'An AI meeting note taker with no bot: a live transcript of both sides of a call and clear notes, on your own device. Free, for Windows and Linux.',
    },
    imageGenerator: {
      title: 'Local AI image generator on Windows and Linux - Hearthscale',
      description:
        'Make and edit pictures on your own device with Image studio and models such as FLUX, Qwen-Image and Stable Diffusion. Free, offline, no account.',
    },
    imageEditor: {
      title: 'Offline AI image editor for Windows and Linux - Hearthscale',
      description:
        'Edit photos with AI on your own device: remove objects, text or the background, change any part, extend and enlarge. Free, offline, with no account.',
    },
    musicGenerator: {
      title: 'Free AI music generator for Windows and Linux - Hearthscale',
      description:
        'Make songs from a few words with Music studio, then mix them on tracks and split any song into stems. Free and offline, on Windows and Linux.',
    },
    files: {
      title: 'Chat with your documents and PDFs offline - Hearthscale',
      description:
        'Ask questions about your PDF, Word, Excel and PowerPoint files on your own device. Each answer names the file and the page. Free and private.',
    },
    run: {
      title: 'What AI models can my device run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your device, with their speed measured on real devices.',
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
    h1: 'Own your intelligence.',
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
      dictation: {
        app: 'Dictation',
        line: 'Hold a key and speak in any program, and the words appear where you type. Choose the speech model, such as {0} or {1}.',
        alt: 'Dictation at work: the spoken words appear in a small window at the bottom of the screen, then go where you type',
      },
      ash: {
        app: 'Ash',
        line: 'Chat, plan and get work done on your files with Ash. It works with any chat model you choose: {0} and {1} on a device with a graphics card, or {2} on an {3}.',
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
        question: 'What is local AI?',
        answer:
          'Local AI means AI models that run on your own device instead of on a company’s servers. Your prompts and files stay with you, and the models work with no internet connection. Hearthscale Server downloads and runs local models for you, and shows which ones your device can run.',
      },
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
          'A 64-bit device with Windows 10 or 11, or Linux. A graphics card makes models faster, but you don’t need one. The Server shows which models your device can run before you download one.',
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
  // {0} is the name of a Marketplace app.
  landingApp: 'See {0} in the Marketplace',
  landingGuide: 'Read the full guide',
  pictures: {
    modelApi:
      'Settings → Model API in Hearthscale: the model API is on, with its address and token, two models of this device, and Claude Code and Codex, each set to Qwen 3.5 9B',
    imageEditor:
      'Image studio with a picture open: above it, the tools that mark or extend it, and under it, the words that say what to change',
  },
  sources: 'Sources',
  footer: {
    product: 'Product',
    server: 'Hearthscale Server',
    models: 'Models',
    uses: 'Use cases',
    dictation: 'Dictation',
    meetingNotes: 'AI meeting notes',
    imageGenerator: 'AI image generator',
    imageEditor: 'AI image editor',
    musicGenerator: 'AI music generator',
    agent: 'Local AI agent',
    codingTools: 'Claude Code on local models',
    files: 'Chat with your files',
    offline: 'Offline AI',
    private: 'Private AI',
    airGapped: 'Air-gapped AI',
    compare: 'Compare',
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
    points: [
      {
        title: 'Private LLMs for the whole team.',
        body: 'Run Hearthscale Server on your most capable machine, and every Windows or Linux device with Hearthscale uses the models there. Each person works with Ash and the other apps on local models, and nothing goes to a cloud service unless you add one.',
      },
      {
        title: 'On-premises, with or without internet.',
        body: 'On the same network, devices find the Server through local discovery and connect to it directly, with no account and no internet access. From another network, they connect with the Server’s endpoint id.',
      },
      {
        title: 'Encrypted and approved, device by device.',
        body: 'Connections are end-to-end encrypted with iroh, and a device that is not on your account needs your approval on the Server. A connected device can use the models and never gets access to the files, processes or credentials of the Server’s machine.',
      },
      {
        title: 'Your data stays in-house.',
        body: 'With local models, prompts, files and recordings stay on your own devices, and we never see them. Usage data holds no content, and each device can turn it off in Settings → Privacy.',
      },
      {
        title: 'Install it your way.',
        body: 'Use the installer on each desktop, the one-line install on a server with no screen, or the Docker image with an NVIDIA, AMD or Intel graphics card.',
      },
      {
        title: 'Every app in a sandbox.',
        body: 'Agents and apps act on each person’s own device, in a sandbox, with access only to the folders that person grants and at the permission level set for each app. On Windows, the sandbox needs Windows 11 24H2 with the August 2026 update.',
      },
    ],
    faqNote: 'Frequently asked questions about Hearthscale for business.',
    faq: [
      {
        question: 'Can we run Hearthscale on-premises without internet access?',
        answer:
          'Yes. Install Hearthscale, start Hearthscale Server once with a connection so that the Server downloads the runtimes, and download your models. After that, nothing needs the internet, and devices on the same network find the Server through local discovery.',
      },
      {
        question: 'Which models can we use?',
        answer:
          'Any model that a runtime of Hearthscale Server can run, from Hugging Face or from your own files: chat models such as Qwen and Gemma, and models for transcription, speech, pictures and music.',
      },
      {
        question: 'Is Hearthscale GDPR compliant?',
        answer:
          'Compliance depends on how your organisation uses Hearthscale. With local models, prompts, files and recordings stay on your own devices, and we never receive them. Usage data holds no content and can be turned off on each device in Settings → Privacy.',
      },
      {
        question: 'Does Hearthscale run on Mac?',
        answer:
          'Not yet. Hearthscale runs on Windows 10 and 11 and on Linux, 64-bit. macOS is coming.',
      },
      {
        question: 'What does the Enterprise licence cost?',
        answer:
          'Early access is free, at work too. The Enterprise licence comes later: 20 USD per user a month, or 200 USD per user a year.',
      },
    ],
  },
  // The page of the models a device can run: the form and its answer, what
  // decides which models run, the chat models for the usual graphics memory,
  // how the speeds are measured, and the questions of a visitor who searched
  // for it.
  run: {
    h1: 'What AI models can your device run?',
    lead: 'Choose the memory of your graphics card and of your device to see the recommended models, with their size and their measured speed.',
    form: {
      label: 'Your device',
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
    // {0} is a number of devices, five or more.
    measured: 'Measured on {0} devices',
    open: 'Open in Hearthscale',
    failed: 'The recommended models could not be loaded. Try again later.',
    explain: {
      title: 'What decides which models your device can run',
      body: [
        'Memory. While you use a model, its weights, the files you download, stay in memory. A chat model also keeps its context there: the conversation and the files you give it.',
        'A graphics card does the work fastest from its own memory, also called VRAM. Hearthscale Server keeps 512 MB of it for other programs, and a chat model’s context takes 15% of the size of its files, at least 1.5 GB. Where the graphics card cannot hold the whole model, the rest goes to system memory, which is slower.',
        'With no graphics card, the processor does the work, and Hearthscale recommends only models that half of system memory can hold. Integrated graphics share system memory, so they count as no graphics card.',
        'Quantization stores the weights at lower precision. A smaller quantization needs less memory and disk space, with some loss of quality.',
        'The models are recommended by the same estimate as the Recommended list of Hearthscale Server. Before it loads a model, the Server plans the memory from what is free at that moment.',
      ],
      more: 'How the Server plans a load',
    },
    // Each section: the chat models recommended for one device, filled in
    // by the browser under words that state that device.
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
        body: 'The local LLMs recommended for a device with no graphics card, or with integrated graphics, and 16 GB of system memory. Half of system memory, 8 GB, holds the model, and the processor does the work.',
      },
    },
    speeds: {
      title: 'How the speeds are measured',
      body: [
        'Hearthscale Server measures the writing speed of each chat model, and sends the median of the day in a daily performance report while Share usage data is on.',
        'A speed is shown where at least five devices reported the model in the last 30 days, all with no graphics card, all with graphics memory in the same range (up to 8, 12, 16 or 24 GB, or more), or all with the same graphics card. It is the median of their speeds. A report names no device, so two devices count as different where their processor, system memory or largest graphics device differ. Where fewer devices reported a model, no speed is shown yet.',
      ],
      more: 'What a daily report holds',
    },
    faqNote: 'Frequently asked questions about running AI on your device.',
    faq: [
      {
        question: 'Can I run AI without a graphics card?',
        answer:
          'Yes. Without a graphics card, the processor does the work in system memory, which is slower. In the form on this page, choose None or integrated graphics to see the models recommended for your memory.',
      },
      {
        question: 'How much VRAM do I need for a local LLM?',
        answer:
          'Your graphics card must hold the model’s files and its context, which takes 15% of the size of the files and at least 1.5 GB. Hearthscale Server also keeps 512 MB of the card for other programs. So an 8 GB card holds a chat model of up to 6 GB whole, and a 24 GB card one of about 20 GB. Where the card holds less, the rest goes to system memory, which is slower.',
      },
      {
        question: 'Does it work with AMD graphics cards?',
        answer:
          'Yes. On Windows and Linux, Hearthscale Server runs models on AMD and Intel graphics cards with the Vulkan build of each runtime that has one. On Linux, the Server can also install the ROCm build of llama.cpp for AMD graphics cards.',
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
        answer: 'A 64-bit device with Windows 10 or 11, or Linux. macOS is coming soon.',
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
      h1: 'Offline AI on your device.',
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
          title: 'See what your device can run.',
          body: 'Before you download a model, Hearthscale Server shows how much memory it needs and whether your graphics card holds all of it. NVIDIA, AMD and Intel graphics cards work, and with no graphics card, the processor does the work.',
        },
        {
          title: 'Share models on your network.',
          body: 'Run Hearthscale Server on your most capable device, and your other devices can use the models there. On the same network, you need no account and no internet access.',
        },
      ],
      steps: {
        title: 'From download to offline.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale and install it on your Windows or Linux device. Hearthscale Server, which runs the models, comes with it.',
          },
          {
            title: 'Download your models.',
            body: 'Install Ash from the Marketplace to chat, and any other app you want, such as Dictation or Image studio. Choose the models recommended for your device and download them while you are still online.',
          },
          {
            title: 'Turn off the connection.',
            body: 'Turn off Wi-Fi or unplug the network cable, then ask Ash a question. The answer comes from the model on your device.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about offline AI.',
      faq: [
        {
          question: 'Does Hearthscale work without an internet connection?',
          answer:
            'Yes. Once Hearthscale and a model are installed, you can turn the connection off. Your chats, apps and models keep working.',
        },
        {
          question: 'Is there an offline AI app for Windows?',
          answer:
            'Yes. Hearthscale runs on Windows 10 and 11 and on 64-bit Linux. Once your models are downloaded, you can chat, dictate, transcribe recordings and make pictures and music with no internet connection.',
        },
        {
          question: 'Can I use ChatGPT offline?',
          answer:
            'No. ChatGPT runs on OpenAI’s servers and needs an internet connection. With Hearthscale, you chat with a model such as Qwen or Gemma on your own device, with no connection at all.',
        },
        {
          question: 'What needs an internet connection?',
          answer:
            'Installing Hearthscale and starting it for the first time, and downloading models, apps and updates. Browsing the web, connectors and cloud services need one too.',
        },
        {
          question: 'Which models can I use offline?',
          answer:
            'Any model that a runtime of Hearthscale Server can run: chat models such as Qwen and Gemma, and models for speech, pictures, music and video. The Server shows which models your device can run before you download one.',
        },
        {
          question: 'How much memory does an offline AI model need?',
          answer:
            'A chat model needs memory for its files and for the conversation. At 4 bits, the files take about 0.6 GB for each billion parameters, so an 8 GB graphics card holds a chat model of about 9 billion parameters whole. With no graphics card and 16 GB of system memory, the processor runs a model of up to 8 GB.',
        },
        {
          question: 'Do I need a powerful device?',
          answer:
            'No. A graphics card makes models faster, but you don’t need one. Smaller models work on an ordinary laptop.',
        },
        {
          question: 'Can I make pictures and music offline?',
          answer:
            'Yes. Install Image studio or Music studio from the Marketplace, and download a model for each while you are online. After that, you make and edit pictures and songs on your device with no connection.',
        },
        {
          question: 'Is Hearthscale free?',
          answer:
            'Yes. Hearthscale and the apps made by Hearthscale are free, with no account needed.',
        },
      ],
    },
    private: {
      h1: 'Private AI chat, on your own device.',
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
          question: 'Is local AI safe?',
          answer:
            'Your data stays on your device, and Hearthscale limits what apps can do. Every app runs in a sandbox with access only to the files and folders you grant it, and you set a permission level for each app. On Windows, the sandbox needs Windows 11 24H2 with the August 2026 update. A device that uses your Server’s models never gets access to the files on that machine.',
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
            'Installing Hearthscale, the first start of Hearthscale Server, when it downloads the runtimes that suit your hardware, and downloading models, apps and updates. After that, Hearthscale works without one.',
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
    server: {
      h1: 'A home AI server for all your devices.',
      lead: [
        'Run AI models on your strongest device, and use them from every other one.',
        'Free, end-to-end encrypted, with no port to open.',
      ],
      points: [
        {
          title: 'No port to open.',
          body: 'Your devices connect to the Server with end-to-end encryption, so only the two devices can read what they send. You open no port on your router. At home, a device finds the Server on the local network with no account and no internet connection. From anywhere else, devices connect through a public relay that cannot read what passes through it.',
        },
        {
          title: 'You approve every new device.',
          body: 'Each device you sign in to your Hearthscale account is approved once, in your browser, and then uses the Server with nothing more to set up. Any other device must ask first: the Server window shows the device’s name and the start and end of the device’s id, and you choose Allow or Deny. Revoke ends a device’s access at once.',
        },
        {
          title: 'Your models, never your files.',
          body: 'A connected device can list the Server’s models and send them prompts. It cannot reach the files, commands, passwords or other credentials on the Server’s device. Apps and the tools of their agents always run on the device you work on.',
        },
        {
          title: 'Every kind of model in one place.',
          body: 'Hearthscale Server downloads, loads and runs the models for all your apps: chat, vision, transcription, speech, pictures, music and video. Explore searches Hugging Face and marks whether your graphics card can hold each file. The Server installs the build of each runtime, the program that runs a model, that suits your hardware.',
        },
        {
          title: 'A home server with no screen.',
          body: 'On Linux or Windows, one command installs the Server with hearthd, the terminal command, which can also start the Server each time you sign in. On a home server or a NAS, run the Server in Docker, with an NVIDIA, AMD or Intel graphics card or on the processor alone. You set it up once in a browser.',
        },
        {
          title: 'Manage it from any device.',
          body: 'Open the Server window of your home server in Hearthscale on your laptop. It works just like the window on the Server’s own device: download, load and delete models, and change runtime builds. When an app on another device needs a model, nothing downloads until you approve the request in the Server window.',
        },
      ],
      steps: {
        title: 'Set up your home AI server.',
        items: [
          {
            title: 'Install the Server.',
            body: 'On the device with the strongest graphics card and the most memory, install Hearthscale, or Hearthscale Server alone. On a device with no screen, use the one-line install or Docker. The first start downloads the runtimes for this device, so it needs an internet connection once.',
          },
          {
            title: 'Download a model.',
            body: 'Open Explore in the Server window. Recommended lists the models for this device first. Choose a model and a file, then choose Download.',
          },
          {
            title: 'Connect your other devices.',
            body: 'Sign in to the same Hearthscale account on each device, or add the Server in Settings → Providers → Add a device and choose Allow on the Server. In the model picker, the Server’s models show On and the device’s name, such as On homelab.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Hearthscale Server.',
      faq: [
        {
          question: 'What is a home AI server?',
          answer:
            'A home AI server is a device at home that runs AI models for your other devices, so a laptop can use models larger than it could run itself. It is also called a self-hosted LLM server: an LLM, a large language model, is the kind of model behind a chat. With Hearthscale, any 64-bit Windows or Linux device with Hearthscale Server can be one, such as a desktop with a strong graphics card, a mini PC or a NAS.',
        },
        {
          question: 'How do I use a local LLM from another device?',
          answer:
            'Install Hearthscale on the other device. Sign in to the same Hearthscale account on both, or add the Server with the endpoint id from the Server window and allow the new device there. Then choose one of the Server’s models in a conversation, and the replies come from the Server.',
        },
        {
          question: 'Can I use my home AI server away from home?',
          answer:
            'Yes. A device on your account reaches the Server from any network, with no port to open and no VPN to set up. A device that is not on your account needs the Server’s endpoint id, the address and key in one, from API & access in the Server window. The Server’s device must stay on, awake and connected.',
        },
        {
          question: 'Does the Server have a local LLM API?',
          answer:
            'Yes. Other programs on the Server’s device can use the models through an OpenAI-compatible API at http://127.0.0.1:7283/v1, with the token from API & access. The address works only on that device, so other devices use the Server through Hearthscale. The API answers OpenAI’s Chat Completions and Responses APIs and Anthropic’s Messages API.',
        },
        {
          question: 'Can I run the Server in Docker?',
          answer:
            'Yes. The image hearthscale/server runs on 64-bit x86 (x64) devices and keeps models and settings in one volume. For an NVIDIA graphics card, install the NVIDIA Container Toolkit on the host; for an AMD or Intel card, give the container /dev/dri. Without a graphics card, models run on the processor.',
        },
        {
          question: 'What hardware does a home AI server need?',
          answer:
            'A 64-bit device with Windows 10 or 11, or Linux, that stays on: a device that sleeps cannot answer. The more memory the graphics card has, the larger the models it can hold, and Explore marks whether it can hold each file before you download it. Without a graphics card, models run on the processor.',
        },
        {
          question: 'Does Hearthscale Server run on a Mac?',
          answer: 'Not yet. Hearthscale Server runs on Windows 10 and 11 and on Linux, 64-bit.',
        },
        {
          question: 'Is Hearthscale Server free?',
          answer:
            'Yes, like Hearthscale, with no account needed. During early access, the Server is free at work too.',
        },
      ],
    },
    agent: {
      h1: 'A local AI agent for your device.',
      lead: [
        'Ask Ash, a free AI agent, to work on your files, documents and code.',
        'Private, with a model on your own device.',
      ],
      points: [
        {
          title: 'An AI agent that runs locally.',
          body: 'Ash uses a chat model that can use tools, such as reading a file or running a command, on this device or on another device with Hearthscale Server. With a local model, your prompts and files stay on your devices, and you can work with no internet connection. Only web research and connectors to online services need one.',
        },
        {
          title: 'Ask about your files and your figures.',
          body: 'Ash reads the files in your home folder and in the folders you attach to a conversation. For a total, an average or a chart, Ash writes a short Python program that reads the CSV file or spreadsheet, then gives the figure with the period and the number of rows behind it. Try “How much did I spend on groceries last month? The export is in Downloads.”',
        },
        {
          title: 'Make documents and tidy folders.',
          body: 'Ask for a Word, Excel or PowerPoint file, and Ash makes it, then reads the saved file again to check it against your request. To tidy a folder, Ash sorts the files by kind, finds duplicates by their content and counts the files at the end, so none is lost. Ash deletes a duplicate only when you ask. Try “Sort the invoices in my Downloads folder into a folder called Invoices.”',
        },
        {
          title: 'Research the web, with sources.',
          body: 'With the Browser app, which installs with Ash, a question becomes two to five smaller ones, and Ash reads web pages for each. A finding stays in the report only when the quote behind it is on a page Ash read, and each finding links to the page. Try “Research how well heat pumps work in old houses with radiators.”',
        },
        {
          title: 'A local coding agent.',
          body: 'Give Ash a repository folder with read and write access, then describe the change and how to check it. Review the changes in Diff, comment on lines for your next message, and run your own commands in Terminal beside the conversation. Try “Find where request timeouts are configured, improve the error message and show the changed files.”',
        },
        {
          title: 'A sandbox, and permission levels you choose.',
          body: 'Commands run in a sandbox that keeps them to the folders Ash works in. On Supervised, where a new install starts, Ash asks before each step outside the access you gave. On Auto, a review checks that step and refuses what fails it; on Full access, the step runs.',
        },
      ],
      steps: {
        title: 'From install to a first task.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows or Linux and follow the first steps. Download a recommended model when setup offers one, or later from the model picker.',
          },
          {
            title: 'Install Ash.',
            body: 'Choose Marketplace on the rail, open Ash and choose Install. The Browser comes with Ash for web research; switch it off on the install card if you don’t want it.',
          },
          {
            title: 'Give Ash a task.',
            body: 'Choose a model at the bottom right of the composer, type a request and press Enter. Start with a task whose result is easy to check, such as “Help me plan three dinners using rice, spinach, lemons and chickpeas.”',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Ash and local AI agents.',
      faq: [
        {
          question: 'Is there a free AI agent for Windows?',
          answer:
            'Yes. Ash is free, like Hearthscale and the other apps made by Hearthscale, and runs on Windows 10 and 11 and on Linux. You need no account, and early access is free for everyone, at work too.',
        },
        {
          question: 'Which models can Ash use?',
          answer:
            'Any chat model that can use tools: on this device, on another device with Hearthscale Server, in Ollama or LM Studio, or at a cloud service you add. In Explore, in the Server window, an icon on each model shows whether it can use tools. With a cloud service, what you send goes to that service.',
        },
        {
          question: 'What do I need to run a local AI agent?',
          answer:
            'Windows 10 or 11, or Linux, on a 64-bit device. A graphics card is optional; with one, replies come faster. On Windows, the command sandbox needs Windows 11 24H2 with the August 2026 update or later. On an older version, Settings → Permissions shows Not enforced, and commands run with your own access.',
        },
        {
          question: 'Does Ash work offline?',
          answer:
            'Yes, with a local model. Questions about your files, figures, documents and code work with no internet connection. Web research needs one, and so do connectors to online services and cloud models.',
        },
        {
          question: 'Can Ash control my mouse or other programs?',
          answer:
            'No. Ash does not move the mouse or use the windows of other programs. Ash works through files, commands in the sandbox and the Browser app, where Ash can click and type in web pages, in a tab you can open beside the conversation.',
        },
        {
          question: 'Does Ash run on a Mac?',
          answer: 'Not yet. Hearthscale and Ash run on Windows 10 and 11 and on Linux, 64-bit.',
        },
        {
          question: 'Can Ash run tasks on a schedule?',
          answer:
            'Yes, with the free Schedules app. Ask in a conversation, such as “Every Friday at 17:00, list unfinished tasks from my Documents notes”, or create the task in Schedules. Tasks run while Hearthscale is running, even with the window closed.',
        },
        {
          question: 'Does Ash remember things between conversations?',
          answer:
            'Yes, in a project. Ash keeps notes about your work there and reads them at the start of each conversation in that project. Read, edit or switch off the notes in Settings → Memory.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code and Codex on local models.',
      lead: [
        'Run your coding agent on a model of this device, or of another of your devices.',
        'Free, with one command, and your own setup stays as it is.',
      ],
      points: [
        {
          title: 'A local model in place of a cloud model.',
          body: 'Claude Code and Codex send their requests to a model of your Hearthscale Server, not to Anthropic or OpenAI. Your prompts, your files and the model’s answers stay on your devices. The tool sends the token of the model API, not your Claude or ChatGPT sign-in, so the usage limits of your plan do not apply.',
        },
        {
          title: 'The model on one device, the tool on another.',
          body: 'Keep the model on a desktop with a large graphics card and work on a laptop. The tool reads and changes files and runs its commands on the device you work on. Only its requests to the model go to the other device, over the encrypted connection that Hearthscale already uses between your devices, with no port to open. That device gets no access to your files, commands or credentials.',
        },
        {
          title: 'From Settings, or with one command.',
          body: 'In Settings → Model API, choose a model on the card of Claude Code or Codex, then choose Open in a folder… and select your project’s folder. Your default terminal app opens there, with the tool on that model. In a terminal, hearthscale launch claude and hearthscale launch codex do the same.',
        },
        {
          title: 'Your own setup stays as it is.',
          body: 'Hearthscale changes no file of either tool and sets up only the tool it starts. Start claude or codex on their own, and they keep your usual setup and account.',
        },
        {
          title: 'The model’s context, at every start.',
          body: 'When a tool starts, Hearthscale gives it the context of the model: the context the model is loaded with, or the one its Server plans in the memory that is free. The tool then compacts a long conversation before the Server would refuse it.',
        },
        {
          title: 'For any program with a base URL.',
          body: 'The model API answers OpenAI’s Chat Completions and Responses APIs and Anthropic’s Messages API at http://127.0.0.1:7286, with a token. Any program that lets you set a base URL for either API can use your models through it, while Hearthscale runs.',
        },
      ],
      steps: {
        title: 'From install to a first task.',
        items: [
          {
            title: 'Install Hearthscale and a model.',
            body: 'Download Hearthscale for Windows or Linux and follow the first steps. Then download a chat model that can use tools: in Explore, in the Server window, an icon on a result shows that the model can use tools.',
          },
          {
            title: 'Install Claude Code or Codex.',
            body: 'Install each tool from its maker’s instructions. Hearthscale finds each one by its command, claude or codex. After you install one, open a new terminal.',
          },
          {
            title: 'Start the tool in your project.',
            body: 'Open Settings → Model API and turn on Let programs on this device use your models. Choose a model on the card of the tool, then Open in a folder…, and select your project’s folder. Or run hearthscale launch claude in that folder.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Claude Code, Codex and local models.',
      faq: [
        {
          question: 'Can Claude Code use a local model?',
          answer:
            'Yes. Hearthscale Server answers Anthropic’s Messages API, which Claude Code uses. Turn on Settings → Model API, then start Claude Code from that page or with hearthscale launch claude, and its requests go to the model you choose.',
        },
        {
          question: 'Is Claude Code free with a local model?',
          answer:
            'Hearthscale, Hearthscale Server and the model API are free, and a local model costs nothing per request. Claude Code sends the token of the model API, not your Claude sign-in, so the usage limits of your plan do not apply.',
        },
        {
          question: 'Which local model should I use with Claude Code?',
          answer:
            'A chat model that can use tools, with a context of about 64,000 tokens or more. Claude Code and Codex work through tool calls and send long instructions with every request. A smaller model, or a smaller quantization of it, leaves room for a longer context on the same graphics card.',
        },
        {
          question: 'Can I use a model on another device?',
          answer:
            'Yes. The model API serves the chat models of every Hearthscale Server that this device uses: the Servers on your account, and the Servers you added that allowed this device. A model on another device has an id with that device’s name, such as qwen3.6-35b-a3b@desk. That device must be on, with its Server running.',
        },
        {
          question: 'Does Codex work with local models too?',
          answer:
            'Yes. Codex uses the Responses API of the model API, through a provider named hearthscale that hearthscale launch codex passes as --config options. The options apply to that run only, and codex started on its own keeps your usual configuration.',
        },
        {
          question: 'Does Claude Code still send anything to Anthropic?',
          answer:
            'Your prompts, your files and the model’s answers go only to your Servers. Claude Code still makes some requests of its own, such as usage metrics and update checks. The full guide shows the two settings that turn them off.',
        },
        {
          question: 'Do the permission prompts of Claude Code still apply?',
          answer:
            'Yes. Claude Code and Codex run as your own programs, outside the sandbox and the permission levels of Hearthscale, and their own permission prompts apply.',
        },
        {
          question: 'Does this work on a Mac?',
          answer: 'Not yet. Hearthscale runs on Windows 10 and 11 and on Linux, 64-bit.',
        },
      ],
    },
    dictation: {
      h1: 'Dictation that works offline.',
      lead: [
        'Hold a key and speak, and the text appears wherever you type.',
        'Free voice to text for Windows and Linux, on your own device.',
      ],
      points: [
        {
          title: 'Talk to text in any program.',
          body: 'Hold Ctrl+Shift+Space in a document, an email, a chat or a terminal, and speak. Let go, and the text appears where you were typing. With a streaming speech model, the words appear while you speak. Choose other keys in Settings, or one key alone, such as Right Ctrl.',
        },
        {
          title: 'Offline speech to text.',
          body: 'Hearthscale Server runs the speech model on your own device, so you can dictate with no internet connection. The sound stays in memory until the next text appears. A cloud model is used only if you choose one for Dictation.',
        },
        {
          title: 'Clean text, not a raw transcript.',
          body: 'Clean up removes filler words and false starts, keeps your last correction and fixes the punctuation, with a chat model on your device. The style suits the program you write in: a chat, an email or a coding tool. With no chat model, sounds such as “um” and “uh” are still taken out.',
        },
        {
          title: 'Your names and terms, spelled right.',
          body: 'Add the names and terms you say to the dictionary. For a word that keeps coming out wrong, write a line such as “Parakeet = para keet”. With a speech model that has translation, Translate to English gives you English text from any language.',
        },
        {
          title: 'Choose your speech model.',
          body: 'Choose your languages, and the list shows the speech models for them, such as Whisper and Parakeet. Each row shows a grade from A to F for the errors, and how long 30 seconds of speech took on reference hardware. Get more models opens Hearthscale Server, with the speech models for your languages.',
        },
        {
          title: 'Dictation on Linux.',
          body: 'Dictation works on X11 and Wayland. The first time, enter your password to give Hearthscale access to the keyboard. The text goes in through the clipboard, which is restored a moment later. In a terminal, Right Ctrl or a mouse button works well as the key, because it types nothing there.',
        },
      ],
      steps: {
        title: 'Start dictating in three steps.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows 10 or 11, or Linux. It is free, needs no account, and comes with Hearthscale Server, which runs the speech model.',
          },
          {
            title: 'Install Dictation.',
            body: 'In Hearthscale, open the Marketplace, choose Dictation, then Install. Dictation is free, and there is no window to open: the keys work in every program.',
          },
          {
            title: 'Download a model and speak.',
            body: 'Download the speech model that the introduction offers for your language, and a chat model for clean up if you want one. Then hold Ctrl+Shift+Space, speak, and let go.',
          },
        ],
      },
      compare: {
        title: 'How Dictation compares.',
        note: 'From each maker’s own pages, checked on 16 November 2026. Voice typing comes with Windows, Wispr Flow also runs on Mac and phones, and with Dragon you can also control the device by voice.',
        columns: ['Dictation', 'Windows voice typing', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'Where speech becomes text',
            cells: [
              'On your device',
              'On Microsoft’s online service',
              'In Wispr’s cloud',
              'On the device',
            ],
          },
          {
            label: 'With no internet connection',
            cells: ['Works', 'Does not work', 'Does not work', 'Works once activated'],
          },
          {
            label: 'Systems',
            cells: ['Windows and Linux', 'Windows', 'Mac, Windows, iPhone and Android', 'Windows'],
          },
          {
            label: 'Price',
            cells: [
              'Free',
              'Included with Windows',
              'Free with a weekly word limit, or 15 USD a month',
              'Paid licence',
            ],
          },
          {
            label: 'Voice commands',
            cells: [
              'No',
              'Edits, such as “delete that”',
              'Rewrites selected text, on Pro',
              'Commands and macros for any program',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: Use voice typing to talk instead of type on your PC',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: Pricing', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: Data controls', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: How to use Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: Dragon Professional v16 data sheet',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Frequently asked questions about dictation.',
      faq: [
        {
          question: 'Is there free dictation software for Windows?',
          answer:
            'Yes. Dictation is free, and so is Hearthscale, with no account. Both work on Windows 10 and 11 and on Linux, 64-bit.',
        },
        {
          question: 'Does speech to text work offline on Windows 11?',
          answer:
            'With Dictation, yes: once the speech model is downloaded, you can turn the internet connection off. Windows voice typing, which starts with Windows key+H, needs a connection, because it uses Microsoft’s online speech recognition.',
        },
        {
          question: 'How do I talk to text on my device?',
          answer:
            'Hold Ctrl+Shift+Space wherever you can type, from a word processor to a browser or a terminal, then speak and let go. A password field is never read, and words you speak into one stay out of History.',
        },
        {
          question: 'Which languages can I dictate in?',
          answer:
            'The languages of the speech model you choose. Choose your languages under Models in Settings → Apps → Dictation, and the list shows the models for them. The Hearthscale app itself is in English.',
        },
        {
          question: 'Do I need a graphics card for speech to text?',
          answer:
            'No. Hearthscale Server runs Whisper models on the processor. A graphics card makes the clean up with a chat model faster.',
        },
        {
          question: 'Does dictation work on Wayland?',
          answer:
            'Yes. The keys work the same on X11 and Wayland. On Wayland, the program in front is not known, so the text is not styled for it.',
        },
        {
          question: 'Where is my dictation history kept?',
          answer:
            'On your device. History keeps each dictation so that you can copy it again, and opens from Settings or the tray icon. Turn off Keep history, and the history is deleted.',
        },
        {
          question: 'Is there a Mac version?',
          answer: 'Not yet. Hearthscale is available for Windows 10 and 11 and for Linux, 64-bit.',
        },
      ],
    },
    meetingNotes: {
      h1: 'AI meeting notes, with no bot in the call.',
      lead: [
        'Every word as people speak, and clear notes when the meeting ends.',
        'On your own device, for Windows and Linux. Free, with no account.',
      ],
      points: [
        {
          title: 'An AI note taker without a bot.',
          body: 'Both sides of a call are heard through your microphone and the sound your device plays. Nothing joins the meeting, so any call program works, and so does a meeting in a room. When a call program starts to use your microphone, you are asked whether to take notes.',
        },
        {
          title: 'Notes in the shape of your meeting.',
          body: 'Write short points under My notes while people speak, then choose Stop. Your points and the transcript become notes under the sections of a meeting type, such as a one-on-one or a sales call. Your own words stay as you wrote them, and the time after each added line opens that moment of the transcript.',
        },
        {
          title: 'A live transcript, with names.',
          body: 'Every line shows as people speak, with who said it and when. Name a speaker once, and every line of theirs takes the name. Telling the voices apart needs a speaker model, called a diarization model, which is optional.',
        },
        {
          title: 'Ask about one meeting, or all of them.',
          body: 'Ask answers questions about one meeting, or about every meeting from the start page. Save the requests you make often, such as a follow-up mail or the next steps, and type / to use one. Search finds meetings by their title, notes or transcript.',
        },
        {
          title: 'Transcribe a meeting recording.',
          body: 'Have a recording already? Choose Transcribe a recording and pick the sound file. It becomes a meeting like any other, with a transcript and notes.',
        },
        {
          title: 'Local, offline meeting transcription.',
          body: 'With the transcription and chat models on your device, the transcript and the notes need no internet connection. The sound is not kept: each meeting is a folder of text files (Markdown) on your device. Nothing leaves it unless you choose a cloud model.',
        },
      ],
      steps: {
        title: 'Your first notes in three steps.',
        items: [
          {
            title: 'Get Hearthscale.',
            body: 'Hearthscale is free for Windows 10 and 11 and for Linux, with no account. Hearthscale Server, which installs with it, runs the models.',
          },
          {
            title: 'Add Meeting notes.',
            body: 'Install Meeting notes from the Marketplace. The introduction offers a transcription model and a chat model recommended for your device: download both.',
          },
          {
            title: 'Record a meeting.',
            body: 'Open Meeting notes from the rail and choose Record. Choose Stop when the meeting ends, and your notes appear.',
          },
        ],
      },
      compare: {
        title: 'How Meeting notes compares.',
        note: 'From each maker’s own pages, checked on 16 November 2026. Otter, Granola and Fireflies also run on Mac and phones, and let a team share notes.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Records with no bot in the call',
            cells: ['Yes', 'Yes, in the desktop app', 'Yes', 'Yes, in the desktop app'],
          },
          {
            label: 'Where speech becomes text',
            cells: ['On your device', 'In the cloud', 'In the cloud', 'In the cloud'],
          },
          {
            label: 'With no internet connection',
            cells: [
              'Works',
              'Records, and transcribes once online',
              'Transcription needs a connection',
              'Transcription needs a connection',
            ],
          },
          {
            label: 'Systems',
            cells: [
              'Windows and Linux',
              'Mac, Windows, iPhone, Android and Chrome',
              'Mac, Windows, iPhone and Android',
              'Mac, Windows, iPhone, Android and Chrome',
            ],
          },
          {
            label: 'Free plan',
            cells: [
              'Free, with no limit on minutes',
              '300 minutes a month, 30 minutes a meeting',
              'Notes older than 30 days need a paid plan',
              'Limited AI summaries, 400 minutes of storage',
            ],
          },
          { label: 'Account', cells: ['Not needed', 'Needed', 'Needed', 'Needed'] },
        ],
        sources: [
          { label: 'Otter: Pricing', url: 'https://otter.ai/pricing' },
          { label: 'Otter: Home page', url: 'https://otter.ai/' },
          { label: 'Otter: Desktop app', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter Help: Record with Otter offline',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: Home page', url: 'https://www.granola.ai/' },
          { label: 'Granola: Pricing', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: Security', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: Pricing', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: Desktop app', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: Desktop app launch',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies Guide: Upload files in the mobile app',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Frequently asked questions about AI meeting notes.',
      faq: [
        {
          question: 'Does a bot join my meeting?',
          answer:
            'No. Nothing joins the call, so the other people see no bot and no extra participant. Your own device records the meeting.',
        },
        {
          question: 'Does it work with Zoom, Microsoft Teams and Google Meet?',
          answer:
            'Yes, and with Webex, Zoho Meeting, Jitsi Meet, Slack huddles, Discord, WhatsApp and any other call program, in a browser or as an app. The sound is taken from your own device, not from the call service.',
        },
        {
          question: 'Does it work for meetings in person, lectures and phone calls?',
          answer:
            'Yes. In a room, the microphone of your device records everyone who speaks near it, so a meeting in person or a lecture works like a call. A phone call is heard in full when you make it with a call program on your device. With a call on a separate phone, only what the microphone of your device hears is recorded.',
        },
        {
          question: 'Do I need consent to record a meeting?',
          answer:
            'Always ask. Tell everyone that you take notes from a recording, and get their consent before you choose Record. Because no bot joins the call, the other people see no sign of the recording. The rules on recording differ from country to country.',
        },
        {
          question: 'Can I use it for meetings with patients or clients?',
          answer:
            'With the models on your device, the sound, the transcript and the notes stay on it, and the sound is not kept. With a model on another of your devices, what that model needs goes there over an encrypted connection. With a cloud model, it goes to the provider. Usage data never contains your conversations or files, and you can turn it off in Settings → Privacy.',
        },
        {
          question: 'Is there a free AI note taker with no limits?',
          answer:
            'Meeting notes is free and needs no account. There are no minutes to count and no cap on meetings, because the work happens on your own device.',
        },
        {
          question: 'Which languages can it transcribe?',
          answer:
            'Those of the transcription model you choose. In Settings → Apps → Meeting notes, choose your languages under Models, then a model for them. Hearthscale’s own menus are in English.',
        },
        {
          question: 'What do I need to run it?',
          answer:
            'Windows 10 or 11, or Linux, on a 64-bit device. The introduction offers the models recommended for your device. Notes from a chat model under about 4 billion parameters, a measure of a model’s size, often repeat the transcript, so choose a larger one if your device can run it.',
        },
        {
          question: 'Is there a version for Mac?',
          answer: 'Not yet. Hearthscale and Meeting notes run on Windows 10 and 11 and on Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Make and edit pictures with local AI.',
      lead: [
        'Write what you want to see, and the picture is made on your own device.',
        'Free for Windows and Linux, with no credits and no account.',
      ],
      points: [
        {
          title: 'Pictures from a few words.',
          body: 'Describe the picture and choose Make. Pick the shape and size, and add a style such as Photo, Watercolour or Pixel art if you like. Then vary a picture a little or a lot, or make more like it.',
        },
        {
          title: 'Edit your photos with words.',
          body: 'Open a photo of your own, or a picture you made, and say what to change, such as the season or the light. To change one part, mark it with the brush or a box and say what goes there; everything outside the marks stays as it was. With a model made for editing, such as Qwen-Image-Edit or FLUX.1 Kontext, one press removes all text or the background. You can also extend a picture past its edges, or enlarge it into a larger, sharper copy.',
        },
        {
          title: 'Run Stable Diffusion and FLUX locally.',
          body: 'Hearthscale Server runs the image model families Stable Diffusion, FLUX, Qwen-Image and Z-Image, among others, with models such as FLUX 3 Image Klein and Qwen-Image 2.1. Choose a model in the picker under the prompt, or search Hugging Face, the site where open models are shared, from the Server. Compare two to four models on the same words, side by side, to choose the one you like.',
        },
        {
          title: 'An offline AI image generator.',
          body: 'After the first downloads, Image studio needs no internet connection. Your words and pictures go only to your own Hearthscale Servers, never to a cloud service, and the pictures stay in Image studio’s own folder.',
        },
        {
          title: 'See what your device can run.',
          body: 'A model too large for your device is never recommended. Before you download a file in the Server, a mark under it shows whether your graphics card can hold all of the model or part of it, or whether the file is likely too large for your device.',
        },
        {
          title: 'Use the graphics card of another device.',
          body: 'Pictures are made on this device or on a Hearthscale Server you paired with it. Pair a laptop with the Server on your desktop, and make pictures on the laptop with the desktop’s graphics card. The connection between them is end-to-end encrypted.',
        },
      ],
      steps: {
        title: 'Your first picture in three steps.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows 10 or 11, or 64-bit Linux, and open it. Hearthscale Server comes with it and installs the programs that run image models, so there is no setup to follow. The first start needs an internet connection.',
          },
          {
            title: 'Install Image studio.',
            body: 'Open Image studio in the Marketplace and choose Install. Image studio is free and needs no account.',
          },
          {
            title: 'Download a model and choose Make.',
            body: 'When you first open Image studio, download the image model recommended for your device. Then write what you want to see and choose Make.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about making pictures with local AI.',
      faq: [
        {
          question: 'Is this AI image generator free?',
          answer:
            'Yes. Hearthscale and Image studio are free and need no account. Pictures are made on your own device, so there are no credits to buy and no limit on how many you make.',
        },
        {
          question: 'Can I generate AI images offline?',
          answer:
            'Yes. You need an internet connection only to install Hearthscale and Image studio and to download models. Then turn the connection off: making and editing pictures keeps working.',
        },
        {
          question: 'Do I need a graphics card (GPU)?',
          answer:
            'No, but pictures take less time with one. Without a graphics card, pictures are made on the processor. On Windows with an NVIDIA graphics card, the Server installs a faster build for that card in the background.',
        },
        {
          question: 'Which image models can I use?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL and 3, FLUX.1, FLUX.1 Kontext and FLUX.2, Qwen-Image and Qwen-Image-Edit, Z-Image Turbo, and the other families of stable-diffusion.cpp, the program in Hearthscale Server that runs image models. The Server finds the extra files each model needs, such as a text encoder, and downloads them with it.',
        },
        {
          question: 'How do I run Stable Diffusion locally on Windows?',
          answer:
            'Install Hearthscale and Image studio. Then choose Get more models in Image studio’s model picker, and download a Stable Diffusion model from Hugging Face in the Server. Hearthscale Server installs the program that runs it, so there is nothing to install by hand and no node graph to build. Choose the model’s .safetensors or GGUF file, because a .ckpt file can’t be read.',
        },
        {
          question: 'Can I use the pictures commercially?',
          answer:
            'That depends on the licence of the model you made the picture with. Some licences allow commercial use and some limit it. Where a model’s licence limits commercial use, a note in the model picker names that licence. Read the licence on the model’s Hugging Face page before you sell or publish a picture.',
        },
        {
          question: 'Does it work on Linux or Mac?',
          answer:
            'On Linux, yes. On a Mac, not yet. Hearthscale runs on Windows 10 and 11 and on 64-bit Linux, and Image studio works on both, except in the Windows on Arm build, where image, music and video are off.',
        },
      ],
    },
    imageEditor: {
      h1: 'Edit photos with AI, on your own device.',
      lead: [
        'Say what to change, or mark a part and say what goes there.',
        'Free for Windows and Linux, with no credits and no account.',
      ],
      points: [
        {
          title: 'Edit a photo with words.',
          body: 'Open a photo of your own, or a picture you made, and write what to change, such as “a stormy night with high waves”. The changed picture joins your library beside the original. Choose Before and after, and slide a line across the picture to compare the two.',
        },
        {
          title: 'Change one part, and keep the rest.',
          body: 'Mark a part with the brush or a box, in up to four colours, and say what goes in each colour. One press changes each area in turn, and every pixel outside the marks stays as it was. Soft edge blends the change into the picture, and Invert marks everything you have not marked.',
        },
        {
          title: 'Remove objects, text and backgrounds.',
          body: 'To remove something, such as a stranger on the beach, mark it and write nothing. With a model made for editing, one press removes all the text, the interface of a game or an app, or the background, which leaves the main subject on plain white.',
        },
        {
          title: 'Add something from another photo.',
          body: 'With a model made for editing, add pictures for your words to refer to: a photo of a shirt for a person you marked, or of a lamp for an empty corner. Add them to the whole picture or to one marked area.',
        },
        {
          title: 'Extend and enlarge a photo.',
          body: 'Extend a picture past its edges on the sides you pick, to turn a portrait into a wide desktop picture. Enlarge makes a larger, sharper copy with an upscale model, such as Real-ESRGAN. If you have none, download the one recommended for your device.',
        },
        {
          title: 'Choose a model made for editing.',
          body: 'Models such as FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit and Qwen-Image 2.1 are made for editing. Choose one in the picker under the prompt, or find more on Hugging Face, the site where open models are shared. On a laptop, you can use the graphics card of another device you paired with it.',
        },
        {
          title: 'An offline AI photo editor.',
          body: 'After the first downloads, Image studio needs no internet connection. Your photos and your words go only to your own Hearthscale Servers, never to a cloud service, so there is no queue and no daily limit.',
        },
      ],
      steps: {
        title: 'Your first edit in three steps.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows 10 or 11, or 64-bit Linux, and open it. Hearthscale Server comes with it and installs the programs that run image models, so there is no setup to follow. The first start needs an internet connection.',
          },
          {
            title: 'Install Image studio and a model.',
            body: 'Open Image studio in the Marketplace and choose Install. Then choose Get more models in the model picker, and download a model made for editing, such as FLUX.2 klein 4B.',
          },
          {
            title: 'Open a photo and say what to change.',
            body: 'Choose Open a picture beside the prompt. Write what to change, such as “Remove the bicycle by the wall”, and choose Change the picture. Save as… puts the result wherever you like.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about editing photos with local AI.',
      faq: [
        {
          question: 'Is this AI image editor free?',
          answer:
            'Yes. Hearthscale and Image studio are free and need no account. Photos are edited on your own device, so there are no credits to buy and no limit on how many changes you make.',
        },
        {
          question: 'Can I edit photos with AI offline?',
          answer:
            'Yes. You need an internet connection only to install Hearthscale and Image studio and to download models. Then turn the connection off: editing keeps working.',
        },
        {
          question: 'Are my photos uploaded?',
          answer:
            'No. A photo goes only to Hearthscale Server on your own device, or to the Server of another device you paired with it, over an end-to-end encrypted connection. Image studio keeps a copy in its own folder, and the photo you opened does not change.',
        },
        {
          question: 'How do I remove a person or an object from a photo?',
          answer:
            'Open the photo in Image studio, and paint over the person or the object with the brush, or draw a box around it. Write nothing for that area, and choose Remove 1 area.',
        },
        {
          question: 'How do I remove the background from a photo?',
          answer:
            'Open the photo, choose a model made for editing, such as FLUX.2 klein, and choose Remove the background. The main subject stays, on a plain white background, not a transparent one.',
        },
        {
          question: 'Is there a free, local alternative to Photoshop’s Generative Fill?',
          answer:
            'Yes. In Image studio, mark a part of a photo and say what goes there: only that part changes, on your own device. Image studio is free, and the code of the app is open source under the MIT licence. Changes are made with AI models; there are no layers or colour tools, as a full photo editor has.',
        },
        {
          question: 'Which picture files can I open?',
          answer:
            'PNG, JPEG and WebP. A photo opens as a copy of at most about one megapixel, such as 1024 × 1024, the size image models are made for, and every picture is saved as a PNG file. To make it larger, choose Enlarge.',
        },
        {
          question: 'Do I need a graphics card (GPU)?',
          answer:
            'No, but pictures take less time with one. Without a graphics card, pictures are made on the processor. On Windows with an NVIDIA graphics card, the Server installs a faster build for that card in the background.',
        },
        {
          question: 'Does it work on Linux or Mac?',
          answer:
            'On Linux, yes. On a Mac, not yet. Hearthscale runs on Windows 10 and 11 and on 64-bit Linux, and Image studio works on both, except in the Windows on Arm build, where image, music and video are off.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Make songs with AI, on your own device.',
      lead: [
        'Describe a song in a few words, then shape it on tracks in Music studio.',
        'Free and offline, with no account needed.',
      ],
      points: [
        {
          title: 'A free AI song generator.',
          body: 'Describe a song, pick a style and choose Make. Each new piece can come as up to four takes: listen to each and keep the one you like. For a song with vocals, write the lyrics by section, or choose Write lyrics for a draft from your chat model.',
        },
        {
          title: 'Change any part of a song.',
          body: 'Change a clip’s style, redo some of its bars, extend it or add an instrument. Each music model does different things, and only what the chosen model can do appears. With a chat model, you can also type what to change beside the timeline, and undo each change in one step.',
        },
        {
          title: 'Mix it on tracks.',
          body: 'Move, loop, trim, cut and fade clips, and set each track’s volume and pan. Import a recording, or record from your microphone with a count-in. Save a clip as a snippet and drop it into another song in that song’s tempo and key. Export the song as a WAV file, or each track as a file of its own.',
        },
        {
          title: 'Split a song into stems.',
          body: 'Drop a WAV, MP3, FLAC, OGG or M4A file on Music studio, open the clip’s menu and choose Split into stems. The vocals, drums, bass and the rest go on tracks of their own, so you can mute the vocals or export them alone. The split happens on your device with no minute limit, using the separation model you choose on Music studio’s page in Settings → Apps, such as HTDemucs.',
        },
        {
          title: 'Run ACE-Step 1.5 and other music models.',
          body: 'Make songs with models such as ACE-Step 1.5, Stable Audio 3 and MiniMax Music 3. In the picker beside Make, see how much memory each model needs, and download one that is not on your device yet.',
        },
        {
          title: 'A local AI music generator.',
          body: 'Songs are made with music models on your own device, or on a Hearthscale Server you paired with it, never in a cloud service. Your songs, versions and snippets stay in Music studio’s database on your device.',
        },
      ],
      steps: {
        title: 'From nothing to a finished song.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale and install it on your Windows or Linux device. Hearthscale Server, which runs the music models, comes with it.',
          },
          {
            title: 'Install Music studio.',
            body: 'Find Music studio in the Marketplace and choose Install. When it opens, choose Download on the card with the music model recommended for your device.',
          },
          {
            title: 'Describe a song and choose Make.',
            body: 'Type a few words, such as “warm lo-fi beat with soft piano and rain”, pick a style and choose Make. Keep the take you like, then mix the song and export it.',
          },
        ],
      },
      compare: {
        title: 'How Music studio compares with Suno.',
        note: 'Suno is an online service that works in a browser, on a Mac too, and in apps for iPhone and Android. With Music studio, songs are made on your own device. The facts about Suno come from suno.com on 1 December 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'Price', cells: ['Free', 'Free', '10 USD a month, or 96 USD a year'] },
          { label: 'Song credits', cells: ['None needed', '50 a day', '2,500 a month'] },
          { label: 'Song downloads', cells: ['Export with no limit', 'None', '20 a month'] },
          {
            label: 'Where songs are made',
            cells: ['On your device', 'In Suno’s online service', 'In Suno’s online service'],
          },
          { label: 'Works offline', cells: ['Yes', 'No', 'No'] },
          {
            label: 'Where you use it',
            cells: [
              'Windows and Linux',
              'Browser, iPhone and Android',
              'Browser, iPhone and Android',
            ],
          },
          {
            label: 'Commercial use',
            cells: ['Depends on the model’s licence', 'No', 'Yes, for downloaded songs'],
          },
          { label: 'Stem separation', cells: ['Yes', 'No', 'Yes'] },
        ],
        sources: [
          { label: 'Suno pricing', url: 'https://suno.com/pricing' },
          { label: 'Suno home page and questions', url: 'https://suno.com/' },
          { label: 'Suno Terms of Service', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Frequently asked questions about making music with local AI.',
      faq: [
        {
          question: 'Is this AI music generator free?',
          answer:
            'Yes. Hearthscale and Music studio cost nothing and need no account. There are no credits to buy: the only limit on how many songs you make is the time your device takes.',
        },
        {
          question: 'Can I make AI music offline?',
          answer:
            'Yes. Once Hearthscale, Music studio and your models are downloaded, you can make, change, split and mix songs with no internet connection.',
        },
        {
          question: 'Can it make songs with vocals?',
          answer:
            'Yes, with a model made for singing, which needs more memory than some devices have. For music with no vocals, turn on Instrumental.',
        },
        {
          question: 'Can I use the songs commercially?',
          answer:
            'Only as far as the licence of the music model allows. Licences differ from model to model, and models whose licence limits commercial use are marked in the model picker. Read the licence on the model’s Hugging Face page before you publish or sell a song.',
        },
        {
          question: 'Is there a free, open-source Suno alternative?',
          answer:
            'Music studio is free, and the code of the app is open source under the MIT licence. Songs are made with music models you download, such as ACE-Step 1.5, on your own device instead of in an online service. The comparison on this page shows how Music studio and Suno differ.',
        },
        {
          question: 'Can I use it as a free vocal splitter?',
          answer:
            'Yes. Split a song into stems, then export the vocals alone, or mute them and practise along with the rest. Music studio is free, and so is every split, with no limit on minutes or songs.',
        },
        {
          question: 'Do I need a graphics card to make music?',
          answer:
            'No, but songs take less time with one. Hearthscale Server runs ACE-Step and Stable Audio 3 with audio.cpp, a program for music models that has builds for graphics cards and for the processor alone.',
        },
        {
          question: 'Is Music studio available for Mac?',
          answer:
            'Not yet. Music studio needs Hearthscale, which runs on Windows 10 and 11 and on 64-bit Linux. The Windows on Arm build has music turned off.',
        },
      ],
    },
    files: {
      h1: 'Chat with your documents, on your own device.',
      lead: [
        'Ask what your PDFs, Word files and spreadsheets say, and see the page behind each answer.',
        'Free, private, and offline once your models are downloaded.',
      ],
      points: [
        {
          title: 'Ask in your own words.',
          body: 'Add a folder to File search, the AI search built into Hearthscale, then ask Ash, Hearthscale’s free assistant. Ash searches your files by their words and by their meaning, reads the passages that answer the question, and names the file and the page. Try “What does my rental agreement say about pets?”',
        },
        {
          title: 'Every answer shows its sources.',
          body: 'Under each answer, Sources lists every file Ash read, with a chip for each page. Click a page, and the file opens at that page in the Files app beside the conversation, so you can check the answer yourself.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint and more.',
          body: 'Hearthscale reads the text of PDF, Word, Excel, PowerPoint and OpenDocument spreadsheet files, and of text files such as Markdown and CSV. Pages with no text, such as scans, are read by the vision model of the Server on this device, a model made for pictures. Photos and other files are found by their name, folder, size and date.',
        },
        {
          title: 'One folder, or the whole device.',
          body: 'Add a folder, or every fixed drive of this device. Hearthscale leaves out system and program folders, hidden files, and the folders that hold passwords and browser profiles. Ash searches the places in your home folder and in the folders you attach; for a place on another drive, choose Attach → Search in.',
        },
        {
          title: 'Search by meaning, with nothing to set up.',
          body: 'An embedding model, a model that turns text into numbers that stand for what it means, lets a search find a passage by what it says, not only by its exact words. When you add your first place, your Server downloads a recommended embedding model, and on a device with a graphics card a rerank model too, so that the best passages come first. You set up no database and write no code.',
        },
      ],
      steps: {
        title: 'Ask your first question.',
        items: [
          {
            title: 'Install Hearthscale and Ash.',
            body: 'Download Hearthscale for Windows or Linux. Install Ash from the Marketplace on the rail, and choose a chat model in the composer.',
          },
          {
            title: 'Add a folder to File search.',
            body: 'Open Settings → File search, choose Add → Folder…, and pick the folder. A search by words works within minutes, and the meanings follow.',
          },
          {
            title: 'Ask, then check the sources.',
            body: 'Start a conversation with Ash and ask your question. Under the answer, click a page in Sources to read it in the file.',
          },
        ],
      },
      faqNote: 'Frequently asked questions about chatting with your documents.',
      faq: [
        {
          question: 'Can I chat with a PDF offline?',
          answer:
            'Yes. Attach the PDF to a conversation with Ash, or add the PDF’s folder to File search, and ask. With a local model, the PDF is read page by page on your device, and no step needs an internet connection.',
        },
        {
          question: 'What is local RAG?',
          answer:
            'RAG, retrieval-augmented generation, means that the passages of your documents that fit a question are found first, and the answer is written from them. Local RAG does the search and the answer on your own devices, so the documents never go to an online service. In Hearthscale, File search finds the passages and Ash answers from them.',
        },
        {
          question: 'Do my documents leave my device?',
          answer:
            'Not with local models. The text of your files goes only to the Servers that run your models, on this device or another of your devices, and the connection between devices is encrypted. If you choose a cloud service as Ash’s model, the passages Ash reads go to that service.',
        },
        {
          question: 'Which files are not read?',
          answer:
            'Photos and other files with no text are found by their name, folder, size and date, not by what they show. Files that OneDrive keeps only online are not downloaded, and documents over 200 MiB and text files over 20 MiB are skipped. Settings → File search lists each file not read in full, with the reason.',
        },
        {
          question: 'Is Hearthscale a local NotebookLM alternative?',
          answer:
            'For questions about your own files, yes. NotebookLM, now called Gemini Notebook, is an online service from Google that you use with a Google Account. With Hearthscale, File search reads whole folders where they are, on your device, with no account.',
        },
        {
          question: 'How long does it take to read my files?',
          answer:
            'A search by words works within minutes of adding a folder. The meanings take longer, and for a large folder on a device with no graphics card, they can take hours. Reading pauses while an agent writes a reply and while the device runs on battery. Status in Settings → File search shows how far each place is read.',
        },
        {
          question: 'Can I search only one folder?',
          answer:
            'Yes. In the composer, choose Attach → Search in, then the place. Searches in that conversation read only that place until you choose All places.',
        },
        {
          question: 'Is it free?',
          answer: 'Yes. Hearthscale, File search and Ash are free, with no account needed.',
        },
      ],
    },
  },
} as const;
