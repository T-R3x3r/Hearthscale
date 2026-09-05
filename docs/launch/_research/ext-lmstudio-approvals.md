# External research — approval modes for agent tool calls

**Topic:** `lmstudio-approvals`. What the owner refers to, what the levels are, and how
every comparable product words and structures the same choice.
**Date:** 2026-09-05. **Method:** web (WebSearch/WebFetch) plus targeted local reads of
`packages/ui` and the sibling digest `codebase-permissions.md`.
**Verified vs inferred:** everything in quotation marks below was fetched from the named
URL. Anything marked *(inferred)* is my reading, not the source's words.

---

## 1. The match: it is LM Studio Bionic, not Ollama, Jan or OpenCode

The owner's reference is **LM Studio Bionic**, the agent product LM Studio shipped on
2026-07-16 (<https://lmstudio.ai/blog/introducing-lm-studio-bionic>). The specific post is:

> **"How Auto Review works in Bionic"**, 2026-08-27 —
> <https://lmstudio.ai/blog/how-auto-review-works>
> Subtitle: *"AST parsing, capability extraction, and command matching for safe shell
> command execution in Bionic's Auto Review mode."*

It opens:

> "Are you tired of sitting in front of the computer and approving every command the agent
> wants to run without really reading its contents? You're in luck. Today we're introducing
> a new shell command approval mode called **"Auto Review"** in Bionic."

The matching release is **Bionic 1.1.0**, 2026-08-27 (<https://lmstudio.ai/changelog/bionic-v1.1.0>).
The load-bearing changelog lines, verbatim:

- "Composer controls for **disabled, manual review, auto review, and allow-all** shell modes."
- "Auto Review for shell commands."
- "Persistent shell approval preferences and custom Auto Review instructions."
- "Fewer approval prompts for shell commands implied by your request."
- "Fewer approval prompts for safe read-only shell and GitHub commands."
- "Fewer approval prompts for safe LMS and ESLint commands."
- "Project code-permission guidance in the New Project modal."

Earlier, Bionic 1.0.5 (2026-08-05) added "Permission prompts for destructive file deletion
operations", and 1.0.6 (2026-08-07) "More reliable automatic shell-command reviews during
long sessions".

**The three products I was asked to rule out:**

- **Ollama** — no comparable published post. Ollama's tool calling is an API surface
  (`tools` in `/api/chat`); the approval UX lives in whatever client wraps it. Not the match.
- **Jan** (<https://www.jan.ai/docs/desktop/mcp>) — has approvals, but two-state, not a
  picker: a per-tool dialog with **Allow once / Always Allow**, plus one global switch,
  *"Allow All MCP Tool Permissions"*, under **Settings > MCP Servers**. Approval panels are
  "inline inside the tool card in the chat, showing the exact arguments the model wants to
  pass". Close in spirit, wrong in shape — no mode picker in the composer.
- **OpenCode** (<https://opencode.ai/docs/permissions/>) — a config-file permission matrix,
  not a picker. Covered in §4.4.

**Cursor** shipped a strikingly similar three-mode picker with a classifier in Cursor 3.6
(2026-05-29), *before* Bionic. If the owner mis-attributed the post, Cursor's "Auto-review"
run mode is the only other candidate (§4.2).

**Conclusion:** the composer-level, four-way shell-mode picker the owner describes exists
only in **LM Studio Bionic 1.1.0**.

---

## 2. LM Studio Bionic: the exact levels and where the picker sits

**The levels** (verbatim names from the 1.1.0 changelog, in the order given). LM Studio
does not publish per-level copy, so the right-hand column is *(inferred)* from the blog's
decision flow:

| Level | What it means |
| --- | --- |
| **Disabled** | The agent has no shell tool at all. Not "ask" — the capability is removed. |
| **Manual review** | Every shell command raises a card; the human reads it and approves it. |
| **Auto review** | Each command goes through the Auto Review pipeline (§3). Safe → runs silently. Unclear → a reviewer subagent judges. Risky → still asks. Too destructive → never runs. |
| **Allow all** | No checks. Every shell command runs. |

**Where the picker sits.** In the **composer** — the changelog says "Composer controls for
… shell modes", and the blog says "Choose Auto Review from Bionic's **command approval
menu**". So: a menu on the message box, next to send, exactly where Claude Code Desktop,
Cursor and Cline all put it. *(Inferred from those two phrases; I could not fetch a
screenshot to confirm the visual placement.)*

**Scope.** The modes are described as **shell modes** — they gate the shell tool, not every
tool. Non-shell tool calls (MCP tools) are governed by LM Studio's older, orthogonal
per-tool grant, introduced with MCP host support in 0.3.17, 2026-06-25
(<https://lmstudio.ai/blog/lmstudio-v0.3.17>):

> "When a model calls a tool, LM Studio will show a confirmation dialog to the user."
> … the user may **Allow once** or **Always allow**. "If you choose to always allow a tool,
> LM Studio will not show the confirmation dialog for that tool in the future."
> Those grants are managed later in **App Settings > Tools & Integrations**.

So LM Studio runs **two layers**: a per-tool durable grant (global, keyed by tool name,
revocable in settings) and a per-session shell mode picker (in the composer). "Persistent
shell approval preferences" in 1.1.0 means the shell mode and its answers are remembered
rather than reset each session *(inferred)*.

**Destructive tools.** Two mechanisms:

1. **File deletion has its own prompt** — 1.0.5: "Permission prompts for destructive file
   deletion operations." A category-specific card, above the mode.
2. **A hard ceiling above every mode.** From the blog:
   > "If a command is **too destructive** — for example, if it removes the entire home
   > directory — we **never run it, even if the user explicitly allows it**."

**Copy the owner will recognise.** The product-facing framing is friction, not security:
"tired of … approving every command … without really reading its contents". The mode names
are plain nouns — *Disabled, Manual review, Auto review, Allow all* — with no scare words
and no "YOLO".

---

## 3. The Auto Review pipeline, in enough detail to copy

Two stages. Stage one is deterministic and free; stage two costs a model call.

### 3.1 Shell Judge (deterministic, no LLM)

> "a purpose-built, deterministic shell command analyzer with an extensive list of known
> safe command-and-argument combinations. If the Shell Judge determines that a command is
> definitely safe, the command is allowed to execute immediately."

**Step 1 — parse to an AST.** "First, we parse the command into an AST, a data structure
that allows much easier inspection of a program."

- POSIX shells (`sh`, `bash`, `zsh`): the **mvdan/sh** library (Go, **BSD-3-Clause** —
  <https://github.com/mvdan/sh>). Permissive: copy, vendor, modify, ship in a closed
  product; keep the copyright notice. A JS/WASM build is published on npm as `mvdan-sh`,
  so a Node daemon can use it without a Go toolchain.
- PowerShell: PowerShell's own parser API
  (`System.Management.Automation.Language.Parser`, MIT via PowerShell/PowerShell).

**Step 2 — capability extraction.** Produce a `ShellCapability` answering "In the
worst-case scenario, what can this shell command do?" The blog's verbatim example, for
`git diff $(git merge-base HEAD main) > changes.patch`:

```json
{
  "hasUnmodeledCwdChange": false,
  "potentialEnvironmentVariablesAssigned": [],
  "potentialCommands": [
    {
      "command": { "type": "literal", "text": "git" },
      "args": [
        { "type": "literal", "text": "merge-base" },
        { "type": "literal", "text": "HEAD" },
        { "type": "literal", "text": "main" }
      ],
      "id": 0
    },
    {
      "command": { "type": "literal", "text": "git" },
      "args": [
        { "type": "literal", "text": "diff" },
        {
          "type": "dynamic",
          "valueAlternatives": [
            { "type": "literal", "text": "" },
            { "type": "commandOutput", "commandId": 0 }
          ]
        }
      ]
    }
  ],
  "writeTargets": [{ "type": "literal", "text": "changes.patch" }],
  "readTargets": [],
  "unknowns": []
}
```

Extraction rules the blog states:

- **Strict allowlist of AST shapes.** An unknown AST node → immediate reject (fall back to
  the human), never a guess.
- **All environment-variable assignments rejected**, because they are an execution vector.
  The blog's example: `GIT_EXTERNAL_DIFF='touch /tmp/pwned #'`.
- **Local variable assignment to an existing environment variable name rejected.**
- **Value alternatives capped at 1,000** to stop combinatorial explosion.
- **Unresolved dynamic values rejected** — pathname expansion is an escape.

**Step 3 — command matching against a rule DSL.** Verbatim rule:

```
.register(
  "cat",
  posixShells,
  createArgsRule(posixGnuArgsParsingConfig)
    .optionalFlag(["-A", "--show-all"])
    .pos(readableFileOrStdin),
)
```

"The second parameter specifies the shells to which this rule applies." Argument
**constraint types** (`readableFileOrStdin`, `commitHash`, …) are what reject
`cat /etc/passwd` while allowing `cat src/main.ts`.

**Claimed coverage:** "the Shell Judge can automatically approve up to **82%** of all the
commands my agent runs", backed by "**11,651 tests** covering a variety of edge cases".
Press coverage notes the 82% is anecdotal, not a benchmark (The New Stack,
<https://thenewstack.io/bionic-shell-command-safety/>).

### 3.2 Shell Reviewer (a subagent, only when the Judge abstains)

Not a yes/no. **Three orthogonal axes**, verbatim:

> "**Risk**: In the worst-case scenario, how dangerous is this command? It can be `low`,
> `high`, or `too_destructive`. **Authorization**: Did the user say they wanted to run this
> command? It can be `explicitly_no`, `neutral`, or `explicitly_yes`. **Correctness**: Any
> obvious errors caught by the reviewer can be flagged here."

The decision flow that combines them:

- `risk: low` → run, **unless** `authorization: explicitly_no`.
- `risk: high` → require the human (unless `explicitly_yes`).
- `risk: too_destructive` → **never run**, even with `explicitly_yes`.
- Correctness findings (bad quoting, wrong logic) are surfaced rather than silently fixed.

**Context fed to the reviewer.** Separate token budgets for user messages (prioritised,
because they carry the authorisation signal) and assistant messages. **Tool results are
excluded on purpose:**

> "models are trained to defend against prompt injection inside tool results. Here, however,
> we are feeding the transcript in a user message."

The acknowledged limit: "if the main agent is already compromised, it can still inject a
prompt by including it in the assistant output."

**A rule worth stealing verbatim:**

> "we **never tell the model if a command is rejected**. We always fall back to the human."

A rejection that reaches the model teaches it to reword the command until it passes.

### 3.3 Session architecture

The reviewer runs as a **companion session**, a parallel subgraph of the main session's DAG,
joined at **sync points**. Rollback returns "the main and companion sessions [to] their
shared sync point"; forking the main session forks the companion. *(This matters only if
Hearthscale adds turn checkpoints: an approval decision must roll back with the turn that
produced it, or a rolled-back session inherits approvals for commands it never ran.)*

---

## 4. What everyone else does — the survey

### 4.1 Claude Code (<https://code.claude.com/docs/en/permission-modes>)

Six modes; the picker is **Shift+Tab** in the CLI, the mode indicator in VS Code, "the mode
selector next to the send button" in Desktop.

| Mode (config value) | UI label | "What runs without asking" (verbatim) |
| --- | --- | --- |
| `default` | **Manual** | "Reads only" |
| `acceptEdits` | Edit automatically | "Reads, file edits, and common filesystem commands (`mkdir`, `touch`, `mv`, `cp`, etc.)" |
| `plan` | Plan | "Reads, plus classifier-approved commands when auto mode is available" |
| `auto` | Auto | "Everything, with background safety checks" |
| `dontAsk` | — | "Only pre-approved tools" |
| `bypassPermissions` | Bypass permissions | "Everything" |

Status-bar copy: `⏸ manual mode on`, `⏵⏵ accept edits on`, `⏸ plan mode on`,
`⏵⏵ auto mode on`, `⏵⏵ don't ask on`, `⏵⏵ bypass permissions on`.

Structural facts worth copying:

- **Modes set a baseline; allow/ask/deny rules layer on top.** "Deny rules block in every
  mode, including `bypassPermissions`. Allow rules have no effect in `bypassPermissions`."
- **A hard floor no mode crosses**, published under the heading *"Actions no mode
  auto-approves"*: tools matched by an explicit ask rule; tools marked
  `requiresUserInteraction`; `rm`/`rmdir` on a **critical path**; reads outside the working
  directories when `permissions.blockReadsOutsideWorkingDirectories` is on.
- **`acceptEdits` names its allowlist in the docs**, not in code comments: `mkdir`, `touch`,
  `rm`, `rmdir`, `mv`, `cp`, `sed`, also when prefixed with safe env vars (`LANG=C`,
  `NO_COLOR=1`) or wrappers (`timeout`, `nice`, `nohup`), **only inside the working
  directory or `additionalDirectories`**.
- **The classifier's blocklist** in auto mode, verbatim highlights: "Downloading and
  executing code, like `curl | bash`"; "Sending sensitive data to external endpoints";
  "Production deploys and migrations"; "Mass deletion on cloud storage"; "Granting IAM or
  repo permissions"; "Irreversibly destroying files that existed before the session";
  "Force push"; `git reset --hard`, `git checkout -- .`, `git restore .`, `git clean -fd`,
  `git stash drop`, `git stash clear`.
- **Trust anchoring:** "The classifier trusts your working directory and the remotes that
  were configured for it when the session started. A remote added or repointed during the
  session … isn't trusted."
- **Warning copy:** "Auto mode reduces permission prompts but does not guarantee safety. Use
  it for tasks where you trust the general direction, not as a replacement for review on
  sensitive operations."
- **Mode escalation from a card:** a Bash prompt gains a fourth option, **"Yes, and switch
  to auto mode"**. Plan approval offers **"Yes, and use auto mode" / "Yes, manually approve
  edits" / "No, keep planning"**.
- **The sandbox is a second, independent dial.** "Permission modes decide whether Claude
  asks before an action, and the Bash sandbox and outer isolation boundaries decide what an
  action can reach once it runs."
- **The mode is remembered per folder** in Desktop; Plan is deliberately session-only.

### 4.2 Cursor (<https://cursor.com/docs/agent/security/run-modes>)

Three modes, at **Settings > Agents > Approvals & Execution**:

- **Auto-review** (Recommended) — allowlisted calls run immediately; shell commands are
  sandboxed where possible; everything else goes to an AI classifier that approves,
  suggests an alternative, or asks the user.
- **Allowlist** — only pre-approved actions run without a prompt; optional sandboxing.
- **Run Everything** — "All tool calls execute automatically with no interruptions or
  sandboxing."

Honesty copy worth stealing: **"The classifier can make mistakes. It can allow a call you
would have blocked, or block a call you would have allowed."** Cursor's docs also frame the
whole feature as "best-effort guardrails rather than a hard security boundary".

Config lives in `~/.cursor/permissions.json` and `<project>/.cursor/permissions.json` and
takes **natural-language instructions**, not patterns:

```json
{
  "autoRun": {
    "allow_instructions": [],
    "block_instructions": [
      "Every AWS CLI command should go through approval first."
    ]
  }
}
```

Three protections override the mode: **Browser Protection** (browser tools always ask),
**File-Deletion Protection** (blocks `rm` and deletion commands), **External-File
Protection** (no writes outside the workspace). Sandboxing is Seatbelt on macOS,
Landlock+seccomp on Linux (kernel 6.2+ with `CONFIG_SECURITY_LANDLOCK`), workspace
read/write, protected paths (`.git/config`, `.vscode`) blocked, **network blocked by
default** with three policies: `sandbox.json` only / `sandbox.json` + defaults / allow all.

Cursor's earlier **denylist** approach was publicly broken (Backslash,
<https://www.backslash.security/blog/cursor-ai-security-flaw-autorun-denylist>) and an
env-var allowlist bypass has an advisory (`GHSA-82wg-qcm4-fp2w`). **Evidence that a
denylist of command strings is not a design worth copying** — and that env-var assignment
is the first thing an allowlist must reject, which is exactly what Bionic's Shell Judge does.

### 4.3 Cline (<https://docs.cline.bot/features/auto-approve>)

Not a picker — a **checkbox matrix per action type**, with base/extended pairs:

| Toggle | Description (verbatim) |
| --- | --- |
| Read project files | "Read files, list files, search in your workspace" |
| Read all files | "Read files outside your workspace (requires base toggle)" |
| Edit project files | "Create and edit files in your workspace" |
| Edit all files | "Edit files outside your workspace (requires base toggle)" |
| Execute safe commands | "Run terminal commands marked safe" |
| Execute all commands | "Run commands requiring approval (requires base toggle)" |
| Use the browser | "Browser tool for web fetching and searching" |
| Use MCP servers | "MCP tools and resources" |
| Enable notifications | alerts about long-running operations |

Two ideas worth taking: (a) **inside-workspace vs outside-workspace is its own axis**, not a
level; (b) the **model itself tags each command** with a `requires_approval` flag, so "safe"
is per call, not a static allowlist. Cline's **YOLO mode** is the no-checks level, with
blunt copy: *"YOLO mode disables all safety checks. Cline executes whatever it decides
without asking permission."* Cline also has a **max-requests-before-asking** counter — a
fatigue brake orthogonal to the level.

### 4.4 OpenCode (<https://opencode.ai/docs/permissions/>)

A three-value matrix in config, not a picker: `"allow" | "ask" | "deny"` per permission key.
Keys: `read, edit, glob, grep, list, bash, task, external_directory, todowrite, question,
webfetch, websearch, lsp, doom_loop, skill`. Most default to `allow`; `doom_loop` and
`external_directory` default to `ask`.

```json
{
  "permission": {
    "bash": { "*": "ask", "git *": "allow", "npm *": "allow", "rm *": "deny" },
    "edit": { "*": "deny", "packages/web/src/content/docs/*.mdx": "allow" }
  }
}
```

Pattern matching: `*` many, `?` one, `~`/`$HOME` expansion, **last matching rule wins**.
The ask prompt offers **once / always / reject**, where "always" whitelists a *suggested
safe pattern* (for example `git status*`) rather than the literal command — a good detail.
Notable defaults: `read` denies `*.env` and `*.env.*` but allows `*.env.example`;
`doom_loop` fires when the same tool call repeats three times identically. Per-agent
overrides live in Markdown frontmatter (`permission: { edit: deny, bash: ask, webfetch: deny }`).
`opencode --auto` is the no-checks level, and "Explicit `deny` rules remain enforced".

### 4.5 Codex CLI (<https://learn.chatgpt.com/docs/agent-approvals-security>)

Two independent dials — **the cleanest conceptual split of the five**:

> Sandbox Mode defines *what operations are technically possible*; Approval Policy
> determines *when user confirmation is required*.

- `--sandbox` / `-s`: `read-only` | `workspace-write` | `danger-full-access`
- `--ask-for-approval` / `-a`: `untrusted` | `on-request` | `never` | `granular`

Named combinations, from the docs table:

| Intent | Configuration |
| --- | --- |
| Auto (preset) | `--sandbox workspace-write --ask-for-approval on-request` |
| Safe read-only | `--sandbox read-only --ask-for-approval on-request` |
| Read-only CI | `--sandbox read-only --ask-for-approval never` |
| Auto-review mode | `--sandbox workspace-write --ask-for-approval on-request -c approvals_reviewer=auto_review` |
| Dangerous full access | `--dangerously-bypass-approvals-and-sandbox` |

Network is **off by default** even in `workspace-write`, enabled separately:

```toml
[sandbox_workspace_write]
network_access = true
```

Protected paths (`.git`, `.agents`, `.codex`) stay read-only inside writable modes; the
workspace is the cwd plus `/tmp`. Defaults advice: Auto for version-controlled folders,
read-only for the rest.

The **legacy** 2025 vocabulary — `--approval-mode suggest | auto-edit | full-auto`
(*suggest*: ask for every file create, edit and command; *auto-edit*: files silent, commands
ask; *full-auto*: everything silent) — is the ancestor of Claude Code's
`default / acceptEdits / bypassPermissions`, and is the **cleanest three-level ladder anyone
has shipped: it is cut by tool class, not by a risk score.** No model, no rules DSL, no
11,651 tests.

### 4.6 The five products, one table

| Product | Levels | Where the picker is | Scope | Classifier? | Hard floor? |
| --- | --- | --- | --- | --- | --- |
| LM Studio Bionic | Disabled, Manual review, Auto review, Allow all | composer menu | shell only; MCP tools use per-tool grants | yes (Judge + Reviewer) | yes — `too_destructive` never runs |
| Claude Code | Manual, acceptEdits, Plan, Auto, dontAsk, Bypass | Shift+Tab / send-button selector | all tools | yes (auto mode) | yes — critical paths, ask rules, deny rules |
| Cursor | Auto-review, Allowlist, Run Everything | Settings > Agents | shell, MCP, fetch | yes | yes — deletion, browser, external-file protection |
| Cline | 9 checkboxes + YOLO | settings panel | per action type | no (model self-tags) | no |
| OpenCode | allow/ask/deny per key, plus `--auto` | config file / TUI palette | 15 keys | no | yes — `deny` survives `--auto` |
| Codex CLI | 3 sandbox × 4 approval | flags / `config.toml` | all tools | optional (`approvals_reviewer`) | yes — protected paths, network off |

**Everyone converged on the same shape:** three user-visible levels; an optional classifier
at the middle level; a floor no level crosses; and, in four of five, a second, orthogonal
sandbox dial.

---

## 5. What this means against Hearthscale's actual code

Facts from the sibling digest `codebase-permissions.md` and from a direct read of the repo:

- **A four-level picker already exists in the design system and is not wired up.**
  `packages/ui/src/Composer.tsx:19-27`:

  ```ts
  export type AgentPermissionMode = 'manual' | 'auto' | 'trusted' | 'bypass';

  /** What each mode means, said where the choice is made. */
  const PERMISSION_MODES: { mode: AgentPermissionMode; label: string; note: string }[] = [
    { mode: 'manual', label: 'Manual', note: 'Approve every tool call before it runs.' },
    { mode: 'auto', label: 'Auto', note: 'Reads freely; asks before it changes anything.' },
    { mode: 'trusted', label: 'Trusted', note: 'Acts on its own; only shell commands still ask.' },
    { mode: 'bypass', label: 'Bypass', note: 'Never asks — including before running commands.' },
  ];
  ```

  The `ComposerProps.permission?: ComposerPermissionControl | null` slot carries
  `{ mode, onModeChange, disabledReason }`, and `disabledReason` is documented as "Set when
  the loaded model cannot call tools; the control says so and locks."
  **The shipped desktop does not use any of it:**
  `apps/desktop/src/renderer/src/shell/ChatView.tsx:1334` defines its own local `Composer`
  with no `permission` prop, and no file in the repo passes `permission=`. Under principle 2
  (no dead code) the `packages/ui` control is either wired in this slice or deleted.
- **Canon is two-state plus one skip.** `PLATFORM.md` §4.4: "the model is two-state, with
  one skip". §17 records the reversal: "Not adopted: approvals are two-state with one skip."
  `SOMEDAY.md` parks the classifier: "An automatic approval classifier … is the way to make
  the middle ground safe. *Trigger:* a local model small enough to run beside the chat model
  and good enough to be trusted with it."
- **State today:** `trust.json` is `TrustState { global: boolean; apps: string[] }`
  (`packages/contract/src/platform.ts:52-56`), written through `PUT /trust`, read live by
  `TrustStore.skipCovers(appId)` = `global || apps.includes(appId)`.
- **The ladder** (`packages/platform/src/consent.ts:153-233`), in order: deny-write →
  deny-read → connector tools (always run) → silent reads → enforced bash (sandbox tier) →
  durable grant → skip → ask. The level belongs at step 7, where `skipCovers` is today.
- **Hearthscale already owns a Shell Judge.** The sandbox's **quiet tier** (§9) — reads
  everywhere except the deny-read set, writes only session temp and `app-data/<id>/`, no
  network, 10 s wall deadline — is the deterministic first stage Bionic built from scratch,
  and it is enforcement rather than analysis, so it cannot be talked past. It exists only
  where the OS supports it; on Windows without enforcement there is no quiet tier and
  `bash` asks on every call, labelled "unsandboxed".
- **Known gaps a level must not inherit:** the skip does not reach `sandbox.violation` or
  `origin.read` (finding 1); `PUT /trust` emits no event, so two panes disagree (finding 2);
  connector tools never ask at all (finding 3); "signed in" means "has any cookie"
  (finding 4).

---

## Recommendation for Hearthscale

- **Ship three levels, not four, and cut them by tool class rather than by a risk score.**
  Replace `AgentPermissionMode` with `'manual' | 'auto' | 'none'` and delete `'trusted'` and
  `'bypass'` (principle 3: no fourth state kept so old copy still reads). Proposed copy in
  the existing `PERMISSION_MODES` shape:
  - **Manual** — "Approve every change, command and outbound call."
  - **Auto approve** — "Answers the ordinary cards for you, and keeps the record. Still asks
    for anything it has never seen."
  - **No checks** — "Nothing asks. Deletes and outbound calls run without a word."
  Codex's legacy `suggest / auto-edit / full-auto` proves a class-cut ladder needs no model,
  no rules DSL and no 11,651 tests. Hearthscale's ladder is already cut that way
  (mutating / outbound / silent), so the level is a one-line change at step 7 of
  `consent.ts` plus the seams in the next bullet.
- **Exact semantics per capability.**
  - *Manual*: today's behaviour, unchanged.
  - *Auto approve* — **file writes**: silent inside a folder the user already granted or the
    session's own files, recorded as a `consent` entry with a new `by: 'level'`; a write to
    a **new** root still raises the `root` ask once, and the answer mints the grant, so the
    picker never invents a root the user has not seen. **Shell**: silent only when the
    sandbox quiet tier passed it (step 5 today); an **unsandboxed** `bash` still asks, with
    the existing "unsandboxed" label, because the quiet tier is Hearthscale's Shell Judge
    and without it nothing sits between the model and the disk. **Network / connector
    tools**: silent once the connector is attached, but the two canon cards survive — the
    first use of a tool name and a changed tool description (§8). **Website access**
    (`origin.read`): still asks once per origin, because that card is the only brake on
    "the app that holds the browser slot reads your mail" (§7.11) and one card per origin is
    not fatigue.
  - *No checks*: all of the above runs silently; the floor below still holds.
- **Keep a floor that no level crosses, and print it on the picker.** Copy Bionic's
  `too_destructive` and Claude Code's published *"Actions no mode auto-approves"* list. The
  floor is already canon: the deny-write list (data root, apps folder), the deny-read set
  (`.ssh`, `.aws`, `.gnupg`, keychains, browser profile folders), schema failures,
  quarantined apps, and the `confine` root check. Add one line under **No checks**: "The
  protected folders and the platform's own files are never writable, at any level." Do
  **not** let `none` silence the deny-read ask — that set is §4.6 adversary 3's only
  barrier, and silencing it is a threat-model amendment, not a UI change.
- **Make the level *be* the skip, not a thing beside it.** `TrustState` becomes
  `{ level: Level; apps: Record<string, Level> }`; `skipCovers(appId)` becomes
  `levelFor(appId)`, returning the app's level when set and the global one otherwise. A
  per-app entry may only be **at or above** the global level for the app it names — that is
  exactly the per-app skip the product already sells, and it keeps the settings page's shape
  (D12: "The global skip toggle stays above the groups; each app's skip is in its group").
  The composer picker sets the **session's** level, initialised from the app's level;
  raising it in the composer offers "Remember for <app>" once, which writes the per-app
  level and one `authority.jsonl` line with the label the user saw.
- **Add the `trust/changed` event before the picker, not after.** Finding 2: `PUT /trust`
  emits nothing, so two surfaces — and two panes on one surface — already disagree about the
  skip. A three-way picker in the composer makes that disagreement visible on every message.
  One new member of the event union at `platform.ts:405-432` fixes the picker, the settings
  page and the second surface at once.
- **Do not build a classifier now.** `SOMEDAY.md` already gates it on "a local model small
  enough to run beside the chat model". Bionic's own numbers say the deterministic half
  clears 82% and the model call handles the remaining 18%; Hearthscale's deterministic half
  is the sandbox quiet tier and it already exists. Spend the slice on the level, the event
  and the floor; revisit the reviewer when `hearthd` can host a small judge beside the chat
  model. If it ever lands, take three rules from Bionic verbatim: reject unknown AST shapes,
  reject every environment-variable assignment, and **never tell the model that a command
  was rejected**.

## Open questions

1. **Does the picker replace the skip, or sit beside it?** Canon §2 rule 2 and §4.4 both say
   "two-state, with one skip"; §17 records "never auto-approve unsandboxed bash" as a
   *reversal*. A three-way picker needs §2, §4.4, §17, D12 and the noun budget amended and
   dated, or it is a decision made in code.
2. **Does "No checks" silence the deny-read ask?** Today deny-read sits *above* the skip in
   the ladder. If it stays above, "No checks" is not literally true on a machine with `.ssh`
   in it; if it moves below, the remote surface gains a path to the keychain folder that
   §4.6 says it never has.
3. **On Windows without sandbox enforcement, may "Auto approve" run `bash` silently?** If
   yes, "auto" and "no checks" are the same thing for the shell on the platform most users
   are on. If no, the middle level is worth much less on Windows, and the picker must say so
   beside the mode rather than in a doc.
4. **Do connector tools come under the gate?** Today `consent.ts:170` returns
   `{ run: true, by: 'grant' }` for every connector tool, which is the whole browser. Until
   that changes, no level means anything for MCP — and on Windows `canFenceConnectors()` is
   false, so a third-party connector has neither a fence nor a card.
5. **Is the level per session, per app, or global — and which wins?** The three candidates
   (session-only like Claude Code's Plan; remembered per app like Claude Code Desktop's
   per-folder memory; global like Cursor) produce three different products.
6. **What is the default level for a fresh install?** Claude Code ships `auto` on paid plans
   and Cursor marks Auto-review "Recommended"; Bionic does not publish a default. Shipping
   Manual by default is the safe answer and also the one that trains users to set "No
   checks" once and never look again — the exact hazard §4.4 names.
7. **What replaces the word "signed in" on the origin card?** Finding 4: it means "has any
   cookie". Under "Auto approve" that card is one of the few still asking, so its wording
   carries more weight than it does today.
8. **Should Bionic's "Disabled" level exist here?** All four products with a picker have
   three levels plus, in Bionic only, an off switch that removes the shell tool entirely.
   `packages/ui`'s comment already answers no — "There is no 'off': the harness is the only
   way the product answers now" — but that is a design-system assertion, not a dated
   decision.
