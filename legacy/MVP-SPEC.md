# Hearthscale — MVP Spec

**Goal:** in three weeks, a stranger with a GPU box runs one command and gets a
working `https://<name>.hearthscale.com/v1` endpoint they can point Cursor, Open
WebUI, or a phone app at. Nothing else matters until that works.

---

## 1. The product in one screen

```
$ curl -fsSL https://hearthscale.com/install | sh

  Hearthscale
  ✓ found Ollama on localhost:11434 (llama3.1:70b, qwen2.5-coder:32b)
  ✓ connected to relay (fra1, 21ms)
  ✓ endpoint live

  https://simon-desktop.hearthscale.com/v1
  key: hs_live_9f3a...  (hearth keys)

  Your local AI is online. Ctrl-C to take it offline.
```

Then, from anywhere:

```bash
curl https://simon-desktop.hearthscale.com/v1/chat/completions \
  -H "Authorization: Bearer hs_live_9f3a..." \
  -d '{"model":"llama3.1:70b","messages":[{"role":"user","content":"hi"}]}'
```

If it does not fit on that screen, it is not the MVP.

### The second install path: one prompt

Regulated-industry buyers reach us through an engineer who already lives in an
AI coding agent. Ship an MCP server + Claude Code skill so the whole setup is:

> "Bring my local model online with Hearthscale."

The agent installs the binary, runs `hearth up`, and writes the endpoint into the
user's `.env`. This costs a day and doubles the surface area of the one-liner.

---

## 2. Architecture

```
┌──────────────────┐        outbound WSS         ┌──────────────────┐
│  hearth agent    │ ──────── (no inbound) ─────▶│   relay/edge     │
│  (user machine)  │                             │  *.hearthscale   │
│                  │◀──── multiplexed streams ───│      .com        │
│  ▼ localhost     │                             └────────┬─────────┘
│  Ollama / LM     │                                      │ HTTPS
│  Studio / vLLM   │                              ┌───────▼────────┐
└──────────────────┘                              │ Cursor, phone, │
                                                  │ Open WebUI, CI │
┌──────────────────┐                              └────────────────┘
│  control plane   │  accounts, keys, node registry, dashboard
│  + Postgres      │
└──────────────────┘
```

**Why outbound-only:** the agent dials out. No port forwarding, no inbound
firewall rule, no static IP, works behind corporate NAT and hotel wifi. This is
the entire reason the thing feels like one click.

### Components

| Component | Stack | Why |
|---|---|---|
| `hearth` agent | Go, single static binary | Cross-compiles to mac/win/linux with zero runtime deps. Curl-installable. |
| Relay / edge | Go, on Fly.io (multi-region) | Terminates TLS, routes by subdomain to the right agent stream. |
| Control plane | Go or Next.js API routes | Accounts, API keys, node registry, endpoint slugs. |
| Dashboard | Next.js, deployed on Vercel/Cloudflare | Status, endpoint URL, key management, connected machines. |
| DB | Postgres (Neon or PlanetScale) | Boring. A PlanetScale MCP is already wired into this workspace. |
| Certs | Let's Encrypt wildcard `*.hearthscale.com`, DNS-01 | One cert covers every user subdomain. |

### Agent responsibilities

1. **Detect** a local runtime by probing known ports: Ollama (`11434`),
   LM Studio (`1234`), llama.cpp server (`8080`), vLLM (`8000`). First hit wins;
   `--upstream` overrides.
2. **Offer to install** Ollama + pull a default model if nothing is found. A
   machine with no model is still a valid install — do not dead-end it.
3. **Dial** the relay over WSS, authenticate with the device token, register the
   models it can serve.
4. **Proxy** requests from the relay to the local runtime, streaming SSE back
   without buffering (streaming is table stakes for chat UIs).
5. **Reconnect** with backoff. Survive sleep/wake, wifi changes, IP changes.
6. **Run as a service** — `hearth service install` registers launchd / systemd /
   Windows Service so it survives reboot. This is what makes it real rather than
   a demo.

### Relay responsibilities

- Wildcard TLS termination, route `<slug>.hearthscale.com` → the agent stream
  registered for `slug`.
- Enforce bearer key auth before touching the tunnel. Reject unauthenticated by
  default — never expose an open model to the internet by accident.
