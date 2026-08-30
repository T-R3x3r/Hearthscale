# Files into context

Status: **attachments built 2026-08-30; PDF reading decided 2026-08-30 and
deliberately not built.** The PDF work waits on the plugin and runtime
revision, for the one reason given under "Open question" below. Nothing else
here is blocked.

This document covers how a file a person points at becomes something the model
can use.

## Decision 1 — a file reaches the model as a path, never as its contents

Built. A file offers itself to the chat from the panel's file tree (a
right-click on any row, or the mark beside the file on show) and waits above
the composer as a chip. On send, the paths ride in the message text and the
model opens them with the ordinary `read` tool.

Four reasons, all measured or read out of the code:

- `read` already caps at 2000 lines / 50,000 bytes, pages with `offset`, and
  refuses binaries. Inlining contents would re-implement all of it in the
  renderer.
- `SessionData.messages` is the full transcript, never truncated, and the loop
  re-sends all of it every iteration. A 40 KB file pasted in is paid for again
  on every later turn; a path costs about forty characters, once.
- A path still names what the file holds now. Inlined text goes stale silently
  when the file changes mid-conversation.
- `read` is non-mutating, so it runs without a consent prompt. Attaching a file
  never raises an ask.

The consequence that matters for the platform: because the capability sits
behind `read` and attachments are only paths, **any surface that can name a
file gets file context without knowing anything about file formats** — the
tree, a plugin, or a turn that writes a file and mentions it.

## Decision 2 — PDF text is extracted inside `read`, not by a new tool

Decided, not built. The model keeps calling `read` on a path; no new tool
enters the prompt.

**Engine: `unpdf`** (MIT, 2.04 MB installed, zero dependencies, pure JS —
Mozilla pdf.js pre-bundled as one `.mjs`). It goes in `packages/harness`, and
the branch lives in `readTool.execute` in `packages/harness/src/tools/files.ts`.
Pure JS means no per-platform prebuild and no separate `.wasm` asset, which
matters because `apps/desktop/electron.vite.config.ts` bundles every
main-process dependency and keeps only Electron external.

Shape of the branch: dispatch on the `%PDF-` magic bytes, walk pages one at a
time, stop at the existing caps, and reinterpret `offset`/`limit` as first page
and maximum pages. Page-based paging is strictly cheaper than line-based, which
would force re-extraction from page one on every continuation.

Measured under this repo's own Electron 43.4.0, filling the 50 KB cap: 296 ms
and +45.8 MB RSS from an 8.3 MB / 1044-page document, 7.5 ms warm for a first
page. The cap is the whole performance story — parsing that document whole is
3.6 s and 249 MB, and 97.9% of it would be discarded.

## Decision 3 — no reading-order reconstruction

pdf.js emits text in content-stream order and does no layout analysis. Neither
does anything else that can be shipped: PDFium's own header says characters
"form a stream", and MuPDF does layout only behind an opt-in flag.

Stream order turns out to be faithful. Across roughly 25 real documents —
two-column arXiv papers, IRS forms, statistical tables, the AMPL manuals, a
Chromium-printed invoice — pdf.js, PDFium and MuPDF agreed on token order at a
median of 100%.

The obvious fix is a regression. Sorting items by `transform` y-then-x was
implemented and diffed: it welds the columns of a two-column paper together
line by line, changing 2% or more of tokens on 9 of 14 pages of one paper. A
column-aware version fixed the papers and destroyed an invoice table instead.
**Write no sorter.** If a document ever does come out scrambled, the answer is
`getStructTree()` — the author's own declared reading order, present in 7 of 13
documents tested — not a geometric guess.

## Decision 4 — no OCR, and say so out loud

A PDF with no text layer returns exactly zero characters from every engine.
Detecting that costs 6-24 ms. The tool must count non-whitespace characters per
page and return a message naming the page count and the zero count. An empty
string is the failure that makes the feature untrustworthy, because the model
will confidently summarise nothing.

OCR is a separate subsystem, not a small addition: a rasteriser, an engine, a
reading-order algorithm, and either a 13 MB payload or a three-way platform
split with no Linux answer. Roughly one web PDF in five is a pure scan. If it
is ever built it is tesseract.js, one WASM path on all three platforms, behind
an explicit user action — never an automatic fallback inside `read`.

## Rejected

- **Send the PDF to the model.** `ChatMessage.content` is a plain string with
  no document or image parts, and llama.cpp's OpenAI-compatible server has no
  document input. This is what Claude and Gemini do, and it is the only reason
  they read scans. Closed until the wire contract changes.
- **Reuse the PDFium already inside Electron.** No public API returns PDF text;
  the text is not in the DOM. The one route that works reaches a private
  Chromium field, cost 605 ms and five extra processes, and pushed the working
  set from 112 MB to 838 MB. Take PDFium as WASM or not at all.
- **PDFium as WASM** (`@embedpdf/pdfium`). Measured 1.5-2.1x faster at
  identical RSS and identical output quality — but a 4.6 MB `.wasm` breaks the
  single-file main bundle, needs an asar-unpack step, and emits U+FFFE
  noncharacters that must be stripped. Kept on the shelf: it is a speed
  upgrade, never a quality one.
- **MuPDF** — AGPL-3.0-or-later, and it silently returns zero characters on a
  truncated file, which is indistinguishable from a scan.
- **`pdf_oxide`, `zpdf`, and the other "fast parser" arrivals.** Both were
  tested. `pdf_oxide`'s column detector relocated the ResNet title and half its
  author list 1,400 characters into the introduction, and it was the slowest
  engine on real documents (830 ms against 101 ms). `zpdf` has no npm package
  and its author withdrew it.
- **A separate `read_pdf` tool, or chunk-embed-retrieve.** No product surveyed
  ships a separate PDF tool, and RAG means an embedder, a vector store and a
  search verb for a capability the caps already bound.

## Open question — for the plugin and runtime revision

**May a plugin contribute a file-format handler?**
[`13-extension-platform.md`](13-extension-platform.md) lists what a plugin may
contribute — harnesses, tools, UI views, themes, avatar presets, model
declarations, cloud-provider declarations. Format handlers are not on that
list, so decision 2 as written is consistent with the document as it stands.

If the revision adds them, PDF should be the registry's first consumer rather
than a hardcoded branch beside it, and decision 2's placement changes. This is
the only reason the PDF work is deferred; nothing else about it is uncertain.

A second question the revision settles for free: whether file tools stay
core-provided or become a plugin. Today a plugin gets `read` — and with it the
caps, the paging and any format support — by composing its harness with
`fileTools()`, which `packages/harness` already exports. A plugin that
hand-rolls its own file reading gets none of it.

## Left unresolved

Reading order was measured on roughly 25 documents, which is enough to say
stream order works on normal hard documents and is not a corpus study. Never
tested: right-to-left and CJK documents, encrypted files, rotated pages,
scanned files beyond the zero-character case. Table *structure* is unsolved by
anything shippable — every engine emits a flat, readable cell sequence.

One new attack surface to weigh when the feature lands: `read` is
non-mutating and so runs unprompted, and PDFs routinely carry text a human
cannot see — white-on-white, zero-size, positioned off-page — which an
extractor reproduces faithfully and which the person reviewing the same page in
the panel never sees.
