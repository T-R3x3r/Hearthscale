---
title: Models
description: What runs on your own hardware, how a model is picked for a conversation, what a turn that leaves the machine says about itself, and the Providers page.
section: Extending
order: 100
---

Hearthscale runs models on your own computer, and a first run picks nothing.
It looks at the machine, downloads the set of models that machine can carry,
and starts working. You are never asked about a model, a quantisation or a
context size to get going.

Everything below is the part you can change if you want to.

## What runs on this computer {#device}

**Settings → Providers** opens with **This device**: the engine on this
machine, whether it is ready, and how many models it holds. It is not editable
and not removable — it is the machine you are sitting at.

The engine that runs text models is llama.cpp and the one that makes images is
stable-diffusion.cpp, and they ship inside Hearthscale rather than being
fetched later. Which build runs is decided by what the machine has: a Vulkan
build on Windows and Linux, Metal on macOS, plus an optional CUDA or ROCm pack
offered where the hardware survey finds a graphics card that wants one.
Engines move with the version of Hearthscale you have; there is no second
update channel for them.

On a first run Hearthscale measures the largest single device the engine
reports and takes the matching set of curated models — a small set under 8
GiB, a middle set from 8 to 16 GiB, and a larger one above that. A machine
whose engine reports no device measures nothing and takes the small set, which
is what a machine with no graphics card earns rather than an invented number.
Delete every model and you are offered the set again at the next start.

Everything expert about a model — what is loaded, its context length, its
offload, its keep-alive, where it is on disk — lives in the Hearthscale
[Server dashboard](/docs/server/), not here. The client is where a model is
disclosed; the dashboard is where it is configured.

## The picker {#picker}

The chip in the conversation header names the model this conversation runs on
and opens the picker. The picker has one section per provider, in a fixed
order: this device first, then engines and runtimes on the network, each under
the name of the machine it is on, then subscriptions, then cloud endpoints.

Only models that meet what the app asked for are listed, and the one the
conversation resolves to right now is marked. Where the filtered list runs
past twelve rows, a search field appears above the sections. With nothing that
can run, the chip reads **No model**.

A model chosen in the picker belongs to that conversation. The app's own
settings page carries a **Model** row that sets a model for every conversation
in that app, and **Automatic** there means "recompute the best one as the
catalogue changes".

## When a turn does not run on this computer {#elsewhere}

Where a turn runs is decided before it runs, and it is disclosed twice.

The chip is drawn before the first token, and it names the provider, not a
guess from an id. And where the provider is not this computer, Hearthscale
appends one sentence to what the model is told, in these words:

> This turn runs on _&lt;provider&gt;_, which is not this computer. Anything the
> tools read is sent to it.

That sentence is not a formality. When tools run on your machine and the model
runs elsewhere, the model's host sees the contents of every file a tool read,
because the loop sends them. A machine on your own network counts as
elsewhere: the bytes still leave this computer.

Hosting changes disclosure and nothing else. A cloud model gets the same tools
a local one gets, and no surface offers a "local only" model with less to work
with. There is one exception, and it is a refusal rather than a narrowing: a
[scheduled](/docs/schedules/) turn never runs on a subscription provider. It
is refused, with the reason in words, and never quietly re-routed somewhere
else.

One model never leaves the machine at all. The utility model — the one that
folds a long conversation into a summary and names it — always resolves to a
model on this device, because sending a whole conversation to somebody else as
a side effect of it getting long is not a trade anyone agreed to.

## How a model is chosen {#requirement}

An app does not name a model. It states what it needs: the kind of model, and
whether it needs to send tool definitions, and whether it sends images. Ash
needs a chat model that takes tool definitions and sends it the pictures you
attach, and that is exactly what its enable card says.

A model meets the requirement when it is the right kind, takes tool
definitions where the app needs them, and has a known context window. For each
turn Hearthscale then works down four steps:

1. The model this conversation was set to, if it was set to one.
2. The model this app's settings page names, if it names one.
3. Otherwise the automatic pick.
4. And where nothing at all meets the requirement, the turn is refused, with
   what was needed in words.

The automatic pick prefers, in order: the **Chat model** default under
Providers where it meets the requirement, because a preference you stated
beats anything computed; then a model the app's author named as one they have
run it on; then the largest model by parameter count; then catalogue order, so
that two equal candidates always resolve the same way.

Where a model was chosen and is now gone, the turn is refused naming what is
missing rather than being run somewhere else: "The model this session uses,
`ollama/llama3.2`, is not available: Ollama is not reachable. Pick another
model."

Where an app is enabled on a machine that has nothing meeting its
requirement, the enable card names the missing capability and offers the
models this machine could download, as a download you accept or decline.
Enabling anyway is allowed; the first turn that needs the capability then
fails by name. An install never pulls gigabytes on its own.

## Pictures on a model that cannot see {#vision}

Where the model running a turn cannot see images and you attached one,
Hearthscale describes it once with a model that can and sends the description
in the model's place. The transcript says which model wrote it, and the
description is capped. Ten pictures per message are described; past that the
transcript says so instead of quietly dropping them.

That is a description, not the picture. For anything that needs the pixels
themselves, pick a model that sees images.

## Adding a provider {#providers}

The Providers page is read-only about Hearthscale's own engine and read-write
about everything you brought yourself.

**Other computers** lists engines on machines you have linked; each row shows
the machine's name, whether it has approved this computer, how many models it
serves, and **Detach**. **Add a computer** offers the computers on your
account that are not already listed. See [Account](/docs/account/#computers)
for what linking does and does not do.

**Runtimes on this device or network** lists an Ollama or an LM Studio found
on this computer. They are detected at start-up and when the page opens, on
their usual ports; there is no port scanning, and a refused connection simply
shows nothing. A runtime found this way is listed and usable at once, with no
enabling click. The line under the heading says the whole of the relationship:
"Hearthscale lists and uses another runtime's models. It never installs,
starts, stops or loads anything inside it."

**Subscriptions** carries one row, ChatGPT through the Codex CLI. Where the
binary is on your PATH and signed in, the row names the account and its plan;
where it is not signed in, it says to run `codex login` and check again. There
is no sign-in button of ours: the credential stays inside OpenAI's own
program, and Hearthscale never sees it, never writes it and never reads it.

**Cloud** holds any OpenAI-compatible endpoint you added yourself, with its
base URL, its key, its context window and two switches for whether it takes
tool definitions and images. **Add provider** creates one. A key is written to
your operating system's keychain and can never be read back out.

**Defaults** at the foot holds two selects. **Chat model** is what every app
runs on unless its own page names another, and its first entry is
**Automatic**. **Utility model** is what folds a long conversation and names
it.

The context window field and the two capability switches exist only on rows
for software you brought. Hearthscale's own engine reports every window and
every capability itself, so on an ordinary install you are never asked for any
of the three.

## Why a model can be listed and greyed out {#disabled}

A model with no known context window is unusable — it has no budget to fit
anything into — so it is listed and disabled with the reason rather than
hidden. Where a runtime reports no window, the row reads "This runtime does
not report its context window. Set one in Settings → Providers." and setting
one there fixes it.

A provider that is unreachable, not signed in, not installed or in error keeps
its models listed and disabled, with the provider's own message under the
section heading, quoted as words somebody else wrote. That is deliberate: the
model you chose stopped working, and you should be able to see why and choose
again in one place rather than finding an empty list.