- 502 with a useful body when the node is offline ("this endpoint's machine is
  asleep"), not a blank nginx error.
- Per-key rate limits. Basic request counters for the dashboard.
- **No prompt/response body logging.** Metadata only: timestamp, key id, model,
  token counts, latency, status.

---

## 3. Scope

### In (MVP)

- `hearth up` / `hearth down` / `hearth status` / `hearth keys`
- One-line install for macOS (arm64/amd64), Linux (amd64/arm64), Windows (PowerShell one-liner)
- Auto-detect Ollama, LM Studio, llama.cpp, vLLM
- Stable per-machine subdomain + HTTPS endpoint
- OpenAI-compatible passthrough: `/v1/chat/completions`, `/v1/completions`,
  `/v1/embeddings`, `/v1/models` — including SSE streaming
- Bearer key auth, keys creatable/revocable from CLI and dashboard
- Dashboard: sign in, see machines, online/offline, endpoint URL, keys, request count
- Run-as-service on all three OSes
- Landing page with downloads + docs
- MCP server / Claude Code skill for the "one prompt" install

### Out (deliberately)

- The router (multi-node load balancing, model fallback, frontier spillover) — product two
- Teams, SSO, SCIM, RBAC, audit export — the first enterprise conversation defines these, not us
- Self-hosted relay — the enterprise upsell, but not until a buyer asks
- Billing — MVP is free, we want nodes
- Fine-tuning, model management UI, a chat UI of our own
- End-to-end encryption where the relay can't see plaintext (see §6)

---

## 4. Three-week plan

### Week 1 — the tunnel works

- Agent skeleton: detect runtime, dial relay over WSS, register.
- Relay: wildcard cert, subdomain routing, stream multiplexing, key auth.
- End-to-end: hardcoded account, one machine, `curl` a chat completion from
  outside the network and get a streamed response.
- **Done when:** a completion streams from a laptop on cellular to a desktop at
  home, with the desktop's firewall untouched.

### Week 2 — it's a product, not a demo

- Accounts + Postgres + device pairing (`hearth login` → browser → token).
- Key management (create/revoke, CLI + dashboard).
- `hearth service install` on macOS/Linux/Windows; reconnect-on-wake.
- Dashboard v1: machines, status, endpoint, keys, request counts.
- Installer script + signed release binaries in GitHub Releases.
- **Done when:** you can wipe a machine, run the one-liner, and be online in
  under 60 seconds without reading docs.

### Week 3 — strangers can use it

- Landing page live on hearthscale.com with downloads and a 6-line quickstart.
- Docs: connect Cursor / Continue / Open WebUI / a phone app — with real config snippets.
- MCP server + Claude Code skill.
- Error states that explain themselves (node offline, no model found, bad key,
  model not loaded).
- Basic telemetry: installs, activations, nodes online, requests/day.
- **Done when:** 10 people who are not us have a node online and at least one has
  used it for a week without touching support.

---

## 5. Success metrics for the MVP

| Metric | Target by end of week 3 |
|---|---|
| Time from `curl` to first successful request | < 60s, unattended |
| Install → activation (endpoint served ≥1 request) | > 60% |
| Nodes online after 7 days (retention) | > 40% |
| Nodes online, total | 25 |
| Companies (≥2 nodes on one account) | 3 |

The number that matters for the YC application is **nodes online**, and after it,
**week-2 retention**. A node that survives a reboot is a real user.

---

## 6. Honest risks

**The relay sees plaintext.** In the MVP the relay terminates TLS, so prompts
pass through our memory. For a pitch aimed at regulated industries that is the
first question we'll be asked. Position it correctly: zero retention, no body
logging, and the roadmap is (a) self-hosted relay as a single container — likely
the enterprise SKU — and (b) an end-to-end mode where the client holds the key.
Do not claim end-to-end privacy before it exists.

**Bandwidth costs are real.** Streaming tokens through a relay is cheap;
embeddings over large documents is not. Watch egress from day one. Direct
peer-to-peer with relay fallback (the Tailscale model) is the eventual fix.

**Home GPUs are unreliable infra.** Consumer machines sleep, lose wifi, get shut
down. Handle it gracefully in the product and be honest in the pitch: the
business buyer has a workstation or a server, not a gaming rig.

**Competition can eat this.** Ollama could ship a tunnel; Tailscale could ship an
AI endpoint. Our defence is being the specific, obvious, best-in-class answer for
this one job before either of them cares — and then owning the routing layer that
sits on top.

**"Just use Tailscale."** True for the top 5% of engineers, and irrelevant to
everyone else. The answer isn't an argument, it's the 60-second demo.

---

## 7. Open questions

1. Free tier limits — unlimited during MVP, or capped at 1 node to force the
   business conversation early? (Recommendation: unlimited. Get nodes.)
2. Do we require an account at install, or allow an anonymous ephemeral endpoint
   first and prompt for signup at the stable-URL moment? (Recommendation:
   anonymous first — it protects the 60-second number.)
3. Subdomain naming: machine hostname, user-chosen, or random-friendly?
4. Which regulated vertical do we chase first for design partners — the pitch
   sharpens enormously once it's one industry.
