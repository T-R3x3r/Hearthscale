# Enterprise edition for Hearthscale: private catalogues, enterprise requirements, competitors, pooled hardware, buyer behaviour (state as of 2026-10-20)

Method note: the shared web-search budget ran out partway through, so the later findings come from fetching primary pages directly (vendor pricing pages, Microsoft Learn, statute and law-firm pages). OpenAI's help centre and openai.com returned HTTP 403 to direct fetches. OpenAI facts therefore come from search-result summaries of OpenAI's own help pages and are marked that way. Dates are given for every item older than about three months.

## 1. Private catalogues: how internal AI apps and agents are published, reviewed and assigned

### Takeaway

Every major platform has converged on one lifecycle: an author **packages** the app with metadata and declared data access, **submits** it, an admin **reviews** it (with a reject comment), and the admin **publishes** it to a scope (users or groups) with an intent (available, preinstalled/required, or pinned). Any **update or permission change goes back through review**. Admins can **block or disable** an app, and an **inventory/registry** with an API covers everything, including ownerless and unmanaged items. AI vendors added this layer in 2025–2026 (Microsoft Agent Store "Built by your org", OpenAI's Plugin Directory and Marketplaces, Anthropic's private plugin marketplaces and org skills, Google's Agent Gallery). Device-management catalogues (Intune Company Portal, Jamf Self Service+, Apple Business Manager custom apps, Slack app approval) are the older template it copies.

### Cited Findings

**Microsoft 365 Copilot: Agent Store "Built by your org" and the Agent Registry**

- Two paths. In the first, the author **shares** an agent with named people or groups: there is no review, and updates apply immediately. In the second, the author **submits to the org catalog**: "an admin reviews it in the Microsoft 365 admin center and, after they approve, publishes it to the Agent Store under Built by your org". The shared version and the Store version "are tracked as two separate entries" (page updated 2026-09-30). — [Microsoft Learn: Submit agents from Agent Builder to your org catalog](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/agent-builder-submit-to-org-catalog)
- The admin reviews: display name and short description, "Configured capabilities and knowledge sources", "The agent's sensitivity label", developer information (name, creator website, privacy statement, terms of use), and declarative-agent metadata. The submission form has required fields with length caps: name 30 chars, description 80, developer 32, plus HTTPS URLs. — [same](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/agent-builder-submit-to-org-catalog)
- Statuses are "Waiting for approval", "Approved" and "Rejected by your admin", and the rejection banner "includes the reviewer's comment". An agent can have "only one active pending submission". Updates require resubmission, and "Admins see incremental changes to facilitate faster review". Until the update is approved, users keep "the last approved version". — [same](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/agent-builder-submit-to-org-catalog)
- Message Center MC1280557 dates the rollout of Agent Builder submission for admin review to mid-May 2026, complete by late May 2026. — [MC1280557](https://mc.merill.net/message/MC1280557)
- The Agent Registry (updated 2026-10-13) lists four publisher types: Microsoft, External partner-built, "Published by your org" ("might be referred to as LOB (Line of Business) agents") and "Shared by creator". It counts "Agents without owners" and "Unmanaged agents". It can export more than 30 fields per agent to CSV. — [Microsoft Learn: Agent Registry](https://learn.microsoft.com/en-us/microsoft-365/admin/manage/agent-registry)
- An admin can upload an agent ZIP manifest. Under **Publish** the admin selects the users or groups who _can install_ it. Under **Deploy** they select the users or groups who get it _preinstalled_, then apply a security policy template and review the agent's permissions. Admins can pin up to three agents per user (propagation up to six hours), and users cannot unpin them. Risk signals from Purview, Entra and Defender need an E7 or Agent 365 licence. A Microsoft Graph API for the registry is in preview (`/copilot/admin/catalog/packages`). — [same](https://learn.microsoft.com/en-us/microsoft-365/admin/manage/agent-registry)
- The registry page places responsibility for third-party MCP servers on the customer: "When you connect to a Third-Party Tool, you do so at your own risk". It recommends "approval mechanisms and monitoring cascading behaviors". — [same](https://learn.microsoft.com/en-us/microsoft-365/admin/manage/agent-registry)

**OpenAI: ChatGPT Business/Enterprise (from search summaries of OpenAI help pages; direct fetch returned 403)**

- On 9 July 2026 the Plugin Directory replaced the App Directory. On 1 Oct 2026, Enterprise owners and admins gained **Plugins** and **Marketplaces** pages in the Admin console. On 8 Oct 2026, role-based plugin access arrived for workspaces with RBAC. On 15 Oct 2026, bulk actions arrived for up to 25 plugins ("make available", "install for the workspace", "disable"). A restricted plugin can show as "Disabled by admin", and the public catalogue can be exported to CSV. — [OpenAI Enterprise/Edu release notes](https://help.openai.com/en/articles/10128477-chatgpt-enterprise-and-edu-release-notes); [Admin controls for plugins and apps](https://help.openai.com/en/articles/11509118-admin-controls-security-and-compliance-for-plugins-and-apps)
- New plugins and apps are disabled by default until an admin enables them. — [Admin controls for plugins and apps](https://help.openai.com/en/articles/11509118-admin-controls-security-and-compliance-for-plugins-and-apps)
- Only admins and owners can publish a custom MCP app to the workspace, and Enterprise/Edu admins can grant selected members, through RBAC, the right to connect custom MCP servers. OpenAI states that the customer is "responsible for verifying the MCP server and app are safe". Admins can refresh a published custom MCP app's tool list. — [Developer mode and MCP apps in ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)
- Workspace agents became generally available on 22 Apr 2026 for Business, Enterprise and Edu, with credit-based pricing from 6 May 2026. They are off by default in Enterprise. Admins decide who can use, build and share agents and which tools each agent reaches. The Compliance API exposes agent configuration, changes and runs, and admins can suspend agents. — [OpenAI: Introducing workspace agents](https://openai.com/index/introducing-workspace-agents-in-chatgpt/); [Help: Workspace agents](https://help.openai.com/en/articles/20001143-chatgpt-workspace-agents-for-enterprise-and-business)
- InfoWorld (via search summary) reported "private marketplaces" for **Codex** plugins in March 2026. No primary source was retrieved.

**Anthropic: Claude Team/Enterprise**

- On 18 Dec 2025, owners on Team and Enterprise became able to provision skills centrally: "Admin-provisioned skills are enabled by default for all users", and users can switch individual skills off. A partner skills directory launched, and Agent Skills was published as an open standard (agentskills.io). — [Anthropic: Skills for organizations](https://claude.com/blog/organization-skills-and-directory)
- An org directory tab, "Your organization", lists provisioned skills and those colleagues published. A **Publishing** policy can be set to "Open" or "Requires review" and is separate from person-to-person "Skill sharing". — [Claude Help: Use skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude)
- On 24 Feb 2026: "Admins can now create private plugin marketplaces, with better control over plugins, connectors, and skills". The release added per-user provisioning and auto-install, one "Customize" menu, OpenTelemetry for usage, cost and tool activity, and private GitHub repositories as plugin sources (private beta). — [Anthropic: Cowork and plugins across the enterprise](https://claude.com/blog/cowork-plugins-across-enterprise)
- A third-party guide (Aug 2026) says that submitting a remote MCP server to Claude's public connector directory needs a Team or Enterprise org with Directory or Libraries permission. — [sunpeak](https://sunpeak.ai/blogs/claude-connector-directory-submission/)

**Google: Gemini Enterprise (formerly Agentspace) Agent Gallery**

- Admins register custom ADK, A2A and Dialogflow agents. Employee-built agents come from Workflow Builder, which an admin must switch on. A2A agents in Agent Registry "can be discovered and added to apps". — [Google Cloud docs: Agents overview](https://docs.cloud.google.com/gemini/enterprise/docs/agents-overview)
- Sharing settings are "Enable agent sharing", "Enable agent sharing without admin approval" and "Enable End Users to share with Groups"; "You can also configure whether sharing requires administrator review and approval." The agent states are Private, Enabled, Suspended (still visible in the gallery with a message) and Disabled (hidden). — [same](https://docs.cloud.google.com/gemini/enterprise/docs/agents-overview)

**Slack (Enterprise Grid)**

- `admin.apps.approve` approves an app for one workspace or for the whole enterprise, and an org-wide approval can still be restricted per workspace. "If an app was previously approved/resolved at an org level, it will need to be re-approved at the org level upon any scope changes." — [Slack API: admin.apps.approve](https://docs.slack.dev/reference/methods/admin.apps.approve)
- An app management policy turns approval on for every workspace, and "members can only use apps that have been approved". Restricting an app "will not remove any existing installations". Pre-approved apps "can be automatically installed when a workspace is created". — [Slack: Set organisation policies for apps](https://slack.com/intl/en-lv/help/articles/360038559694-Set-organization-policies-for-apps-on-Enterprise-Grid); [Slack: Organization-ready apps](https://docs.slack.dev/enterprise-grid/organization-ready-apps)

**Device catalogues: Intune, Jamf, Apple Business Manager**

- Intune's assignment intents are **Required** (installed automatically: for any user when assigned to a device group, at sign-in when assigned to a user group), **Available** (self-service in Company Portal, user groups) and **Uninstall**. Available apps "are the only apps you'll find in the Company Portal". — [Microsoft Learn: app assignments](https://learn.microsoft.com/en-us/microsoft-365/solutions/apps-assign-assignments); [Company Portal help](https://learn.microsoft.com/en-us/intune/user-help/apps/manage-apps-company-portal-website)
- For Win32 apps, Intune "does not support interactive application installations. Applications deployed through Intune must install silently". Packages are converted to `.intunewin`, with detection, requirement, dependency and supersedence rules and a 30 GB cap. The management extension checks for new assignments every hour. Win32 apps "won't be automatically uninstalled" when a device is unenrolled. Intune also has an Enterprise App Catalog of prepackaged apps (page dated 2026-02-06). — [Microsoft Learn: Win32 app management](https://learn.microsoft.com/en-us/intune/intune-service/apps/apps-win32-app-management)
- Jamf Self Service+ exposes policies, configuration profiles, Mac App Store apps and App Installers titles ("Make available in Self Service"). Users need no admin rights. — [Jamf: Self Service for macOS](https://learn.jamf.com/r/en-US/jamf-pro-documentation-current/Jamf_Self_Service_for_macOS); [Jamf: Items available in Self Service](https://learn.jamf.com/r/en-US/jamf-pro-documentation-11.30.0/items_Available_to_Users_in_Jamf_Self_Service_for_macOS)
- In Apple Business Manager, Custom Apps are submitted through App Store Connect, assigned to named organisation IDs, and "only you can view and access them from Apps and Books". The organisation must first enable Custom Apps. Developers can add or remove approved organisations "without having to submit a new binary". — [Apple: ABM custom apps](https://support.apple.com/en-in/guide/apple-business-manager/axm58ba3112a); [NativePHP: Custom Apps](https://bifrost.nativephp.com/docs/mobile/credentials/custom-apps)

### Inferences

- The minimum viable "internal app store" that buyers will recognise has these parts:
  1. **Org-only visibility.**
  2. **Submit → review → approve or reject with a comment.** Review covers declared data access and permissions, publisher and privacy metadata, and a sensitivity label.
  3. **Scope** by groups.
  4. **Intent**: available, preinstalled or pinned.
  5. **Versioned updates that need re-approval**, mandatory when permissions or scopes change.
  6. **Block or disable**, with a visible "disabled by admin" state.
  7. **An inventory** with ownerless and unmanaged counts and CSV or API export.
  8. **Allow-listing of the public catalogue**, which is disabled by default in OpenAI's case.
- Microsoft, Slack and OpenAI all keep **two separate tracks**: personal or peer sharing without review, and an org catalogue with review. Hearthscale needs both, or authors will route around the review.
- Every vendor shifts the safety review of MCP servers to the customer. A vendor-run **scan** in front of the org admin's review (Hearthscale already scans Marketplace packages) is a differentiator.

### Gaps

- OpenAI's exact Enterprise menu paths and whether ChatGPT (not Codex) supports **private, org-only** plugin marketplaces could not be confirmed (403 on the primary pages).
- No primary source was retrieved on Jamf's handling of required versus offered installs. Jamf policies run at check-in, but the interval was not verified.
- The Gemini Enterprise pages on Cloud Marketplace partner agents and on allow-listing were not retrieved.

## 2. Enterprise requirements for AI desktop software (US and EU, Germany included)

### Takeaway

The recurring gating features, in the order vendors put them behind an "Enterprise" paywall, are SSO, then SCIM, model and connector allow-lists, audit logs with a compliance API, cost and usage limits, RBAC, data retention and residency, and network controls (Claude, Ollama, LM Studio, Msty, Mistral). Desktop products must also install **silently** through Intune and Jamf. In the EU the binding duties for an organisation that uses general-purpose AI tools are light today: AI literacy (Art. 4, softened) and the Art. 50 transparency duties, in force since 2 Aug 2026. Duties for high-risk systems moved to Dec 2027 and Aug 2028. In Germany, however, the **works council's co-determination right (§87(1) Nr. 6 BetrVG)** is the practical blocker for rollout, and it turns on whether the tool _can_ monitor employees.

### Cited Findings

**What enterprise tiers gate (feature evidence)**

- **Claude** (pricing page fetched 2026-10-20):
  - **Team plan.** Standard seats cost $20 a month billed annually ($25 monthly); premium seats cost $100 ($125); the plan covers 2 to 150 seats.
  - **Enterprise plan.** It costs "US$20/seat/month, billed annually, 20 seat minimum", plus usage at API rates.
  - **Enterprise-only features:** SCIM, audit logs, the Compliance API, custom data retention, "Role-based access with fine grained permissioning", network-level access control and IP allowlisting, a HIPAA-ready offering.
  - **Both Team and Enterprise:** SSO, admin controls for remote and local connectors, and user and org spend limits.
  - **Data residency** is not listed; only US-only inference for the API, at 1.1x pricing.
  - Source: [Claude pricing](https://claude.com/pricing)
- **Ollama** (pricing page fetched 2026-10-20):
  - **Enterprise** ("Custom") adds "Model access controls ('Limit team access to specific models')", "cost budgets for users and API keys", "custom security questionnaires" and a private Slack channel.
  - **Team** is $500 a month flat for unlimited users, early access. Shared projects, skills and instructions are "coming soon".
  - Source: [Ollama pricing](https://ollama.com/pricing)
  - Conflict: secondary sources say the pricing page lists SSO, model access controls and "an MDM installer for Windows and macOS" as coming soon ([omidsaffari.com](https://omidsaffari.com/blog/ollama-pricing)). The fetched page did not show SSO or an MDM installer.
- **LM Studio:** Enterprise is for companies that need "SSO, model / MCP gating, and private collaboration" (7/8 July 2025). — [LM Studio blog: Free for work](https://lmstudio.ai/blog/free-for-work)
- **Msty Studio Enterprise & Teams:** "SSO integrations, user and team management, role-based access control, audit log, shared team resources", minimum 5 seats, quote-based. — [Msty pricing](https://msty.ai/pricing)
- **Mistral Enterprise:** self-hosted, private cloud or on-premises; "SAML SSO"; "Detailed logs for tracking usage, changes, and ensuring compliance"; Admin API, data export, white label. — [Mistral pricing](https://mistral.ai/pricing)
- **Cohere North 2** (5 Oct 2026):
  - North Admin tracks token use "down to the individual user and agent", with consumption tiers per user and group, company-wide caps and alerts.
  - Per-agent guardrails cover PII and prompt injection, and "autonomy policies" restrict each agent to its authorised actions.
  - It deploys on-prem, in a customer's VPC, or "fully air-gapped".
  - Source: [SiliconANGLE](https://siliconangle.com/2026/10/05/cohere-unveils-north-2-ai-agent-platform-with-rebuilt-orchestration-and-token-spending-caps/)
- **Dell Pro AI Studio** (May 2025): "IT gets to decide which models are approved, where they run and who can use them", and the product integrates with Microsoft Intune for model deployment and updates. — [Dell blog](https://www.dell.com/en-us/blog/dell-pro-ai-studio-redefining-ai-development-deployment/)
- **Zylon (PrivateGPT)** advertises SOC 2, HIPAA, GDPR, ISO 27001, EU AI Act and NIS2 alignment through a Drata trust page. It offers air-gapped deployment and an appliance ("Zylon in a Box"). — [Zylon](https://www.zylon.ai/)

**MDM deployment**

- Intune Win32 apps must install silently, with no interaction at all (no dialogs and no `serviceui.exe` workarounds). They are packaged as `.intunewin` with detection rules and install in system or user context. — [Microsoft Learn: Win32 app management](https://learn.microsoft.com/en-us/intune/intune-service/apps/apps-win32-app-management)
- Dell ties local-model deployment to Intune, so local models are managed as fleet content. — [Dell blog](https://www.dell.com/en-us/blog/dell-pro-ai-studio-redefining-ai-development-deployment/)
- Microsoft Foundry Local (GA 9 Apr 2026) is described as "small enough to bundle directly inside your application installer". It works offline ("user data never leaves the device"). A version "powered by Azure Local" for customer-owned infrastructure is in preview. — [Microsoft Foundry blog](https://devblogs.microsoft.com/foundry/foundry-local-ga/)

**EU AI Act (deployer duties)**

- The Digital Omnibus on AI was published as Regulation (EU) 2026/1744 on 24 Jul 2026 and entered into force on 27 Jul 2026. — [Usercentrics](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/); [aiacto.eu](https://www.aiacto.eu/en/blog/digital-omnibus-ai-act-report-2027)
- Duties for Annex III high-risk systems move to 2 Dec 2027, and those for Annex I to 2 Aug 2028. Art. 50 transparency applies "from 2 August 2026". The Art. 50(2) watermark gets a grace period to 2 Dec 2026 for systems already on the market. **Art. 4 AI literacy was softened** to "support the development of AI literacy among their staff" rather than guarantee a level. (Gibson Dunn alert, 27 May 2026, written on the provisional deal.) — [Gibson Dunn](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-changes/)
- Art. 26 (deployers of high-risk systems) requires:
  - use according to the instructions, and human oversight by competent people;
  - monitoring, and reporting of serious incidents;
  - keeping logs "of at least six months";
  - for employers: "deployers who are employers shall inform workers' representatives and the affected workers";
  - use of the provider's Art. 13 information in DPIAs under Art. 35 GDPR.
  - It applies from 2 Dec 2027 for Annex III systems. Employment and HR uses are Annex III.
  - Source: [AI Act Art. 26](https://artificialintelligenceact.eu/article/26/)

**Germany: works councils**

- CMS (21 Jul 2026, updated 18 Sep 2026): §87(1) Nr. 6 BetrVG "generally applies to generative AI". The Federal Labour Court reads it broadly: the objective _ability_ to analyse performance or behaviour data is enough. "Solange keine Betriebsvereinbarung über die Einführung und Ausgestaltung des KI-Systems besteht, ist dessen Nutzung unzulässig." CMS recommends framework works agreements (Rahmenbetriebsvereinbarungen) for introducing IT and AI applications. — [CMS](https://cms.law/de/deu/legal-updates/ki-transformation-und-betriebsrat-mitbestimmung-richtig-gestalten)
- Counterpoint: the Arbeitsgericht Hamburg found no co-determination right for staff using ChatGPT through their own browser accounts, but did not exclude §87(1) Nr. 6 in general. Practitioners say an email-summarising tool triggers no right "solange es keine nutzerbezogenen Auswertungen erzeugt". — [Lausen](https://lausen.com/keine-mitbestimmung-des-betriebsrats-bei-der-nutzung-von-chatgpt/); [activemind.legal](https://www.activemind.legal/de/guides/urteil-betriebsrat-ki/); [ki-syndikat](https://www.ki-syndikat.de/blog/202602/ki-und-betriebsrat-mitbestimmung-bei-ki-einfuehrung/)
- Other provisions cited in the literature: §90(1) Nr. 3 (early information when AI is planned), §80(3) (an expert counts as necessary for AI questions) and §111 (when AI leads to job cuts). — [Taylor Wessing, Jun 2026, via search summary](https://www.taylorwessing.com/de/insights-and-events/insights/2026/06/ki-als-arbeitsmittel-warum-die-mitbestimmung-frueh-mitdenken)

**US**

- The Colorado AI Act (SB24-205) imposes duties on developers and deployers of high-risk AI. SB25B-004 (signed 28 Aug 2025) "extends the effective date of the requirements of Senate Bill 24-205 to June 30, 2026". — [Colorado SB24-205](https://leg.colorado.gov/bills/sb24-205); [Colorado SB25B-004](https://leg.colorado.gov/bills/sb25b-004)

**GDPR (from the repository context)**

- Hearthscale's own backlog already records that Art. 28 GDPR requires a DPA with each processor (PostHog) and that Art. 13 requires a named controller with a postal address. Neither is in place yet. — `docs/BACKLOG.md` ("A signed DPA with PostHog"; "The controller's identity and the legal notice")

### Inferences

- **For a local-first product, the AI Act burden on a customer organisation is small**: AI literacy support and Art. 50 transparency. Art. 26 applies only when the organisation uses Hearthscale for an Annex III purpose such as HR screening, and not before Dec 2027. Even so, **six-month log retention** and **worker information** are cheap to support and good sales collateral.
- **In Germany the works council is the real gate.** A product that is local by design, with no per-user analytics visible to the employer, audit logs that record actions without performance metrics, and pseudonymised exports, is easier to sign a works agreement for. Shipping a ready **template for a works agreement and a DPIA**, written to Hearthscale's data flows, removes a common stall point. Pooling employees' machines (section 4) adds monitoring-capable telemetry and must be designed to avoid per-person evaluation.
- "Local" does not remove the need for SSO, SCIM, audit and policy. It moves them: policy must be enforced **on the device**, by the platform daemon, from a managed configuration that MDM pushes.

### Gaps

- No statistic was found on how often SOC 2 or ISO 27001 reports are demanded in desktop-AI deals, and BSI C5 relevance for German public-sector buyers was not researched. The search budget ran out first.
- The Colorado AI Act's status after 30 Jun 2026 (any 2026-session amendment) and US federal preemption moves were not verified.
- No public Gartner or Forrester figures were retrieved.
- Data-residency expectations for a local product's cloud component (account, directory, Marketplace) were not sourced.

## 3. Competitors in local or private AI for business: offering, pricing, traction

### Takeaway

Pure local desktop apps mostly give the desktop away and monetise **teams/enterprise control planes** whose prices are not published:

- LM Studio is free at work, with an Enterprise plan for SSO and gating and a new "Bionic" agent app.
- Ollama Team is a flat $500 a month; Enterprise is custom, with model access controls and budgets.
- AnythingLLM Enterprise is by quote.
- Msty charges $149 per user a year, with Enterprise from 5 seats.
- Jan is free.

Private-cloud players sell **deployment-sized contracts** (Cohere North, Mistral Enterprise self-hosted, Zylon fixed-cost). Hardware vendors and Microsoft give local runtimes away to sell PCs or Azure (Dell Pro AI Studio, Foundry Local). No competitor yet combines a non-technical desktop, an app platform with an internal catalogue, and org-wide hardware pooling.

### Cited Findings

**Local desktop AI**

- **LM Studio:**
  - Free for work since 8 July 2025; "dozens of enterprise deployments"; "A growing list of Fortune 500 companies… are already using LM Studio for Enterprise"; a team of 9. — [LM Studio blog](https://lmstudio.ai/blog/free-for-work)
  - Its business page (fetched 2026-10-20) sells **LM Studio Bionic** ("a complete agentic system built for open frontier models") to "Enterprise and Teams". Deployment options: "US-based Zero Data Retention (ZDR) cloud, on your own infrastructure, or on edge devices". It offers a self-serve "Team organization" and an enterprise sales form, with no prices. — [lmstudio.ai/work](https://lmstudio.ai/work)
  - Bionic launched on 16 Jul 2026 as a separate app. It can run a model locally, "over LM Link to another machine you own", or in the cloud. — [AlternativeTo](https://alternativeto.net/news/2026/7/lm-studio-bionic-launches-as-new-ai-agent-for-open-models/); [Hakky](https://book.st-hakky.com/news/lm-studio-releases-bionic-ai-agent-app)
- **Ollama:**
  - Plans: Free; Pro at $20 a month ($200 a year); Max at $100; Team at $500 a month flat for "Unlimited users", with $1,000 in shared credits; Enterprise custom. — [Ollama pricing](https://ollama.com/pricing)
  - Earlier report: the Team plan launched in Aug 2026 at $25 per seat with a 5-seat minimum, then changed to the flat price. — [Neomanex Aug 2026](https://neomanex.com/news/ollama-team-plan-aug-2026); [Neomanex flat](https://neomanex.com/news/ollama-team-plan-500-flat-usage-credits)
  - Ollama's business plans monetise its _cloud_ models; local use stays free.
- **AnythingLLM:** the desktop and self-hosted Docker editions are free (MIT). Cloud Basic costs $50 a month and Pro $99 a month. Enterprise is "Request Quote", for on-prem deployment with "SSO, RBAC, and more". No traction numbers are given. — [AnythingLLM pricing](https://anythingllm.com/pricing)
- **Msty Studio:** Free; Aurum at $149 per user a year or $349 lifetime; Enterprise & Teams by quote with a 5-seat minimum (SSO, RBAC, audit log). It also lists "Go", "Stack" (centrally managed Knowledge Stacks) and "Nexus" products. — [Msty pricing](https://msty.ai/pricing)
- **Jan:** "Free & Open source", "7M+ downloads", 45K GitHub stars. No business plan was found on the site. — [jan.ai](https://jan.ai/)
- **Nomic GPT4All:** the page shows no GPT4All Enterprise offering. Nomic's business product is now the "Nomic Platform" for architecture, engineering and construction firms, and individual plans "start at $20/month". — [nomic.ai/gpt4all](https://www.nomic.ai/gpt4all)

**Platform and hardware vendors**

- **Microsoft Foundry Local:** GA on 9 Apr 2026; a free runtime on Windows, macOS and Linux with "no per-token costs"; the Azure Local edition is in preview. — [Microsoft Foundry blog](https://devblogs.microsoft.com/foundry/foundry-local-ga/)
- **Dell Pro AI Studio:** a toolkit with IT model approval and Intune integration. Price: contact sales. Apps built with it run only on Dell AI PCs. In Oct 2026 Dell launched Windows workstations for local AI with NVIDIA and Microsoft. — [Dell blog](https://www.dell.com/en-us/blog/dell-pro-ai-studio-redefining-ai-development-deployment/); [Dell Pro AI Studio page](https://www.dell.com/en-us/lp/dell-pro-ai-studio); [IT Brief](https://itbrief.co.uk/story/dell-launches-windows-ai-pcs-with-nvidia-microsoft)
- **HP:** the HP AI Companion app mixes cloud and local AI. The ZGX Nano AI Station G1n is HP's version of NVIDIA's DGX Spark (Amplify 2025). — [Micro Center](https://www.microcenter.com/site/mc-news/article/hp-amplify-2025-ai-pc.aspx)

**Private-cloud and on-prem players**

- **Cohere North:**
  - Generally available since Aug 2025; North 2 announced on 5 Oct 2026; on-prem, VPC or air-gapped.
  - Customers: Bell Canada (Bell Cyber), LG CNS, Radical Ventures.
  - Cohere signed a merger agreement with Aleph Alpha in Sep 2026; a "20B" deal value appears only in a URL slug and is unverified.
  - Source: [SiliconANGLE](https://siliconangle.com/2026/10/05/cohere-unveils-north-2-ai-agent-platform-with-rebuilt-orchestration-and-token-spending-caps/)
  - Pricing is "based on the scale and complexity of a customer's deployment" (Cohere to VentureBeat). — [VentureBeat](https://venturebeat.com/orchestration/coheres-north-2-puts-ai-agents-on-a-budget-and-gives-them-a-memory)
  - Conflict: an outlier claims a $299 a month tier. — [eesel](https://www.eesel.ai/blog/cohere-north-2)
- **Mistral:**
  - Le Chat was renamed Vibe on 28 May 2026 (secondary source). — [automateall](https://automateall.co/en/blog/mistral-le-chat-vibe/)
  - Plans: Pro at $14.99 a month; Team at $24.99 per user a month (a "$50 /mo" figure suggests a minimum); Enterprise "Contact us", with self-hosted or on-prem deployment, SAML SSO, audit logs and white label. — [Mistral pricing](https://mistral.ai/pricing)
- **Zylon:** "Runs in your data center or private cloud, air-gapped"; "No per-token pricing. No usage limits."; aimed at banks, credit unions, government, healthcare and defence; named credit-union customers. No prices are shown. — [Zylon](https://www.zylon.ai/); [AWS Marketplace listing](https://aws.amazon.com/marketplace/pp/prodview-zcac46hdriswo)

**Incumbent cloud seat prices (benchmarks)**

- **Microsoft 365 Copilot Business** add-on: $21 per user a month on an annual plan, with a promotion at $18 from 1 Jul to 31 Dec 2026; $25.20 monthly. Microsoft 365 Business Premium with Copilot costs $32. Copilot Business covers up to 300 users. Copilot now comes with Microsoft 365 E7. — [Microsoft pricing](https://www.microsoft.com/en-us/microsoft-365-copilot/pricing); [Microsoft Learn: licence options, 2026-10-19](https://learn.microsoft.com/en-us/copilot/microsoft-365/microsoft-365-copilot-licensing)
- **Gemini Enterprise:** Business at $21 per seat; Standard and Plus from $30. Sources disagree on commitment pricing. — [agentmarketplace.ai](https://agentmarketplace.ai/blog/gemini-enterprise-pricing); [coworker.ai](https://coworker.ai/blog/gemini-enterprise-pricing)

### Inferences

- **Price position:**
  - Hearthscale's $20 per user a month ($200 a year, about $16.67 a month) sits at the same headline as Claude Enterprise's base seat and Copilot Business.
  - It is **above** every local competitor's public price: LM Studio is free for work, Ollama Team is $500 flat (about $5 per user at 100 users), and Msty Aurum is $149 a year.
  - The Hearthscale site states the licence is "Required for commercial use" (`apps/landing/src/App.tsx`), while LM Studio dropped exactly that requirement in July 2025. The licence therefore has to be justified by enterprise _features_ (catalogue, policy, pooling, audit), not by a licence obligation alone.
- **The white space:**
  - The local desktop players sell to developers and power users.
  - Cohere, Mistral and Zylon sell server deployments to IT, priced by deployment.
  - Microsoft, Google, OpenAI and Anthropic sell cloud seats with catalogues.
  - None ships a **non-technical desktop + sandboxed app platform + internal catalogue + inference pooled over the organisation's own machines**.
  - LM Studio's LM Link/Bionic, which reaches a model on "another machine you own", is the closest move toward the pooling idea and should be watched.

### Gaps

- No current per-seat price was retrieved for **ChatGPT Business or Enterprise** (OpenAI pages returned 403), and none for Microsoft 365 Copilot **Enterprise** or E7 (not on the fetched pages).
- **NVIDIA AI Workbench** was not researched (search budget). HP and Lenovo 2026 enterprise software, Jan's business plans, and the revenue or traction of LM Studio, Ollama, AnythingLLM and Msty were not found.
- Official Gemini Enterprise pricing returned 404.

## 4. Pooling an organisation's own hardware for inference and agent swarms

### Takeaway

The idea has a long, credible precedent: HTCondor cycle scavenging on campus desktops since the late 1980s, and GPU pooling platforms such as Run:ai inside data centres. There is also strong evidence that enterprise compute sits idle. **Direct demand evidence for pooling employees' desktops and laptops for AI is thin.** In October 2026 it consists of an open-source project with large developer mindshare (exo, about 48k stars, no enterprise offering), an early startup seeking design partners (Cascadia), an Apple-affiliated research paper (Minions) and consumer "Airbnb for inference" marketplaces with unproven economics. Historically, the objections that slowed enterprise cycle-scavenging were security and isolation, owner priority and power management.

### Cited Findings

**Precedents**

- **HTCondor:** "Owners" of workstations "have complete priority over their own machines". Jobs are checkpointed and moved when the owner returns. Owners set policies such as "Only run jobs when I am away from my desk and never run jobs owned by Bob" through ClassAd matchmaking. — [HTCondor technical summary](https://research.cs.wisc.edu/htcondor/doc/tech.txt); [UMD CMSC714 lecture, 2026](https://www.cs.umd.edu/class/spring2026/cmsc714/Lectures/lect21-condor-boinc.pdf)
- A campus HTCondor deployment found that only idle, powered machines are usable, and it had to work around power-management policies that shut idle machines down (Huddersfield, 2012). — [Huddersfield DR2012-18](https://eprints.hud.ac.uk/id/eprint/15839/2/DR2012-18.pdf)
- Microsoft Research's Cyclotron: "security and isolation issues that come with the use of non-dedicated resources have slowed their adoption in the enterprise". Its answer was virtualisation plus declarative, policy-based access control (older work, pre-2015). — [Microsoft Research: Cyclotron](https://www.microsoft.com/en-us/research/?p=157823)
- **NVIDIA Run:ai:** the KAI Scheduler (queues, quotas, fairness, priorities, gang scheduling) is open source under Apache 2.0 and was contributed to the CNCF as a Sandbox project. The GPU fractioning operator was also opened. — [wavect (German)](https://wavect.io/de/blog/nvidia-runai-open-source-gpu-software-factory/); [TechRepublic](https://www.techrepublic.com/article/news-nvidia-runai-open-source-free-paid/)
  - A third-party analysis (Sep 2026) lists Run:ai at "$2,600/GPU/year" on AWS Marketplace as a private offer only, or bundled in NVIDIA AI Enterprise at $4,500 per GPU a year. — [beri.net](https://www.beri.net/article/runai-vs-kueue-vs-slurm-kubernetes-gpu-scheduling-2026)

**Idle-capacity evidence**

- VentureBeat Research (survey of 573 technical leaders at companies with 100+ employees, June 2026, self-selected): "Roughly 83% of enterprises that run their own GPUs report utilization of 50% or less". The headline says 86%, and the article was corrected on 14 Jul 2026, so the exact figure is in conflict. — [VentureBeat](https://venturebeat.com/orchestration/wall-street-is-debating-the-ai-buildout-enterprises-just-answered-86-say-their-gpus-run-at-half-capacity-or-less)
- Cast AI telemetry (about 23,000 Kubernetes clusters, Jan 2025 to Apr 2026) puts average GPU utilisation at about 5% (cloud clusters, not desktops). — [TechRadar](https://www.techradar.com/pro/why-95-percent-of-enterprise-gpus-sit-idle-while-ai-startups-cant-get-compute); [HPCwire/AIwire, 21 Apr 2026](https://www.hpcwire.com/aiwire/2026/04/21/companies-are-racing-to-buy-gpus-many-sit-idle/)
- NPUs in "AI PCs" are mostly unused because software does not target them; most consumer apps in 2026 still route AI work to the CPU, the GPU or the cloud. — [SolidAITech, Jun 2026](https://www.solidaitech.com/2026/06/npu-guide-tops-marketing-vs-reality.html); [Cascadia](https://cascadia.to/blog/where-npus-fit-into-llm-inference)

**Current products and research**

- **exo:**
  - It "connects all your devices into an AI cluster"; devices "automatically discover each other".
  - Tensor parallelism gives up to 1.8x on 2 devices and 3.2x on 4. RDMA over Thunderbolt 5 gives a "99% reduction in latency".
  - It runs on Linux on CPU only. Licence Apache-2.0. About 48.0k stars. No enterprise offering.
  - Source: [GitHub exo-explore/exo](https://github.com/exo-explore/exo)
  - A 2026 SMB guide: "not yet production-hardened in the enterprise sense", "no enterprise support and no SLAs". — [Hannecke, Medium](https://medium.com/@michael.hannecke/the-10k-sovereign-ai-cluster-how-smbs-run-100b-models-on-apple-silicon-hardware-b90a94020f4d)
- **Cascadia** (post dated 6 Oct 2026): pools "the memory of the devices you own", such as desktop workstations and employee laptops, to "put their idle Intel NPUs (and CPUs) to work". It is open source, "Free for individuals", recruiting "design partners" and pilots, and mentions a "Permissioned, Peer-to-Peer AI Inference Network". No customers are named. — [Cascadia](https://cascadia.to/blog/where-npus-fit-into-llm-inference)
- **Minions** (arXiv, 9 Oct 2026; authors listed on Apple's ML research site): a "Dynamic and Distributed Virtual GPU Cloud Built on Idle Apple Silicon Devices" for inference. The paper is qualitative only, with no measured throughput or cost, and it does not discuss security. — [arXiv 2610.12970](https://arxiv.org/abs/2610.12970); [Superpower Daily](https://superpowerdaily.com/posts/researchers-present-a-way-to-pool-idle-mac-gpus-for-ai-inference)
- **"Airbnb for AI inference"** startups paying gamers for idle PCs: "profitability remains unproven". — [Tom's Hardware](https://www.tomshardware.com/pc-components/gpus/startups-pitch-an-airbnb-for-ai-inference-that-pays-gamers-for-their-idle-pcs)
- **LM Studio Bionic** (Jul 2026) runs models "over LM Link to another machine you own", using hardware owned by one person, not an organisation-wide pool. — [AlternativeTo](https://alternativeto.net/news/2026/7/lm-studio-bionic-launches-as-new-ai-agent-for-open-models/)
- **Hearthscale's own claim** already covers the first step: "One capable machine running Hearthscale Server can serve inference to an entire team." — `apps/landing/src/App.tsx`
- **Repository state:** the backlog says remote engines over iroh are verified only against this machine's own Server; pairing and proxying between two real machines are untested; offline mDNS discovery is not used; priority classes are not built. — `docs/BACKLOG.md` ("A second machine", "Offline discovery of nearby Servers", "Real-time and priority models")

### Inferences

- **Demand is strongest for pooling _dedicated_ hardware.** That means a few GPU workstations or a Mac Studio per team served to everyone, which is the Run:ai and "one Server serves the team" pattern. Demand is weakest for scavenging employees' laptops. Laptops sleep, run on battery, roam off the network and are carried home; HTCondor found the same with power management.
- **IT and security objections to expect.** Each is drawn from the precedents above plus Hearthscale's architecture:
  1. Data from one employee's prompt is processed on another employee's machine. This needs end-to-end encryption, with nothing kept on the worker.
  2. Isolation of the work on the donor device (Cyclotron's lesson).
  3. The owner's priority and experience: fans, battery, latency.
  4. Power-management and sleep policies.
  5. Endpoint-security tools flagging unknown peer-to-peer traffic, and firewall or segmentation rules.
  6. In Germany, telemetry about who uses whose machine is "objectively suitable" for monitoring, which triggers §87(1) Nr. 6.
  7. Licence and cost questions (electricity, wear) between cost centres.
- **Hearthscale's decided rule 3 is a selling point here:** "providing a model never makes a device's filesystem, processes or credentials remotely controllable". A donor device only ever offers inference. "Agent swarms" should be framed as **many agents on the originating devices sharing a pooled inference capacity**. Actions should not run on other people's machines.
- The pitch with evidence behind it is "use the GPUs you already bought". Average utilisation is reported at 50% or below in self-reported surveys and at about 5% in cloud-cluster telemetry. The laptop and NPU pooling story is still at the research and design-partner stage in Oct 2026.

### Gaps

- No survey or analyst data was found that measures enterprise demand for pooling **desktop or laptop** compute for AI specifically.
- No current HTCondor security documentation or university acceptable-use policies for scavenged desktops were retrieved.
- Exo's performance on mixed office hardware: blog results conflict, and a reported slowdown with two Macs could not be attributed to a reliable source.
- Whether Run:ai's free versus paid split leaves multi-tenant RBAC paid was not confirmed (TechRepublic returned 403).

## 5. Buyer behaviour: what enterprises pay for, per-seat benchmarks, sales motion, first-deal features

### Takeaway

Enterprises are _buying_ rather than building AI (76% of use cases in 2025). Product-led adoption is unusually large in AI applications (27% of AI app spend, against 7% in traditional software, and about 40% including shadow AI). That favours a free desktop that spreads bottom-up, then converts into an org licence when IT needs control. Seat prices cluster at **$18–$30 per user a month** for cloud assistants, with usage billed on top more and more often (Claude Enterprise, Copilot credits, OpenAI agent credits). Local-AI vendors gate the same small set of features: SSO, model and MCP gating, audit, budgets and private sharing.

### Cited Findings

- Menlo Ventures (9 Dec 2025; 495 US enterprise decision-makers):
  - Gen-AI spend was $37B in 2025, against $11.5B in 2024.
  - 76% of AI use cases were purchased in 2025 (53% in 2024).
  - "Product-led growth accounts for 27% of all AI application spend, versus 7% in traditional software", and close to 40% including shadow AI.
  - Horizontal copilots took $7.2B; coding took $4.0B of $7.3B departmental spend.
  - The open-source share of enterprise LLM usage was 11%, down from 19%.
  - Source: [Menlo Ventures](https://menlovc.com/perspective/2025-the-state-of-generative-ai-in-the-enterprise/)
- **Seat benchmarks (as of Oct 2026):**
  - Claude Team: $20 or $25 standard, $100 or $125 premium. Claude Enterprise: $20 a seat plus usage at API rates, 20-seat minimum. — [Claude pricing](https://claude.com/pricing)
  - Copilot Business: $21 annual ($18 promotion), $25.20 monthly. — [Microsoft pricing](https://www.microsoft.com/en-us/microsoft-365-copilot/pricing)
  - Mistral Team: $24.99 per user. — [Mistral pricing](https://mistral.ai/pricing)
  - Gemini Enterprise: $21 or $30+ (third-party). — [agentmarketplace.ai](https://agentmarketplace.ai/blog/gemini-enterprise-pricing)
  - Msty Aurum: $149 per user a year. — [Msty](https://msty.ai/pricing)
  - Ollama Team: $500 a month flat. — [Ollama](https://ollama.com/pricing)
  - Run:ai: about $2,600 per GPU a year (third-party). — [beri.net](https://www.beri.net/article/runai-vs-kueue-vs-slurm-kubernetes-gpu-scheduling-2026)
- **Sales motion of local-AI peers:**
  - LM Studio made the app free for work and sells Enterprise through a contact form that asks for team size bands (16–100, 101–500, 501–1000, 1001+). — [lmstudio.ai/work](https://lmstudio.ai/work)
  - Msty sets a 5-seat floor for its Enterprise & Teams plan. — [Msty](https://msty.ai/pricing)
  - Ollama moved from per-seat Team pricing to a flat price within weeks (Aug to Oct 2026). — [Neomanex](https://neomanex.com/news/ollama-team-plan-500-flat-usage-credits)
  - Cohere, Mistral and Zylon sell deployments by quote; Zylon promises "Production-ready in under one week", and Cascadia says it stands up "your first private agent in under a week". — [Zylon](https://www.zylon.ai/); [Cascadia](https://cascadia.to/blog/where-npus-fit-into-llm-inference)
- **First-deal features named by vendors at the enterprise boundary:**
  - SSO, model and MCP gating, private collaboration (LM Studio). — [LM Studio](https://lmstudio.ai/blog/free-for-work)
  - Model access controls, cost budgets, security questionnaires (Ollama). — [Ollama](https://ollama.com/pricing)
  - SSO, RBAC, audit log (Msty). — [Msty](https://msty.ai/pricing)
  - Approved models and Intune deployment (Dell). — [Dell](https://www.dell.com/en-us/blog/dell-pro-ai-studio-redefining-ai-development-deployment/)
- **Hearthscale today:**
  - The enterprise page is a contact form that emails the inbox: name, work email, organisation, team size bands from "1 to 10" to "More than 1,000", and a message. — `apps/api/src/routes/enterprise.ts`
  - The licence lists "Required for commercial use", "Become a featured organisation", "Priority support", "Invoiced billing". — `apps/landing/src/App.tsx`
  - The backlog says: "the plan button leads nowhere, and nothing charges them". — `docs/BACKLOG.md`

### Inferences

- **The first deals will likely be small:** 5 to 50 seats, at privacy-sensitive SMEs and German Mittelstand firms, law, tax and medical practices, and public bodies. They will be sold founder-led from the inbound form. What unblocks them:
  1. A way to **pay and invoice per seat**.
  2. **Silent MDM install**.
  3. **A policy that locks models, connectors and permission levels**.
  4. **SSO**.
  5. **An audit export plus a ready works-agreement, DPA and DPIA pack**.
  - The catalogue and pooling are the reasons to choose Hearthscale over LM Studio or Ollama, but they rarely gate a first purchase.
- **Flat or tiered org pricing is common among local peers** (Ollama). A per-seat local licence with no cloud usage included is easier to defend if bundled with features that a person cannot get for free (catalogue, policy, pooling, audit), not with a commercial-use obligation.

### Gaps

- No primary data was found on average deal size, sales cycle length or conversion rates for desktop-AI tools.
- No Gartner, Forrester or IDC public summaries were retrieved.
- No data was found on what share of enterprises forbid unmanaged local-AI apps such as Ollama or LM Studio.

## 6. Implications for Hearthscale: which enterprise features to build first

### Takeaway

Build the **control plane that makes a free, bottom-up desktop purchasable and governable** first: org, seats, licence, SSO, silent install and device policy. Then build the **private catalogue**, which turns the existing Marketplace scan and the app-platform permissions into the feature buyers recognise from Microsoft, OpenAI, Anthropic and Google. Then build **pooled inference over dedicated machines**, and only then opt-in idle desktops. Several items touch areas that CLAUDE.md marks as open or waiting on a person's decision (an operator or admin console, paid plans); they are flagged for a human decision below rather than assumed.

### Cited Findings (repository state these recommendations build on)

- The Marketplace registry **refuses** a private release repository: "The release repository must be public; keep the source private instead". — `apps/api/src/market/registry.ts` (around line 99)
- The database layer has no organisation concept: a search for organisation or org ids in `packages/db/src` found none. — `packages/db/src`
- The platform has no managed-policy file or MDM reader: a search of `apps/platform` found no policy file and no MDM support. — `apps/platform`
- The backlog lists these as unbuilt or blocked:
  - "Paid plans, entitlements, seats and billing" (not built);
  - "An operator console" (waits on a decision);
  - "Windows code signing" (blocked);
  - "The macOS release" (blocked);
  - "Remote surfaces" and "A second machine" (pooling and pairing untested);
  - "Real-time and priority models" (no priority classes);
  - a signed DPA and the controller's identity (GDPR).
  - Source: `docs/BACKLOG.md`
- Decided rules that shape the enterprise edition:
  - Permission levels, including "Bypass all permissions", are chosen per app on its settings page.
  - Inference and action stay separate.
  - The licence is $20 per user a month or $200 per user a year.
  - Source: `CLAUDE.md`

### Inferences: build order

**Tier 0: unblock the first paid deals (licence-holders need these to deploy at all)**

1. **Organisation, seats and licence entitlement with invoicing.** An org entity in `packages/db`, seat assignment, and a licence check the client can read. Without it the stated licence cannot be sold or enforced. This item is already on the backlog. _Human decision needed:_ whether enforcement is soft (attestation) or hard (an entitlement check).
2. **Silent, signed, per-machine installers for MDM.**
   - Intune requires fully silent installs ([Learn](https://learn.microsoft.com/en-us/intune/intune-service/apps/apps-win32-app-management)): an MSI, or silent NSIS with documented switches, packaged for `.intunewin`, plus a macOS PKG for Jamf.
   - The MDM's SYSTEM-context install can run the Windows sandbox's **elevated setup step**, which today waits on the person. This also fixes the backlog's protected ProgramData folder item.
   - Depends on Windows code signing and the macOS release, both blocked on steps outside the repository.
3. **A managed device policy read by `hearthp`**, delivered as ADMX or registry values on Windows, a configuration profile or plist on macOS, and a file on Linux. It should cover:
   - an allowed and blocked model list;
   - allowed apps and connectors (with "everything else disabled by default", as OpenAI does);
   - the maximum permission level (lets IT forbid Full access and Bypass all permissions);
   - cloud providers on or off;
   - telemetry on or off;
   - which Servers may be paired;
   - the update channel.
   - This is the local-first equivalent of the cloud vendors' admin consoles, and the feature the Dell, LM Studio and Ollama tiers gate first.
   - _Human decision needed:_ whether a managed policy may lower what a person chose, which interacts with decided rule 5 ("only grow").
4. **SSO for the Hearthscale account** (OIDC first, for Entra ID and Google Workspace, then SAML), with an org-domain claim. Add SCIM when org sizes justify it; Claude gates SCIM at Enterprise.
5. **An audit log built for works councils and the AI Act.** It should export, and optionally forward to a SIEM, the record of tool calls, consent decisions, app installs and model use that the platform already keeps, with retention of 6 months or more (Art. 26(6)). It should be pseudonymisable and should never produce per-person productivity analytics (§87(1) Nr. 6). Ship with it a **works-agreement template, a DPIA and a DPA pack** in German and English, and AI-literacy material (Art. 4).

**Tier 1: the differentiating enterprise edition (the founder's two headline features)**

6. **A private org catalogue ("internal apps only")** on the existing Marketplace registry and scan:
   - org-scoped listings, with private release repositories or direct uploads allowed for org scope only;
   - submit → automated scan → admin review with an approve or reject comment;
   - publish to groups as available, preinstalled or pinned;
   - **re-approval when an update changes declared permissions, hosts or `uses`** (Slack, Microsoft);
   - block or kill switch with a visible "disabled by your organisation" state;
   - an inventory with ownerless apps;
   - an allow-list of public Marketplace apps;
   - an **offline catalogue bundle** for air-gapped sites.
   - Keep a separate peer-sharing track (share with named colleagues without review) so authors do not route around the review.
   - _Human decision needed:_ this requires an admin surface, which the backlog's "An operator console" item leaves undecided. It could be a web admin page on the api, or an admin mode in the desktop.
7. **Pooled inference over the organisation's dedicated machines first.**
   - Org-wide discovery and pairing of Hearthscale Servers over iroh, with admin-approved Servers instead of per-person pairing.
   - Per-group quotas and **priority classes** (interactive before batch; on the backlog), plus a utilisation view.
   - This matches what has evidence behind it: idle GPUs already bought, and "one capable machine serves a team".
8. **Opt-in idle-desktop pooling after that.** Owner priority and "only when idle, on AC power, on the corporate network" rules, as in HTCondor; encrypted requests with nothing stored on donor devices; inference only (decided rule 3); no per-person usage reports. Frame "agent swarms" as many agents on their own devices drawing on the pool, never as remote actions on colleagues' machines.

**Tier 2: deals in regulated sectors**

9. An **air-gapped install kit**: offline installer, models, catalogue and licence file. Cohere, Zylon and Mistral all advertise air-gapped deployment.
10. An **EU-hosted cloud component** (account, directory, Marketplace), a named controller and a signed DPA. These are on the backlog and are prerequisites for any GDPR review.
11. A **SOC 2 Type II or ISO 27001 roadmap**. Zylon advertises both; Ollama Enterprise answers "custom security questionnaires". Start with a public trust page and a standard questionnaire (CAIQ or SIG Lite) before any audit.
12. **Cost controls** matter mainly for cloud providers routed through the platform, and for GPU-time quotas on pooled Servers (Cohere North 2's per-user, per-group and company caps are the reference).

### Gaps

- No evidence was found on whether buyers would pay _extra_ for pooling or the catalogue over the base licence. Pricing an "enterprise edition" above $20 per user is an open decision.
- Whether a managed policy can override a person's chosen permission level without breaking decided rule 5 needs a human decision.
- The size of the German Mittelstand and regulated-SME segment willing to deploy local desktop AI was not quantified.
