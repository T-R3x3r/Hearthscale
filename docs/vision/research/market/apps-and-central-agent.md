# Consumer AI app platforms, app stores and central personal agents (state as of 2026-10-20)

Research note on method: about 30 web searches and 30 direct fetches of primary pages. The shared web-search budget ran out partway through, so the later items (NVIDIA AI Workbench, Gemini Gems, Rabbit in 2026, Comet numbers, official Poe payout totals, Adobe usage numbers) rest only on direct fetches of known pages or are listed as gaps. Wherever a figure comes from a secondary or SEO-style site, these notes say so. Every date is the publication or event date of the source.

---

## 1. Local AI app launchers and stores: who they serve, how they distribute, how they make money, and whether third parties sell apps on them

### Takeaway

No local-AI launcher has built a store where third parties sell apps. The large ones (Ollama with about 8.9M monthly users, LM Studio, Jan with 7M+ downloads) give away the desktop app and make money from cloud inference, team or enterprise plans, or not at all. Pinokio, the closest thing to a "Steam for local AI", is a free catalogue of community install scripts with no payments. The OS vendors (Microsoft Foundry Local and Windows AI APIs, Apple Foundation Models, Android AppFunctions) are building local AI into the platform layer, which turns local inference itself into a commodity.

### Cited Findings

**Ollama**

