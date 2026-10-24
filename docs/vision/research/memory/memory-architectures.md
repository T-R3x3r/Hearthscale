# Long-term memory architectures for AI agents, and how they run locally (state as of 2026-10-22)

Scope note: compiled 2026-10-22. Vendor benchmark numbers are self-reported unless marked otherwise; several are disputed (see Q3). Dates are given for anything older than 2026. Hearthscale repo facts come from reading the repo read-only (paths given as sources).

## Q1. Open systems and libraries: how each stores and retrieves, and what backend it uses

### Takeaway

The field has converged on three ingredients — an immutable log of raw episodes, LLM-extracted atomic facts with time stamps, and hybrid retrieval (vector + keyword + entity/graph signals) — but disagrees on whether the graph needs a graph database. The strongest 2026 results come from systems that keep episodes, never destructively overwrite (add-only or bi-temporal invalidation), and fuse several retrieval signals; dedicated graph DBs (Neo4j, FalkorDB) are a server-side choice, and the one embeddable graph DB (Kuzu) was archived in October 2025.

### Cited Findings

**Mem0 (open source + hosted)**

- 2025 paper (arXiv 2504.19413, 28 Apr 2025): Mem0 "dynamically extracts, consolidates, and retrieves salient information"; graph variant ~2% higher than base; on LoCoMo 26% relative improvement over OpenAI memory (LLM-judge), 91% lower p95 latency and >90% token savings vs full context — [arXiv 2504.19413](https://arxiv.org/abs/2504.19413)
- 2026 algorithm (post dated 16 Apr 2026): extraction "collapses to one LLM call that only adds" — nothing overwritten or deleted, history preserved, ~2x faster extraction; entity linking ties mentions of the same person/place/concept; multi-signal retrieval scores semantic, keyword and entity signals in parallel and fuses them; time classification at write time with ranking that favors current facts; recency decay runs fire-and-forget (+1 ms median) — [Mem0 research](https://mem0.ai/research)
- Self-reported 2026 numbers: LoCoMo 92.5 (1,540 q, 6,956 mean tokens/query, p50 0.88 s), LongMemEval 94.4 (6.8K tokens, 1.09 s), BEAM-1M 64.1%, BEAM-10M 48.6% (~6.7–6.9K tokens, ~1 s); prior algorithm 71.4 LoCoMo / 67.8 LongMemEval — [Mem0 benchmarks 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)
- Graph backends (OSS docs): Neo4j, Memgraph, Neptune Analytics/DB, Kuzu (embedded). Vectors go to the configured vector store; nodes/edges to the graph; search does vector similarity first then follows connected nodes to boost/filter. Hosted platform replaced external graph DBs with "native, built-in Graph Memory" whose connections are inferred from co-occurrence rather than typed relations (docs contradict each other across OSS/hosted) — [Mem0 graph memory docs](https://docs.mem0.ai/open-source/features/graph-memory); [Mem0 platform graph memory](https://docs.mem0.ai/platform/features/graph-memory)

**Zep / Graphiti (temporal knowledge graph)**

- Paper (arXiv 2501.13956, 20 Jan 2025): DMR 94.8% vs MemGPT 93.4%; LongMemEval accuracy up to +18.5%; 90% lower response latency vs baselines — [arXiv 2501.13956](https://arxiv.org/abs/2501.13956)
- Data model: Episodes (raw input, kept as provenance for derived facts); entity nodes with summaries that update over time; fact edges (Entity→Relationship→Entity) each with a validity window; custom ontology via Pydantic types or learned; communities. Old facts are invalidated, not deleted; queries can target current state or any past point — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md)
- Bi-temporal: `valid_at`/`invalid_at` (real-world time) and `created_at`/`expired_at` (system time); on contradiction the edge that occurred earlier in the real world (by `valid_at`) is expired — [Graphiti temporal model docs](https://mintlify.com/getzep/graphiti/concepts/temporal-model)
- Retrieval: hybrid semantic embeddings + BM25 + graph traversal, rerank by graph distance or cross-encoder; "sub-second" self-hosted, "sub-200ms" for managed Zep — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md)
- Backends: Neo4j 5.26, FalkorDB 1.1.2 (plus embedded "FalkorDB Lite", Python 3.12+), Amazon Neptune (+OpenSearch for full text); Kuzu 0.11.2 deprecated with a DeprecationWarning. Hosted Zep runs a proprietary "Context Graph Engine" — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md); [Zep blog](https://blog.getzep.com/beyond-static-knowledge-graphs/)
- Local models: Ollama via OpenAI-compatible client (example `deepseek-r1:7b` + `nomic-embed-text` 768-d); README warns non-structured-output services "may produce incorrect schemas and ingestion failures, especially with smaller models" — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md)
- LongMemEval_S: Zep 71.2% (gpt-4o), vs full-context gpt-4o 60.2% — [Mastra leaderboard](https://mastra.ai/research/observational-memory)

**Letta (formerly MemGPT)**

- Sleep-time agents (21 Apr 2025): a primary agent talks to the user and searches history/archival memory but cannot edit its in-context memory blocks; a sleep-time agent edits the blocks asynchronously; the two can use different models (fast primary, larger slower sleep-time) — [Letta blog](https://www.letta.com/blog/sleep-time-compute)
- Sleep-time compute paper (arXiv 2504.13171, 17 Apr 2025): ~5x less test-time compute for the same accuracy on Stateful GSM-Symbolic/AIME; up to +13%/+18% accuracy by scaling sleep-time compute; 2.5x lower average cost per query when amortized across related queries — [arXiv 2504.13171](https://arxiv.org/abs/2504.13171)
- Filesystem agent on LoCoMo (12 Aug 2025): 74.0% with GPT-4o-mini using only grep, semantic search_files, open/close — vs Mem0's reported 68.5% for its best graph variant; argument: agents are good at file tools (well represented in training), and an agent's ability to iterate queries matters more than the retrieval mechanism — [Letta blog](https://www.letta.com/blog/benchmarking-ai-agent-memory)
- Context Repositories (12 Feb 2026): Letta Code memory rebuilt as git-backed files with YAML frontmatter; file tree always in the system prompt; `system/` files always fully loaded; others loaded when relevant (progressive disclosure); background "sleep-time" reflection works in a git worktree and merges back; "defragmentation" splits/merges files into 15–25 focused files; git worktrees allow concurrent memory-writing subagents — [Letta blog](https://www.letta.com/blog/context-repositories); [Letta MemFS docs](https://docs.letta.com/concepts/memfs)

**Cognee**

- v1.6.1 (24 Sep 2026): operations `remember`, `recall` (auto-routed or chosen strategy across graph, vector, code context), `improve` (enrich, apply feedback, bridge session knowledge into the graph), `forget`. Since 1.0 can run entirely on Postgres (relational + PGVector + graph state; Postgres-as-graph is a "demo feature"). With no LLM key, extraction uses a local GLiNER model and a local embedding model. Self-reported BEAM: 0.79 at 100K tokens, 0.67 at 10M — [Cognee README](https://raw.githubusercontent.com/topoteretes/cognee/main/README.md)

**Microsoft GraphRAG and LazyGraphRAG**

- GraphRAG indexing uses an LLM to extract entities/relations, an LLM to summarize every entity/relation, community detection, and an LLM to summarize every community. LazyGraphRAG (25 Nov 2024) skips LLM summarization at index time (NLP noun-phrase extraction + co-occurrence graph + communities), so indexing cost is "identical to vector RAG and 0.1% of the costs of full GraphRAG"; global-query quality comparable to GraphRAG Global Search at >700x lower query cost — [Microsoft Research](https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/)

**LightRAG (HKU)**

- Defaults: JSON KV + NanoVectorDB + NetworkX + JSON doc status ("not for production"); PostgreSQL recommended for production (all four storage types), MongoDB/OpenSearch alternatives, Milvus/Qdrant vectors, Neo4j/Memgraph graph. Modes: local, global, hybrid, naive, mix (default, best). Extraction runs on every chunk; for local use "Qwen3-30B-A3B-Instruct" is the "reasonable minimum", and models under ~50 tok/s may time out; reranker (bge-reranker-v2-m3) adds 1–2 s; latest news 2026.07 — [LightRAG README](https://raw.githubusercontent.com/HKUDS/LightRAG/main/README.md)

**HippoRAG 2** (ICML 2025): builds on Personalized PageRank over a knowledge graph, with deeper passage integration; +7% on associative memory over the state-of-the-art embedding model, beats standard RAG on factual, sense-making and associative tasks — [arXiv 2502.14802](https://arxiv.org/abs/2502.14802)

**A-MEM** (NeurIPS 2025): Zettelkasten-style notes with LLM-generated context descriptions, keywords and tags; links to similar historical memories; new memories can update attributes of old ones ("memory evolution") — [arXiv 2502.12110](https://arxiv.org/abs/2502.12110)

**MemOS** (MemTensor, v4 Dec 2025): memory as an OS resource unifying plaintext, activation (KV-cache) and parametric memory; the "MemCube" unit carries content plus provenance and versioning metadata — [arXiv 2507.03724](https://arxiv.org/abs/2507.03724)

**Memobase**: per-user profile of structured slots (topic/sub_topic/content) plus an event timeline; chats buffer per user and flush at ~1024 tokens, ~1 h idle, or manually; FastAPI + Postgres + Redis; profile/timeline access "under 100ms" by SQL; `context` search 500–1000 ms (embedding-dependent); v0.0.40 fixed LLM calls per flush at 3 (−40–50% tokens) — [Memobase README](https://raw.githubusercontent.com/memodb-io/memobase/main/readme.md). Hindsight's paper cites 75.78% LoCoMo as the "strongest prior open system" — [arXiv 2512.12818](https://arxiv.org/abs/2512.12818)

**Supermemory**: May 2026 report claims 97% "Recall@20 with aggregation" on LongMemEval-S, set beside Zep 71.2% and full context 60.2% — but those two are answer-accuracy numbers, so the comparison mixes metrics — [Supermemory research](https://supermemory.ai/research.md). Answer accuracy on Mastra's leaderboard: 81.6% (gpt-4o), 84.6% (gpt-5), 85.2% (gemini-3-pro) — [Mastra](https://mastra.ai/research/observational-memory)

**Important 2025–2026 entrants**

- **Mastra Observational Memory** (Feb 2026): no retrieval at all. An Observer turns raw messages past a token threshold into dated, prioritized (🔴🟡🟢) bullet notes that replace them; a Reflector condenses observations past a second threshold, dropping superseded details. Context = observations + recent messages; append-only prefix gives high prompt-cache hits (4–10x cost cut claimed); 3–6x compression on text (~6x in LongMemEval), ~30k average context. LongMemEval_S: 94.87% (gpt-5-mini), 93.27% (gemini-3-pro), 89.20% (gemini-3-flash), 84.23% (gpt-4o, above the 82.4% gpt-4o oracle); observer/reflector ran on gemini-2.5-flash — [Mastra research](https://mastra.ai/research/observational-memory)
- **Hindsight** (Vectorize, arXiv 2512.12818, 14 Dec 2025): four networks — world facts, agent experiences, synthesized entity summaries, evolving beliefs — with `retain`/`recall`/`reflect`; temporal, entity-aware layer. With an open 20B model, accuracy rises from 39% (full context, same backbone) to 83.6%; larger backbone 91.4% LongMemEval, 89.61% LoCoMo — [arXiv 2512.12818](https://arxiv.org/abs/2512.12818). Mastra lists Hindsight at 89.0% with GPT-OSS 120B and 83.6% with GPT-OSS 20B — [Mastra](https://mastra.ai/research/observational-memory). A site banner (Oct 2026) claims "Hindsight Memlake" serves 100M memories at <100 ms p99 on object storage (unverified) — [Hindsight blog](https://hindsight.vectorize.io/blog/2026/09/28/meta-muse-agent-memory)
- **EverMemOS** 92.3% LoCoMo and 82% LongMemEval-S (subset, self-reported); ByteRover, ZeroMemory, Dakera, Memanto also claim 88–96% on LoCoMo — [Mem0 benchmarks 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026); [Mem0 state of memory 2026](https://mem0.ai/blog/state-of-ai-agent-memory-2026)

**Embeddable graph store status**

- Kuzu's repository was archived 10 Oct 2025 (last release v0.11.3), reportedly after Apple acquired the company; LadybugDB (MIT, Cypher) is the community fork; migration requires separate handling of packages, APIs, extensions and data files — [OneUptime](https://oneuptime.com/blog/post/2026-08-12-kuzu-archived-pin-0-11-3-fork-or-migrate/view); [DBDB LadybugDB](https://dbdb.io/db/ladybugdb)

### Inferences

- Backend summary: graph DB servers (Neo4j/FalkorDB/Neptune/Memgraph) — Graphiti, Mem0 graph (OSS), LightRAG production, Cognee optional; Postgres-everything — Cognee 1.0+, LightRAG production, Memobase; files — Letta Code (git + Markdown), Anthropic memory tool, Claude Code; in-context text only — Mastra OM. No leading open system depends on an embeddable graph DB any more (Kuzu deprecated in Graphiti, archived upstream).
- The best-scoring designs share: (1) raw episodes retained, (2) atomic, dated facts, (3) non-destructive updates, (4) fused multi-signal retrieval or a compact always-in-context log, (5) asynchronous ("sleep-time") consolidation.
- Graph structure helps mostly through entity linking and temporal validity, which can be stored as relational tables; typed graph traversal with a graph DB has not been shown to beat simpler designs on personal-memory benchmarks (Zep 71.2% vs RAG topK20 80.05% vs OM 84.23% on gpt-4o).

### Gaps

- LangMem (LangChain) was not researched in this session; no 2026 data on it.
- Mem0 OSS default vector store and its history store were not verified here.
- Letta server's own storage backend (Postgres/SQLite) was not verified here.
- MemOS's LoCoMo claims were not visible in the abstract.

## Q2. Lab approaches: Anthropic, OpenAI, Google, Meta, Apple, Microsoft

### Takeaway

The labs mostly chose plain text over vector stores for the always-on part of memory: a short, human-readable, editable profile/topic list injected into every prompt, plus on-demand search over past chats as a tool with citations. Background consolidation ("dreaming", sleep-time) became standard in 2026. Editable, visible memory (Claude, Meta Muse) contrasts with opaque memory (OpenAI Dots).

### Cited Findings

**Anthropic**

- Memory tool (29 Sep 2025): file-based, client-side; Claude creates, reads, updates and deletes files in a memory directory that persists across conversations; the developer owns the storage backend. Memory tool + context editing improved an internal agentic-search eval by 39% (context editing alone 29%); in a 100-turn web-search eval, context editing cut token use by 84% — [Claude blog](https://claude.com/blog/context-management)
- Claude app memory (2026 help page): memory saved as "individual topics as you chat", not after-the-fact summaries; automatic or on request; each project has its own memory; inside a project Claude uses that project's memory plus account memory, never other projects'; past-chat search is RAG exposed as visible tool calls with citations to source chats and never crosses project boundaries; sensitive topics (health, religion, politics) off by default; never stores government IDs, criminal history, financial account numbers, immigration status; deleting a chat does not delete memories derived from it; legacy design was a summary refreshed ~every 24 h — [Claude help center](https://support.claude.com/en/articles/11817273-use-claudes-chat-search-and-memory-to-build-on-previous-context)
- Claude Code: CLAUDE.md instructions + "Auto Memory" (MEMORY.md index plus topic files) + "Auto Dream" background consolidation reported to trigger after >24 h and ≥5 sessions (orient, gather signal, consolidate, prune, index under a hard ceiling); sources are third-party/reverse-engineered (Mar–Apr 2026) — [Tessl](https://tessl.io/blog/anthropic-tests-auto-dream-to-clean-up-claudes-memory/); [wmedia](https://wmedia.es/en/tips/claude-code-auto-dream-memory-consolidation)

**OpenAI**

- Saved memories (2024) and chat-history reference (10 Apr 2025) — [TechCrunch](https://techcrunch.com/2025/04/10/openai-updates-chatgpt-to-reference-your-other-chats/)
- Reverse engineering (Dec 2025, Manthan Gupta, unverified by OpenAI): no vector DB or RAG over history; four layers — session metadata, explicit long-term user facts (33 listed in his case), lightweight summaries of recent conversations, sliding window of current messages — [Digit](https://www.digit.in/features/general/how-chatgpt-memory-works-without-rag-indian-guy-unravels-the-secret-in-amazing-detail.html); [GIGAZINE](https://www.gigazine.net/gsc_news/en/20251226-reverse-engineered-chatgpt-memory-system)
- "Dreaming V3" (4 Jun 2026): memory built automatically from chat history; a readable "Memory summary" page users can edit/erase; memories update with time (a planned trip becomes a completed one); OpenAI's own comparison: factual recall about the user 41.5% (2024 saved memories) → 82.8% (2026), state-over-time 75.1%; the feature's server load was cut to one-fifth before Free rollout — [GIGAZINE](https://gigazine.net/gsc_news/en/20260605-chatgpt-memory-dreaming-v3); [Let's Data Science](https://letsdatascience.com/news/openai-upgrades-chatgpt-memory-architecture-for-fresher-pers-b26b51d5)
- Dots (2026, persistent cloud agent): memory "initially draws from your existing ChatGPT memory" and can cite outdated context until current sources are connected; no editable memory interface — [MindStudio](https://www.mindstudio.ai/blog/openai-dots-vs-meta-muse/). Per a commentary quoting Dots' FAQ, users cannot view/delete/edit individual memories; removing knowledge means deleting the Dot; background research saves "private notes" — [Towards AI](https://pub.towardsai.net/the-memory-problem-openais-dots-makes-impossible-to-ignore-525e93363d64) (secondary, unverified)

**Google**

- Gemini Personal Intelligence (Jan 2026): explicit "Saved Info" list plus passive retrieval from connected Google apps (Gmail, Photos, Search) at query time; Google calls the core problem "context packing" (choosing what personal data is relevant without flooding the model); off by default — [DataCamp](https://www.datacamp.com/blog/gemini-personal-intelligence) (secondary)

**Meta**

- Muse (2026): visible, editable "soul" file (persona) and "memory file (facts, preferences, and commitments)"; a "heartbeat" checks Google Docs and email about every 30 min — [MindStudio](https://www.mindstudio.ai/blog/openai-dots-vs-meta-muse/). Muse Wonder models reportedly add "Active Memory" across weeks/months, claimed to beat OpenAI/Anthropic on internal memory benchmarks — [YourStory](https://yourstory.com/ai-story/muse-wonder-meta-ai-race-frontier-models) (secondary). WIRED-based report: Muse builds contact pages about people from memory — [Let's Data Science](https://letsdatascience.com/news/meta-muse-creates-profiles-of-users-contacts-15585c25)

**Apple / Microsoft (local indexing)** — see Q5.

### Inferences

- The lab pattern is two-tier: (1) a small curated profile always in context (topics, saved memories, soul/memory file, memory summary) — cheap, cacheable, inspectable; (2) retrieval over raw history only when needed, as a visible tool call with citations. Neither tier requires a graph DB.
- Visible and editable memory is the norm for trust (Claude topics, ChatGPT memory summary, Muse files); Dots is the exception and draws criticism for it.
- Staleness is the failure every lab names (ChatGPT's Singapore trip, Dots' outdated context) and the main thing 2026 rebuilds target.

### Gaps

- No primary OpenAI or Google architecture documents were found; Anthropic has not published why it chose files over vectors beyond what files enable.
- Meta's Muse memory backend and "Active Memory" details are unpublished; OpenAI Dots' launch date was not confirmed from a primary source.

## Q3. Benchmarks and evidence: which designs win, at what cost, and how they fail

### Takeaway

On LongMemEval (the most-used benchmark), well-engineered memory beats stuffing the full history into context by 20–35 points at a fraction of the tokens; compressed always-in-context logs (Mastra OM) and fact+entity+multi-signal systems (Hindsight, Mem0 2026) top the self-reported tables, while graph-first Zep trails plain top-k RAG. Agentic search over files wins the newest, hardest benchmark (LongMemEval-V2). But vendor numbers are inflated by benchmark-specific prompting, and every system measured is weak at updates, contradictions and context-appropriate disclosure.

### Cited Findings

**Benchmarks**

- LongMemEval (ICLR 2025): 500 questions, five abilities (information extraction, multi-session reasoning, temporal reasoning, knowledge updates, abstention); commercial assistants and long-context LLMs drop ~30% accuracy across sustained interactions; recommends session decomposition, fact-augmented key expansion, time-aware query expansion — [arXiv 2410.10813](https://arxiv.org/abs/2410.10813). S variant ~115K tokens/history; M variant ~500 sessions — [Mem0 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)
- LongMemEval_S leaderboard (gpt-4o answerer unless noted): full context 60.2%, Zep 71.2%, Mastra RAG topK20 80.05%, Supermemory 81.6%, oracle 82.4%, EmergenceMem Simple 82.4%, Mastra OM 84.23%; with stronger answerers Hindsight 91.4% (gemini-3-pro), OM 94.87% (gpt-5-mini) — [Mastra](https://mastra.ai/research/observational-memory)
- LoCoMo (2024): conversations average only 16–26K tokens; in 2025 a full-context baseline (~73%) beat Mem0's best (~68%); no knowledge-update questions; data-quality problems (category 5 lacks ground truth) — [Zep blog, 6 May 2025](https://www.getzep.com/blog/lies-damn-lies-statistics-is-mem0-really-sota-in-agent-memory/)
- BEAM (ICLR 2026): 100 generated conversations up to ~10M tokens, 2,000 validated questions; 1M-context models with or without RAG degrade as dialogues lengthen; the LIGHT framework (episodic long-term memory + short-term working memory + scratchpad of salient facts) gains 3.5–12.69% over the strongest baselines — [arXiv 2510.27246](https://arxiv.org/html/2510.27246v1); [ICLR 2026](https://iclr.cc/virtual/2026/poster/10006595)
- MemoryAgentBench (v4 28 Jun 2026): four competencies — accurate retrieval, test-time learning, long-range understanding, selective forgetting; no current method masters all four — [arXiv 2507.05257](https://arxiv.org/abs/2507.05257). A 2026 preprint surfaced in search (not opened; paper identity unconfirmed, possibly arXiv 2606.01435) reports single-hop conflict-resolution (FactConsolidation-SH) accuracy HippoRAG-v2 54%, BM25 48%, Mem0 18%, Zep/Graphiti 7%, and multi-hop conflict resolution ≤7% across 22 systems — [awesomepapers 2606.01435](https://awesomepapers.io/papers/2606.01435) (unverified). Another preprint (TEPA) finds last-write-wins scores 0.890 on the SH-6k split vs 0.583 for append-only memory — [arXiv 2608.07429](https://arxiv.org/pdf/2608.07429) (search snippet, unverified)
- LongMemEval-V2 (12 May 2026, work in progress): 451 questions over web-agent histories up to 500 trajectories / 115M tokens; frontier LLMs ≤14.1% without trajectory evidence; file-based "AgentRunbook-C" (trajectories as files + a coding agent in a sandbox) 72.5% vs best RAG 48.5% vs off-the-shelf coding agent 69.3%; coding-agent approaches have high latency — [arXiv 2605.12493](https://arxiv.org/abs/2605.12493)
- Other 2026 benchmarks: Locomo-Plus (beyond-factual), STATE-Bench (Microsoft, May 2026, GPT-5.1 no-memory ~30% pass^5 on travel tasks), DolphinBench (Mem0, 600 action-based tests) — [Mem0 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)

**Reproducibility**

- Zep (May 2025) said Mem0 misconfigured Zep (both speakers as "user", timestamps in text, sequential searches); corrected Zep LoCoMo 75.14% ±0.17 vs Mem0's reported 65.99% for Zep and Mem0-graph 68.44%; Zep p95 search 0.632 s vs Mem0 Graph 0.657 s and Mem0 base 0.200 s — [Zep blog](https://www.getzep.com/blog/lies-damn-lies-statistics-is-mem0-really-sota-in-agent-memory/)
- Independent harness (Maximem, 28 Jul 2026; author sells a competing product): Mem0 hosted claimed 93.4% LongMemEval (14 Apr 2026) but reproduced at 57.5% before and 73.8% after that update; the gap is attributed to 14 answer-prompt rules mapped to public question IDs, hidden chain-of-thought, and lenient judge instructions; multi-session questions are hardest for nearly all vendors — [DEV](https://dev.to/gaurav_dadhich/the-state-of-ai-memory-in-2026-claimed-vs-observed-1n94)
- Same benchmark, conflicting claims: Zep claims 94.7% LoCoMo in 2026, ByteRover's comparison gives Zep 75.1%; ZeroMemory and ByteRover both claim 96.1% — [Mem0 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)

**Costs**

- Mem0 2026: ~6.9K tokens per retrieval call vs 25K+ for full context; p50 0.88–1.09 s — [Mem0 research](https://mem0.ai/research); [Mem0 2026](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)
- Mastra OM: ~30K-token average context, 3–6x compression, prompt-cache friendly — [Mastra](https://mastra.ai/research/observational-memory)
- Ingestion time on HaluMem-Medium (minutes, whole dataset): Mem0 2,768; Mem0-Graph 2,840; MemOS 1,029; Memobase 293; Supermemory 273 — retrieval 20–140 — [HaluMem](https://arxiv.org/html/2511.03506v3)
- LazyGraphRAG indexing 0.1% of GraphRAG's cost — [Microsoft Research](https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/)

**Failure modes**

- Hallucinated/omitted memories (HaluMem, v3 Jan 2026, >1M-token contexts, ~15k memory points): extraction recall on Medium — Mem0 42.9%, Mem0-Graph 43.3%, Supermemory 41.5%, Memobase 14.6%, MemOS 74.1%; memory-update correct rate — Mem0 25.5% (omission 74.0%), Supermemory 16.4% (omission 82.5%), Zep 47.3%, MemOS 62.1%; QA correct 35–67% with 15–30% hallucinated answers. On HaluMem-Long, Mem0 extraction recall fell to 3.2% and update omission to 98.5%. Errors arise in extraction and updating and propagate to QA; authors call for "interpretable and constrained memory operation mechanisms" — [HaluMem](https://arxiv.org/html/2511.03506v3); [arXiv abs](https://arxiv.org/abs/2511.03506)
- Stale facts: ChatGPT kept recommending around a finished Singapore trip before Dreaming V3 — [GIGAZINE](https://gigazine.net/gsc_news/en/20260605-chatgpt-memory-dreaming-v3); Dots cites old ChatGPT memory — [MindStudio](https://www.mindstudio.ai/blog/openai-dots-vs-meta-muse/)
- Contradictions: conflict-preserving memory (StateFuse) ties baselines on accuracy but surfaces contradictions instead of collapsing them, gaining safer abstention and auditability — [StateFuse](https://huggingface.co/papers/2607.05844.md) (preprint)
- Privacy leaks between contexts: CIMemories (Meta FAIR, ICLR 2026) — frontier models up to 69% attribute-level violations; GPT-5 rises from 0.1% (1 task) to 9.6% (40 tasks) and 25.1% over 5 runs of the same prompt; privacy prompting makes models share everything or nothing — [arXiv 2511.14937](https://arxiv.org/abs/2511.14937). PiSAs (Jul 2026): state-of-the-art models fail to restrict information to authorized users in shared multi-user agents, including through memory — [PiSAs](https://www.alphaxiv.org/abs/2607.05318)
- Memory poisoning: MINJA (NeurIPS 2025/ICLR 2026) injects malicious records through ordinary queries only — no write access needed — which are later retrieved for another user's query; suggested defenses: memory isolation, authentication, secure memory management, prompt filtering — [arXiv 2503.03704](https://arxiv.org/abs/2503.03704)

### Inferences

- Graph vs vector vs full-context vs files: full context loses once histories exceed what fits (LongMemEval_S, BEAM); graph-first (Zep) is not better than tuned top-k RAG on personal QA; fact extraction + entity linking + fused retrieval is the best retrieval-based design; a compact always-in-context log rivals it on single-user conversation memory; agentic search over raw files is best when the question is open-ended and latency is acceptable. A layered design (profile in context + fact retrieval + agentic search over raw episodes as fallback) covers all three regimes.
- Write-time is where systems fail (HaluMem), so extraction must be constrained, cite its source span, and be re-checkable; updates must not silently drop (omission) — bi-temporal invalidation plus explicit "disputed" state is safer than overwrite.
- Disclosure control cannot be left to the model (CIMemories): scope must be enforced in retrieval code before anything reaches the prompt.
- Treat any single vendor number as ±20 points until reproduced with a fixed answerer and judge.

### Gaps

- No independent, same-harness comparison of all major systems exists; HaluMem is the closest (operation-level) but omits Letta, Hindsight, Mastra.
- The original MemoryAgentBench results table (per-system) was not retrieved.
- No benchmark tests memory built and searched entirely with small local models; all leaderboards use cloud answerers/extractors (except Hindsight's GPT-OSS 20B row).

## Q4. Running locally: embedders, small extractors, embedded stores, size of a lifetime memory

### Takeaway

Every retrieval-side component of a personal memory runs comfortably on consumer hardware and phones in 2026: a 300M embedder in <200 MB RAM, SQLite with FTS and vectors, and a few GB of vectors for a lifetime. The weak link is LLM extraction/consolidation with small models — the tools themselves warn that small models break schemas — so extraction should be grammar-constrained, batched, and scheduled on the strongest idle device.

### Cited Findings

**Embedding and rerank models**

- EmbeddingGemma-300M (paper 24 Sep 2025): 2,048-token context, 768-d with MRL 512/256/128, 100+ languages; MTEB Multilingual v2 61.15 (768d) → 59.68 (256d) → 58.23 (128d); English v2 69.67 → 68.37 → 66.66; QAT Q4_0 60.62 / Q8_0 60.93 multilingual — [HF model card](https://huggingface.co/google/embeddinggemma-300m); runs in <200 MB RAM quantized; <15 ms for 256 tokens on EdgeTPU (Google claim) — [Google Developers Blog](https://developers.googleblog.com/en/introducing-embeddinggemma/); [InfoQ](https://www.infoq.com/news/2025/09/embedding-gemma)
- Qwen3-Embedding (Jun 2025): 0.6B (1024-d, 28 layers), 4B (2560-d), 8B (4096-d), 32K context, MRL, instruction-aware; MTEB Multilingual 64.33 / 69.45 / 70.58; English v2 70.70 / 74.60 / 75.22; matching Qwen3-Reranker 0.6B/4B/8B — [HF model card](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B)
- A 2026 ranking lists Microsoft harrier-oss-v1-0.6b (MIT, 1024-d) as best small open model (aggregator, unverified) — [andrew.ooo](https://andrew.ooo/answers/best-embedding-models-2026-ranked/)
- Graphiti's local example uses nomic-embed-text (768-d) — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md); LightRAG recommends bge-reranker-v2-m3 locally (+1–2 s) — [LightRAG README](https://raw.githubusercontent.com/HKUDS/LightRAG/main/README.md)

**Small generative models (extraction, consolidation)**

- Qwen3.5 small (2 Mar 2026): 0.8B, 2B, 4B, 9B dense, Apache 2.0, 262K context, native vision, hybrid thinking/non-thinking; Artificial Analysis Intelligence Index 9 / 16 / 27 / 32; 4-bit memory ~<2 GB (0.8B, 2B), ~3 GB (4B), ~6 GB (9B) — [Artificial Analysis](https://artificialanalysis.ai/articles/qwen3-5-small-models)
- Gemma 4 (2 Apr 2026): E2B and E4B edge models (plus 26B MoE and 31B dense), Apache 2.0, audio + vision + function calling; basis of Gemini Nano 4; RAM figures conflict (<1.5 GB / ~2.5 GB vs 6 / 8 GB device RAM) — [Let's Data Science](https://letsdatascience.com/news/google-runs-gemma-4-fully-offline-on-phones-8cd5ef39); [MindStudio](https://www.mindstudio.ai/blog/gemma-4-e2b-vs-e4b-edge-models-audio-vision-phone)
- Graph extraction quality floor: LightRAG names Qwen3-30B-A3B-Instruct the "reasonable minimum" local extractor and wants ≥~50 tok/s — [LightRAG README](https://raw.githubusercontent.com/HKUDS/LightRAG/main/README.md); Graphiti warns smaller models produce incorrect schemas — [Graphiti README](https://raw.githubusercontent.com/getzep/graphiti/main/README.md); on one RTX 3090, smaller local models (7–9B, 2024-era) produced malformed JSON or partial extractions on longer context; few-shot raised quality but cut reliability — [Medium, graph-praxis](https://medium.com/graph-praxis/building-knowledge-graphs-with-local-llms-from-benchmarking-to-fine-tuning-ed572268aa3f)
- Atomic-proposition preprocessing helps weak extractors (0.6B models, GLiREL) recover relations (Apr 2026) — [arXiv 2604.02866](https://arxiv.org/abs/2604.02866); a QLoRA Qwen3.5-0.8B graph extractor reaches 0.422 custom reward vs 0.858 for Gemini 2.5 Flash Lite — [HF](https://huggingface.co/rst0070/tiny-graph-extractor-qwen3.5-0.8b-qlora); a Qwen3/Gemma-3 study of personal-KG preference triples linked to Wikidata (Apr 2026) found some lightweight models extract well (figures not retrieved) — [arXiv 2607.00003](https://arxiv.org/abs/2607.00003)
- Cognee extracts entities with a local GLiNER model when no LLM is configured — [Cognee README](https://raw.githubusercontent.com/topoteretes/cognee/main/README.md)
- Hindsight lifts an open 20B model from 39% (full context) to 83.6% on LongMemEval — memory structure substitutes for model size — [arXiv 2512.12818](https://arxiv.org/abs/2512.12818)

**Embedded stores**

- sqlite-vec: pure C, no dependencies, pre-v1 ("expect breaking changes"); float, int8 and binary vectors in `vec0` tables with metadata/auxiliary/partition-key columns; KNN via `MATCH ... ORDER BY distance`; Linux/macOS/Windows/WASM/Raspberry Pi; Rust bindings — [sqlite-vec README](https://raw.githubusercontent.com/asg017/sqlite-vec/main/README.md). It is brute force; vectorlite reports 3–100x faster queries via HNSW — [vectorlite](https://github.com/1yefuwang1/vectorlite); ~68 ms full scan of 100K × 384-d float32 on an M1 Pro (third-party) — [Marco Bambini](https://marcobambini.substack.com/p/the-state-of-vector-search-in-sqlite)
- LanceDB: open source, Lance columnar format, local or cloud, Python/TypeScript/Rust SDKs, vector + full-text + SQL, automatic versioning, multimodal — [LanceDB README](https://raw.githubusercontent.com/lancedb/lancedb/main/README.md)
- DuckDB vss: HNSW index, in-memory only unless `hnsw_enable_experimental_persistence` (WAL recovery not implemented, not recommended for production), float32 only, index must fit in RAM — [DuckDB docs](https://duckdb.org/docs/2.0/core_extensions/vss.html)
- Kuzu archived (Oct 2025), LadybugDB fork — [OneUptime](https://oneuptime.com/blog/post/2026-08-12-kuzu-archived-pin-0-11-3-fork-or-migrate/view)

**Hearthscale today**

- `hearthp` already links `rusqlite` 0.40 (bundled SQLite) — [apps/platform/Cargo.toml](../../../../apps/platform/Cargo.toml); `hearthd` serves `/v1/embeddings` and `/v1/rerank` through its model routers — [apps/inference/hearthd/src/vectors.rs](../../../../apps/inference/hearthd/src/vectors.rs)
- Memory today is file-based per app: `<data>/roots/<app>/project-<id>/` and a per-app user-wide store, each with `index.md` (one line per fact, ≤150 chars) and one Markdown file per fact; only the index enters the prompt, "fenced as notes to weigh and check"; every change keeps the previous version under `.previous/` — [harness/src/memory.rs](../../../../apps/platform/harness/src/memory.rs); [harness/src/tools/memory.rs](../../../../apps/platform/harness/src/tools/memory.rs)
- Backlog foundation "A shared index": one store of text for every app with vectors, keyword search, rerank, file watching and re-indexing, results carrying source and page; the Server computes embeddings and reranks — [docs/BACKLOG.md](../../../../docs/BACKLOG.md). Safety backlog: at Full access an agent of one app can write another app's memory store — [docs/BACKLOG.md](../../../../docs/BACKLOG.md)

### Inferences

- Lifetime size estimate (my arithmetic, assumptions stated): a heavy user at ~25K conversation tokens/day ≈ 9M tokens/year ≈ 450M tokens over 50 years ≈ ~1.8 GB of raw text (≈4 bytes/token). Add email (~100K messages) and personal documents → on the order of 1–10M chunks of ~512 tokens. Extracted facts at ~20/day ≈ 7K/year ≈ ~0.4M lifetime, with entities in the tens of thousands.
- Vector storage for 10M chunks: 768-d float32 ≈ 30 GB; 768-d int8 ≈ 7.7 GB; 256-d int8 (MRL) ≈ 2.6 GB; 768-bit binary ≈ 1 GB. Facts (0.4M × 768-d int8) ≈ 0.3 GB. A phone with 128 GB+ storage holds all of it; RAM is the constraint for ANN indexes, so a phone should search binary/int8 vectors with a coarse pass and int8/float rescoring, or hold only facts + recent episodes locally and send deep searches to a PC.
- Brute-force scan scales linearly: at ~68 ms per 100K × 384-d float32 on an M1 Pro, 1M × 256-d int8 would be on the order of a few hundred ms on a laptop — acceptable for facts (≤1M) but not for a 10M-chunk lifetime corpus without an ANN index or quantized prefilter.
- Embedding a lifetime corpus once is cheap: at Google's EdgeTPU figure (~256 tokens/15 ms ≈ 17K tokens/s) 450M tokens ≈ 7.5 h of embedding; on a GPU desktop far less.
- Because extraction is the fragile step, the PC (largest model, plugged in) should own extraction and consolidation; laptops and phones should capture, embed, index and search.

### Gaps

- No primary benchmark of sqlite-vec, LanceDB or usearch at 1–10M vectors on a phone was found; Tantivy and usearch were not researched in this session.
- No head-to-head of Qwen3.5-4B vs Gemma 4 E4B on fact/triple extraction F1 was found.
- Phone tokens/s for Gemma 4 E2B/E4B and Qwen3.5 small were not retrieved.

## Q5. Multimodal memory and capture: files, screenshots, voice, email, calendar; Apple and Microsoft

### Takeaway

OS vendors index personal content locally by converting everything to text (OCR, transcription, metadata) plus embeddings in an encrypted on-device index, and retrieve it at query time; they do not build knowledge graphs. Capture volume is dominated by screen/media, which needs storage caps and filters; text derived from it is small.

### Cited Findings

- Windows Recall: snapshot about every 5 s when screen content changes; local models (screen region detector, OCR, natural-language parser, image and audio encoders) on the Windows Copilot Runtime; encrypted local index for semantic search (2024 launch coverage) — [Windows Central](https://www.windowscentral.com/software-apps/windows-11/how-does-windows-recall-work); [Windows Latest](https://windowslatest.com/2024/05/21/microsoft-details-windows-11-recall-ai-privacy-security-it-records-screen). Requirements: 40 TOPS NPU, 16 GB RAM, 256 GB storage, ≥50 GB free to enable, pauses below 25 GB free; snapshots and index encrypted on disk, just-in-time decryption behind Windows Hello; OCR runs locally; text and visual matches; app/website exclusion, private-browsing filtering, sensitive-info filter (passwords, card numbers) on by default — [Microsoft Support](https://support.microsoft.com/en-gb/windows/retrace-your-steps-with-recall-aa03f8a0-a78b-4b3e-b0a1-2eb8ac48701c). Up to 250 GB on a 1 TB device (2024) — [Windows Latest](https://windowslatest.com/2024/05/21/microsoft-details-windows-11-recall-ai-privacy-security-it-records-screen)
- Apple Intelligence semantic index (WWDC 2024): an on-device index of the semantic meaning of files, photos, email and other content, described by commentators as vector-based; apps "donate" data via App Intents; the index supplies relevant personal context to the generative models; requests escalate to Private Cloud Compute when needed; needs A17 Pro / M-series — [Wing VC](https://www.wing.vc/content/unpacking-apple-intelligence-apples-vision-for-personalized-ai); [Mark Kim](https://markkim.bearblog.dev/apples-ai-personalization/) (secondary, 2024)
- Gemini Personal Intelligence retrieves from Gmail, Photos etc. at query time rather than copying into memory — [DataCamp](https://www.datacamp.com/blog/gemini-personal-intelligence)
- Meta Muse polls Docs and email every ~30 min ("heartbeat") — [MindStudio](https://www.mindstudio.ai/blog/openai-dots-vs-meta-muse/)
- Gemma 4 E2B/E4B and Qwen3.5 small models have native vision (and Gemma 4 audio) for on-device captioning/transcription — [Let's Data Science](https://letsdatascience.com/news/google-runs-gemma-4-fully-offline-on-phones-8cd5ef39); [Artificial Analysis](https://artificialanalysis.ai/articles/qwen3-5-small-models)
- A 2026 multimodal EmbeddingGemma variant is reported (text use ~270M params; vision/audio encoders optional) — [braindetox](https://braindetox.kr/en/posts/embeddinggemma_2_multimodal_embedding_on_device_2026.html) (secondary, unverified)
- LightRAG 2026.07 added document-structure features (Word heading recognition) and a VLM role for images — [LightRAG README](https://raw.githubusercontent.com/HKUDS/LightRAG/main/README.md)

### Inferences

- Pattern: every modality becomes an episode with derived text (OCR, transcript, caption, email body, calendar fields) + a pointer to the original blob; facts are extracted only from the derived text. Large blobs stay where they are (the file system, the mail store) and are referenced, not copied.
- External content (inbound email, web pages, other people's documents) is a poisoning vector (MINJA) and should be marked as external-trust at capture.

### Gaps

- Apple's 2025–2026 changes to the semantic index and Siri personal context were not found in primary sources.
- No published per-day storage figures for Recall's derived index (as opposed to snapshots).

## Implications for Hearthscale

### Takeaway

Build the hearth's memory as one platform-owned SQLite store per space (personal, household, team) inside `hearthp`, layered on the backlog's "shared index": immutable episodes → chunks with FTS + vectors → extracted, bi-temporal facts about resolved entities, with every fact pointing at the episode span it came from; a short, editable profile document always in context; fused retrieval with 1–2-hop entity expansion in SQL; and extraction/consolidation run as scheduled "sleep-time" jobs on the strongest idle device through `hearthd`. No graph database, no cloud dependency, and scope enforced in code. This is a proposal; the open product choices are listed at the end for the founder.

### Cited Findings (evidence each design choice rests on)

- Keep raw episodes as provenance and never overwrite: Graphiti episodes + invalidation — [Graphiti](https://raw.githubusercontent.com/getzep/graphiti/main/README.md); Mem0 2026 add-only — [Mem0 research](https://mem0.ai/research)
- Small always-in-context profile + on-demand cited search: Claude topics + past-chat RAG with citations — [Claude help](https://support.claude.com/en/articles/11817273-use-claudes-chat-search-and-memory-to-build-on-previous-context); ChatGPT layers — [Digit](https://www.digit.in/features/general/how-chatgpt-memory-works-without-rag-indian-guy-unravels-the-secret-in-amazing-detail.html); Letta `system/` — [Letta](https://www.letta.com/blog/context-repositories)
- Fused multi-signal retrieval beats single-signal: Mem0 2026 — [Mem0 research](https://mem0.ai/research); Graphiti hybrid + rerank — [Graphiti](https://raw.githubusercontent.com/getzep/graphiti/main/README.md); LongMemEval's fact-augmented keys and time-aware query expansion — [arXiv 2410.10813](https://arxiv.org/abs/2410.10813)
- Agentic search over raw files as the deep fallback: Letta 74.0% LoCoMo — [Letta](https://www.letta.com/blog/benchmarking-ai-agent-memory); LongMemEval-V2 72.5% vs RAG 48.5% — [arXiv 2605.12493](https://arxiv.org/abs/2605.12493)
- Asynchronous consolidation: sleep-time compute 5x / +13–18% / 2.5x — [arXiv 2504.13171](https://arxiv.org/abs/2504.13171); Dreaming V3 — [GIGAZINE](https://gigazine.net/gsc_news/en/20260605-chatgpt-memory-dreaming-v3); Auto Dream — [Tessl](https://tessl.io/blog/anthropic-tests-auto-dream-to-clean-up-claudes-memory/); Memobase buffer flush (1024 tokens / 1 h idle) — [Memobase](https://raw.githubusercontent.com/memodb-io/memobase/main/readme.md)
- Constrained, checkable writes: HaluMem — [arXiv 2511.03506](https://arxiv.org/abs/2511.03506); small-model schema failures — [Graphiti](https://raw.githubusercontent.com/getzep/graphiti/main/README.md)
- Scope in code, not prompts: CIMemories — [arXiv 2511.14937](https://arxiv.org/abs/2511.14937); PiSAs — [PiSAs](https://www.alphaxiv.org/abs/2607.05318); MINJA — [arXiv 2503.03704](https://arxiv.org/abs/2503.03704)
- No embeddable graph DB to lean on: Kuzu archived — [OneUptime](https://oneuptime.com/blog/post/2026-08-12-kuzu-archived-pin-0-11-3-fork-or-migrate/view); Graphiti deprecates Kuzu — [Graphiti](https://raw.githubusercontent.com/getzep/graphiti/main/README.md)
- Fits the repo: rusqlite in `hearthp` — [Cargo.toml](../../../../apps/platform/Cargo.toml); `/v1/embeddings` + `/v1/rerank` in `hearthd` — [vectors.rs](../../../../apps/inference/hearthd/src/vectors.rs); "shared index" backlog entry — [BACKLOG.md](../../../../docs/BACKLOG.md); iroh rooms in `apps/platform/peers` relay app messages and keep none — [peers/src/lib.rs](../../../../apps/platform/peers/src/lib.rs)

### Inferences (the proposed architecture)

**1. Data model (one SQLite database per space; all ids ULID/UUIDv7)**

- `space` — personal | household | team | org; members; a space is the unit of sharing, sync and encryption. Every row below belongs to exactly one space.
- `episode` — the immutable record of something that happened or was seen: kind (chat turn, agent action, file, email, calendar event, screenshot, voice note, web page, app event), source (app id, conversation id, message id, file path + page, mail id), device, author (the person | the hearth | an app agent | an external party), trust (self | agent | external), observed_at, event_time (if stated), text (derived: transcript/OCR/body), blob reference (original stays in place), content hash. Append-only.
- `chunk` — spans of an episode's text (~256–512 tokens, session-decomposed per LongMemEval) with FTS5 rows and vectors. This is the backlog's shared index; files, meetings, notes and memory search through the same table.
- `entity` + `entity_alias` — person, place, organization, project, thing, topic; canonical name, aliases with embeddings, an LLM-maintained summary with `summary_updated_at`.
- `fact` — one atomic statement: subject entity, predicate, object (entity or literal), natural-language `statement`, kind (attribute | relation | event | preference | commitment | instruction | belief), bi-temporal columns `valid_from`/`valid_to` (world time) and `recorded_at`/`expired_at` (system time), status (active | superseded | disputed | retracted), confidence, sensitivity class, `superseded_by`, extractor model id and prompt version. Relations are facts whose object is an entity — the graph is the `fact` table.
- `fact_source` — many-to-many fact → episode + chunk + character span: provenance for every fact, used for citations, verification and cascade-forget.
- `document` — files and mail as first-class episodes of kind document with path, mime, title, hash, indexed_at; re-indexed on change by the file watcher.
- `preference` — stored as `fact.kind = preference` with a domain (food, tone, tools) and strength; the profile renders them.
- `profile` — one short, human-readable Markdown document per space (≤~1–2K tokens): who the person is, current projects, standing preferences, commitments; always in context; regenerated by consolidation from active high-confidence facts; editable by the person (an edit becomes a `trust = self` episode + facts). It replaces today's per-app `index.md` as the always-in-context layer for the hearth; app-scoped memories become facts tagged with the app.
- `use_log` — which facts entered which turn; feeds recency/access ranking and "why did you say that" explanations.

**2. Write path**

- Tier 0, synchronous (every turn, every captured item, milliseconds): append episode → chunk → FTS5 → embed via `hearthd` `/v1/embeddings` → vector row. Nothing is lost if later stages lag.
- Tier 1, explicit ("remember that…", a person's edit): write the fact directly with trust = self and high confidence, show it as a chip in the transcript.
- Tier 2, batched extraction (sleep-time, per conversation end or a ~1–2K-token buffer or idle, Memobase-style): a small model with a JSON-schema grammar (llama.cpp) emits candidate facts with the exact source span; a deterministic verifier rejects any fact whose span does not contain its key terms (HaluMem's "constrained, interpretable operations"); entity resolution by alias string match + embedding similarity, an LLM call only for the ambiguous band; dedup = same subject + predicate + near-identical object/statement → add a `fact_source` row instead of a new fact.
- Contradictions: predicates marked single-valued (lives_in, works_at, partner, phone) → the older fact gets `valid_to` = new fact's `valid_from` and status superseded (Graphiti's rule: the one that occurred earlier in the world is expired); multi-valued predicates → add; if world times are unknown or sources disagree at similar trust → both become disputed and the profile shows the conflict for the person to settle (StateFuse principle). Nothing is deleted by extraction.
- Tier 3, consolidation ("dream", nightly on the PC when idle/plugged in): merge duplicate entities, rewrite entity summaries and the profile, decay unused facts in ranking, re-verify low-confidence facts against their spans, derive beliefs/insights kept separate from world facts (Hindsight's split), and expire time-bound facts whose time has passed (Dreaming V3's trip example).
- Forgetting: (a) ranking decay, never silent deletion; (b) a person's "forget this" retracts the fact and, through `fact_source`, every fact derived only from the same episodes, and optionally deletes the episode; deleting a conversation cascades to facts that have no other source (the gap Claude's help page admits); (c) storage caps per capture kind (raw screenshots/audio age out after N days; their derived text and facts stay).
- Poisoning and trust: facts extracted from external episodes (inbound mail, web, other people's files, tool output) carry trust = external and can never become instructions, preferences or profile entries without the person's confirmation; an app agent's writes carry trust = agent and the app id.

**3. Read path**

- Always: the profile document (prompt-cache-stable prefix, as in Mastra OM) + the conversation's own compressed observation log for long chats.
- On demand via a `memory.search` tool the hearth and permitted apps call (visible as a tool call with citations, like Claude's chat search):
  1. Query understanding by the small model: entities mentioned, time expressions → a time window (LongMemEval's time-aware query expansion), intent.
  2. Candidate generation in parallel: FTS5 BM25 over chunks and fact statements; vector KNN over chunks and facts; exact entity/alias match; 1–2-hop expansion from matched entities through `fact` rows (SQL recursive CTE), optionally Personalized PageRank over that subgraph in Rust (HippoRAG 2).
  3. Hard filters in code: space and app scope the caller may read, `valid_to` / status for "now" questions (or as-of time for history questions), sensitivity class allowed for this context.
  4. Fusion: reciprocal-rank fusion of the signals, weighted by trust, recency/use decay and confidence; then cross-encoder rerank of the top ~50 via `/v1/rerank`.
  5. Context assembly within a budget (~2–6K tokens; Mem0 2026 uses ~7K): top facts with their valid times and a citation each; 1–3 source excerpts for the top facts; disputed facts flagged as disputed.
- Deep fallback: for open-ended or failed searches the hearth agent can grep/read episodes and documents iteratively (file-style agentic search; Letta, LongMemEval-V2), on the desktop where latency is acceptable.

**4. Provenance**

- Every fact answers "from where, when, which device, which app, which model": `fact_source` spans + extractor id/version; the UI shows a fact's sources and the turn's used facts as removable chips; a person can open the source chat/file at the cited span.

**5. Which local models do which step (proposal; all through `hearthd`)**

- Embeddings, every device: one embedder per space so vectors are comparable and syncable — EmbeddingGemma-300M (QAT Q8, <200 MB RAM, 768-d stored; 256-d MRL or binary for the phone's coarse index). Qwen3-Embedding-0.6B is the stronger alternative (64.33 vs 61.15 MTEB multilingual) at ~2x size and 32K context. A change of embedder re-embeds the space; vectors carry the model id.
- Rerank, desktop/laptop: Qwen3-Reranker-0.6B (or bge-reranker-v2-m3); phones skip rerank or defer to a PC.
- Entity spotting pre-pass, any device: GLiNER-class NER (as Cognee uses) to cheaply propose entities.
- Fact extraction, laptop/PC: Qwen3.5-4B or Gemma 4 E4B, non-thinking, grammar-constrained JSON, on atomic propositions; the PC with a GPU can run Qwen3.5-9B or a 30B-A3B MoE (LightRAG's stated minimum for graph extraction) for higher recall.
- Consolidation, profile rewrite, entity summaries, belief derivation: the largest model the PC runs, scheduled when idle.
- Query understanding: Qwen3.5-2B/4B or Gemma 4 E2B; on the phone E2B.
- Answering: whatever model the hearth agent uses.

**6. Devices and sharing**

- Episodes are immutable and content-addressed, so replication between a person's devices is a set union; facts and entity merges replicate as an operation log ordered by Lamport clock, with bi-temporal columns resolving world-time conflicts. One device (the PC) is the designated consolidator; laptops and phones capture, embed and search, and send episodes to it. Vectors replicate when the embedder matches (saves phone compute). Today's `peers` rooms keep no messages and live only while the opener runs, so memory sync needs its own replication channel.
- Phones hold the profile, all facts and entities (≈0.4M facts ≈ <1 GB with vectors) and recent episodes; deep historical search over the full corpus goes to the PC when reachable.
- Households/teams: a separate space each; nothing crosses spaces implicitly. Sharing a fact copies it into the target space with a provenance link; the hearth reads another space only when the conversation's context grants it, enforced in the harness. Per-space keys make removal of a member a key rotation.

**7. Fit with the repo's rules**

- One store per space in `hearthp` (Rust, rusqlite + FTS5 + a vector extension or a Rust ANN index), embeddings and rerank in `hearthd`: keeps "inference and action separate" and the harness as the one path of every memory read/write tool call.
- The current per-app `index.md` + note files would be replaced rather than kept beside the new store (no backwards compatibility); the BACKLOG safety entry about one app writing another app's memory root disappears if app memory becomes scoped rows the harness filters.

**Open decisions for the founder (not assumed here)**

- What the hearth captures by default (chats only, or files/mail/calendar/screen), and the retention of raw captures.
- Whether apps may read the hearth's memory, and at which scope (own app only, or the person's profile).
- Whether memory is also exposed as readable Markdown files (Letta/Claude Code style) or only through the UI.
- Which device is the consolidator when there is no PC (laptop-only, phone-only households).
- Choice of embedder (EmbeddingGemma vs Qwen3-Embedding-0.6B) and vector extension (sqlite-vec brute force vs an HNSW index such as usearch or LanceDB).
- How disputed facts are surfaced to a non-technical person.

### Gaps

- No evidence was found on extraction quality of Qwen3.5-4B / Gemma 4 E4B specifically for personal-fact extraction; a small in-house evaluation (e.g., HaluMem's extraction/update tasks run through `hearthd`) would be needed before choosing the extractor.
- Sync conflict behaviour of bi-temporal facts across offline devices is unstudied in the literature found.
- No published measurement of sqlite-vec/usearch/LanceDB search latency at 1–10M vectors on a phone.
