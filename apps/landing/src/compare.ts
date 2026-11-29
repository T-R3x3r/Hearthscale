/**
 * The pages that set Hearthscale beside another product, in English alone:
 * the address, the name the footer's link carries, the title and the
 * description of each, and its words in the shape of a landing page. Each
 * fact about the other product names its source and the day it was read.
 */
export const COMPARE = {
  compareOllama: {
    path: '/compare/ollama',
    name: 'Ollama',
    title: 'Ollama GUI for Windows and Linux - Hearthscale',
    description:
      'A free desktop app for your Ollama models on Windows and Linux, with image, speech and music models, and access from your other devices.',
    words: {
      h1: 'An Ollama GUI for Windows and Linux.',
      lead: [
        'Use your Ollama models in a free desktop app, or run the same files without Ollama.',
        'Add image, speech and music models, and reach them from your other devices.',
      ],
      points: [
        {
          title: 'A desktop app for your Ollama models.',
          body: 'Start Ollama, and Hearthscale lists it under Settings → Providers. Ollama’s models then show in the model picker beside the models of Hearthscale Server, ready for Ash, the assistant, and other apps. Hearthscale doesn’t start Ollama or manage Ollama’s models.',
        },
        {
          title: 'An Ollama GUI for Linux.',
          body: 'Ollama’s own desktop app runs on macOS and Windows, so on Linux, Ollama is a command and a background service. Install Hearthscale on 64-bit Linux from the Debian package or the AppImage, and you get the same app as on Windows, with your Ollama models in it. Hearthscale Server runs there too, with the same runtimes for pictures, speech and music.',
        },
        {
          title: 'Image generation on Windows and Linux.',
          body: 'Ollama’s experimental image generation ran on macOS and on Linux with an NVIDIA graphics card, and Ollama removed it for the time being in version 0.32.6, in August 2026. Hearthscale Server makes and edits pictures on Windows and Linux with stable-diffusion.cpp, a runtime (the program that runs a model) for FLUX, Qwen-Image, Z-Image and other image models. The extra files that an image model needs download with it. Make and change pictures in Image studio, a free app from the Marketplace.',
        },
        {
          title: 'Speech to text, text to speech and music.',
          body: 'Ollama runs a few speech models: LFM3 Audio for transcription, speech and translation on Windows, Linux and Apple silicon, and Phonon for speech on Apple silicon only. Hearthscale Server runs Whisper, Parakeet and other transcription models, also live and with speakers told apart, Kokoro and VITS voices, and models for music and for splitting a song into vocals, drums and the rest. Use them in Dictation, Meeting notes and Music studio, free apps from the Marketplace.',
        },
        {
          title: 'Your models on your other devices, with no open port.',
          body: 'Ollama accepts connections only from the same device until you set OLLAMA_HOST, and the local API accepts requests without a key, so Ollama’s own FAQ points to a proxy or a tunnel. Hearthscale Server needs none of them. Devices on your Hearthscale account connect with no setup, devices on the same network need no account, and you allow or deny each new device on the Server. Connections are end-to-end encrypted, and a device that uses the models can’t reach the files, commands or passwords of the device that runs the Server.',
        },
        {
          title: 'An Open WebUI alternative that runs the models too.',
          body: 'Open WebUI is a self-hosted chat interface for Ollama and other model servers. You install it with Docker, Python or the Open WebUI Desktop app, the first account becomes the administrator, and pictures come from a separate engine such as ComfyUI or AUTOMATIC1111. Hearthscale includes the Server that downloads and runs chat, image, speech and music models, and each person keeps their conversations on their own device. Open WebUI suits a team that wants one web address, with accounts and roles for every user.',
        },
      ],
      steps: {
        title: 'How to use your Ollama models in Hearthscale.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows or Linux and open it. Then install Ash, the assistant, from the Marketplace. You need no account.',
          },
          {
            title: 'Start Ollama.',
            body: 'Start Ollama as you usually do. Hearthscale lists it under Settings → Providers → Runtimes on this device. If Ollama listens at another address, correct the address there.',
          },
          {
            title: 'Choose an Ollama model.',
            body: 'In Ash, click the model at the bottom right of the composer and choose one of Ollama’s models. To run the same model without Ollama, open My models in the Server, choose Import model, and choose Use in place beside it under Models in other apps.',
          },
        ],
      },
      compare: {
        title: 'Hearthscale and Ollama.',
        note: 'Facts about Ollama come from ollama.com, docs.ollama.com and Ollama’s releases on GitHub. Checked on 16 November 2026.',
        columns: ['Hearthscale', 'Ollama'],
        rows: [
          { label: 'Desktop app', cells: ['Windows and Linux', 'macOS and Windows'] },
          { label: 'macOS', cells: ['Not yet', 'Yes, with MLX on Apple silicon'] },
          { label: 'Command line and Docker', cells: ['Yes', 'Yes'] },
          { label: 'Image generation', cells: ['Yes', 'No, removed in 0.32.6'] },
          {
            label: 'Speech to text',
            cells: ['Yes, also live', 'With a few models, such as LFM3 Audio'],
          },
          {
            label: 'Text to speech',
            cells: ['Yes, Kokoro and VITS voices', 'Phonon on Apple silicon, LFM3 Audio'],
          },
          { label: 'Music and stems', cells: ['Yes', 'No'] },
          {
            label: 'Use from another device',
            cells: ['Encrypted, each device approved', 'Set OLLAMA_HOST; no authentication'],
          },
          {
            label: 'API',
            cells: ['OpenAI- and Anthropic-compatible', 'Ollama, OpenAI- and Anthropic-compatible'],
          },
          { label: 'Cloud models', cells: ['Add a cloud service', 'Ollama’s cloud models'] },
        ],
        sources: [
          { label: 'Ollama’s new app: macOS and Windows', url: 'https://ollama.com/blog/new-app' },
          {
            label: 'Ollama 0.34.2 release notes',
            url: 'https://github.com/ollama/ollama/releases/tag/v0.34.2',
          },
          { label: 'Ollama on Linux', url: 'https://docs.ollama.com/linux' },
          { label: 'Ollama on macOS', url: 'https://docs.ollama.com/macos' },
          {
            label: 'Ollama 0.40.0 release notes: MLX on Apple silicon',
            url: 'https://github.com/ollama/ollama/releases/tag/v0.40.0',
          },
          { label: 'Ollama in Docker', url: 'https://docs.ollama.com/docker' },
          {
            label: 'Ollama 0.14.1 release notes: image generation',
            url: 'https://github.com/ollama/ollama/releases/tag/v0.14.1',
          },
          {
            label: 'Ollama 0.32.6 release notes: image generation removed',
            url: 'https://github.com/ollama/ollama/releases/tag/v0.32.6',
          },
          { label: 'Ollama speech (Phonon)', url: 'https://docs.ollama.com/capabilities/speech' },
          { label: 'Phonon in the Ollama library', url: 'https://ollama.com/library/phonon' },
          {
            label: 'LFM3 Audio in the Ollama library',
            url: 'https://ollama.com/library/lfm3-audio',
          },
          {
            label: 'Ollama 0.40.13 release notes: LFM3 on Linux and Windows',
            url: 'https://github.com/ollama/ollama/releases/tag/v0.40.13',
          },
          {
            label: 'Ollama’s OpenAI compatibility',
            url: 'https://docs.ollama.com/api/openai-compatibility',
          },
          { label: 'Ollama FAQ', url: 'https://docs.ollama.com/faq' },
          { label: 'Ollama API authentication', url: 'https://docs.ollama.com/api/authentication' },
          { label: 'Ollama cloud', url: 'https://docs.ollama.com/cloud' },
          { label: 'Ollama integrations', url: 'https://docs.ollama.com/integrations' },
          {
            label: 'Open WebUI quick start',
            url: 'https://docs.openwebui.com/getting-started/quick-start',
          },
          {
            label: 'Open WebUI image generation',
            url: 'https://docs.openwebui.com/features/chat-conversations/image-generation-and-editing',
          },
          {
            label: 'Open WebUI roles',
            url: 'https://docs.openwebui.com/features/authentication-access/rbac/roles',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Hearthscale and Ollama.',
      faq: [
        {
          question: 'Is Hearthscale an alternative to Ollama?',
          answer:
            'Yes, and you can also keep both. Hearthscale Server downloads models from Hugging Face and runs them, and it runs the model files that Ollama already keeps, with no copy. While Ollama runs, Hearthscale lists Ollama’s models too.',
        },
        {
          question: 'Hearthscale vs Ollama: which one should I use?',
          answer:
            'Choose Ollama if you use macOS, where Ollama runs models with MLX (Apple’s framework for machine learning), if you want Ollama’s cloud models, or if you work with one of the many coding tools and apps that connect to Ollama. Choose Hearthscale for a desktop app on Linux, for image, speech and music models next to your chat models, and for apps that use them. Hearthscale is in early access and doesn’t run on macOS yet.',
        },
        {
          question: 'Does Ollama have a GUI?',
          answer:
            'Yes, on macOS and Windows. In Ollama’s desktop app, you download models and chat with them. In Hearthscale, Ollama’s models show in the same model picker as the models of Hearthscale Server, so you can use them in Ash and other apps.',
        },
        {
          question: 'Is there an Ollama GUI for Linux?',
          answer:
            'Not from Ollama: on Linux, Ollama has no desktop app, only the command line. Hearthscale runs on 64-bit Linux and shows your Ollama models while Ollama runs, or runs the same model files in Hearthscale Server.',
        },
        {
          question: 'Can Ollama generate images?',
          answer:
            'Not today. Ollama added experimental image generation in January 2026, on macOS and on Linux with CUDA, and removed it in version 0.32.6. Hearthscale Server makes pictures on Windows and Linux, and developers send a prompt to /v1/images/generations on the Server’s OpenAI-compatible API.',
        },
        {
          question: 'Does Ollama have text to speech?',
          answer:
            'Yes, with a few models: Phonon on Apple silicon, and LFM3 Audio, a model for transcription and translation as well, also on Windows and Linux. Hearthscale Server has Kokoro and VITS voices, and developers reach them through /v1/audio/speech.',
        },
        {
          question: 'Does Hearthscale run on macOS?',
          answer:
            'Not yet. Today, Hearthscale is for Windows 10 and 11 and for 64-bit Linux. Ollama runs on macOS 14 Sonoma and later.',
        },
      ],
    },
  },
  compareLmStudio: {
    path: '/compare/lm-studio',
    name: 'LM Studio',
    title: 'LM Studio alternative for Windows and Linux - Hearthscale',
    description:
      'Run the models LM Studio keeps, with no copy, and add image, speech and music models on Windows and Linux. Free, with no account needed.',
    words: {
      h1: 'An LM Studio alternative for images, speech and music.',
      lead: [
        'Run the models you keep in LM Studio, where they are.',
        'Add pictures, voices and music on Windows and Linux, and share models between your devices.',
      ],
      points: [
        {
          title: 'Use your LM Studio models in place.',
          body: 'Hearthscale Server finds the models in LM Studio’s folder and lists them under Models in other apps. Choose Use in place, and the Server reads each file where it is: nothing is copied, LM Studio doesn’t need to run, and LM Studio’s files are never changed or deleted. To use LM Studio’s own server instead, start it in LM Studio, and Hearthscale lists it under Settings → Providers.',
        },
        {
          title: 'Image generation without a plugin.',
          body: 'LM Studio runs language models. Image generation comes only from community plugins on the LM Studio Hub: one sends your prompt to Hugging Face’s cloud with your access token, and others need a separate program such as Draw Things. Hearthscale Server runs FLUX, Qwen-Image, Z-Image and other image models on your own device, and each download includes the extra files the model needs. Image studio, free on the Marketplace, is where you make and change pictures.',
        },
        {
          title: 'Text to speech, transcription and music.',
          body: 'In LM Studio Bionic, the agent app, you can talk instead of typing and have answers read aloud, offline, but LM Studio’s local API has no route for audio. Hearthscale Server runs transcription models such as Whisper and Parakeet, also on live speech, and Kokoro and VITS voices, for every app and script through one API. It also runs music models, and models that split a song into stems: separate tracks for vocals, drums, bass and the rest. Make songs and work with their stems in Music studio, a free app.',
        },
        {
          title: 'Remote access with no account.',
          body: 'LM Studio serves other devices in two ways: Serve on Local Network, with API tokens off until you turn them on, and LM Link, a preview over Tailscale that needs an LM Studio account and an internet connection. LM Link also reaches iPhone and iPad through Locally, the LM Studio mobile app. Hearthscale Server works on the same network with no account and no internet, and shows Allow and Deny for every device that asks. Devices on other networks connect through your Hearthscale account or the Server’s endpoint id, an address and key in one, end-to-end encrypted.',
        },
        {
          title: 'An alternative to LM Studio Bionic.',
          body: 'Bionic is LM Studio’s agent for documents, code and control of the programs on your screen. It is free with local models, and Bionic+ adds models hosted in the US for 20 USD a month. Ash is the free agent made for Hearthscale: with Ash, you ask about your files, make Word, Excel and PowerPoint files, tidy folders and research questions on the web, with any chat model you choose. Ash runs in a sandbox, at the permission level you set.',
        },
      ],
      steps: {
        title: 'How to use your LM Studio models in Hearthscale.',
        items: [
          {
            title: 'Get Hearthscale.',
            body: 'Download Hearthscale for Windows or Linux; Hearthscale Server comes with it. Then install Ash from the Marketplace.',
          },
          {
            title: 'Add the LM Studio models.',
            body: 'Open the Server, go to My models and choose Import model. Under Models in other apps, choose Use in place beside each LM Studio model you want.',
          },
          {
            title: 'Start a conversation.',
            body: 'Open Ash, click the model at the bottom right of the composer, and choose one of the models you added.',
          },
        ],
      },
      compare: {
        title: 'Hearthscale and LM Studio.',
        note: 'Facts about LM Studio and LM Studio Bionic come from lmstudio.ai. Checked on 16 November 2026.',
        columns: ['Hearthscale', 'LM Studio'],
        rows: [
          { label: 'Systems', cells: ['Windows and Linux', 'Mac, Windows and Linux'] },
          { label: 'MLX on Apple silicon', cells: ['No', 'Yes'] },
          { label: 'Image generation', cells: ['Yes', 'Community plugins'] },
          { label: 'Speech to text', cells: ['Yes, also live', 'Voice input in Bionic'] },
          { label: 'Text to speech', cells: ['Yes', 'Read Aloud in Bionic'] },
          { label: 'Music and stems', cells: ['Yes', 'No'] },
          {
            label: 'Other devices',
            cells: ['No account on the same network', 'LM Link preview, with an account'],
          },
          { label: 'Phone and tablet', cells: ['No', 'Locally for iPhone and iPad'] },
          { label: 'Agent', cells: ['Ash, free', 'Bionic, free with local models'] },
          { label: 'Use at work', cells: ['Free in early access', 'Free'] },
        ],
        sources: [
          {
            label: 'LM Studio system requirements',
            url: 'https://lmstudio.ai/docs/app/system-requirements',
          },
          { label: 'LM Studio docs: llama.cpp and MLX', url: 'https://lmstudio.ai/docs/app' },
          { label: 'LM Studio download', url: 'https://lmstudio.ai/download' },
          {
            label: 'Image plugin through Hugging Face Inference',
            url: 'https://lmstudio.ai/altra/image',
          },
          { label: 'Draw Things plugin', url: 'https://lmstudio.ai/ceveyne/draw-things-chat' },
          { label: 'LM Studio developer docs', url: 'https://lmstudio.ai/docs/developer' },
          {
            label: 'LM Studio OpenAI-compatible endpoints',
            url: 'https://lmstudio.ai/docs/developer/openai-compat',
          },
          { label: 'LM Studio REST API', url: 'https://lmstudio.ai/docs/developer/rest' },
          { label: 'LM Studio Bionic', url: 'https://lmstudio.ai/bionic' },
          { label: 'LM Studio changelog', url: 'https://lmstudio.ai/changelog' },
          {
            label: 'Serve on Local Network',
            url: 'https://lmstudio.ai/docs/developer/core/server/serve-on-network',
          },
          {
            label: 'LM Studio API authentication',
            url: 'https://lmstudio.ai/docs/developer/core/authentication',
          },
          { label: 'LM Link', url: 'https://lmstudio.ai/link' },
          { label: 'LM Link setup', url: 'https://lmstudio.ai/docs/lmlink/basics' },
          { label: 'LM Link in Locally', url: 'https://lmstudio.ai/docs/lmlink/lmlink-in-locally' },
          { label: 'LM Studio pricing', url: 'https://lmstudio.ai/pricing' },
          { label: 'LM Studio terms', url: 'https://lmstudio.ai/app-terms' },
        ],
      },
      faqNote: 'Frequently asked questions about Hearthscale and LM Studio.',
      faq: [
        {
          question: 'Is Hearthscale an LM Studio alternative for Windows and Linux?',
          answer:
            'Yes. Hearthscale runs on Windows 10 and 11 and on 64-bit Linux. Hearthscale Server runs the same GGUF model files (the format that llama.cpp reads) as LM Studio, including the files LM Studio already keeps, and also runs image, video, speech and music models.',
        },
        {
          question: 'Hearthscale vs LM Studio: what is the difference?',
          answer:
            'LM Studio is a desktop app for downloading, chatting with and serving language models on Mac, Windows and Linux, with MLX (Apple’s framework for machine learning) on Apple silicon, Python and TypeScript SDKs, and a version with no window, llmster, for servers. Hearthscale is a desktop app for Windows and Linux, with a Server that runs language, image, video, speech and music models, and apps from the Marketplace that use them. Both are free at work today. Hearthscale is in early access, and the Enterprise licence for Hearthscale comes later.',
        },
        {
          question: 'Can LM Studio generate images?',
          answer:
            'Not without a plugin. Community plugins on the LM Studio Hub add image generation, each set up in a different way, for example with a Hugging Face token or a separate Draw Things server. In Hearthscale, image models run in Hearthscale Server on your device, and scripts can send a prompt to /v1/images/generations.',
        },
        {
          question: 'Does LM Studio have text to speech?',
          answer:
            'In LM Studio Bionic, yes: choose Read Aloud to hear an answer in an offline voice, on Mac, Windows and Linux. LM Studio’s local API has no speech route. Hearthscale Server makes speech for any app or script through /v1/audio/speech.',
        },
        {
          question: 'Can I use LM Studio remotely?',
          answer:
            'Yes. Turn on Serve on Local Network for devices on the same network, or join your devices with LM Link, a preview that needs an LM Studio account and is free for up to 5 devices. With Hearthscale Server, you need no account on the same network, and devices elsewhere connect through your account or the Server’s endpoint id.',
        },
        {
          question: 'Can I use my LM Studio models without LM Studio?',
          answer:
            'Yes. Hearthscale Server runs the GGUF files in LM Studio’s folder where they are, and LM Studio doesn’t need to run. Deleting such a model in the Server removes it from your Server library only.',
        },
        {
          question: 'Does Hearthscale run on a Mac?',
          answer:
            'Not yet. Hearthscale runs on Windows and Linux. LM Studio runs on Macs with Apple silicon and macOS 14 or later.',
        },
      ],
    },
  },
  compareCowork: {
    path: '/compare/claude-cowork',
    name: 'Claude Cowork',
    title: 'Claude Cowork alternative with local models - Hearthscale',
    description:
      'Ash and Claude Cowork compared, task by task. With Ash, your files and the model stay on your own device. Free, for Windows and Linux.',
    words: {
      h1: 'A Claude Cowork alternative with local models.',
      lead: [
        'Hand Ash a folder and a task, with a model on your own device.',
        'Free, for Windows and Linux, with no subscription and no account.',
      ],
      points: [
        {
          title: 'Files, documents and research.',
          body: 'Ask about a contract, and the answer names the file and the page, with Sources to open each one. Ask for last month’s grocery total, and a short Python program works it out from the bank export itself. Ask for a Word, Excel or PowerPoint file, a tidy Downloads folder, or a research report with a link after each finding.',
        },
        {
          title: 'Your files stay on your device.',
          body: 'With a local model, the whole task runs on your own device, and no cloud service receives your files or prompts. Everything except web research, connectors and cloud services works with no internet connection. In Claude Cowork, tasks run on Anthropic’s servers, and the files Claude opens through the desktop app are processed there.',
        },
        {
          title: 'Claude is more capable.',
          body: 'Claude models are much more capable than the models an ordinary device can run. Give a local model clear tasks whose result you can check, such as a summary, a table or a sorted folder. For harder work, run a larger model with Hearthscale Server on your most capable device and use it from your other devices, or add a cloud service in Settings → Providers.',
        },
        {
          title: 'Free, on Windows and Linux.',
          body: 'Hearthscale and Ash are free, and local models need no account. Claude Cowork needs a paid Claude plan, from 20 USD a month. Hearthscale runs on Windows 10 and 11 and on 64-bit Linux; there is no Mac version yet.',
        },
        {
          title: 'Schedules, connectors and skills.',
          body: 'With Schedules, a task runs once or on a repeat, in the app and with the model you choose. Runs happen while Hearthscale is running, even with the window closed; in Claude Cowork, scheduled tasks run in the cloud, so they also run while your device is off. Connectors add tools from MCP servers, and skills hold the steps for a kind of task.',
        },
        {
          title: 'Commands in a sandbox.',
          body: 'Commands run in Hearthscale’s sandbox, where each one can work only in the folders you granted. Choose a permission level for Ash: Supervised asks before anything you haven’t allowed, Auto has a model review those actions, and Full access runs them without review. On Windows, the sandbox needs Windows 11 24H2 with the August 2026 update.',
        },
      ],
      steps: {
        title: 'From download to a finished task.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows or Linux, then download a chat model from the ones recommended for your device.',
          },
          {
            title: 'Install Ash.',
            body: 'Open the Marketplace from the rail and install Ash. The Browser comes with Ash, for research on the web.',
          },
          {
            title: 'Give Ash a folder and a task.',
            body: 'Choose + → A folder → Read and write…, select the folder, and describe the result you want: “Sort the invoices in Downloads into a folder called Invoices.”',
          },
        ],
      },
      compare: {
        title: 'Ash and Claude Cowork, task by task.',
        note: 'Claude Cowork facts come from Anthropic’s own pages. Checked on 16 November 2026.',
        columns: ['Ash', 'Claude Cowork'],
        rows: [
          { label: 'Work in a folder you choose', cells: ['Yes', 'Yes, through the desktop app'] },
          { label: 'Word, Excel and PowerPoint files', cells: ['Yes', 'Yes'] },
          { label: 'Research on the web', cells: ['Yes, with the Browser app', 'Yes'] },
          {
            label: 'Scheduled tasks',
            cells: ['While Hearthscale runs', 'In the cloud, with your device off'],
          },
          {
            label: 'Use other programs on your screen',
            cells: ['No', 'In beta, on macOS and Windows'],
          },
          { label: 'Models', cells: ['Any chat model that can use tools', 'Claude models'] },
          {
            label: 'Where your files are read',
            cells: ['On your device, with a local model', 'In the cloud'],
          },
          { label: 'Works offline', cells: ['Yes, with a local model', 'No'] },
          {
            label: 'Runs on',
            cells: ['Windows and Linux', 'macOS, Windows, Linux (beta), web and mobile'],
          },
          { label: 'Price', cells: ['Free', 'Paid plans, from 20 USD a month'] },
        ],
        sources: [
          {
            label: 'Get started with Claude Cowork',
            url: 'https://support.claude.com/en/articles/13345190-getting-started-with-cowork',
          },
          {
            label: 'Use Claude Cowork on web, desktop, and mobile',
            url: 'https://support.claude.com/en/articles/15520349',
          },
          {
            label: 'Use Claude Cowork safely',
            url: 'https://support.claude.com/en/articles/13364135-using-cowork-safely',
          },
          {
            label: 'Install Claude Desktop',
            url: 'https://support.claude.com/en/articles/10065433-install-claude-desktop',
          },
          { label: 'Claude Cowork', url: 'https://claude.com/product/cowork' },
          { label: 'Claude pricing', url: 'https://claude.com/pricing' },
          {
            label: 'Claude Desktop on third-party platforms',
            url: 'https://claude.com/docs/cowork/3p/overview',
          },
          {
            label: 'Claude Desktop with an LLM gateway',
            url: 'https://claude.com/docs/third-party/claude-desktop/gateway',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Claude Cowork and Ash.',
      faq: [
        {
          question: 'Is there a free alternative to Claude Cowork?',
          answer:
            'Yes. Ash is free, and so is Hearthscale, the app Ash runs in. With a model on your own device, you need no subscription and no account. Claude Cowork needs a paid Claude plan: Pro costs 20 USD a month, or 200 USD a year.',
        },
        {
          question: 'Is there an open-source Claude Cowork alternative?',
          answer:
            'Ash is open source under the MIT licence, and the code is on GitHub. Hearthscale, the app Ash runs in, is free but not open source.',
        },
        {
          question: 'Does Claude Cowork work on Windows?',
          answer:
            'Yes. Claude Cowork runs in the Claude desktop app for Windows 10 or later, on a paid Claude plan. Hearthscale also runs on Windows 10 and 11. The sandbox for Ash’s commands, which research in the Browser needs too, requires Windows 11 24H2 with the August 2026 update.',
        },
        {
          question: 'Is Claude Cowork available on Linux?',
          answer:
            'Yes, as a beta. The Claude desktop app for Linux supports Ubuntu 22.04 or later and Debian 12 or later, and Cowork there needs hardware virtualisation (KVM) turned on. Control of the screen and dictation are not available on Linux. Hearthscale runs on 64-bit Linux, from a Debian package or an AppImage.',
        },
        {
          question: 'Can Claude Cowork use a local model?',
          answer:
            'Anthropic documents Claude Cowork with Claude models only, through a Claude plan or, for organisations, through Amazon Bedrock, Google Cloud, Microsoft Foundry or their own gateway to Claude. Claude models run in the cloud, and since 6 October 2026, new Cowork tasks on Pro, Max and Ultra plans run there too. With Ash, you can use a local model from Hearthscale Server, Ollama or LM Studio, or any other chat model that can use tools.',
        },
        {
          question: 'Claude Cowork vs Ash: which should I choose?',
          answer:
            'Choose Claude Cowork for the most capable models, for a Mac or your phone, and for tasks that keep running in the cloud while your device is off. Choose Ash to keep your files on your own device, to work offline, and to pay nothing.',
        },
        {
          question: 'Does Ash work offline?',
          answer:
            'Yes, with a local model. Questions about your files, figures from your data, new documents and folder tidying all work with no connection. Research on the web, connectors and cloud services need one, and so do downloads of models, apps and updates.',
        },
      ],
    },
  },
  compareOpenclaw: {
    path: '/compare/openclaw',
    name: 'OpenClaw',
    title: 'OpenClaw alternative for Windows and Linux - Hearthscale',
    description:
      'Compare OpenClaw, Hermes Agent and Ash on Windows support, chat apps, local models and safety. Free, for Windows and Linux.',
    words: {
      h1: 'An OpenClaw alternative with a built-in sandbox.',
      lead: [
        'A personal agent for your files and tasks, with commands kept in a sandbox.',
        'Free, for Windows and Linux, with models on your own device.',
      ],
      points: [
        {
          title: 'Made for the desktop, not for chat apps.',
          body: 'Ash does not work in Telegram, WhatsApp or other chat apps, and does not run on macOS. You use Ash in the Hearthscale window on a Windows or Linux device. To message an agent from your phone, or to run one on a Mac, choose OpenClaw or Hermes Agent.',
        },
        {
          title: 'Full access is a risk.',
          body: 'An agent reads web pages, emails and files that other people wrote, and any of them can hold instructions meant for the agent. With full access to your device, one such instruction or one model mistake can delete files or read your passwords. OpenClaw and Hermes Agent run commands directly on your device by default; a sandbox in Docker or another backend is yours to set up.',
        },
        {
          title: 'A sandbox from the start.',
          body: 'In Hearthscale, agent commands run in the fence, a sandbox for every app. A command reaches only the folders you granted and the app’s own data, and each new network connection follows the permission level. Below Bypass all permissions, no sandboxed command or file tool can read your credential or browser-profile folders, change Hearthscale’s settings or connect to Hearthscale itself.',
        },
        {
          title: 'What the fence needs.',
          body: 'On Windows, the fence needs Windows 11 24H2 with the August 2026 update or later. On Ubuntu 24.04, it needs an AppArmor profile, which the Debian package installs. Without them, Settings → Permissions says Not enforced, and commands run unsandboxed: Supervised asks before each one, Auto reviews them, and Full access runs them with your own access. Web research in the Browser needs the fence too.',
        },
        {
          title: 'Four permission levels.',
          body: 'Supervised, the level of a new install, runs what stays within the access you granted and asks before anything else. Auto sends those requests to a model for review, and a request that fails review is refused. Full access allows them without review, still inside the fence. Bypass all permissions removes the sandbox and every check for one app, and only after a warning.',
        },
        {
          title: 'Local models, ready on Windows.',
          body: 'One installer for Windows 10 and 11 sets up Hearthscale and lists the models recommended for your device. Hearthscale Server downloads, loads and runs the models for every app, and your other devices can use them over an end-to-end encrypted connection. Ollama and LM Studio work too.',
        },
      ],
      steps: {
        title: 'Set up Ash with the sandbox on.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'On Windows, run the installer and choose from the recommended models. On Ubuntu or Debian, install the Debian package, which also installs bubblewrap and the AppArmor profile the sandbox needs.',
          },
          {
            title: 'Check the fence.',
            body: 'Open Settings → Permissions. The fence should say Enforced through, with keychain access and access to Hearthscale shown as Blocked.',
          },
          {
            title: 'Install Ash and choose a level.',
            body: 'Install Ash from the Marketplace, then choose Supervised, Auto or Full access on the settings page of Ash. For each task, give the conversation only the folder it needs.',
          },
        ],
      },
      compare: {
        title: 'Hearthscale, OpenClaw and Hermes Agent.',
        note: 'Facts about OpenClaw and Hermes Agent come from each project’s own site, documentation and GitHub, with the default settings. Checked on 16 November 2026.',
        columns: ['Hearthscale with Ash', 'OpenClaw', 'Hermes Agent'],
        rows: [
          {
            label: 'Runs on',
            cells: [
              'Windows and Linux',
              'macOS, Windows, Linux, iOS and Android',
              'macOS, Windows and Linux',
            ],
          },
          {
            label: 'On Windows',
            cells: [
              'One installer',
              'Windows Hub app, with the Gateway in WSL, or PowerShell',
              'Native, or Hermes Desktop',
            ],
          },
          {
            label: 'Chat apps such as Telegram and WhatsApp',
            cells: ['No', 'Yes, over 20', 'Yes'],
          },
          {
            label: 'Local models installed for you',
            cells: [
              'Yes, by Hearthscale Server',
              'Yes, with the llama.cpp plugin',
              'Yes, in Hermes Desktop',
            ],
          },
          {
            label: 'Where commands run',
            cells: ['In a sandbox, where enforced', 'On your device', 'On your device'],
          },
          {
            label: 'Asks before a command',
            cells: [
              'Yes, outside the access you granted',
              'No',
              'For flagged commands a model cannot decide',
            ],
          },
          {
            label: 'Sandbox',
            cells: [
              'Built in, on by default',
              'Optional: Docker, Podman, SSH and others',
              'Optional: Docker, SSH or a cloud sandbox',
            ],
          },
          {
            label: 'Open source',
            cells: ['Ash: yes (MIT). Hearthscale: no', 'Yes (MIT)', 'Yes (MIT)'],
          },
          {
            label: 'Price',
            cells: [
              'Free; a licence for work comes later',
              'Free, with no paid tier',
              'Free; Nous Portal is an optional subscription',
            ],
          },
        ],
        sources: [
          { label: 'OpenClaw on GitHub', url: 'https://github.com/openclaw/openclaw' },
          { label: 'OpenClaw: Platforms', url: 'https://docs.openclaw.ai/platforms' },
          { label: 'OpenClaw: Windows', url: 'https://docs.openclaw.ai/platforms/windows' },
          { label: 'OpenClaw: Sandboxing', url: 'https://docs.openclaw.ai/gateway/sandboxing' },
          {
            label: 'OpenClaw: Exec approvals',
            url: 'https://docs.openclaw.ai/tools/exec-approvals',
          },
          { label: 'OpenClaw: Local models', url: 'https://docs.openclaw.ai/gateway/local-models' },
          { label: 'Hermes Agent on GitHub', url: 'https://github.com/NousResearch/hermes-agent' },
          { label: 'Hermes Desktop', url: 'https://hermes-agent.nousresearch.com/desktop' },
          {
            label: 'Hermes Agent: Windows (native)',
            url: 'https://hermes-agent.nousresearch.com/docs/user-guide/windows-native',
          },
          {
            label: 'Hermes Agent: Security',
            url: 'https://hermes-agent.nousresearch.com/docs/user-guide/security',
          },
          {
            label: 'Hermes Agent: Configuration',
            url: 'https://hermes-agent.nousresearch.com/docs/user-guide/configuration',
          },
          {
            label: 'Hermes Agent: Local Models',
            url: 'https://hermes-agent.nousresearch.com/docs/user-guide/local-models',
          },
        ],
      },
      faqNote: 'Frequently asked questions about OpenClaw, Hermes Agent and Ash.',
      faq: [
        {
          question: 'What is a good OpenClaw alternative for Windows?',
          answer:
            'For an agent in a desktop window, with local models and a sandbox that is on from the start, try Hearthscale with Ash: one installer, free, with nothing to set up in WSL or Docker. To reach your agent from Telegram or WhatsApp, Hermes Agent runs natively on Windows and works in chat apps.',
        },
        {
          question: 'Does OpenClaw run on Windows?',
          answer:
            'Yes. OpenClaw recommends Windows Hub, a desktop app for Windows 10 (20H2 or later) and Windows 11. Local setup in Windows Hub installs the OpenClaw Gateway in a separate WSL distribution. You can also install OpenClaw from PowerShell, which runs the Gateway natively, or inside WSL2.',
        },
        {
          question: 'Does Hermes Agent run on Windows?',
          answer:
            'Yes. Hermes Agent runs natively on Windows 10 and 11, with no WSL, from a PowerShell install or from Hermes Desktop, which comes from the Microsoft Store or as an .exe file. WSL2 works too.',
        },
        {
          question: 'Hermes Agent vs OpenClaw: what is the difference?',
          answer:
            'Both are free, open-source agents under the MIT licence that you host yourself and reach from chat apps. OpenClaw is built around a Gateway that connects more than 20 messaging services and companion apps for desktop and phone. Hermes Agent, from Nous Research, is built around a learning loop: skills are created from finished tasks and improved in use, and memory carries across sessions. Both run commands directly on your device unless you set up a sandbox.',
        },
        {
          question: 'Is there an OpenClaw desktop app?',
          answer:
            'Yes. OpenClaw has a menu bar app for macOS, Windows Hub for Windows, and a second desktop app for Windows and Linux that shows the Gateway’s Control UI. Hearthscale is a desktop app for Windows and Linux, where Ash, the Browser, Files and Terminal open side by side in one window.',
        },
        {
          question: 'Can I use Ash in Telegram or WhatsApp?',
          answer:
            'No. Ash works only in the Hearthscale app on Windows and Linux. It is not available in Telegram, WhatsApp or any other chat app, and not on macOS.',
        },
        {
          question: 'Can OpenClaw or Hermes Agent use local models?',
          answer:
            'Yes. In OpenClaw, the llama.cpp plugin sets up a local model, or you connect Ollama, LM Studio or another OpenAI-compatible server. Hermes Desktop has Local Models, which installs llama.cpp and a model sized for your hardware, and Hermes Agent also connects to Ollama and LM Studio. Hearthscale Server offers an OpenAI-compatible API on your device too, the kind of endpoint both accept.',
        },
        {
          question: 'Is it safe to give an AI agent full access to my device?',
          answer:
            'It is a risk. A model can make mistakes, and a web page, email or file can hold instructions written to steer it. Keep the agent in a sandbox, grant only the folders a task needs, and keep approvals on for anything you cannot undo. In Hearthscale, Bypass all permissions is the only level without the sandbox, and you set it for one app at a time, after a warning.',
        },
      ],
    },
  },
  compareWisprFlow: {
    path: '/compare/wispr-flow',
    name: 'Wispr Flow',
    title: 'Free Wispr Flow alternative for Windows and Linux - Hearthscale',
    description:
      'Hold a key, speak, and get clean text in any program, transcribed on your own device, offline and with no word limit. Free for Windows and Linux.',
    words: {
      h1: 'A free Wispr Flow alternative that works offline.',
      lead: [
        'Hold a key and speak, and clean text appears wherever you type.',
        'Your speech becomes text on your own device, with no word limit, on Windows and Linux.',
      ],
      points: [
        {
          title: 'Free, with no word limit.',
          body: 'Wispr Flow’s free plan covers 2,000 words a week, and unlimited words take Pro, at 15 USD a month, or 12 USD a month billed yearly. Dictation and Hearthscale are free, with no account and no weekly limit. One dictation ends after 10 minutes, or after 60 seconds of silence, and its text then goes to History.',
        },
        {
          title: 'Speech to text on your own device.',
          body: 'Wispr Flow’s data controls state that transcription always occurs in the cloud, and that the audio is deleted once it is transcribed, unless Dictation cloud storage is on. With Dictation, Hearthscale Server runs the speech model on your device, so you can dictate with no internet connection. The sound stays in memory until the next text appears, and a cloud model is used only if you choose one.',
        },
        {
          title: 'A Wispr Flow alternative for Linux.',
          body: 'Wispr Flow has apps for Mac, Windows, iPhone and Android, and the downloads page of Wispr Flow asks Linux users to vote for a native app. Dictation works on 64-bit Linux, on X11 and Wayland. The first time, enter your password to give Hearthscale access to the keyboard. The text goes in through the clipboard, which is restored a moment later.',
        },
        {
          title: 'Clean text in the style of each program.',
          body: 'As in Wispr Flow, filler words come out, punctuation is fixed, and the style suits the program you write in. In Dictation, Clean up does this with a chat model on your device, for a chat, an email or a coding tool, and keeps your last correction when you say a word such as “sorry”. With no chat model, sounds such as “um” and “uh” are still taken out.',
        },
        {
          title: 'Choose your speech model.',
          body: 'Wispr Flow supports more than 100 languages. In Dictation, you choose your languages and then a speech model for them, such as Parakeet for 25 European languages, or Whisper for 99 languages. Each row shows a grade from A to F for the errors, and how long 30 seconds of speech took on reference hardware.',
        },
        {
          title: 'Where Wispr Flow is ahead.',
          body: 'Wispr Flow runs on Mac and on phones, and Hearthscale is for Windows 10 and 11 and 64-bit Linux. In Wispr Flow, snippets expand a spoken shortcut into an address or a bio, Command Mode on Pro rewrites selected text from a spoken instruction, and a team can share its dictionary and snippets. Dictation has a dictionary, but no snippets and no voice commands.',
        },
      ],
      steps: {
        title: 'Switch from Wispr Flow in three steps.',
        items: [
          {
            title: 'Install Hearthscale.',
            body: 'Download Hearthscale for Windows 10 or 11, or Linux. It is free, needs no account, and comes with Hearthscale Server, which runs the speech model.',
          },
          {
            title: 'Install Dictation and a model.',
            body: 'In the Marketplace, choose Dictation, then Install. Download the speech model that the introduction offers for your language, and a chat model for clean up if you want one.',
          },
          {
            title: 'Bring your words and keys.',
            body: 'In Settings → Apps → Dictation, add the names and terms from your Wispr Flow dictionary, and choose the keys you are used to, or one key alone, such as Right Ctrl. Then hold the keys, speak, and let go.',
          },
        ],
      },
      compare: {
        title: 'Dictation and Wispr Flow.',
        note: 'Facts about Wispr Flow come from wisprflow.ai, Wispr Flow’s help centre and Google Play. Checked on 29 November 2026.',
        columns: ['Dictation', 'Wispr Flow'],
        rows: [
          { label: 'Where speech becomes text', cells: ['On your device', 'In Wispr’s cloud'] },
          { label: 'With no internet connection', cells: ['Works', 'Does not work'] },
          { label: 'Systems', cells: ['Windows and Linux', 'Mac, Windows, iPhone and Android'] },
          {
            label: 'Price',
            cells: [
              'Free, with no word limit',
              'Free for 2,000 words a week; Pro 15 USD a month, or 12 USD billed yearly',
            ],
          },
          {
            label: 'Clean up in the style of each program',
            cells: ['Yes, with a chat model on your device', 'Yes'],
          },
          {
            label: 'Dictionary and snippets',
            cells: ['Dictionary', 'Both, shared with a team on Pro'],
          },
          { label: 'Voice commands', cells: ['No', 'Command Mode, on Pro'] },
          { label: 'Languages', cells: ['Those of the model: 99 with Whisper', 'More than 100'] },
          {
            label: 'Your recordings',
            cells: [
              'Kept in memory until the text appears',
              'Deleted once transcribed, unless cloud storage is on',
            ],
          },
          { label: 'Open source', cells: ['Dictation: yes (MIT). Hearthscale: no', 'No'] },
        ],
        sources: [
          { label: 'Wispr Flow', url: 'https://wisprflow.ai/' },
          { label: 'Wispr Flow: Pricing', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: Downloads', url: 'https://wisprflow.ai/downloads' },
          { label: 'Wispr Flow: Data controls', url: 'https://wisprflow.ai/data-controls' },
          { label: 'Wispr Flow: Privacy', url: 'https://wisprflow.ai/privacy' },
          {
            label: 'Wispr Flow: How to use Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          { label: 'Wispr Flow: Terms of service', url: 'https://wisprflow.ai/terms' },
          {
            label: 'Wispr Flow on Google Play',
            url: 'https://play.google.com/store/apps/details?id=com.wispr.flowapp',
          },
        ],
      },
      faqNote: 'Frequently asked questions about Dictation and Wispr Flow.',
      faq: [
        {
          question: 'Is there a free Wispr Flow alternative for Windows?',
          answer:
            'Yes. Dictation is free, and so is Hearthscale, with no account and no weekly word limit. Hold Ctrl+Shift+Space in any program, speak and let go, and the text appears where you were typing. Both work on Windows 10 and 11.',
        },
        {
          question: 'Is there a Wispr Flow alternative for Linux?',
          answer:
            'Yes. Wispr Flow has no Linux app, and the downloads page of Wispr Flow asks for votes for one. Dictation works on 64-bit Linux, on X11 and Wayland, with the same keys as on Windows.',
        },
        {
          question: 'Does Wispr Flow work offline?',
          answer:
            'No. Wispr Flow transcribes your speech in the cloud, so it needs an internet connection. With Dictation, once the speech model is downloaded, you can turn the connection off and keep dictating.',
        },
        {
          question: 'Is Wispr Flow free?',
          answer:
            'Up to 2,000 words a week. Wispr Flow’s free plan has no end date, and Pro, with no word limit, costs 15 USD a month, or 12 USD a month billed yearly. Dictation has no word limit and no paid plan.',
        },
        {
          question: 'Is there an open-source Wispr Flow alternative?',
          answer:
            'Dictation is open source under the MIT licence. It runs in Hearthscale, which is free but not open source, and the speech models run in Hearthscale Server on your device.',
        },
        {
          question: 'Do I need a graphics card for Dictation?',
          answer:
            'No. Hearthscale Server runs Whisper models on the processor. A graphics card makes the clean up with a chat model faster.',
        },
        {
          question: 'Does Dictation run on a Mac, an iPhone or Android?',
          answer:
            'Not yet. Hearthscale is for Windows 10 and 11 and for 64-bit Linux. Wispr Flow runs on Mac, Windows, iPhone and Android.',
        },
      ],
    },
  },
} as const;

/** The name of one of the comparison pages. */
export type ComparePage = keyof typeof COMPARE;

/** Whether a page is one of the comparison pages. */
export const isCompare = (page: string): page is ComparePage => page in COMPARE;
