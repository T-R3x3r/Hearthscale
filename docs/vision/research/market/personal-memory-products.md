# Personal AI memory and knowledge products across apps and devices (state as of 2026-10-22)

Note on method: about 35 web searches and 30 direct fetches. Official help pages were fetched where reachable. OpenAI's help centre returned 403, so the ChatGPT points rest on search snippets of that page and on Engadget, PCWorld and GIGAZINE. WIRED could not be fetched, so its Muse report is cited through a summary. Apple's documentation pages are rendered by script and could not be read, so iOS points rest on WWDC session pages and reviews. Wherever a point comes from a secondary, marketing or single source, the note says so. Dates are publication or event dates. Laws, privacy regulation and compliance are out of scope by the founder's rule; region exclusions that exist for those reasons are left out. Meta Muse and OpenAI Dots basics (VMs, connectors, Sentinel, pricing, traction) are in `docs/vision/research/market/apps-and-central-agent.md` and are not repeated; only their memory behaviour is covered here.

---

## 1. AI assistants with memory: how ChatGPT, Claude, Gemini, Muse, Dots, Copilot and Perplexity capture, show, edit and use memory, and what users and reviewers report

### Takeaway

By October 2026 every major assistant has the same three-layer design: **automatic memory written by the system from chats** (ChatGPT "Dreaming", Claude's topics, Gemini "Memory", Muse's hourly pages), **a page where the person reads, edits and deletes it** (ChatGPT's editable "Memory summary", Claude's topic list, Copilot's redesigned Memory page), and **an escape hatch** (Temporary/Incognito chat, pause, project-only memory, reset). Two differences matter most. First, **scoping**: Claude and ChatGPT now separate project memory from account memory, which is the fix for work bleeding into personal life. Second, **deletion semantics**: Muse and Dots keep what they learned after you delete a conversation or disconnect an app, so "forget" is a separate, coarse act. The agents of September 2026 (Muse, Dots) drew the strongest criticism: Muse keeps pages on the people in your life, and there are unverified reports of it leaking a home address.

### Cited Findings

**ChatGPT (OpenAI)**

- History: "saved memories" shipped in April 2024, and OpenAI later called them "basic". On 2026-06-04 a new architecture built on "dreaming" began rolling out to Plus and Pro in the US. Dreaming "runs in the background and synthesizes information across many conversations without requiring an explicit 'remember' request". OpenAI said dreaming had supplemented saved memories for about a year but "historically was never sufficient as a standalone memory system". — [Engadget, 2026-06-04](https://engadget.com/2187811/chatgpt-s-memory-is-getting-better-especially-if-you-re-on-the-free-tier)
- What the person sees: ChatGPT writes a **memory summary** "you can read at any time". You can add or update information in it and set when ChatGPT should use your details. A **sources** view shows which information personalized a given answer and lets you edit or delete that context. — [Engadget](https://engadget.com/2187811/chatgpt-s-memory-is-getting-better-especially-if-you-re-on-the-free-tier). OpenAI's help page (seen only through a search snippet; it returned 403) says you "tap the book icon under a response" to see which memories, past chats or files influenced it, and that sources "may not show every factor". — [OpenAI Help: Memory FAQ](https://help.openai.com/en/articles/8590148-memory-in-chatgpt-faq)
- Quality claims (OpenAI's own evaluation, reported second-hand): factual recall about the user rose from 41.5% with 2024 saved memories to 82.8% with "Dreaming V3", and "keeping memory state correct over time" reached 75.1%. The system also revises memories "so past trips aren't treated as upcoming". — [GIGAZINE, 2026-06-05](https://gigazine.net/gsc_news/en/20260605-chatgpt-memory-dreaming-v3); [Engadget](https://engadget.com/2187811/chatgpt-s-memory-is-getting-better-especially-if-you-re-on-the-free-tier)
- Free accounts get dreaming-based memory "for the first time" thanks to efficiency gains (server load cut to one fifth, per GIGAZINE). Plus and Pro get larger memory capacity. — [Engadget](https://engadget.com/2187811/chatgpt-s-memory-is-getting-better-especially-if-you-re-on-the-free-tier); [GIGAZINE](https://gigazine.net/gsc_news/en/20260605-chatgpt-memory-dreaming-v3)
- Deleting (help page via snippet): turning memory off does not delete past chats. To fully remove a fact you must delete it "from every source, including past chats, archived chats, files, the memory summary, and disconnect any connected apps". A link under "Memory summary" reverts to the legacy saved-memories system. Temporary Chats neither use nor create memories. — [OpenAI Help: Memory FAQ](https://help.openai.com/en/articles/8590148-memory-in-chatgpt-faq) (snippet only)
- **Project-only memory** (2025-08-22): a project draws context only from its own conversations, and saved memories from outside "will have no effect" inside it. It is chosen when the project is created and cannot be changed later. There is "no memory list" to browse for it. — [TechRadar, Aug 2025](https://www.techradar.com/ai-platforms-assistants/chatgpt/chatgpt-project-only-memory-is-live-and-it-might-change-how-you-work-with-ai) (search snippet). OpenAI Academy describes it as Business/Enterprise only when memory is on at workspace level; sources conflict on availability. — [OpenAI Academy](https://academy.openai.com/public/clubs/work-users-ynjqu/resources/projects) (snippet)
- The most-cited critique (2025-05-21, before project memory): Simon Willison called chat-history memory a "dossier" injected into "every future chat". An image request for his dog in a pelican costume gained an unrequested "Half Moon Bay" sign drawn from past chats. He lost control of context, could not get ChatGPT to explain how to opt out, and asked for memory scoped to projects. OpenAI shipped project-only memory three months later, which he noted was what he had asked for. — [Simon Willison, 2025-05-21, updated 2025-08-22](https://simonwillison.net/2025/May/21/chatgpt-new-memory/)

**Claude (Anthropic)**

- The current experience saves memory as **individual topics during chats**, not as a summary written afterwards. Claude saves on its own, or when told "remember this". Settings > Memory lists topics; each can be read, edited or deleted. You can ask in chat to remember, change or forget, and the change applies to the next conversation. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Scopes:** each project has its own memory. In a project Claude uses that project's memory plus account memory from chats outside projects, never other projects' memory. Turning off "Use account memory" on a project's page makes it fully separate. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Controls:** "Pause memory" keeps memories but stops use and creation. "Reset memory" deletes all memories, project memories included. **Sensitive topics such as health or politics are not saved by default**; there is an opt-in "Include sensitive topics in memory". Incognito chats (ghost icon, all plans) are saved neither to memory nor to history. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Defaults:** on by default for Free, Pro and Max on web, desktop and mobile. Team and Enterprise owners decide availability, and then it is off per member until they turn it on. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Legacy design** (still on some Team/Enterprise orgs): a memory summary "updated every 24 hours" and a summary per project. Migrated users could export legacy memory until 2026-09-09. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Import and export:** memories can be imported from other assistants or exported for backup or migration (marked experimental), and memory is part of data exports. — [Claude Help Center](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context). The import tool (reported 2026-03-03) produces a text prompt to run in ChatGPT, Gemini or Copilot and paste back; Claude "needs about 24 hours to absorb" it, and imported memory can then be viewed and edited. PCWorld tied the timing to users leaving ChatGPT for Claude. — [PCWorld, 2026-03-03](https://www.pcworld.com/article/3076376/claude-can-now-import-chat-histories-from-chatgpt-and-other-ais.html). Tom's Guide notes there is "no one-click importer" between the systems. — [Tom's Guide](https://www.tomsguide.com/ai/you-can-move-your-chatgpt-memory-to-claude-in-60-seconds-heres-how) (snippet)

**Gemini (Google)**

- **Personal Intelligence** (beta, introduced January 2026) "connects the dots across your Google apps—like Gmail, Photos, Search, and YouTube—and your chat history". It is "optional", the person chooses which apps to connect, and Gemini "will try to reference or explain the information it used from your connected sources so you can verify it". It works on web, Android and iOS, for personal accounts only, over 18. — [Google: Gemini personalization](https://gemini.google/overview/personalization/)
- The page offers viewing or deleting chats and Google activity, but **says nothing about viewing or editing individual remembered facts**. — [Google: Gemini personalization](https://gemini.google/overview/personalization/)
- Its chat-history part is called "Memory", formerly "Past Gemini chats". Personal Intelligence first required a paid plan and was later seen on free accounts; a per-prompt toggle in the Tools menu turns it off. — [9to5Google](https://9to5google.com/?p=709770); [emelia.io guide](https://emelia.io/hub/google-personal-intelligence-guide) (search snippets)
- **Import tools (March 2026):** a memory import (run a Gemini-provided prompt in another chatbot and paste the summary back) and a chat import (upload a ChatGPT export ZIP; imported threads become searchable and can be continued, marked with an import icon). — [AlternativeTo, March 2026](https://alternativeto.net/news/2026/3/google-gemini-now-lets-users-import-memory-context-and-chat-history-from-other-ai-apps); [Tom's Guide](https://www.tomsguide.com/ai/google-gemini-now-lets-you-switch-chatbots-without-losing-everything-i-tried-it); [Android Authority teardown, pre-launch](https://androidauthority.com/gemini-import-memory-and-chats-3651158) (5 GB limit from APK analysis)

**Meta Muse (launched 2026-09-08): memory only**

- WIRED (2026-10-03) reported that Muse's extracted instructions describe an **hourly process that "build[s] and update[s] pages about people in a user's life"** (family, friends, coworkers), with facts, relationship history, shared context and open threads. A contact "may appear in an agent's accumulated context without being the person who enabled the agent." A Meta spokesperson said Muse gathers context from public information and what the person chose to share. — [Let's Data Science summary of WIRED, 2026-10-05](https://letsdatascience.com/news/meta-muse-creates-profiles-of-users-contacts-15585c25) (WIRED itself not fetchable: [WIRED](https://www.wired.com/story/muse-creates-detailed-profiles-of-all-your-friends-and-family/))
- Deleting conversations does not erase what Muse learned; the person must reset Muse or ask it to forget a topic. Muse shares user information for model learning by default, per Meta's Help Center. — [Atlanta News First, 2026-10-09](https://www.atlantanewsfirst.com/2026/10/09/metas-new-muse-ai-agent-raises-privacy-concerns/)
- Memories and files have separate controls: "Forget" tries to remove relevant information, "Reset" permanently removes history, files and active tasks. Critics note Meta does not say whether "forget" deletes or hides. — [eesel review](https://www.eesel.ai/blog/meta-muse-agent-review); [aiskill.market](https://aiskill.market/blog/forget-me-how-muse-handles-deletion-requests) (secondary, via search)
- Reported incidents (unverified, relayed from Yahoo Finance/Benzinga and Inc.com): Muse shared a user's home address with a stranger online and read private messages without being asked. Meta said it takes the reports seriously and is investigating. — [Atlanta News First, 2026-10-09](https://www.atlantanewsfirst.com/2026/10/09/metas-new-muse-ai-agent-raises-privacy-concerns/)
- A Tom's Guide tester found Muse knew only what she had told it about her family. — [Tom's Guide](https://www.tomsguide.com/ai/meta-muse-can-keep-files-on-people-who-have-never-used-it-heres-what-i-found) (headline and search snippet only)

**OpenAI Dots (launched 2026-09-29): memory only**

- A dot "can use ChatGPT memories and build its own from conversations and connected apps." "Disconnecting an app does not erase information the dot already learned from it"; OpenAI "may retain information already obtained from the app." "Resetting the dot deletes its conversations, memories, and scheduled tasks together", which the reviewer calls coarse. No per-memory view or edit is described. Setup is on desktop; later conversations are "available on supported mobile clients", and context carries "between ChatGPT, Slack, and Microsoft Teams". — [Vellum breakdown](https://www.vellum.ai/blog/official-openai-dots-breakdown)

**Microsoft Copilot**

- Consumer Copilot Fall Release (October 2025): long-term memory that remembers "long-term goals or important dates" and can reference past conversations; connectors to OneDrive, Outlook, Gmail, Google Drive and Google Calendar with explicit consent; Groups (shared chats for up to 32 people); the Mico avatar. — [VentureBeat, Oct 2025](https://venturebeat.com/ai/microsoft-copilot-gets-12-big-updates-for-fall-including-new-ai-assistant); [Search Engine Journal](https://searchenginejournal.com/microsoft-updates-copilot-with-memory-search-connectors-more/559129); [Croma](https://www.croma.com/unboxed/microsoft-copilot-gets-a-major-update) (search snippets)
- Microsoft 365 Copilot (Message Center MC1158329, latest version 2026-09-01): Copilot "will use chat history to personalize responses", users get "a redesigned Memory settings page that improves visibility and control over what Copilot remembers", and existing admin and user settings stay ("If Memory is toggled off, it will remain off"). Rollout: mid-September to late October 2026, after slipping from January 2026. — [MC1158329 tracker](https://mc.merill.net/message/MC1158329) (search snippet)

**Perplexity**

- "AI assistants with memory" were announced 2025-11-26: preferences and context are synthesized automatically, work across models and search modes, can be viewed, deleted or disabled in Settings, and incognito turns memory off. — [Perplexity blog](https://hub-prod.perplexity.ai/hub/blog/introducing-ai-assistants-with-memory) (404 on fetch; via search snippet); [createwith.com](https://www.createwith.com/tool/perplexity/updates/perplexity-adds-memory-across-threads-models-and-search-modes)
- A third-party blog says memory forms mainly from repeated mentions, so a fact said once may not be saved. — [MemoryPlugin blog](https://blog.memoryplugin.com/how-perplexity-memory-works/) (vendor of a competing product)
- "Brain", a memory layer for Perplexity's Computer agent that tracks tasks, sources and corrections, reportedly launched 2026-06-18 as a research preview for Max. — [workingnotworking.com](https://workingnotworking.com/perplexity-brain-memory-driven-ai-workflows/) (single secondary source; unverified)

### Inferences

- The industry's answer to "AI memory feels creepy" in 2026 is a **readable, editable, plain-language summary plus per-answer sources**. ChatGPT moved from a hidden list of saved facts (2024) to an editable summary with a "which memories shaped this answer" view (2026). Gemini promises to "reference or explain" connected sources. A product that shows no provenance per answer is now behind.
- **Scope is how vendors handle context bleed.** ChatGPT's project-only memory and Claude's per-project memory with an "account memory" switch are both reactions to the same complaint (Willison's dossier). Neither offers household or shared-with-others scopes for consumers. Copilot Groups shares chats, not memory.
- **Deletion is where agents are weakest.** Muse and Dots keep what they learned from deleted chats or disconnected apps, and Dots has only an all-or-nothing reset. ChatGPT asks the person to delete a fact "from every source". Nobody offers "forget everything that came from this source" as one act. That is an opening.
- **Automatic writing is the norm.** Claude saves on its own, ChatGPT dreams in the background, Muse runs hourly. Explicit "remember this" survives only as a supplement. Claude's default exclusion of health and politics is the only category-level guard found.
- **Portability became a competitive weapon in 2026.** Claude (March) and Gemini (March) both shipped import from rivals. Both use the same low-tech method: a prompt run in the old assistant, then paste. That makes memory a plain-text artefact, not a proprietary format.

### Gaps

- OpenAI's own Dreaming announcement and memory FAQ could not be fetched; menu paths and plan details rest on snippets and press.
- No source describes whether Gemini lets a person view or edit individual remembered facts.
- No review measured how often memory improves versus harms answers in daily use, beyond OpenAI's own evaluation numbers.
- No primary Meta documentation of Muse's memory page or "forget" mechanics was retrieved; the WIRED article itself was unreachable.
- Consumer Copilot's 2026 memory controls (view, edit, delete per item) were not confirmed from a Microsoft page.

---

## 2. Capture-everything products: Microsoft Recall, Rewind and Limitless, Granola, Bee, Friend, Plaud, Humane and Rabbit. What failed and why?

### Takeaway

Total capture has a poor record with consumers. Recall was pulled before launch in 2024, rebuilt as opt-in, encrypted and gated by Windows Hello, and is still blocked by default by Brave, AdGuard and Signal. Rewind's Mac screen recorder was shut off on 2025-12-19 after Meta bought Limitless. Friend became "a symbol for the backlash against AI". Humane's Pin was bricked. What survives is **bounded, purpose-specific capture with visible value**: Granola (meeting audio, no bot, $1.5B valuation), Plaud (recorder plus transcription, 1–2M users claimed), and Amazon's Bee, which keeps **only 14 days of memory**, deletes raw audio, shows a light while summarizing, and ties memory to Alexa+ and shopping.

### Cited Findings

**Microsoft Recall**

- 2024: Recall was postponed before the Copilot+ PC launch after a major backlash over unencrypted local storage. Microsoft then made it opt-in ("If you don't proactively choose to turn it on, it will be off by default"), required Windows Hello and presence to view data, and moved keys into a VBS enclave tied to the user's Windows Hello identity. — [Windows Central, June 2024](https://windowscentral.com/software-apps/windows-11/microsoft-postpones-windows-recall-after-major-backlash-will-launch-copilot-pcs-without-headlining-ai-feature); [Windows Central](https://windowscentral.com/software-apps/windows-11/microsoft-addresses-windows-recall-backlash-promises-to-fix-security-issues-and-make-it-opt-in)
- Current behaviour (Microsoft support page): saving snapshots "aren't enabled" by default. When on, a snapshot is saved "every few seconds" and when the window's content changes. It needs 50 GB free and pauses below 25 GB. Snapshots and the search index are encrypted, and every launch or settings change asks for Windows Hello. Apps and websites can be filtered (websites only in Edge, Firefox, Opera, Chrome). A sensitive-information filter (passwords, card numbers) is on by default. "Delete all" removes everything from one app or site. The tray offers "Pause until tomorrow", which resumes at midnight. "Reset" deletes every snapshot and setting. **Click to Do** acts on a snapshot (copy text or images, open in other apps). — [Microsoft Support: Retrace your steps with Recall](https://support.microsoft.com/en-us/windows/retrace-your-steps-with-recall-aa03f8a0-a78b-4b3e-b0a1-2eb8ac48701c)
- Third-party refusal: Signal Desktop turned on "Screen Security" (DRM flag) to block Recall, which also breaks screen readers and screenshots. Brave 1.81 (July 2025) blocks Recall by default by marking its windows private, and AdGuard blocks it too. Microsoft provides no official API for an app to opt out. — [Engadget, July 2025](https://engadget.com/ai/brave-and-adguard-now-block-microsoft-recall-by-default-152601475.html); [The Register, 2025-07-23](https://www.theregister.com/2025/07/23/brave_browse_block_microsoft_recall/)
- 2026: Microsoft still markets Recall as a reason to buy a Copilot+ PC ("2026 is the moment for AI PCs"). No 2026 adoption numbers were found. — [Windows Latest, 2026-02-20](https://windowslatest.com/2026/02/20/microsoft-says-2026-is-the-moment-for-ai-pcs-touts-windows-11-recall-copilot-and-the-highest-standard-of-security)

**Rewind and Limitless (acquired by Meta, December 2025)**

- After the acquisition, the Rewind Mac app's latest update "disables all screen and audio capture starting December 19, 2025", and recording in the web and desktop apps was wound down. Pendant sales stopped. Existing owners moved to a free Unlimited plan with at least a year of support, except in several countries where service ended; those users had until 2025-12-19 to export. Export and delete-all tools were added, and remaining users had to accept new terms. The team joined Reality Labs wearables. — [9to5Mac, 2025-12-05](https://9to5mac.com/2025/12/05/rewind-limitless-meta-acquisition/); [TechInformed](https://techinformed.com/meta-acquires-limitless-pendant-users-moved-to-free-unlimited-plan/); [Neowin](https://www.neowin.net/news/meta-acquires-ai-startup-limitless-ending-sales-of-its-popular-pendant-wearable)
- Meta is reportedly developing its own AI pendant (May 2026). — [TechCrunch, 2026-05-30](https://techcrunch.com/2026/05/30/meta-is-reportedly-developing-an-ai-pendant/)

**Granola**

- Raised $125M (Series C, March 2026) at a $1.5B valuation, six times its valuation less than a year earlier, $192M raised in total. Customers include Vanta, Gusto, Asana, Cursor and Mistral AI. The thesis: conversation transcripts are "one of the richest sources of organizational knowledge". Features: **Spaces** (team and private workspaces with access controls), AI chat across meetings, personal and enterprise APIs, SSO/SCIM, consent management and transcript deletion. It "transcribes your computer's audio directly and does not add a meeting bot". — [The Next Web, 2026-03-25](https://thenextweb.com/news/granola-series-c-meeting-ai-enterprise-context); [Reworked](https://www.reworked.co/digital-workplace/granola-raises-125m-launches-enterprise-context-tools/)

**Bee (Amazon)**

- Amazon bought Bee in 2025 and showed it at CES 2026, when Bee and Alexa still ran separately. — [Storyboard18, Jan 2026](https://www.storyboard18.com/digital/amazon-unveils-bee-a-wearable-ai-companion-at-ces-2026-87525.htm)
- 2026-10-15: **Bee Frontier** ($74.99; wrist or clip, dual mics, 7-day battery) and **Bee Eclipse** ($99.99; card-sized, attaches magnetically to the back of a phone). Both have one on/off button and **an indicator light while summarizing**. They turn conversations into to-dos, summaries and insights (a calendar invite from plans with friends, lecture notes). **All Bee devices keep 14 days of memory.** Bee Pro ($11.99/month) adds unlimited summaries, suggested to-dos, "daily memories", a chat assistant, templates and integrations with Amazon.com, Alexa+ and third-party apps (Gmail, Google Calendar, Outlook, Apple HealthKit). An Echo can use Voice ID to record the owner's conversations for Bee. Raw audio is processed in real time and deleted; transcripts are encrypted with device-held keys, and Amazon employees cannot read them unless the user shares them. Transcripts and summaries can be deleted at any time. Bystander consent is not addressed. — [TechCrunch, 2026-10-15](https://techcrunch.com/2026/10/15/amazons-bee-launches-two-new-personal-ai-devices-starting-at-75/)

**Friend**

- About 11,000 posters in the New York subway (about $1M), widely defaced ("AI is not your friend"). Fortune's reviewer compared it to wearing "your senile, anxious grandmother" around the neck; about 3,000 units sold, 1,000 shipped. The founder stressed encrypted recordings. — [Fortune, 2025-10-03](https://www.fortune.com/2025/10/03/friend-ai-necklace-review-avi-schiffmann)
- CNN: the device became "a symbol for the backlash against AI", with critics citing replacement of human relationships, privacy and environmental cost. — [CNN via KRDO, 2025-11-16](https://krdo.com/news/2025/11/16/how-this-tiny-device-became-a-symbol-for-the-backlash-against-ai/)

**Plaud**

- NotePin S launched at CES 2026. Plaud Intelligence is the software and subscription line (Plaud Desktop, AI membership, transcription quotas of 600, 3,000 or 6,000 minutes). User claims differ by regional page: "over 1,000,000" versus "over 2,000,000 users worldwide since 2023". — [Plaud CES 2026 post](https://sea.plaud.ai/blogs/articles/plaud-at-ces-2026-when-smart-note-taking-steals-the-show); [Plaud EU about page](https://eu.plaud.ai/pages/about-us); [Plaud India about page](https://in.plaud.ai/pages/about-us) (company claims)
- Prices for comparison (October 2026): Plaud Note $159, Note Pro $189. — [TechCrunch, 2026-10-15](https://techcrunch.com/2026/10/15/amazons-bee-launches-two-new-personal-ai-devices-starting-at-75/)

**Humane and Rabbit (lessons, older)**

- Humane: HP bought its assets for $116M, and AI Pins stopped working on 2025-02-28. — [gHacks, 2025-02-19](https://www.ghacks.net/2025/02/19/humanes-ai-pin-ceases-operations-following-hp-acquisition/)
- Rabbit R1 still receives updates in 2026; reliable adoption numbers were not found (covered in the earlier note).

### Inferences

- **Why total capture failed:** (1) The capture is out of proportion to the benefit; Recall screenshots everything every few seconds to answer occasional "where did I see that" questions. (2) Other people are captured without a say: Signal and Brave protect _their users' correspondents_ from Recall, and Friend and Bee record bystanders. (3) The data outlives the company's intent: Rewind's recordings were switched off by an acquirer. (4) Hardware adds cost and stigma (Friend, Humane).
- **What survives is capture tied to a job the person already does,** such as meetings (Granola), lectures and calls (Plaud), and to-dos from conversations (Bee), with an obvious on/off and a visible light. Bee's 14-day memory window is the first mainstream product to sell _forgetting by default_.
- Recall's 2024 rebuild is the reference for local capture: off by default, unlock to view, per-app and per-site exclusions, a sensitive-content filter, pause, delete by app or site, and reset. All of it was added after backlash, not designed in.
- Apps defending themselves against an OS memory feature (Signal, Brave) is a warning: if Hearthscale captures other programs' content, apps and websites need a respected "do not capture" signal.

### Gaps

- No 2026 figures on how many Copilot+ PC owners turned Recall on.
- No source on what happened to Limitless data that was not exported, or on retention among pendant owners after the Meta deal.
- Bee's opt-out or notice for bystanders is not described anywhere found.
- Rabbit's 2026 state and any memory feature were not researched further (search budget).

---

## 3. Personal knowledge tools with AI: how Obsidian, Logseq, Anytype, Notion AI, Mem, Reflect, Capacities, Tana, Khoj and Reor model knowledge and sync it

### Takeaway

Two families exist. **Local files plus links** (Obsidian, Reflect, Logseq's Markdown mirror, Reor) keep notes as Markdown in a folder the person owns, sync with a paid encrypted service or iCloud/Git, and add AI through plugins or the person's own API key. **Typed objects in a database** (Anytype, Capacities, Tana, Notion, Logseq DB) give each thing a type with fields and relations. AI products have converged on "memory that is visible as ordinary notes" (Mem: "not a hidden file or opaque chat history"; Tana: "AI never changes anything without approval"). Local-first sync stores the encrypted source of truth and **rebuilds search indexes per device** (Anytype: indexes "never sync"; Smart Connections embeddings must be regenerated per device over iCloud or Git). The purely local AI note apps struggled: Reor was archived in March 2026, and Khoj has spread into several products.

### Cited Findings

**Obsidian with local AI**

- Smart Connections (Brian Petro) ships a built-in embedding model needing "no API key", or uses Ollama (for example `nomic-embed-text`). Alternatives: Semantic Backlinks (local Ollama `bge-m3`), Open Connections, Local GPT. — [Obsidian community plugins: Smart Connections](https://community.obsidian.md/plugins/smart-connections); [Semantic Backlinks](https://community.obsidian.md/plugins/semantic-backlinks); [mythos.one guide](https://mythos.one/me/brianswichkow/3e4342)
- Embeddings live in `.smart-env/` in the vault. They sync through Obsidian Sync but "must be regenerated per device with iCloud or Git". In early 2026 the plugin reportedly moved from GPLv3 to a source-available "Smart Plugins License" (single source). — [PromptQuorum review](https://www.promptquorum.com/power-local-llm/smart-connections-review); [mythos.one](https://mythos.one/me/brianswichkow/3e4342) (secondary)
- Obsidian Sync: AES-256, version history per note, offline edits merged on reconnect, selective sync (file types, excluded folders), shared vaults for teams. Standard $4 per user per month annually (1 vault, 1 GB, 1 month history); Plus $8 (10 vaults, 10 GB, 12 months). — [Obsidian Sync](https://obsidian.md/sync)

**Logseq**

- The DB version replaces Markdown files with a database graph. Early 2026: "a new worker-based sync engine with self-hosted option" replaced the old real-time sync. 2026-04-26: a custom sync server URL for self-hosting, plus a CLI with task, node, search, backup and skill commands. 2026-05-16: **Markdown Mirror**, "a read-only on-disk markdown projection of DB graphs"; two-way sync still on a branch; Logseq "splitting into two versions". — [Logseq changelog Jan–Mar 2026](https://discuss.logseq.com/t/logseq-db-changelog/30013/35); [What's new, 2026-04-26](https://discuss.logseq.com/t/whats-new-with-logseq-db-april-26-2026/34977); [What's new, 2026-05-16](https://discuss.logseq.com/t/whats-new-with-logseq-db-may-16th-2026/35020)
- 2.0 public beta (2.0.1) on 2026-07-13. — [kompozy review](https://kompozy.io/reviews/logseq-2-0) (secondary)

**Anytype (local-first, encrypted objects)**

- Objects are stored on the device and on sync nodes, "encrypted at rest". The key is "generated locally on your device" and never sent to or stored on Anytype's servers. There is "No master recovery": "Losing your key means losing access to your data permanently." Two encryption layers: one links changes to an object, one encrypts content. The backup node gets only the first, so it can group changes but cannot read them ("blind messenger"). **Search indexes are built locally, are not encrypted, and "never sync"; each device keeps its own.** People can run their own infrastructure to keep sync data off Anytype's nodes. — [Anytype docs: How we keep your data safe](https://doc.anytype.io/anytype-docs/advanced/data-and-security/how-we-keep-your-data-safe)

**Typed-object tools**

- **Capacities:** "connected objects, not files buried in folders". Objects have properties and custom types (a book, a project), backlinks, and "Related Content" that suggests where you wrote about something without linking it. Apps on iOS, Android, Mac, Windows and Linux; data in EU data centres; "Export everything. Always." Free plan. — [capacities.io](https://capacities.io/)
- **Tana** (the 2026 product is a meeting and team platform; the original outliner with supertags lives at outliner.tana.inc): docs with optional **types** that carry fields and AI instructions; **spaces** with access inherited from organisation to space to document; a **context graph** that links related items and **proposes merges of duplicates with diffs**. "AI never changes anything without approval": every AI change is a proposal. Meeting transcription in 33 languages; agents in chat, voice or on a schedule; models from OpenAI, Anthropic and Google. Mobile is web-only for now, with "Native iOS and Android apps coming". — [tana.inc](https://tana.inc/)
- **Notion AI:** Notion 3.0 (2025-09-18) launched agents that users can give "a memory page", formatting instructions and aesthetic preferences. No 2026 primary source on agent memory was found. — [Tom's Guide, Sept 2025](https://www.tomsguide.com/ai/notion-3-0-adds-ai-agents-for-enterprise-heres-why-the-rest-of-us-could-see-these-features-soon)

**AI-first note apps**

- **Mem** ("Your AI chief of staff"): a Workspace plus an Agent. "Push-to-Remember" (hold a shortcut and speak, Mac and Windows), meeting notes "without a meeting bot", a web clipper. Captures become "durable, visible memory"; important context lives in regular notes, "not a hidden file or opaque chat history". The agent reviews new context in the background and sends proactive nudges. A Claude connector is listed. — [get.mem.ai](https://get.mem.ai/)
- **Reflect** (repositioned; undated page): now "open-source" with "daily notes, backlinks, and local Markdown files" in "a folder you choose", synced with iCloud Drive or Git. AI is optional: "Connect your own API key", requests "go directly to your provider", and "Notes marked private are excluded from AI note access." The Mac app is free; the iPhone/iPad app is a subscription. — [reflect.app](https://reflect.app/)
- **Khoj:** the site now presents a company with several products: Khoj ("Your AI second brain" with agents, scheduled automations and research over documents and the web), Open Paper, and Pipali (a beta desktop assistant). — [khoj.dev](https://khoj.dev/)
- **Reor** (local AI notes: Markdown in one folder, chunks in a vector database, auto-linking by similarity, Ollama): **archived on 2026-03-07**, read-only, 8.5k stars. — [GitHub: reorproject/reor](https://github.com/reorproject/reor)

### Inferences

- **Graph versus objects matters less than visibility and ownership.** The tools that keep users show memory as ordinary, editable notes or objects (Mem, Capacities, Obsidian) and promise export (Capacities, Reflect's local folder, Logseq's Markdown mirror). Hearthscale's memory store (one Markdown file per fact plus an index) already sits in this family.
- **Typed entities with relations are how memory becomes useful across apps.** Tana's types with fields and AI instructions, Capacities' object types, Anytype's objects and relations, and Muse's per-person pages all point to a small set of shared types (Person, Place, Project, Event, Preference) that many apps can read and write.
- **Sync the facts; rebuild the index per device.** Anytype never syncs its index, and Smart Connections rebuilds embeddings per device. For Hearthscale this means syncing memory files and sources over iroh and letting each device, or one hub, embed them.
- **"Propose, then approve" for AI writes into shared knowledge** (Tana's merge proposals with diffs) is the pattern to copy for household and work scopes, where one person's agent should not silently rewrite what others see.
- Local-only AI note apps alone did not sustain (Reor archived; Khoj spread into several products; Reflect fell back to the user's own API key). Memory is better as a platform layer under many apps than as one more note app.

### Gaps

- Anytype's peer-to-peer and local-network sync details (any-sync) were not fetched; only the security page was read.
- No current primary source on Notion agent memory in 2026, or on Mem's mobile apps and pricing.
- User numbers for Obsidian, Anytype, Capacities and Tana in 2026 were not found.
- Whether Logseq's two versions and two-way Markdown sync have shipped since July 2026 is unknown.

---

## 4. Phones as memory sources and surfaces: Apple Intelligence and Siri in iOS 27, Android AppFunctions and Gemini, and what a third-party app can read on iOS and Android, with background limits

### Takeaway

The phone is the richest memory source and the most locked down. On iOS 27 only Apple's Siri reads across Messages, Mail, Photos, Calendar and Reminders through an on-device index; reviewers like on-screen awareness but call personal context "a mysterious black box" with indexing lag. Third-party iOS apps cannot read messages or other apps' notifications, and background work is "opportunistic, often discretionary". Since iOS 26 the only long-running background work is user-started, with visible progress. Android is more open (notification listeners, Health Connect), but SMS access is limited to the default SMS, Phone or Assistant app, OTP notifications are redacted, and AppFunctions (on-device MCP-style tools) is still an experimental preview with Gemini in private preview. For Hearthscale, the phone should be **a surface and a capture inbox, not the indexer**.

### Cited Findings

**Apple**

- Siri in iOS 27 (reviewed September 2026) builds an index of apps and data and answers without naming the app: a friend's flight time found in Messages; tasks a person mentioned in Mail and Messages; photos from a named album; "what tasks do I have today" across Calendar and Reminders. Indexing is on device. The reviewer found that results "aren't indexed immediately", some questions failed although the data was in iMessage, some context was stale, and called it "a mysterious black box", "a byproduct of Apple's on-device indexing approach". Third-party personal context is not yet confirmed; apps can annotate screens for on-screen awareness. — [MacStories iOS 27 review, Sept 2026](https://www.macstories.net/stories/ios-and-ipados-27-review/6/)
- Hands-on: "On-screen awareness is the killer feature... At any time, in any app, you can summon Siri and ask it questions about what you see on screen." — [SlashGear](https://www.slashgear.com/2204931/new-siri-apple-intelligence-ios-27-test-review-what-works-or-doesnt/) (beta, via search snippet). Launch was English-only. — [pasqualepillitteri.it](https://pasqualepillitteri.it/en/news/15275/apple-siri-ai-screen-camera-in-app-actions) (secondary)
- WWDC26 App Schemas: Siri reaches app **entities** ("When and where is my next meeting?") and runs **intents** without opening the app, and understands on-screen content via `UserActivity` and view annotations. — [Apple WWDC26 session 240](https://developer.apple.com/videos/play/wwdc2026/240/) (cited in the earlier note)
- Background limits (WWDC25): background execution "isn't guaranteed. Instead, it's opportunistic, often discretionary, and tightly managed"; by default "backgrounded apps are suspended". `BGAppRefreshTask` favours frequently used apps. Background pushes are "always considered discretionary" and are not delivered to an app the user swiped away until it is relaunched. `BGProcessingTask` suits heavy work such as running an ML model, often only "on charger and connected to network". The new `BGContinuedProcessingTask` (iOS 26) must "always start with an explicit action that someone performs in your app", shows progress in system UI, must not be used for "maintenance, backups, or photo syncing", and is expired if it reports no progress. It can use the GPU in the background on supported devices. "The person using the device has the last say" (Low Power Mode, Background App Refresh). — [Apple WWDC25 session 227](https://developer.apple.com/videos/play/wwdc2025/227/)

**Android**

- AppFunctions: "the mobile equivalent of tools within the Model Context Protocol". Apps annotate functions with `@AppFunction`, and the OS indexes a generated schema. Execution is local ("built-in OS-level hooks exclusive to Android that execute locally"). Callers need `EXECUTE_APP_FUNCTIONS`. It requires Android 16+, is "in an experimental preview", "only a limited number of apps and system agents can access the entire pipeline", and as of May 2026 the Gemini integration is "a private preview with trusted testers" (page updated 2026-10-19). — [Android Developers: AppFunctions](https://developer.android.com/ai/appfunctions)
- Gemini can also drive installed apps through a UI automation framework (preview on Galaxy S26 and Pixel 10, curated apps). — [Android Developers Blog, 2026-02-25](https://android-developers.googleblog.com/2026/02/the-intelligent-os-making-ai-agents.html) (cited in the earlier note)
- Notifications: since Android 15, "untrusted apps that implement a NotificationListenerService" cannot read unredacted content of notifications where an OTP is detected. Other notifications stay readable to apps with notification access, and companion-device apps are exempt. — [Android 15 behaviour changes](https://developer.android.google.cn/about/versions/15/behavior-changes-all?hl=fi); [Android Authority](https://www.androidauthority.com/android-15-sensitive-notifications-3416414) (search snippets)
- SMS and call log: apps "must be actively registered as the default SMS, Phone, or Assistant handler" to request these permissions, with temporary exceptions only where "there's currently no alternative method" (for example backup, device automation, cross-device sync). "Social graph and personality profiling" is listed as an invalid use. — [Google Play policy: SMS and Call Log](https://support.google.com/googleplay/android-developer/answer/10208820)

**Phone-centred memory products**

- Muse runs as an iOS and Android app; Dots continue on mobile clients after desktop setup; Bee Eclipse clips onto the back of a phone; Gemini's Personal Intelligence works on Android and iOS. — [Vellum](https://www.vellum.ai/blog/official-openai-dots-breakdown); [TechCrunch, 2026-10-15](https://techcrunch.com/2026/10/15/amazons-bee-launches-two-new-personal-ai-devices-starting-at-75/); [Google: Gemini personalization](https://gemini.google/overview/personalization/)

### Inferences

- A third-party phone app cannot be "the AI that read all my messages" on iOS, and only the default Assistant or SMS app can be on Android. What a Hearthscale phone app could gather with permission: photos, contacts, calendar, location, health data (HealthKit or Health Connect), files and shares the person sends it, voice notes, and on Android notifications (minus OTPs).
- iOS background rules rule out continuous indexing or syncing from the phone. A user-started import with visible progress (`BGContinuedProcessingTask`) fits; silent nightly syncs do not. The desktop or home PC must be the **hub** that indexes and runs models; the phone sends captures and receives answers and approval cards.
- Exposing Hearthscale memory _to_ the OS assistants (App Intents entities on iOS, AppFunctions on Android) is technically possible and matches where Apple and Google are going, but both are early: Apple's third-party personal context is "soon" and AppFunctions is gated preview. Treat it as a later layer.
- Apple's own users report lag and opacity even with full OS access. Hearthscale cannot win on breadth of phone data; it can win on **visibility** (show what is known and where it came from) and on **one memory across the PC and the phone**, which Siri does not offer on Windows.

### Gaps

- Apple's developer documentation on `IndexedEntity` and Spotlight semantic indexing could not be read (rendered by script); whether third-party entities feed Siri's personal context in iOS 27 is unconfirmed.
- Current iOS rules for Photos limited access, Contacts limited access and HealthKit were not re-verified from 2026 sources.
- No source found on Gemini memory specifics on Android beyond Personal Intelligence.
- Siri's model provider and accuracy numbers were not found.

---

## 5. User attitudes: trust, the "creepiness" line, wanting to view and edit, context leakage, and memory as lock-in

### Takeaway

People value memory and distrust it at the same time. In the only peer-reviewed interview study of ChatGPT memory (CHI 2026, n=20), **most participants had a negative "expectancy violation" when they saw what was remembered**, and they asked for visibility, access, transparency and control. Studies of real memory exports show why: **96–99% of memories are written by the system, not requested**, about half contain psychological inferences, about one user in four has memories about other people, and a small share hold passwords, prescriptions or debts. The creepiness line is crossed when memory (a) resurfaces in an unrelated context (work into personal, one client into another), (b) reveals an inference the person never stated, or (c) concerns third parties. General trust in AI companies' handling of data is low (14% trust them mostly or completely in one 2026 survey). Memory is widely called a moat, but in 2026 rivals answered with import tools, and commentators argue open memory beats lock-in.

### Cited Findings

**Peer-reviewed and preprint studies**

- CHI 2026 ("AI Never Forgets", Chen, Molina, Liao, Cho; 20 ChatGPT users): users see AI memory as unforgetful, detailed, accurate and without emotion. "Most participants" had negative expectancy violations after learning what ChatGPT remembered. They "strongly" wanted greater visibility, access, transparency and control. — [UGA Grady summary](https://grady.uga.edu/research/ai-never-forgets-exploring-users-perceptions-of-ai-memory-and-chatgpts-memory-feature/); [DOI 10.1145/3772318.3791635](https://doi.org/10.1145/3772318.3791635)
- "The Algorithmic Self-Portrait" (Dash et al., ACM Web Conference 2026; 2,050 memories from 80 users): **96% of memories were created by ChatGPT on its own**, 28% contain personal data, **52% contain psychological insights** about the person, and 84% are grounded in the conversation. Proposes "Attribution Shield", which warns about sensitive inferences and suggests rephrased queries. — [arXiv 2602.01450](https://arxiv.org/abs/2602.01450v2)
- Garimella (blog analysis, 2026-06-19; 12,112 memories from 766 users of donated exports, labelled by GPT-5): about 65% are mundane preferences, projects or working style. Names 14.6%, occupations 5.8%, locations 4.2% (29 at address level), family 3.7%. 84 memories (0.7%, 46 users) are highly sensitive: 6 passwords (2 verbatim credentials), 23 medical records with drugs and dosages, 1 mortgage delinquency. **Third-party personal information in 5.8% of memories, across about one in four users**: children, spouses, coworkers, doctors, "who cannot request deletion". Only 0.6% of memories show signs of an explicit user request. Memories are third-person notes starting "User…". It argues memory "ignores the boundaries users expect between threads". — [Kiran Garimella, Substack, 2026-06-19](https://kirangarimella.substack.com/p/what-does-chatgpt-remember-about) (not peer-reviewed)
- Interviews with 18 users of RAG-based memory: mental models are "varied and often incomplete". Users want fine-grained control over how memories are generated, managed, used and updated, and "clear mechanisms for reviewing, editing, deleting and categorizing memories". — [Zhang et al., arXiv 2508.07664, Aug 2025](https://arxiv.org/abs/2508.07664v1)
- "Ghost of the past" (N=40 interviews, then a 5-day study with N=36): low privacy awareness was the main problem, and "proactive privacy control" was the most common need. MemoAnalyzer, which infers sensitive information from past inputs, shows it with colour for confidence and sensitivity and lets people edit it, improved awareness and protection without slowing interaction. — [Zhang et al., arXiv 2410.14931, Oct 2024](https://arxiv.org/abs/2410.14931)
- 20 software developers disliked personalization when it drew on irrelevant past interactions or carried over between unrelated tasks. — [arXiv 2607.07480](https://arxiv.org/pdf/2607.07480) (search snippet)
- A Leiden thesis (30 ChatGPT users) found non-users of memory described more "transactional and utilitarian" use and cited privacy and autonomy. — [Leiden thesis 2025–2026](https://theses.liacs.nl/pdf/2025-2026-DanisanRReyhan.pdf) (search snippet)

**Surveys (general trust; none isolates memory)**

- DuckDuckGo (August 2026, 1,944 US adults, company-commissioned): about a third of AI users told a chatbot something they had not told people close to them. 14% mostly or completely trust large AI companies to protect their data, 39% not at all. 58% are uncomfortable with conversations being used for training. — [PPC Land](https://ppc.land/duckduckgo-survey-finds-56-of-ai-enthusiasts-confide-secrets-to-chatbots/)
- Proton (4,014 chatbot users in four countries, company-commissioned, undated in the snippet): 66% discussed at least one sensitive topic (finances, sexual health, relationships). 42% have little or no trust in AI companies with sensitive information. 48% would share more if conversations were guaranteed not to train models. — [Proton](https://proton.me/blog/ai-chatbot-survey)
- Pew (February 2026, 5,119 US adults): about half use chatbots; 71% expect AI to make their personal information less secure. — [Elephas summary of Pew](https://elephas.app/resources/pew-americans-using-ai-more-trust-it-less) (secondary)

**Where the creepiness line sits (anecdotal)**

- Users report memory suddenly recalling a dietary preference or a sad event from months before. Before project memory, one client's requirements surfaced while working for another. ChatGPT used people's first names unprompted, reportedly even with memory off; OpenAI did not explain. — [Nerdschalk](https://nerdschalk.com/chatgpt-unprompted-use-of-user-names-raises-concerns-many-find-ai-familiarity-creepy/); [Kiran Garimella](https://kirangarimella.substack.com/p/what-does-chatgpt-remember-about) (anecdotes via search snippets)
- Willison's "Half Moon Bay" sign: memory leaking into an unrelated creative task. — [Simon Willison, 2025-05-21](https://simonwillison.net/2025/May/21/chatgpt-new-memory/)
- Muse's pages about friends and family, and the reported address leak (section 1).

**Lock-in, switching and portability**

- Counterpoint (2025-05-15): memory makes chatbots "relational rather than transactional"; switching costs come from accumulated context over months, and "a rival may match a product's capabilities but not its accumulated context". The moat is "what memory enables", not memory itself. — [Counterpoint Research](https://www.counterpointresearch.com/insight/post-insight-research-notes-blogs-is-memory-the-new-moat-for-ai-chatbots)
- Altman described a ChatGPT that remembers far more about a user, which would make leaving costly. — [CMSWire on the Kantrowitz interview](https://www.cmswire.com/digital-experience/i-spoke-with-sam-altman-what-openais-future-actually-looks-like) (commentary, no exact quote retrieved)
- Nathan Lambert argues lock-in is a tactic users dislike and that OpenAI would do better to make memory open and interoperable, a platform rather than an app feature. — [Interconnects / "The Law of Shitty Moats"](https://nathan.substack.com/p/the-law-of-shitty-moats) (opinion, search snippet)
- Counter-moves in 2026: Claude import/export (March 2026) and Gemini memory and chat import (March 2026), both aimed at ChatGPT users (section 1).

**Households**

- Older Alexa features separate people by voice profile ("Household Profiles"), so skills can remember settings per member. — [The Ambient](https://www.the-ambient.com/?p=14662); [Amazon developer blog, 2019](https://developer.amazon.com/en-US/blogs/alexa/alexa-skills-kit/2019/09/announcing-personalized-alexa-skill-experiences-developer-preview)
- Alexa+ "Remember This" saves notes such as a family member's birthday or shoe size to the account. — [memx.app blog](https://memx.app/blog/alexa-plus-remember-this/) (third-party). No source was found on how Alexa+ shares or separates memory between household members.
- Design argument (non-authoritative): a home agent should keep "I prefer the bedroom at 19°C" attached to the person who said it, store household facts separately, and make sharing a deliberate choice per memory. — [ZimaSpace blog](https://shop.zimaspace.com/blogs/tech-ai-hub/shared-personal-memory-family-ai-agent-architecture) (vendor blog)

### Inferences

- **The surprise is the problem, not the memory.** Negative reactions come when people _discover_ what was kept (CHI 2026) and when nearly all memories were written without being asked (96–99%). The fix is to make writing visible at the moment it happens and reviewable in plain language, not to stop remembering.
- **Inferences feel worse than facts.** About half of memories are psychological insights (Dash et al.); "Ghost of the past" shows that surfacing inferred sensitive information with an easy edit improves awareness. A memory UI should separate "you told me" from "I concluded".
- **Context is the boundary people expect.** Every leak story crosses a context: client to client, personal to creative work, private chats to a stranger. Scopes are the primary control, not an advanced setting.
- **Third parties are a first-class problem.** About a quarter of users have memories about other people; Muse builds pages about them. Any household or work memory multiplies this.
- **Openness is now table stakes.** With Claude and Gemini importing memory as text, a product that keeps memory as readable files and exports them is aligned with the market. Lock-in through memory is contested in commentary and has not been shown to work in data.

### Gaps

- No large survey asks specifically about AI memory (view, edit, scope preferences); evidence is interviews (n=18–40) and two analyses of exports.
- No data on whether memory raises retention or switching costs; the moat claims are commentary.
- No study of household or shared AI memory with real families was found.
- No study compares "ask before saving" with "save and show" on trust or usefulness.

---

## 6. Implications for Hearthscale

### Takeaway

Hearthscale can offer the memory people say they want and the leaders do not yet give: **one memory across the person's computers and phone that lives on their own machine, where every fact shows where it came from, which circle can see it, and can be forgotten together with everything that came from the same source**. The repository already has the right seed: Markdown memory stores per app and project with an index, previous versions and a global switch. The shared index, remote surfaces and the floor over other apps' memory are backlog. The proposal below is a user experience for non-technical people, built on that seed. Every product rule in it is a proposal for the founder's decision.

### Cited Findings (repo context)

- Memory today: one store per app and project under `<data>/roots/<app>/project-<id>/` and one user-wide store per app under `<data>/roots/<app>/user/`, which the person switches on per app on the Memory page. A store holds `index.md` (one line per fact) and one Markdown file per fact. Only the index enters a prompt, "fenced as notes to weigh and check". Every change keeps the previous version under `.previous/` so it can be undone. The Memory switch is on by default and removes every memory root when off. — [apps/platform/harness/src/memory.rs](file://apps/platform/harness/src/memory.rs)
- The `memory` tool is "the one way an agent keeps and drops notes"; each note is a file with frontmatter plus one index line. — [apps/platform/harness/src/tools/memory.rs](file://apps/platform/harness/src/tools/memory.rs)
- The contract lists stores by app and scope (`project-<id>` or `user`), files with size, time and whether a previous version exists, and the apps switched on for user-wide notes. — [apps/platform/contract/src/harness.rs](file://apps/platform/contract/src/harness.rs)
- The desktop Memory page is titled "Agents keep notes between conversations", with "<App> reads your notes outside projects" per app and "Your notes" listing files that can be edited and deleted. — [apps/desktop/src/renderer/src/shell/settings/pages/Memory.tsx](file://apps/desktop/src/renderer/src/shell/settings/pages/Memory.tsx)
- Backlog: "A shared index" (one store for every app with vectors, keyword search, rerank, file watching, results carrying source and page, "so files, meetings, notes and memory are searched in one place"). "The trust layer for sensors and actions" (consent line per sensor, an indicator an app cannot hide, a readable log, one stop switch). "Capture". "Remote surfaces" (the API answers only on loopback; pairing; then phone and chat surfaces that show cards and take answers). Safety: at Full access an agent of one app can write another app's memory store with no card. — [docs/BACKLOG.md](file://docs/BACKLOG.md)
- Decided rules that bind memory UX: a view "shows what it adds to a model's context as a removable chip" (decided item 10); the shell owns the chat, composer and approval cards (item 9); permission levels never ask at Auto or Full access, and a handoff only the person can do shows at every level (item 5); new UI has no subtexts, with reasons in tooltips (item 12). — [CLAUDE.md, "What is decided"](file://CLAUDE.md)

### Inferences: a proposed "memory everywhere" experience

**A. What memory is, in words a person understands**

1. Two kinds of things, shown separately. **Memories** are short facts and preferences in plain sentences ("Mia is allergic to peanuts", "You prefer window seats"), one per card, which is today's one-file-per-fact store. **Sources** are what memories come from and what the hearth can search: conversations, files and folders the person adds, meeting notes, phone captures. That is the backlog's shared index. Evidence: Mem ("durable, visible memory… not a hidden file"), ChatGPT's summary plus sources, and the inference that facts sync while indexes are rebuilt per device (Anytype, Smart Connections).
2. Each memory card shows **what it says**, **where it came from** (a link to the chat, file or capture), **who added it** (you, the hearth, or a named app), **whether you said it or the hearth concluded it** ("You said" versus "I noticed"), and **who can see it** (its scope). The "said" versus "concluded" split answers the finding that about half of memories are inferences (Dash et al.) and that inferred sensitive information is what people want flagged ("Ghost of the past").
3. A few shared types with pages: **People, Places, Projects, Routines, Preferences**. A person page gathers what is known about Mia. Unlike Muse, a page about someone else is only built from what the person said or added, never from scraping a contact's messages (WIRED's Muse report; Garimella's 5.8% third-party memories). Whether third-party pages exist at all is a founder decision.

**B. What is captured, and from where (defaults to decide)** 4. **Ladder of capture, off at the top by default:**

- _Told_: "Remember that…" in any chat. Always on while Memory is on.
- _Noticed in conversation_: the hearth and apps write memories from chats, as every leader does (96–99% of ChatGPT memories are system-written). Each write appears **at that moment** as a small chip in the conversation ("Noted: you prefer window seats", with Undo and Change). Expectancy violations come from discovering memories later (CHI 2026); showing the write removes the surprise.
- _From sources the person adds_: folders, documents, meeting notes (a meeting app through the platform's capture), phone shares. Each source is added by name and can be removed.
- _Ambient capture_ (screen, always-on microphone, other programs' windows) is not a default. If offered, it follows Recall's post-backlash design (opt-in, unlock to view, per-app and per-site exclusions, sensitive-content filter, pause until tomorrow, delete by app, reset) and Bee's (visible light, raw audio deleted, short retention). It should honour a program's "do not capture" signal (Signal and Brave had to work around Recall). The backlog's trust layer (indicator, log, one stop switch) has to ship with it.

5. **Sensitive categories off by default**, as in Claude (health, politics; the founder could add money, sex, religion, credentials), with a per-category opt-in. Credentials are never kept as memories (Garimella found verbatim passwords).
6. **Retention choices** per scope or source: "keep until I delete" for facts, and optional time limits for raw captures, in the spirit of Bee's 14 days. A founder decision.

**C. Seeing, correcting and deleting** 7. **One "Memory" place in the hearth**, not only a settings page: a search box, the type tabs (People, Places, Projects, Routines, Preferences, Everything), a filter by scope and by source, and a weekly "What I learned" digest the person can skim and fix (ChatGPT's readable summary, Mem's proactive review). Today's Memory page (per-app stores and files) becomes the "by app" filter of this place. 8. **In every answer**, the memories used appear as removable chips above or under the reply, extending decided item 10 from views to the hearth. "Not relevant" removes the chip for this answer; "Wrong" opens the card to fix it. That is ChatGPT's book icon made visible and actionable. 9. **Correct in place or by talking**: edit the sentence on the card, or say "that's wrong, Mia's allergy is to tree nuts". The previous version is kept for undo (today's `.previous/`). In shared scopes a change from someone else's hearth or an app arrives as a **proposal** with the old and new text (Tana's "AI never changes anything without approval" and merge diffs). 10. **Forget means forget, at four sizes**: this memory; **everything from this source** (deleting a conversation, a file or a phone capture offers to forget what came from it); everything an app added (disconnecting or uninstalling an app offers the same); and reset. This is the clearest difference from Dots ("disconnecting an app does not erase") and Muse (deleting chats leaves what it learned), and it needs every memory to carry its source. Deletions travel to every device as deletions, not as missing files that sync back. 11. **Pause and private conversations**: a "Don't remember this conversation" mode (Claude incognito, ChatGPT Temporary Chat) and "Pause memory until tomorrow" (Recall's tray pause). They are the same control on the phone. 12. **Take it with you**: memory stays Markdown on the person's machine, with "Export memory" (a folder or a zip) and "Bring memory from ChatGPT, Claude or Gemini", using the same prompt-and-paste method Claude and Gemini use. Open, readable memory is the market's direction in 2026 (two import tools, Lambert's argument) and fits Hearthscale's local promise.

**D. Scopes: private, per app, project, household, work** 13. Five circles, each with one colour and icon from `packages/ui` tokens, shown as a badge on every memory card and chip: - **Only me** (private): the default for anything the hearth learns in a personal conversation. - **This app** (what exists now): an app's own working notes, invisible to other apps unless the person moves them. - **This project**: as today, with a project switch "Use my personal memories here" (Claude's "Use account memory"; ChatGPT's project-only memory). - **Household**: facts the person chooses to share with named members ("Mia's allergy", "Wi-Fi password is in the drawer"). Sharing is a deliberate act per memory or per type, never automatic. Each shared memory keeps who said it, so "I like the bedroom at 19°C" stays someone's preference, not a house rule (ZimaSpace argument; Alexa voice profiles). - **Work**: memories from a work account or the organisation licence, kept apart from personal ones in both directions. 14. **Flow rules a person can predict** (proposal): a new memory lands in the circle of the conversation it came from. The hearth may _read_ Only me plus Household in personal use, but never mixes Work and personal unless the person links them for a task. An app reads only the circles and types its manifest declares and the person granted. Moving a memory to a wider circle shows exactly who will see it. This targets the documented leaks: client to client, personal into creative work, private details to a stranger. 15. **Household and work need sync and identity, which are not built**: remote surfaces, pairing and a second device are backlog, and "a second machine" is untested. Household and work circles therefore come after one person's memory across their own devices works end to end (CLAUDE.md "grow the system in layers").

**E. How memory shows in the hearth and in apps** 16. **In the hearth**: it greets with what it is tracking ("3 open threads with Sam"), shows memory chips on answers, shows "Noted" chips when it learns, and offers "Forget this" from any answer. Memory UI parts (card, chip, scope badge, proposal) belong in `packages/ui` so the hearth and every app render memory the same way (decided item 2). 17. **In apps**: an app declares in its manifest which memory types and circles it reads and writes ("Recipes reads your food preferences and allergies"). The person grants this once as a consent line with the app's install, consistent with permission levels: no repeated cards at Auto or Full access, and a grant that lasts. What an app adds to a turn's context appears as a removable chip (decided item 10). Writes are attributed ("Added by Recipes") and go through the platform's memory tool, never by an app editing files. That requires the backlog safety item: the floor over other apps' memory stores. 18. **App memory versus the hearth's memory**: the hearth delegates a task to an app with only the memories the task needs (shown as chips on the handoff), not the whole memory. That is the "Handoff to agents" backlog item with memory added.

**F. Phones** 19. **Phone first as a surface**: talk to the hearth, see and fix memories, answer approval cards, and see memory chips, all served by the home computer over iroh (backlog "Remote surfaces"). iOS background rules and SMS/notification restrictions mean the phone cannot be the indexer; the PC is the hub. 20. **Phone as a capture inbox**: the share sheet ("Send to Hearth"), voice notes, photos the person picks, and opt-in connectors for calendar, contacts, location and health data. Android can add opt-in notification capture (OTPs redacted by the OS). Captures queue on the phone and go to the hub when reachable; a large import is a user-started task with visible progress on iOS (`BGContinuedProcessingTask`). 21. **Later**: expose the person's memory to Siri (App Intents entities) and Gemini (AppFunctions) so "When is Mia's recital?" works from the OS assistant. Both platforms are early (third-party personal context "soon"; AppFunctions in gated preview).

**G. Decisions to surface to the founder (open areas; not assumed here)**

- Whether ambient capture (screen, microphone, other programs) is part of the product, and its retention.
- Whether the hearth writes memories automatically with a visible chip (the market norm) or asks first. No study compares the two.
- Which categories are sensitive and excluded by default.
- Whether pages about other people exist, and what they may contain.
- The five circles, their names, the flow rules, and how household members join (accounts, devices, voice).
- Whether cloud models (when added) may see memory, and which circles.
- Retention defaults and whether a weekly review is offered.
- Whether memory import from other assistants and export ship with the first version (cheap; the market expects it).

### Gaps

- No user research exists on how non-technical people understand "circles" or scopes of memory; the scope design above is inferred from leak complaints and vendor scope features, not tested.
- No evidence was found on household memory with real families, or on how disagreements between members' memories should be resolved.
- No data shows whether "save and show" or "ask first" yields more trust; the proposal follows the market norm plus visibility.
- Battery and data cost of a phone capture inbox syncing to a home PC over iroh were not researched (covered by networking notes, if anywhere).