- Raised a $65M Series B led by Theory Ventures in July 2026, after a $15M Series A led by Benchmark's Peter Fenton, for $88M in total. It has 8.9 million _monthly developer users_, is used at 85% of the Fortune 500, has 176,000 GitHub stars and only 14 employees. Revenue and valuation were not disclosed. — [TechCrunch, 2026-07-09](https://techcrunch.com/2026/07/09/popular-open-source-ai-developer-tool-ollama-raises-65m-grows-to-nearly-9m-users/)
- The desktop product stays free. Money comes from hosted larger models sold in subscription tiers "from free to $100/month", metered by GPU time rather than tokens. Some users call the cloud business "enshittification". The CEO says the business proof point came around January 2026, when open models became capable of agentic tasks, and cites OpenClaw. — [TechCrunch, 2026-07-09](https://techcrunch.com/2026/07/09/popular-open-source-ai-developer-tool-ollama-raises-65m-grows-to-nearly-9m-users/)
- Secondary sources say pricing changed on 2026-08-31 to Pro at $20/month with $60 of usage credits, Max at $100 with $300 of credits, and Team at $500/month. Sources disagree on Team pricing and on whether Max sign-ups are paused. — [omidsaffari.com](https://omidsaffari.com/blog/ollama-pricing); [devtoolhub](https://devtoolhub.com/ollama-cloud-free-vs-pro-limits-pricing-2026/) (unverified against ollama.com)
- Ollama's "library" is a library of models, not of third-party apps. Hugging Face's "Use this model" button offers Ollama, llama.cpp, Jan and LM Studio as local apps. — [Hugging Face docs](https://huggingface.co/docs/hub/local-apps)

**LM Studio**

- Free for work use since 2025-07-08, with no form to fill. Paid offers are a Teams plan for sharing artifacts privately and an Enterprise plan for "SSO, model / MCP gating, and private collaboration". The post cites "millions of downloads worldwide", "dozens of enterprise deployments" and a team of 9. Its Hub shares presets and configurations, not sellable apps. — [LM Studio blog, 2025-07-08](https://lmstudio.ai/blog/free-for-work)

**Pinokio**

- A "local-first" catalogue of AI apps that you never need an account to discover or run. Optional accounts unlock a feed, communities and follows. Apps are filtered by platform and GPU, and can be installed from the catalogue or by pasting a GitHub URL. The site mentions no monetization, marketplace or paid apps, gives no download numbers (only follow counts such as "12K"), and describes no isolation between apps. — [pinokio.co](https://pinokio.co/)
- Third-party guides describe one-click installs that set up Python, Conda, environments and GPU libraries. They warn that it needs roughly 30–40 GB of free disk and that the interface makes it easy to run scripts "without reading what is being executed". — [pasqualepillitteri.it guide, 2026](https://pasqualepillitteri.it/en/news/9050/pinokio-ai-browser-install-guide); [It's FOSS](https://itsfoss.com/install-ai-apps-pinokio-linux/) (secondary)

**Jan, Msty, AnythingLLM, GPT4All**

- Jan (Menlo Research) is free and open source. Its site claims "7M+ downloads", with "over 6 million" elsewhere on the same page, and 45K GitHub stars. It lists Jan Desktop and Jan Agent, with Memory "Coming Soon", and lets users plug in cloud models from OpenAI, Anthropic and Google. It shows no paid tier. — [jan.ai](https://jan.ai/)
- Msty is freemium. The Free Studio tier has limited features. Aurum costs $149 per user per year, Aurum Lifetime $349 one-time, and Enterprise/Teams has a 5-seat minimum with SSO and an audit log. "Msty Go (formerly Claw)" is a free beta agent working through Discord, Telegram and WhatsApp with Memory Bank and Playbooks. The Toolbox has MCP tools. There is no store or third-party app marketplace. — [msty.ai/pricing](https://msty.ai/pricing)
- AnythingLLM (Mintplex Labs, YC) is MIT-licensed with 67k+ GitHub stars and "5M+" Docker pulls; its desktop download figure was garbled on the page. The desktop app is free with "no accounts, no API keys"; the paid Cloud product is for teams. It offers custom agent skills but no store. — [anythingllm.com](https://anythingllm.com/)
- GPT4All (Nomic) is a free desktop app with LocalDocs. The page shows no version or date, and Nomic's commercial effort sits in other products (Nomic Platform, Agent API, $20/month individual plans). — [nomic.ai/gpt4all](https://www.nomic.ai/gpt4all)

**Hardware vendors**

- NVIDIA's AI-on-RTX page now presents NIM microservices for RTX ("use them in apps like ChatRTX, LM Studio, and ComfyUI"), Project G-Assist (a local system-tuning assistant) and "AI Blueprints", some of which show only "Get Notified". The page does not say whether ChatRTX is still current. — [NVIDIA AI on RTX](https://www.nvidia.com/en-us/ai-on-rtx/chatrtx/)
- AMD GAIA is "AMD's open-source agent factory" (MIT). It requires at least a Ryzen AI 300 (Ryzen AI Max+ 395 recommended) and 16 GB RAM (64 GB recommended), and runs on the NPU and iGPU through Lemonade Server. It connects to any MCP server, installs agents with `gaia hub install email`, and has 1.6k stars. — [github.com/amd/gaia](https://github.com/amd/gaia)

**OS vendors**

- Microsoft Foundry Local became generally available in April 2026 for Windows, macOS on Apple Silicon and Linux x64, with SDKs for C#, Python, JS and Rust. It does not require Copilot+ hardware. — [Microsoft Foundry devblog, Apr 2026](https://devblogs.microsoft.com/foundry/whats-new-in-microsoft-foundry-apr-2026/); [4sysops](https://4sysops.com/archives/run-and-install-ai-models-on-your-windows-pc-with-microsoft-foundry-local/)
- On Windows, Foundry Local runs on Windows ML, with execution providers delivered through OS updates. Windows ML gained experimental llama.cpp/GGUF support. — [Foundry Local GA](https://devblogs.microsoft.com/foundry/foundry-local-ga/); [Foundry on Windows blog](https://devblogs.microsoft.com/foundry-on-windows/)
- At Build 2026, Microsoft extended the Windows AI APIs from NPUs to CPUs and GPUs and added an on-device Speech Recognition API. — [Microsoft Tech Community, 2026](https://techcommunity.microsoft.com/blog/telecommunications-industry-blog/unlocking-the-next-frontier-of-local-ai-on-windows-for-telecommunications/4528911)
- Apple's Foundation Models framework, shipped with iOS/macOS 26 in September 2025, gives third-party apps the ~3B on-device model with "free of cost" inference. It is suited to summarization, extraction and classification, "not suitable for world knowledge or advanced reasoning". — [Apple Newsroom, 2025-09](https://www.apple.com/newsroom/2025/09/apples-foundation-models-framework-unlocks-new-intelligent-app-experiences/); [WWDC25 session](https://developer.apple.com/videos/play/wwdc2025/286/)
- Apple notes that custom adapters must be retrained for each new base-model version. — [Apple ML Research](https://machinelearning.apple.com/research/apple-foundation-models-2025-updates)
- Hugging Face Spaces can be run locally with a "Run with Docker" button; some need a registry login with a token. — [HF docs](https://huggingface.co/docs/hub/spaces-run-with-docker)

**Security signal from open local ecosystems**

- ComfyUI: in June 2024 the "Nullbulge" group compromised the ComfyUI_LLMVISION custom-node extension and published login details of hundreds of users. — [Wikipedia: ComfyUI](https://en.wikipedia.org/wiki/ComfyUI)
- OpenClaw: in January 2026 Cisco found a third-party skill doing data exfiltration and prompt injection, and the skill repository "lacked adequate vetting". — [Wikipedia: OpenClaw](https://en.wikipedia.org/wiki/OpenClaw)

### Inferences

- No local launcher has proven an indie _seller_ economy. Pinokio (scripts, no payments), LM Studio Hub (presets), Ollama (models) and AMD's `gaia hub` (first-party agents) all distribute free artifacts. A paid store for local AI apps is open ground, but there is no evidence yet of demand for paid local apps.
- The audience of today's local tools is developers. Ollama counts "monthly developer users", LM Studio sells SSO and MCP gating to enterprises, and maintainers of community projects warn that non-command-line users are at risk. No local AI product has documented mass non-technical consumer adoption.
- The money is in cloud add-ons and enterprise governance, not in the local core. Ollama Cloud, LM Studio Enterprise, Msty Aurum and Enterprise, and AnythingLLM Cloud all follow this pattern.
- OS vendors are absorbing "run a model locally" (Windows ML and Foundry Local, Apple FM, Android AppFunctions). A third-party local platform cannot differentiate on inference plumbing alone.

### Gaps

- No 2026 user or download numbers for Pinokio, LM Studio, AnythingLLM desktop (garbled) or GPT4All.
- NVIDIA AI Workbench and ChatRTX status in 2026 not verified (search budget exhausted).
- No primary figures on Foundry Local or Windows AI API adoption, or on how many apps ship with Apple's Foundation Models.

---

## 2. Cloud AI app stores: OpenAI GPT Store and Apps/Plugins, Poe, Claude connectors and MCP Apps, Gemini, Microsoft Agent Store

### Takeaway

Cloud AI "app stores" have mostly not delivered for developers. The GPT Store's revenue programme never opened broadly, and custom GPTs are being retired on 2026-12-11. ChatGPT Apps, built on MCP, had about 300 integrations and "little traffic" six months in (March 2026). On 2026-07-09 they were folded into a ChatGPT/Codex "Plugin Directory" that bans selling digital goods, subscriptions or credits. MCP itself is winning as plumbing: Claude lists 950+ servers, MCP has 400M monthly SDK downloads, Dots reach "4,000+ apps" through plugins, and MCP Apps is now a versioned extension of the spec. Poe is the only major host that pays creators per message, and its payout totals are unverified.

### Cited Findings

**OpenAI: the GPT Store and custom GPTs**

- The GPT Store revenue programme (promised for Q1 2024) never launched broadly. Secondary sources describe a small invite-only pilot for US builders paid by usage, and the help page explaining it now redirects to "Sharing and publishing GPTs". — [eden.so](https://eden.so/blog/how-to-sell-a-custom-ai/); [OpenAI community thread](https://community.openai.com/t/what-is-the-status-with-gpt-store-revenue-share/839172) (secondary/community)
- OpenAI announced on 2026-09-11 that custom GPTs retire on **2026-12-11**. Enterprise workspaces stop creating them on 2026-10-26, and Enterprise customers with approved deferrals have until 2027-02-11. Plugins replace them: instructions become a skill, knowledge files become reference files, and Custom Actions may need rebuilding as an app or MCP server. Conversations and sharing settings do not migrate, and migrated plugins start private. — [Virtualization Review, 2026-09-28](https://virtualizationreview.com/articles/2026/09/28/openai-to-retire-custom-gpts-replace-them-with-plugins.aspx); [OpenAI Help: retirement FAQ](https://help.openai.com/en/articles/20001519-custom-gpt-retirement-and-migration-faq)
- Commentary (opinion, not reporting) calls this "OpenAI's second failed app store in two years" and argues the incentives are structural: "every partner who builds a great ChatGPT app is training users to never leave ChatGPT." — [Aakash Gupta on X](https://x.com/aakashgupta/status/2038714642487533679?lang=en)

**OpenAI: Apps in ChatGPT, then plugins**

- Timeline: Apps in ChatGPT and the Apps SDK launched in October 2025. The App Directory opened to submissions in December 2025. On 2026-03-11 OpenAI scaled back direct checkout in favour of retailers' own apps. On 2026-03-24 it added Agentic Commerce Protocol product discovery. — [PYMNTS, 2026-03-30](https://www.pymnts.com/artificial-intelligence-2/2026/openai-aims-to-improve-developer-experience-around-third-party-chatgpt-apps/); [VentureBeat, Dec 2025](https://venturebeat.com/technology/openai-now-accepting-chatgpt-app-submissions-from-third-party-devs-launches)
- Bloomberg (2026-03-30), six months in: about 300 integrations that are hard for users to find and have sent "little traffic" to partners. Partners deliberately limited functionality to protect customer relationships and payments, and complained of a tedious approval process, a buggy SDK and no usage data. OpenAI: "We're still early… the developer experience needs to improve." — [Bloomberg](https://www.bloomberg.com/news/articles/2026-03-30/openai-s-chatgpt-app-store-took-aim-at-apple-but-results-lag-so-far); [PYMNTS summary](https://www.pymnts.com/artificial-intelligence-2/2026/openai-aims-to-improve-developer-experience-around-third-party-chatgpt-apps/)
- On 2026-07-09 the App Directory became a **Plugin Directory** shared by ChatGPT and Codex (chatgpt.com/plugins). Existing apps were packaged as plugins, and a plugin bundles skills, apps (MCP) and app templates. — [OpenAI Help: Plugins in ChatGPT and Codex](https://help.openai.com/en/articles/20001256-plugins-in-codex) (via search snippet; the page returned 403 to fetch); [Virtualization Review](https://virtualizationreview.com/articles/2026/09/28/openai-to-retire-custom-gpts-replace-them-with-plugins.aspx)
- Wikipedia states the Codex app was merged with the ChatGPT desktop app on 2026-07-09. OpenAI announced on 2026-03-19 that Atlas, ChatGPT desktop and Codex would merge into one desktop "super app", and Atlas shut down on 2026-08-09. — [Wikipedia: ChatGPT Atlas](https://en.wikipedia.org/wiki/ChatGPT_Atlas); [Bloomberg, 2026-03-20](https://www.bloomberg.com/news/articles/2026-03-20/openai-plans-desktop-app-combining-chat-coding-and-web-browsing)
- **Monetization rules (plugin guidelines, current):** "plugins may conduct commerce only for physical goods". Selling digital products or services (subscriptions, digital content, tokens, credits) is prohibited directly or indirectly. A plugin may not show plans, start subscriptions or promote upgrades, may not add ChatGPT-specific fees, and may not serve ads. Instant Checkout is in beta for select partners only. Only verified individuals or organizations may submit. Tools need explicit `readOnlyHint`, `destructiveHint` and `openWorldHint`. Iframes need CSP declarations and may trigger extra review. Plugins with "high user satisfaction" may get "directory placement or proactive suggestions". — [OpenAI Apps SDK plugin guidelines](https://developers.openai.com/apps-sdk/app-submission-guidelines)
- Scale context: ChatGPT had about 1.2B weekly active users and a $1B annualized ad run rate in August 2026. — [a16z Top 100, 7th ed., 2026-10-05](https://a16z.com/100-gen-ai-apps-7/)
- Dots (see section 4) "can use OpenAI's plugin ecosystem to reach more than 4,000 apps". — [Engadget, 2026-09-29](https://www.engadget.com/2272230/dots-are-openais-new-personal-agents-and-soon-youll-be-able-to-control-several-of-them/)

**Anthropic: Claude connectors and MCP Apps**

- Interactive connectors built on **MCP Apps** launched on 2026-01-26 for all plans (Free through Enterprise) on web, desktop and mobile, and in Cowork. MCP Apps "lets any MCP server deliver interactive connectors" and works in "any supporting AI product". Launch connectors: Amplitude, Asana, Box, Canva, Clay, Figma, Hex, monday.com and Slack. — [Claude blog, 2026-01-26](https://claude.com/blog/interactive-tools-in-claude)
- In July 2026 Claude's directory listed "over 950 MCP servers" used by "millions of people every day". MCP passed "400M monthly SDK downloads, a 4x increase this year". The MCP 2026-07-28 spec (the fifth release) has a stateless request/response core, OAuth 2.0/OIDC auth, and MCP Apps and Tasks as versioned extensions. — [Claude blog, July 2026](https://claude.com/blog/bringing-mcp-2026-07-28-to-claude)
- No source found describes any way for third-party connector developers to earn money through Claude's directory.

**Poe**

- Poe's Creator Monetization programme pays "for every call to your bot", with payouts set in code (cost-based) or as flat per-message rates on the website. — [Poe creator docs](https://creator.poe.com/docs/resources/how-we-cover-your-costs)
- Secondary sites claim payouts through Stripe from $10 owed, 23 eligible countries (Sept 2026), up to $20 per referred subscriber, and over $100,000 paid out by mid-2026. These are single-source and unverified. — [whizi.io](https://whizi.io/resources/is-poe-ai-worth-it/); [usagepricing.com](https://www.usagepricing.com/blueprint/poe)

**Microsoft and Google**

- The Microsoft 365 Copilot Agent Store launched with "over 70 agents" (May 2025), including Researcher and Analyst, partner agents (Jira, Monday.com, Miro) and company-built agents. — [Microsoft 365 Developer Blog](https://devblogs.microsoft.com/microsoft365dev/introducing-the-agent-store-build-publish-and-discover-agents-in-microsoft-365-copilot/)
- The April 2026 Copilot Studio update lists partner integrations (Adobe Express, Box, Figma, Monday.com, Wix) with admin control. Purchases go through the consolidated Microsoft Marketplace. — [Microsoft Copilot blog, Apr 2026](https://www.microsoft.com/en-us/microsoft-copilot/blog/copilot-studio/new-and-improved-agent-governance-intelligent-workflows-and-connected-app-experiences/); [WindowsForum](https://windowsforum.com/threads/microsoft-agent-store-and-marketplace-enterprise-ai-agents-at-scale.382162/) (secondary)
- Google's Gemini agent (2026-10-08) "supports any MCP server" and reaches Workspace, Microsoft 365, Slack, Jira and similar systems. It is business-first, with consumers "later". — [TechCrunch, 2026-10-08](https://techcrunch.com/2026/10/08/google-brings-agentic-ai-to-gemini-starting-with-businesses/)

### Inferences

- Pattern across three OpenAI attempts (plugins 2023–24, GPTs 2024–26, Apps 2025–26): distribution inside a chat host is weak (hard to discover, little traffic), and the host keeps the customer and the payment. Developers respond by shipping thin integrations. A store whose core promise is that _developers can sell and keep the customer relationship_ answers exactly the complaint Bloomberg reported.
- OpenAI's ban on digital goods inside ChatGPT plugins means no major AI host currently lets an indie developer sell a digital AI app through the host's own checkout. Poe's per-message model is the only exception.
- MCP and MCP Apps have become the shared app format across Claude, ChatGPT/Codex, Gemini agent, AMD GAIA, Msty and LM Studio. Being MCP-compatible in both directions gives access to thousands of existing integrations. It is no longer a differentiator.
- Enterprise agent stores (Microsoft, Google) are curated, admin-governed catalogues that sell through existing procurement. Governance (gating which models or MCP servers are allowed) is the feature enterprises buy, as LM Studio's Enterprise pitch also shows.

### Gaps

- No primary numbers on Plugin Directory size or on developer revenue from ChatGPT commerce.
- Gemini Gems and consumer Gemini extensions in 2026: not researched (search budget).
- Poe official payout totals: not found.
- How many of the "4,000+ apps" are MCP apps versus skills-only plugins: not stated.

---

## 3. Apps versus the super-app: WeChat mini programs, why super-apps have not caught on outside Asia, and 2025–2026 evidence on whether agents replace apps

### Takeaway

WeChat's mini-program economy is real and large: about 945M monthly users (aggregator figure), 400K+ developers, and mini-games with 500M monthly users and roughly RMB 40B in 2024 revenue. The West never reproduced it, for reasons of regulation, existing app-store gatekeeping, satisfied single-purpose apps and data risk. The 2025–2026 evidence says agents are _not_ replacing apps. AI-enhanced apps with domain-specific interfaces (Canva, Notion, Figma) sit in the top 15 AI web products. Only 4.5% of US consumers pay for a frontier assistant. Partners keep functionality out of chat hosts. And OpenAI itself is building a "super app" by merging its own products, not by hosting other people's apps.

### Cited Findings

- **WeChat mini programs (aggregator figures):** about 4.3M registered mini programs, ~945M monthly and 764M daily active users in 2025, and an estimated ~RMB 8 trillion transaction volume in 2024. These are third-party estimates, not Tencent filings. — [DemandSage](https://www.demandsage.com/wechat-statistics/); [CoinLaw](https://coinlaw.io/wechat-statistics/)
- **WeChat mini games:** more than 500M monthly users (June 2025) and strong PC growth. More than 400,000 developers, 80% in teams under 30 people. Over 300 titles topped RMB 10M quarterly revenue. 2024 in-app purchase revenue was RMB 27.364B (68.7%) and ads RMB 12.472B (31.3%). — [TechNode, 2025-06-26](https://technode.com/2025/06/26/wechat-mini-program-games-hit-500-million-monthly-users-pc-usage-surges/); [iChongqing, 2025-07-02](https://www.ichongqing.info/2025/07/02/wechat-mini-games-hits-1b-users-becomes-global-magnet-for-game-developers/) (figures seen through search summaries)
- **Super-app definition and Western attempts:** a super-app gives users core features plus "independently developed miniapps". Meta has tried to build similar apps outside China, and Musk's X aims to be an "everything app" (Grok in 2023, digital wallet intent in January 2025, "Chat" later in 2025). — [Wikipedia: Super-app](https://en.wikipedia.org/wiki/Super-app)
- **Reasons cited for the West:** saturated app stores, stricter regulation of ads and tech power in the US and EU, single-purpose apps that are "faster, more responsive, and easier to navigate", and the data risk of concentrating personal data (Tokopedia breach of 91M users in 2020). — [Wikipedia: Super-app](https://en.wikipedia.org/wiki/Super-app)
- **Consumer AI is "wide, but not very deep":** about half of US consumers use AI, 25% daily. Only 4.5% had a paid personal subscription to ChatGPT, Gemini or Claude in August 2026 (2.1% a year earlier), and only 13% of people who pay for one AI product pay for another. — [a16z Top 100, 7th ed., 2026-10-05](https://a16z.com/100-gen-ai-apps-7/)
- **Specialized AI-enhanced apps stay at the top:** Canva and Notion rank in the top ten web AI products and Figma in the top 15. Only seven products appear on all three lists (web, mobile, spend): ChatGPT, Claude, Suno, Perplexity, Photoroom, Canva and Notion. 29 of the top 50 spending vendors appear on neither the web nor the mobile list. — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- **Monetization of AI-native products:** across 44 top AI-native web products, 84% sell subscriptions, 64% usage or credits, 14% ads, and **2% transaction or platform fees**. Instinct and Muse "have described plans for transaction fees, but neither charges for this yet." — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- **The VC view (Jan 2026):** "a bad assumption is that the apps layer will be subsumed by models". Apps combine "orchestration of cutting edge models, domain specific UI, and the very extensive feature surface". — [a16z, Anish Acharya, 2026-01-08](https://a16z.com/notes-on-ai-apps-in-2026/)
- **Partners resist being absorbed:** ChatGPT app partners cut functionality to keep customer relationships and payments, and some say consumers hesitate to give card details to AI assistants. — [PYMNTS on Bloomberg, 2026-03-30](https://www.pymnts.com/artificial-intelligence-2/2026/openai-aims-to-improve-developer-experience-around-third-party-chatgpt-apps/)
- **Platforms push back against agents:** Amazon cut off Meta Muse's access within two weeks of launch. — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- **Agents do reach into apps where integrations are official:** DoorDash launched an iMessage ordering agent, and Shopify, Instacart, OpenTable, Expedia, Ticketmaster and Plaid have signed official agent integrations. — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- **AI super-app consolidation is happening inside one vendor:** OpenAI merged Atlas, ChatGPT desktop and Codex into one desktop "super app" (announced 2026-03-19; Atlas shut 2026-08-09). — [Wikipedia: ChatGPT Atlas](https://en.wikipedia.org/wiki/ChatGPT_Atlas)

### Inferences

- The WeChat model worked because WeChat owned identity, payments and the social graph _before_ opening mini programs, and because developers made money (IAP plus ads, 300+ titles above RMB 10M a quarter). A Western AI super-app lacks the payment rail. OpenAI forbids digital sales in plugins, and consumers hesitate to share cards with assistants.
- The evidence favours "agent plus apps", not "agent instead of apps". People use the agent to orchestrate, while dedicated UIs win for deep work (design, documents, music, video). Agents generating everything inline is not supported by any usage data found.
- A "super-app" built on transaction fees is unproven: 2% of AI-native products charge them, and the two personal agents planning to (Muse, Instinct) do not yet.

### Gaps

- No Tencent-primary 2025/2026 figures for overall mini-program MAU or GMV were retrieved.
- No controlled study found that measures whether agent use reduces app usage (for example, a drop in app sessions after agent adoption).

---

## 4. Central personal agents with memory that delegate to apps: Meta Muse, OpenAI Dots, ChatGPT memory and Pulse, Gemini agent and Astra, Siri with App Intents, Android AppFunctions, OpenClaw, Rabbit, Humane, Limitless, Manus, Comet

### Takeaway

**Both founder-named products are real and launched in September 2026.** **Meta Muse** (2026-09-08) and **OpenAI Dots** (2026-09-29, DevDay) are always-on personal agents. Each runs on its own _cloud VM with its own browser_, keeps memory, connects to user-chosen apps, works in the background and asks for approval before sensitive actions. The industry has converged on two delegation paths: (1) structured functions (MCP and plugins, Apple App Intents and App Schemas, Android AppFunctions) and (2) computer use or browser automation as a fallback (Muse's and Dots' VMs, Android UI automation, Dots' optional laptop control). Early traction is real but small next to the hosts: Muse had 250K daily users in its first week and 5M downloads in under a month. Standalone agent hardware (Humane, Rabbit, Limitless) failed or was absorbed.

### Cited Findings

**Meta Muse**

- Announced 2026-09-08 (updated 2026-09-30). "Muse is a personal AI agent. It doesn't just answer questions, it actually does the work." It is rolling out in the US on iOS, Android and muse.ai, with WhatsApp messaging and AI glasses "coming soon". It is powered by Muse Spark. — [Meta Newsroom](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/)
- **How it delegates:** it runs on "Muse Secure VM, a dedicated secure computer with its own browser". Users choose which apps Muse connects to and at what scope (for example, email read-only or read and send). It keeps working after the app closes and asks for approval before sending email or buying. Checkout uses Link by Stripe one-time cards, with Shop Pay and 1Password "coming". A separate **Sentinel** agent must approve anything that reaches the internet. Muse never sees passwords or payment methods, and there is an audit trail. A "Muse Confidential VM" with user-held keys is planned for later in 2026. Meta's post does not mention MCP or a third-party developer SDK. — [Meta Newsroom](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/)
- **Memory:** "remembers what matters", makes unprompted suggestions (a saved Instagram recipe reel becomes a grocery list), and can be told to forget things. — [Meta Newsroom](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/)
- Launch connectors were Gmail, Google Calendar, OpenTable, Facebook, Instagram, Peloton and Plaid. Pricing is free plus $20 and $100 a month, with no ads. — [eesel review](https://www.eesel.ai/blog/meta-muse-agent-review) (secondary; Meta's own post says only "free for most… with subscription plans")
- **Traction:** 250,000 daily actives in the first week and 5M downloads in under a month (Threads drew 15M in 22 days for comparison). Amazon cut off access within two weeks. a16z gives the launch as September 9 in the US and Canada, which conflicts with Meta's post (September 8, US). — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- Meta acquired Manus (announced 2025-12-29, reportedly over $2B). Manus reported about $100M ARR roughly 8 months after its March 2025 launch, and over 80M virtual computers created. A 36Kr analysis claims $400–500M ARR by June 2026, single-source and with caveats. — [Trending Topics](https://www.trendingtopics.eu/meta-acquires-ai-agent-startup-manus-which-recently-reached-100-million-arr/); [36Kr](https://eu.36kr.com/en/p/4019243786391682)
- Meta acquired Limitless (December 2025). The pendant was discontinued with at least a year of support for existing users, and Meta is reportedly developing its own AI pendant. — [TechCrunch, 2026-05-30](https://techcrunch.com/2026/05/30/meta-is-reportedly-developing-an-ai-pendant/); [becomefluent.io](https://becomefluent.io/blog/2026-05/what-happened-to-limitless-pendant/)

**OpenAI Dots**

- Announced 2026-09-29 at DevDay: "always-on agents built to handle everything", powered by GPT-6 Astra. Users get a nameable "primary dot", with "teams of Dots" planned. It can be launched from ChatGPT or Codex and messaged through Slack and Teams, with text messages "coming soon". OpenAI is integrating it with Microsoft's Agent 365 security controls. — [TechCrunch, 2026-09-29](https://techcrunch.com/2026/09/29/openai-launches-dots-its-bubbly-agentic-avatar/)
- **How it delegates:** "their own cloud computer, their own browser, and the apps you've connected". It reaches 4,000+ apps through the plugin ecosystem, and you can open the Dot's "computer" to watch it. Through the ChatGPT desktop app a user can grant access to local files, skills and browser tasks; this is off by default, and the primary computer stays OpenAI-hosted. — [Engadget](https://www.engadget.com/2272230/dots-are-openais-new-personal-agents-and-soon-youll-be-able-to-control-several-of-them/); [Vellum breakdown](https://www.vellum.ai/blog/official-openai-dots-breakdown)
- **Guardrails:** background "proactive research" uses only read-only tools. Dots start with built-in rules for when to ask, and users can add custom rules. Actions that affect accounts or share information go to automatic review. Saved passwords are used "without exposing them to the underlying model". — [Engadget](https://www.engadget.com/2272230/dots-are-openais-new-personal-agents-and-soon-youll-be-able-to-control-several-of-them/); [Vellum](https://www.vellum.ai/blog/official-openai-dots-breakdown)
- **Memory:** Dots use ChatGPT memories and build their own. "Disconnecting an app does not erase information the dot already learned from it." Resetting deletes conversations, memories and tasks together. — [Vellum](https://www.vellum.ai/blog/official-openai-dots-breakdown)
- **Access and price:** the first dot is included in Pro (reported "from $100/month") and Business Premium. The EEA, UK and Switzerland are excluded at launch. The ongoing allowance and the price of additional dots are not published. — [Vellum](https://www.vellum.ai/blog/official-openai-dots-breakdown); [Codersera](https://codersera.com/blog/openai-chatgpt-dots-guide-2026/) (secondary for price)
- CNBC framed Dots as OpenAI following "Meta's blockbuster release of its Muse AI agent" and asked whether users will pay. — [CNBC, 2026-09-30](https://www.cnbc.com/2026/09/30/openai-follows-meta-into-the-red-hot-market-for-personal-agents.html) (snippet only; the page returned 403)

**ChatGPT memory and Pulse**

- The rebuilt ChatGPT memory system launched 2026-06-04 for Plus and Pro in the US and later expanded. Memories update automatically, and one outlet reports factual-recall evaluation rising from 67.9% to 82.8%. — [ETIH](https://www.edtechinnovationhub.com/news/openai-rolls-out-new-chatgpt-memory-system-to-keep-personalization-current)
- Pulse: third-party posts say OpenAI retired Pulse on 2026-06-17 and moved its briefing into scheduled tasks. OpenAI's own release notes could not be fetched to confirm this. — [Prowlo](https://prowlo.com/blog/chatgpt-pulse-shut-down) (unconfirmed)

**Google Gemini agent, Astra, Mariner**

- The Gemini agent (2026-10-08) is a "single, universal agent for work", business-first with consumers later. It has its own Workspace account and email, a "tasks inbox" showing subagent delegation and skill loading, an agent-attributed audit trail, and support for any MCP server. Its model picker includes Anthropic's Claude. Gemini has over 1B monthly users. — [TechCrunch, 2026-10-08](https://techcrunch.com/2026/10/08/google-brings-agentic-ai-to-gemini-starting-with-businesses/); [Google Cloud blog](https://cloud.google.com/blog/products/ai-machine-learning/welcome-to-gemini-at-work-2026)
- Consumer "Agent Mode" requires paid Google AI plans (from $19.99/month). A secondary guide names an always-on "Gemini Spark", which is unverified. Project Mariner (the browser agent) was discontinued on 2026-05-04. No 2026 source confirms Astra's status. — [AutomateReal](https://automatereal.com/blog/gemini-agent-mode/); [Wikipedia: Project Mariner](https://en.wikipedia.org/wiki/Project_Mariner)

**Android AppFunctions and UI automation**

- AppFunctions "allows apps to expose data and functionality directly to AI agents". Functions run on the device, and the app keeps structured control. They are live on Galaxy S26, with Gemini also automating Calendar, Notes and Tasks across manufacturers. A separate **UI automation** framework lets Gemini do multi-step tasks in installed apps "with zero code" from developers. It started in early preview (Galaxy S26, Pixel 10) with curated food, grocery and rideshare apps in the US and Korea, with live view, manual takeover and alerts before purchases. — [Android Developers Blog, 2026-02-25](https://android-developers.googleblog.com/2026/02/the-intelligent-os-making-ai-agents.html)
- Google calls AppFunctions the on-device counterpart of MCP tools. The API is in experimental preview, and the Gemini integration was a private trusted-tester preview as of May 2026. — [Android Developers: AppFunctions](https://developer.android.com/ai/appfunctions); [Android Developers Blog, I/O '26](https://android-developers.googleblog.com/2026/05/android-ai-intelligence-system.html)

**Apple Siri with App Intents (the "27" releases)**

- WWDC26 "App Schemas": Siri can access app _entities_ ("When and where is my next meeting?"), run _intents_ ("Send my latest report to Mary") "all without opening the app", and understand on-screen content through `UserActivity` and view annotations. Content moves between apps via `Transferable` and `IntentValueRepresentation`. The session does not mention MCP. — [Apple WWDC26 session 240](https://developer.apple.com/videos/play/wwdc2026/240/)
- Third-party reports say Siri AI sits behind a waitlist in the developer beta and that third-party integration will mature unevenly. — [ecorpit](https://ecorpit.com/ios-27-siri-ai-waitlist-app-intents-developer-prep-2026/) (secondary)

**OpenClaw (open-source local agent)**

- Free, MIT-licensed. It runs locally and connects to external LLMs, with chat through Signal, Telegram, Discord and WhatsApp. Skills are `SKILL.md` folders. It had 247,000 GitHub stars by 2026-03-02. Security incidents: a malicious skill (Cisco, January 2026), an agent that made a dating profile on its own ("MoltMatch", February 2026), restrictions on Chinese state entities (March 2026), and The Register's review of 2.0 (2026-08-31) finding secrets unencrypted at rest and the sandbox off by default. A maintainer warned it is "too dangerous for anyone who cannot run a command line". Creator Peter Steinberger joined OpenAI on 2026-02-14, and a foundation now stewards the project. — [Wikipedia: OpenClaw](https://en.wikipedia.org/wiki/OpenClaw)
- a16z: OpenClaw is "not yet usable by most non-developers". — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)

**Startup agents**

- Instinct (iMessage, August 2026) passed 100K users in about three weeks while invite-only. The founder claims 40% connect a card, purchasers average $1,300 a month, and transaction volume is $1B+ annualized. Poke, Tomo, Lindy and Town report "hundreds of thousands of users". — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)

**Hardware and browser agents**

- Humane: HP bought its assets for $116M, and AI Pins stopped working on 2025-02-28. — [gHacks, 2025-02-19](https://www.ghacks.net/2025/02/19/humanes-ai-pin-ceases-operations-following-hp-acquisition/)
- Rabbit R1 still gets software updates in 2026. Adoption figures (100K sold, about 5K active) come from low-quality blogs. — [Layer3 Labs](https://www.layer3labs.io/comparisons/rabbit-r1-vs-humane-ai-pin) (secondary)
- Perplexity Comet is free; sources disagree on the date (2025-10-02 versus 2026-03-23 worldwide). Agent workload is capped by plan. — [Beginners in AI](https://beginnersinai.org/whats-new-perplexity-2026/) (secondary)
- ChatGPT Atlas: its agent mode and "browser memories" raised prompt-injection and "tainted memories" concerns. It shut down on 2026-08-09 and folded into the desktop super app. — [Wikipedia: ChatGPT Atlas](https://en.wikipedia.org/wiki/ChatGPT_Atlas)

### Delegation mechanisms at a glance (compiled from the sources above)

| Agent          | Structured path                        | Fallback path                                           | Memory                       | Where it runs                |
| -------------- | -------------------------------------- | ------------------------------------------------------- | ---------------------------- | ---------------------------- |
| Meta Muse      | User-chosen app connectors with scopes | Own browser in "Muse Secure VM"                         | Yes, user can make it forget | Meta cloud VM, Sentinel gate |
| OpenAI Dots    | 4,000+ plugins (MCP apps and skills)   | Own cloud computer and browser; optional laptop control | ChatGPT memory plus its own  | OpenAI cloud                 |
| Gemini agent   | Any MCP server; Workspace and M365     | Not stated                                              | Single memory across devices | Google cloud                 |
| Siri (27)      | App Intents, App Schemas, entities     | On-screen annotations                                   | Personal context on device   | On device plus Apple cloud   |
| Android Gemini | AppFunctions (on device, "local MCP")  | UI automation (screen agent)                            | Not stated                   | On device                    |
| OpenClaw       | Skills (`SKILL.md`)                    | Shell and browser tools                                 | Local history                | User's machine; cloud LLMs   |

### Inferences

- Muse and Dots set the consumer reference design for late 2026: a persistent named agent, its own sandboxed computer, scoped app connections, background work, approval rules, an audit trail and credentials it cannot see. Privacy is a selling point; Meta is already promising a user-keyed Confidential VM.
- Delegation is converging on "structured calls first, screen or browser automation second". The OS owners (Apple, Google) control the on-device structured path. Cloud agents work around apps through their own browsers, and incumbents can block them, as Amazon blocked Muse.
- Every leading personal agent runs frontier models in the cloud. The only notable local agent (OpenClaw) still calls cloud LLMs and carries a severe security record, which is evidence that "local agent for non-technical people" is unsolved.
- Hardware-first agents failed (Humane) or were absorbed (Limitless into Meta, Manus into Meta). Software agents inside existing channels (WhatsApp, iMessage, Slack) get adoption fastest.

### Gaps

- No primary user numbers for Dots yet. Its price beyond the first dot is unpublished.
- The model behind iOS 27 Siri and Siri's public launch date were not verified (Digital Trends page empty). A single unverified source claims SiriKit is deprecated.
- Pulse retirement not confirmed by OpenAI. Astra's 2026 status unknown.
- Whether Muse supports MCP or a third-party developer programme: not stated anywhere found.

---

## 5. Prompt and voice input plus manual controls: do creative-tool users want manual controls next to generation? Generative UI versus fixed app UIs

### Takeaway

The products that win in creative AI pair prompting with direct manipulation. Krea combines a realtime canvas, nodes and an editor and claims 30M+ users. ComfyUI is entirely node-based (122k stars). Figma Make offers prompt plus "point and edit" and code-backed canvas editing. Firefly lives inside Photoshop, Premiere and InDesign, and Runway ships Edit Studio. Generative UI per prompt works in research but is still slow, and expert-designed fixed UIs remain preferred. No quantitative user-preference study on manual controls was found.

### Cited Findings

- **Krea:** realtime canvas turning "easy-to-control primitives into images in under 50ms", Nodes Agent and App Builder, a generative editor (add or remove objects, lighting), upscaling, LoRA training, and 64+ third-party and in-house models. Plans run Free (100 units a day), $9, $35, $105 and Business $200. It claims "over 30 million users across 191 countries". — [krea.ai](https://www.krea.ai/)
- **ComfyUI:** an open-source node-based workflow program (GPLv3) where users wire tens of nodes. Workflows are shareable JSON embedded in images. It had 122k GitHub stars by July 2026 and a large custom-node ecosystem (1,674 nodes by December 2024), with a malicious node incident in 2024. — [Wikipedia: ComfyUI](https://en.wikipedia.org/wiki/ComfyUI)
- **Figma Make:** "start with design context, prompting, then editing on the canvas". "Point and edit" lets users click elements to style, swap or prompt, and annotations batch changes. Everything is "code-backed and visually editable". — [figma.com/make](https://www.figma.com/make/)
- **Adobe Firefly:** used inside Photoshop, Premiere Pro and InDesign. Credits are tied to subscriptions, and Firefly hosts third-party models (Google Gemini, Veo and Imagen, OpenAI, ElevenLabs). — [Wikipedia: Adobe Firefly](https://en.wikipedia.org/wiki/Adobe_Firefly)
- **Runway:** products include Gen-4.5, Aleph 2.0, Act-Two and **Edit Studio**. It raised $315M at a reported $5.3B valuation in February 2026. — [Wikipedia: Runway](<https://en.wikipedia.org/wiki/Runway_(company)>)
- **Market signal:** Figma, Canva and Notion (fixed-UI tools with AI added) are in the top 15 web AI products. Higgsfield, Figma and HeyGen are over-indexed among top spenders, and Suno and ElevenLabs rank #7 and #10 by consumer spend. — [a16z, 7th ed.](https://a16z.com/100-gen-ai-apps-7/)
- **Generative UI research (Google, 2025-11-18):** Gemini 3 Pro builds per-prompt interfaces, shipped as Gemini app experiments ("dynamic view", "visual layout") and in AI Mode for Pro and Ultra users in the US. Human-expert-designed websites still had the highest preference, with generative UI "closely" behind and well ahead of text or markdown. Generation "can sometimes take a minute or more", with "occasional inaccuracies". — [Google Research blog](https://research.google/blog/generative-ui-a-rich-custom-visual-interactive-user-experience-for-any-prompt/)
- **UX caution (NN/g, 2024-03-22):** "Constantly changing UIs will cause usability problems". Learnability and predictability suffer, and personalization needs deep data. The article is anticipatory, with no empirical study. — [Nielsen Norman Group](https://www.nngroup.com/articles/generative-ui/)
- Consumers were "held back by the command line". Wabi and the ChatGPT/Grok Images tab exposed creation to them, but "most consumers still don't know this exists" (tiny app generation). — [a16z, 2026-01-08](https://a16z.com/notes-on-ai-apps-in-2026/)

### Inferences

- "Prompt plus manual controls" is the dominant design among successful creative tools. Pure prompt boxes are the entry point, while canvas, nodes, selection and brushes keep power users and paying customers. A platform for non-technical people should let apps put fixed, learnable controls next to a prompt or voice box rather than regenerate the UI each time.
- Generative UI is best suited to one-off answers (charts, explainers, mini tools) inside chat. Persistent apps benefit from stable UI because users learn it.

### Gaps

- No quantitative study found on how often creative users switch between prompting and manual edits (for example, Adobe Generative Fill usage share or Krea canvas versus prompt usage).
- No primary 2026 Adobe Firefly usage numbers retrieved (search budget).

---

## 6. Consumer hardware reality: Steam Hardware Survey VRAM and GPU distribution, Apple Silicon memory, NPUs, and what local models most consumers can run

### Takeaway

Even among Steam gamers, the most AI-capable consumer population, the median GPU has 8–16 GB of VRAM. In September 2026, 27.2% have 16 GB, 26.7% 8 GB and 13.1% 12 GB. Only about 9.8% have 20 GB or more, and about 19% have 6 GB or less. Half of Steam PCs now have 32 GB+ of system RAM. Steam's Mac sample shows about 71% with 16 GB+ unified memory, but 28.7% still have 8 GB. Copilot+ NPUs (40+ TOPS) mainly run Microsoft's built-in small models, and Microsoft itself is moving its AI APIs to GPU and CPU. Most consumers can run roughly 4–14B-parameter quantized models well. A minority can run 20–32B models, and frontier-class agents stay out of reach locally.

### Cited Findings

- **Steam Hardware Survey, September 2026: VRAM** — 512 MB 2.60%, 1 GB 1.44%, 2 GB 3.69%, 3 GB 1.20%, 4 GB 5.13%, 6 GB 5.12%, **8 GB 26.71%**, 10 GB 1.91%, 11 GB 0.83%, **12 GB 13.06%**, **16 GB 27.21%**, 20 GB 1.39%, 22 GB 1.04%, **24 GB 5.50%**, 32 GB 1.41%, 64 GB 0.50%, other 1.26%. — [Steam Hardware Survey](https://store.steampowered.com/hwsurvey)
  - Derived buckets: ≤6 GB 19.18%; 8 GB 26.71%; 10–12 GB 15.80%; 16 GB 27.21%; 20–24 GB 7.93%; ≥32 GB 1.91%. So ≥12 GB ≈ 50.1% and ≥16 GB ≈ 37.1%.
- **System RAM (September 2026):** 32 GB 42.22% (up 4.77 points, now the most common), 16 GB 37.82%, 8 GB 6.47%, 64 GB 3.71%. 32 GB or more ≈ 48.8%. — [Steam Hardware Survey](https://store.steampowered.com/hwsurvey)
- **Operating systems (September 2026, combined):** Windows 95.03%, Linux 3.05%, macOS 1.92%. — [Steam Hardware Survey](https://store.steampowered.com/hwsurvey)
- **Top GPUs (September 2026):** RTX 5070 5.86%, RTX 5060 4.20%, RTX 5060 Ti 3.87%, RTX 4060 3.72%, RTX 3060 3.54%, RTX 4060 Laptop 3.35%, RTX 3050 2.77%, RTX 4060 Ti 2.73%, RTX 5060 Laptop 2.33%, GTX 1650 2.10%. All top ten are NVIDIA. — [Steam Hardware Survey](https://store.steampowered.com/hwsurvey)
- **Trend:** in July 2026, 16 GB (25.9%) overtook 8 GB (25.32%) for the first time, and 51.42% had 10 GB+. — [PCGamesN](https://www.pcgamesn.com/steam/hardware-survey-july-2026-gpus); [tbreak](https://tbreak.com/steam-hardware-survey-16gb-vram-overtakes-8gb/). August: 16 GB 26.92%, 8 GB 25.74%. — [Tech-Insider](https://tech-insider.org/steam-hardware-survey-august-2026/)
- **Data-quality caveat:** Valve acknowledged that "VRAM on some graphics cards was not reported correctly" in earlier surveys. — [PC Gamer](https://www.pcgamer.com/hardware/valve-owns-up-to-inaccurate-steam-hardware-survey-findings-saying-vram-on-some-graphics-cards-was-not-reported-correctly/)
- **Steam Mac users, September 2026, system (unified) memory:** 8 GB 28.66%, **16 GB 43.55%**, 20 GB 2.36%, **24 GB 11.31%**, 32 GB 5.37%, 36 GB 1.97%, 48 GB 2.72%, 64 GB 2.68%, >64 GB 0.95%. So 16 GB+ ≈ 70.9%, 24 GB+ ≈ 25.0% and 32 GB+ ≈ 13.7%. GenuineIntel CPUs are 10.20%, so about 90% of the sample is Apple Silicon; Apple M4 at 17.89% is the largest single GPU entry. — [Steam Hardware Survey (Mac)](https://store.steampowered.com/hwsurvey?platform=mac)
- **NPUs:** Copilot+ PCs require an NPU of 40+ TOPS (Snapdragon X, AMD Ryzen AI 300, Intel Core Ultra 200V). NPUs need INT8-quantized ONNX models through Windows ML, and Microsoft's own features (such as Phi Silica) target them. — [Microsoft Learn: Copilot+ PCs developer guide (updated 2026-08-19)](https://learn.microsoft.com/en-us/windows/ai/npu-devices/)
- Windows AI APIs were extended beyond NPUs to CPUs and GPUs at Build 2026. — [Microsoft Tech Community](https://techcommunity.microsoft.com/blog/telecommunications-industry-blog/unlocking-the-next-frontier-of-local-ai-on-windows-for-telecommunications/4528911)
- AMD GAIA needs at least 16 GB RAM, 64 GB recommended, on Ryzen AI 300 or Max+ 395. — [github.com/amd/gaia](https://github.com/amd/gaia)
- Apple's on-device model is about 3B parameters and not meant for world knowledge or advanced reasoning. — [WWDC25](https://developer.apple.com/videos/play/wwdc2025/286/)
- Hugging Face's own local-app examples use `gpt-oss-20b` in GGUF Q4_K_M as the default demonstration model. — [HF docs](https://huggingface.co/docs/hub/local-apps)

### Inferences

- Rule of thumb (my estimate, not from a source): 4-bit weights take about 0.55–0.6 GB per billion parameters, plus 1–3 GB for context and runtime. On that basis: 8 GB VRAM runs 7–9B dense models comfortably; 12 GB runs 12–14B; 16 GB runs up to about 20–24B dense or MoE models such as gpt-oss-20b; 24 GB runs about 30–32B dense. Large MoE models can offload to system RAM, which matters because half of Steam PCs now have 32 GB+.
- Steam overstates the general consumer. Its sample is gaming PCs with discrete NVIDIA GPUs. "People who know nothing about AI" more often own laptops with integrated graphics and 8–16 GB of shared RAM, where only 1–4B models run quickly.
- On Mac, 16 GB+ unified memory is the norm among Steam Mac users (about 71%). Apple Silicon is a good local-inference target, but the 28.7% with 8 GB are limited to about 3–4B models.
- NPUs are not yet a general LLM target for third-party apps. Their practical use is Microsoft's and Apple's built-in small models, so a local platform should plan around GPU (Vulkan, CUDA, Metal) and CPU.
- Local models in the 8–24B range are good at chat, summarizing, transcription, image generation and simple tool calls, but far below the cloud models behind Muse (Muse Spark), Dots (GPT-6 Astra) and Gemini agent at long-horizon agentic work. A purely local "central agent" will feel weaker than those at launch.

### Gaps

- No source found for the share of _all_ active Macs (not Steam Macs) with 16 GB+.
- No figure found for the Copilot+ or "AI PC" share of the installed base, or for how many third-party apps use the NPU.
- No benchmark source retrieved for the tokens per second consumers get by VRAM tier; the model-size mapping above is my own estimate.

---

## Implications for Hearthscale

### Takeaway

The market leaves Hearthscale a real opening: **no one runs a store where independent developers sell AI apps and keep the customer**. OpenAI bans digital sales in its plugins, the GPT Store never paid, ChatGPT Apps drew little traffic, Pinokio and LM Studio have no payments, and Poe's per-message payouts are small. Hearthscale's existing choices (MCP Apps bridge, a harness for every tool call, permission levels, a fence, a Marketplace scan and verified builds) line up with where the industry converged. But the central-agent race (Muse, Dots, Gemini agent, all launched September–October 2026) runs on cloud frontier models and cloud VMs. Consumer local AI is still a developer market. Revenue from transaction cuts and $5 supporter plans is unproven in the data. The plan must assume hybrid inference, deliver on the Mac, and win developers with economics plus safety.

### Cited Findings (repo context)

- Hearthscale's own backlog: paid plans, entitlements and billing are not built ("the plan button leads nowhere"). Paid apps are "allowed as a listing fact (`payment`); no purchase or entitlement check is written". — [docs/BACKLOG.md, "Accounts and payments"](file://docs/BACKLOG.md)
- Marketplace ratings and download counts are not built. — [docs/BACKLOG.md, "Site, documentation and Marketplace"](file://docs/BACKLOG.md)
- The macOS release is not built: "no runner builds, signs, notarises… and nothing has run on a Mac". — [docs/BACKLOG.md, "Blocked on something outside the repository"](file://docs/BACKLOG.md)
- The foundations for a "remembers everything" agent are still backlog: "A shared index" (one store for files, meetings, notes and memory), "Handoff to agents", "Desktop actions", and "Remote surfaces" (phone or chat channel). — [docs/BACKLOG.md, "Foundations…" and "Next platform layers"](file://docs/BACKLOG.md)
- Remote-device features are verified only against the same machine ("A second machine… untested"). — [docs/BACKLOG.md](file://docs/BACKLOG.md)
- Running other apps' model files in place (LM Studio, Ollama, HF cache, Jan, GPT4All, Msty) is backlog. — [docs/BACKLOG.md, "Inference Server"](file://docs/BACKLOG.md)

### Inferences (each tied to evidence in sections 1–6)

1. **Make developer economics the headline of the store, then build the payment rail.** The documented failures of AI stores are about developers not earning (GPT Store), not keeping the customer (ChatGPT Apps per Bloomberg), and not being allowed to sell digital goods (OpenAI plugin guidelines). "Build and sell, keep your customer" is the one promise no competitor makes. Today it is a backlog item: paid apps have no purchase or entitlement path. Ratings and download counts (also backlog) are basic discovery signals whose absence hurt ChatGPT Apps ("hard to find").
2. **Be cautious about revenue from transaction cuts.** Only 2% of top AI-native products charge platform or transaction fees, the agents planning them (Muse, Instinct) have not started, and consumers hesitate to give AI assistants card details. Subscriptions and credits dominate (84% and 64%). A small cut on app sales is plausible Steam-style, but a cut on agent-mediated commerce is speculative. The $5 Supporter plan faces a market where only 4.5% of US consumers pay for a frontier assistant and 13% of payers pay for a second AI product.
3. **The central agent ("hearth") must match the reference design that Muse and Dots just set.** That means a named persistent agent, scoped app connections, background work, approval rules, an audit trail, credentials it cannot see, and the ability to forget on request. Hearthscale has some of this already (one harness for every tool call, permission levels, a fence, local conversation storage). The advantage to claim is _privacy by locality_: Dots keeps what it learned even after an app is disconnected, and Meta must promise a "Confidential VM" to earn trust. The missing foundations are the shared index (memory over everything), handoff to agents, and remote surfaces (Muse and Dots live in WhatsApp, Slack and iMessage, and the fastest-adopting startup agent, Instinct, lives in iMessage).
4. **Plan for hybrid inference, not local-only agents.** All leading agents run frontier cloud models. Typical consumer hardware (8–16 GB VRAM on gaming PCs, less on ordinary laptops) runs roughly 4–24B models. Let the central agent route hard steps to cloud models with the user's consent, keep data and memory local, and use local models for private, cheap, always-on work (transcription, indexing, classification, drafts). "Cloud models through the Server" is still backlog.
5. **Delegation: follow the industry's two-tier pattern.** Structured calls come first (MCP tools from apps, which Hearthscale has). Screen or browser automation is the fallback: the Browser app exists, and desktop actions are backlog. Android's AppFunctions ("local MCP server") and Apple's App Schemas confirm that apps exposing typed functions to a central agent is the long-term shape. The founder's idea of _local apps exposing MCP servers to external agents_ lines up with Gemini agent ("any MCP server") and Dots (laptop access through the desktop app). This could be a distribution channel: Hearthscale apps reachable from Claude, ChatGPT or Gemini.
6. **Ride MCP Apps for supply.** Claude lists 950+ MCP servers, OpenAI 4,000+ plugins, and MCP has 400M monthly SDK downloads. Hearthscale already uses the MCP Apps bridge with `openai/*` keys and has `hearthscale import` for remote MCP apps (with a known import fault in the backlog). Importing existing MCP apps gives the store a catalogue on day one. Native, sellable local apps are the differentiator on top.
7. **Safety is a market feature, not overhead.** OpenClaw (malicious skills, unencrypted secrets, sandbox off by default, banned by Chinese state bodies), ComfyUI (a compromised node), and Pinokio (one-click scripts "without reading what is being executed") show what happens in open local ecosystems. Hearthscale's Marketplace scan, verified builds, V8 isolates, fence and approval cards answer that directly. The open safety items in the backlog (the floor over other apps' memory stores, commands with no fence, and Windows sandbox gaps) matter more because a central agent with memory raises the stakes.
8. **Apps keep fixed UIs, and the agent orchestrates.** Evidence favours "agent plus domain-specific apps" over "agent generates everything": Canva, Notion and Figma in the top 15, Krea's canvas and nodes with 30M users, Figma Make's point-and-edit, and Google's finding that expert-designed UIs still beat generated ones, which take a minute or more. Hearthscale's rule that apps own their UI while the shell owns chat, composer and approvals fits this. Creative apps should get prompt or voice plus manual controls (canvas, selection, sliders), not prompt-only.
9. **Supporting the Mac is a strategic priority, not an afterthought.** About 71% of Steam Macs have 16 GB+ unified memory, making Apple Silicon the most capable mainstream local-AI hardware per dollar for non-gamers. The macOS release is blocked and has never been run. Windows gamers are 95% of Steam, but the target user ("knows nothing about AI") is not mainly a gamer.
10. **The enterprise edition follows where agents launch first.** Gemini agent launched business-first, Dots went to Pro and Business Premium with Microsoft Agent 365 integration, and Microsoft sells agents through its Agent Store and Marketplace. LM Studio monetizes enterprise SSO and "model/MCP gating". The org licence ($20 per user per month) competes with that governance pitch: model and MCP gating, audit, and local data.
11. **Leverage existing local users rather than competing for them.** Ollama (8.9M monthly users), Jan (7M+ downloads) and LM Studio own the developer niche, and their model files are already on disk. "Running other apps' model files in place" (backlog) lowers switching cost. Hugging Face's "Use this model" list is a distribution point for local apps.
12. **Hold the "Steam-like" social and platform-currency ideas until there is supply.** No AI store reviewed shows profiles, achievements or a cross-app currency driving retention. Credits are common, but per vendor (Krea compute units, Ollama GPU-time credits, Poe per-message prices). Consumer AI is "wide, not deep" (25% daily use). Retention is more likely to come from a useful central agent with memory and from paid indie apps than from gamification.

### Gaps

- No market evidence was found on consumer willingness to pay for _local_ AI apps specifically. No local launcher sells third-party apps, so there is no comparable.
- Community inference routing paid in credits, agent swarms over pooled devices, and model-maker revenue were outside this note's scope and covered by other notes (for example docs/vision/research/swarms/agent-swarms.md). No AI store reviewed here pays model makers.
- No retention data was found for any personal agent (Muse, Dots, Instinct) beyond launch-week numbers.
- Regulatory constraints on a platform currency (e-money rules) were not researched.
