---
title: 'OpenClaw with a local model: Ollama, LM Studio and llama.cpp'
description: 'Run OpenClaw on a local model from Ollama, LM Studio, llama.cpp or Hearthscale: what ollama launch openclaw sets up, the context and model it needs, and the common errors.'
date: 2026-12-12
guides: claude-code-local-model, opencode-local-model, local-llm-for-coding, best-local-llm, llama-cpp-windows
---

OpenClaw is an open source personal AI assistant. Its Gateway runs on your device, connects the assistant to chat apps such as WhatsApp, Telegram and Discord, and gives the model tools to read and write files, run commands and search the web. OpenClaw has no model of its own. It can use a local model from Ollama, LM Studio or llama.cpp's `llama-server`, or from any server that answers OpenAI's API, so your messages and files go to a model on your own device and the requests cost nothing.

This guide shows how to install OpenClaw on Windows and Linux, how much context it needs and how to set it, which models OpenClaw recommends, and the setup for Ollama, LM Studio, llama.cpp and Hearthscale. It also covers what OpenClaw's own security guide says about small models. The versions are OpenClaw 2026.12.10 and Ollama 0.40.22. The [sources](#sources) are listed at the end.

## TL;DR {#tldr}

- `ollama launch openclaw` installs OpenClaw with npm when it is missing, sets up Ollama as the provider with the model you choose, starts the Gateway and opens OpenClaw's chat in the terminal. It does not set the context length.
- Give the model a context of 64k tokens. Ollama's documentation recommends at least 64k for OpenClaw, and every model of OpenClaw's own llama.cpp setup loads with 65,536 tokens. For a local Ollama model that it discovers, OpenClaw asks Ollama for 32,768 tokens; `contextTokens` in the model's entry changes that number.
- Choose a model made for tool calls. OpenClaw's llama.cpp setup recommends Qwen3.5 4B for a device with 8 GiB of memory, Qwen3.5 9B for 16 GiB, and Qwen3.8 27B for 32 GiB with a graphics card.
- Connect to Ollama at `http://127.0.0.1:11434`, without `/v1`. OpenClaw uses Ollama's own API, and its documentation warns that the OpenAI-compatible `/v1` address breaks tool calls.
- OpenClaw's security guide states that, for an agent with tools, the risk of prompt injection with smaller models is often too high. OpenClaw's sandbox is off by default.

## How do you install OpenClaw on Windows and Linux? {#install}

OpenClaw needs Node.js 24.16 or later on version 24, or Node.js 26.1 or later. Its installer script installs OpenClaw and then starts onboarding, and on Linux it also installs Node.js 24 when Node.js is missing. On Linux:

```sh
curl -fsSL https://openclaw.ai/install.sh | bash
```

On Windows, in PowerShell:

```powershell
iwr -useb https://openclaw.ai/install.ps1 | iex
```

Then run `openclaw --version` and `openclaw doctor` to check the install. On Windows, OpenClaw also offers the Windows Hub app, which runs the Gateway natively or in a WSL distribution of its own. This guide uses the command line.

The Gateway runs as a background service: a systemd user unit on Linux and a Scheduled Task on Windows. Onboarding installs it when you agree, and `openclaw gateway install` followed by `openclaw gateway start` installs it later. `openclaw` opens the chat in the terminal, and `openclaw dashboard` opens the web dashboard. The configuration is the JSON5 file `~/.openclaw/openclaw.json`, on Windows `%USERPROFILE%\.openclaw\openclaw.json`, and the Gateway applies most changes to it without a restart.

When onboarding finds a Claude Code or Codex login or a provider's API key on the device, its **Quick start** uses it. For a local model, choose **Custom setup**, then Ollama, LM Studio or llama.cpp, or use one of the setups below.

## How much context does OpenClaw need? {#context}

The context is the number of tokens that a model processes at once, the request and its answer together. OpenClaw sends its system prompt, the files of its workspace and the descriptions of its tools with every request. In the example output of `/context list` in OpenClaw's documentation, the system prompt takes about 9,600 tokens and the tool schemas about 8,000, before the first message. For local models, OpenClaw uses Tool Search by default, which sends the full schema of most tools only when the model asks for it.

OpenClaw keeps a conversation within the context by compaction. Before a request that would fill the smaller of 85 percent of the context and the context minus the space kept for the answer, OpenClaw replaces the older messages with a checkpoint of about 6,000 tokens and keeps at least the most recent 20,000 tokens as they are. It warns when fewer than 8,000 tokens are usable and stops below 4,000, and its automatic setup skips a model with a context below 16,384 tokens. Ollama's documentation recommends at least 64k tokens for OpenClaw.

| Server      | Context that OpenClaw uses                                              | How to set it                                                     |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Ollama      | 32,768 tokens for a model that OpenClaw discovers, sent as `num_ctx`    | `contextTokens` in the model's entry                              |
| LM Studio   | The context of the loaded instance; OpenClaw loads the model by default | The load context that setup asks for, or `contextTokens`          |
| llama.cpp   | The context that the server reports in `/props`                         | `-c 65536` when you start `llama-server`                          |
| Hearthscale | The context in the model's entry                                        | `contextWindow` and `contextTokens`, from `hearthscale model-api` |

The context needs graphics memory beside the model's file, from about 1 GB to 14 GB at 65,536 tokens, depending on the model. [How much memory does the context take?](/blog/local-llm-for-coding#context) gives the number for each model.

## Which local model should you use? {#model}

OpenClaw works through tool calls, so the model must be made to use tools. Ollama's library lists these models under [tools](https://ollama.com/search?c=tools), and OpenClaw's Ollama setup offers only models that report tool support and a context of at least 16K.

OpenClaw's managed llama.cpp setup chooses from these models by the memory of the device that runs the Gateway. Each one loads with a context of 65,536 tokens:

| Model                   | Download      | Minimum memory               |
| ----------------------- | ------------- | ---------------------------- |
| Qwen3.5 4B Q4_K_M       | About 2.7 GB  | 8 GiB                        |
| Qwen3.5 9B Q4_K_M       | About 5.7 GB  | 16 GiB                       |
| Gemma 4 12B IT Q4_K_M   | About 7.1 GB  | 24 GiB, with a graphics card |
| Muse Glimmer 30B Q4_K_M | About 16.8 GB | 32 GiB, with a graphics card |
| Qwen3.8 27B UD-Q4_K_M   | About 16.5 GB | 32 GiB, with a graphics card |

OpenClaw recommends Qwen3.8 27B first when the memory holds it, and on a device without a graphics card its recommendations stop at Qwen3.5 9B. Its documentation calls the order a product default, not a claim that one model is best at every task.

[Best local LLM for coding](/blog/local-llm-for-coding) compares the models for 8 to 32 GB of graphics memory on independent coding tests, and [Best local LLM for 8, 12, 16, 24 and 32 GB of VRAM](/blog/best-local-llm) on general tests. The examples in this guide use Qwen 3.5 9B.

## How do you use OpenClaw with Ollama? {#ollama}

1. Download the model:

   ```sh
   ollama pull qwen3.5:9b
   ```

2. Start OpenClaw with Ollama's launcher:

   ```sh
   ollama launch openclaw --model qwen3.5:9b
   ```

When the `openclaw` command is missing, the launcher asks to install OpenClaw with `npm install -g openclaw@latest`, and it needs npm and Git for that. On the first start, it shows a security notice and asks you to confirm, updates an OpenClaw that was already installed, and runs OpenClaw's onboarding without questions, with Ollama as the provider, your model, and the Gateway as a service where the device can run one. It writes the provider to `~/.openclaw/openclaw.json` with `api: "ollama"` and the key `ollama-local`, adds the model with the longest context that Ollama lists for it as `contextWindow`, and makes it the default model. It also turns on OpenClaw's Ollama web search, which needs `ollama signin` for local models. It removes provider keys such as `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from the environment of the OpenClaw commands it starts, then starts the Gateway and opens the chat. `--config` changes the model without opening the chat. `--yes`, which needs `--model`, skips the questions and downloads the model when it is missing.

OpenClaw's own install instructions add `--allow-scripts=openclaw` to `npm install` on npm 12 and on npm 11.16 and later, because npm 12 blocks the package's install scripts by default. The launcher's install command does not add it, so install OpenClaw with its installer script [first](#install). The launcher then uses that install.

The launcher does not set the context. OpenClaw sends Ollama the context as `num_ctx`, from the model entry's `params.num_ctx` or else from its `contextTokens`, and when it discovers a local model it sets `contextTokens` to 32,768 tokens, or to the model's own context when that is smaller. `contextWindow` describes the model and does not change what Ollama loads. To load a context of 64k, add `contextTokens` to the model's entry in `~/.openclaw/openclaw.json`:

```json5
{
  models: {
    providers: {
      ollama: {
        baseUrl: 'http://127.0.0.1:11434',
        apiKey: 'ollama-local',
        api: 'ollama',
        models: [{ id: 'qwen3.5:9b', name: 'qwen3.5:9b', contextTokens: 65536 }],
      },
    },
  },
}
```

The launcher keeps the fields of a model entry that it does not set itself, so `contextTokens` stays when you run it again. The context in OpenClaw's requests takes the place of Ollama's own, which is 4k tokens on a graphics card with less than 24 GiB of memory. After the first request, `ollama ps` shows the context that the model loaded with in the `CONTEXT` column, and in `PROCESSOR` how much of the model is on the graphics card.

Without the launcher, set up Ollama with OpenClaw's onboarding. This command saves the provider and the model without questions:

```sh
openclaw onboard --non-interactive --accept-risk --skip-health --auth-choice ollama --custom-base-url http://127.0.0.1:11434 --custom-model-id qwen3.5:9b
```

`openclaw models list --provider ollama` lists the models that OpenClaw sees, and `openclaw models set ollama/qwen3.5:9b` makes one the default. A model whose name ends in `:cloud` runs on Ollama's servers, not on your device.

## How do you use OpenClaw with LM Studio? {#lm-studio}

1. Start LM Studio's server:

   ```sh
   lms server start --port 1234
   ```

2. Load the model with a context of at least 32,768 tokens, in the app or with `lms load`. `lms ls` lists the keys of your models. OpenClaw's setup needs a loaded model, also when just-in-time loading is on.

   ```sh
   lms load <model_key> --context-length 65536
   ```

3. Run `openclaw onboard`, choose **LM Studio**, and choose the model at the **Default model** prompt.

Setup reads LM Studio's `/api/v1/models` and offers a loaded model only when LM Studio reports that it was trained for tools and has a context of at least 16K. The context of the loaded instance counts, not the longest context of the model. Setup can ask for a preferred load context; with 64K, it gives the model 32K for its answers. OpenClaw then loads the model through LM Studio's own load endpoint with the context it needs, and sends chat requests to LM Studio's Anthropic-compatible Messages API at `/v1/messages`.

A model's reference in OpenClaw is `lmstudio/` followed by LM Studio's key, such as `openclaw models set lmstudio/qwen/qwen3.5-9b`. If **Require Authentication** is on in LM Studio, set `LM_API_TOKEN` to an LM Studio API token before you run setup. A model load has two minutes by default; for a slow first load, raise `timeoutSeconds` under `models.providers.lmstudio`.

## How do you use OpenClaw with llama.cpp? {#llama-cpp}

OpenClaw's llama.cpp plugin ships with OpenClaw and offers two choices in `openclaw onboard`.

**Managed local server** installs llama.cpp and a model for you. Setup reads the memory, the graphics card and the free disk space of the device that runs the Gateway, recommends a model from [the table above](#model), and shows the backend, the model and the size of the download before it downloads anything. Before it makes the model the default, it checks a reply and a tool call, in which the model reads a temporary file through an OpenClaw tool. On a device without a graphics card, the first reply can take several minutes.

**Existing llama-server** connects to a server that you start yourself. Setup looks for one at `http://127.0.0.1:9931`, the default port of llama.cpp's native builds since b11521. Start `llama-server` with a context of 65,536 tokens and an alias, the name by which requests name the model:

```sh
llama-server -hf unsloth/Qwen3.5-9B-GGUF -c 65536 --alias qwen3.5-9b --host 127.0.0.1 --port 9931
```

Then choose **Existing llama-server** in `openclaw onboard`, and make the model the default:

```sh
openclaw models set llama-cpp/qwen3.5-9b
```

OpenClaw reads the server's `/health`, `/models` and `/props`. When the server reports the context it serves, OpenClaw uses that context as `contextTokens`, so `-c` sets the context for both. After you load another model, `openclaw models list --provider llama-cpp --refresh` reads it again. [How to install llama.cpp on Windows](/blog/llama-cpp-windows) shows which build to install and how to start a model.

## How do you use OpenClaw with Hearthscale? {#hearthscale}

Hearthscale is a free desktop app for Windows and Linux that runs AI models on your own devices. Hearthscale Server, which installs with it, downloads models from Hugging Face and runs them, with llama.cpp for chat models. OpenClaw can use these models through Hearthscale's model API, which answers OpenAI's Chat Completions API at `http://127.0.0.1:7286/v1`.

1. In Hearthscale, open **Settings → Model API** and turn on **Let programs on this device use your models**. In a terminal, `hearthscale model-api on` does the same, and `hearthscale model-api` shows the address, the token, and each model with its id, its device and its context in tokens.
2. Put the token in OpenClaw's environment file, `~/.openclaw/.env`, on Windows `%USERPROFILE%\.openclaw\.env`:

   ```text
   HEARTHSCALE_MODEL_API_TOKEN=<token>
   ```

3. Add Hearthscale to `~/.openclaw/openclaw.json`, with the model's id and the context that `hearthscale model-api` shows for it, then run `openclaw gateway restart`:

```json5
{
  agents: {
    defaults: { model: { primary: 'hearthscale/qwen3.5-9b' } },
  },
  models: {
    mode: 'merge',
    providers: {
      hearthscale: {
        baseUrl: 'http://127.0.0.1:7286/v1',
        apiKey: '${HEARTHSCALE_MODEL_API_TOKEN}',
        api: 'openai-completions',
        models: [
          {
            id: 'qwen3.5-9b',
            name: 'Qwen 3.5 9B',
            input: ['text'],
            contextWindow: 65536,
            contextTokens: 65536,
            maxTokens: 8192,
          },
        ],
      },
    },
  },
}
```

OpenClaw replaces `${HEARTHSCALE_MODEL_API_TOKEN}` with the value from the environment file, so the token is not in the configuration. `models.mode: "merge"` keeps OpenClaw's other providers available beside it.

The Server gives a model the longest context at which every layer fits on the graphics card, up to the model's limit. To ask for a longer one, set **Context length** in the model's Load settings, and enter the new context in OpenClaw. The layers that do not fit on the card then go to system memory, which makes the model slower. When a prompt is longer than the context the model is loaded with, the Server loads the model again with room for the prompt and its answer, up to the longest context the model reads.

The model API serves the chat models of every Hearthscale Server that Hearthscale on this device uses, including the Servers of your other devices. A model on another device has an id with `@` and the device's name, such as `qwen3.6-35b-a3b@desk`. OpenClaw then runs on this device and uses its files and commands, and only its requests to the model go to the other device, over an encrypted connection. The model API answers only while Hearthscale runs. [Use the model API from other programs](/docs/app/extend/coding-tools#api) describes it, with its errors. [Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Is a local model safe for OpenClaw? {#safety}

Prompt injection is an instruction for the agent inside content that it reads, such as a web page, an email or a file. OpenClaw's security guide names the choice of model as the first layer against it. It states that smaller and older models are easier to steer, and that for an agent with tools, or one that reads untrusted content, the risk with these models is often too high. If you use a smaller model, the guide asks for read-only tools, a sandbox for all sessions, as little access to files as possible and strict allowlists, with web search, web fetch and the browser turned off unless the inputs are tightly controlled. For an assistant that only chats, with trusted input and no tools, it calls smaller models usually fine. OpenClaw's guide to local models adds that local models do not have the safety filters of hosted providers.

OpenClaw's sandbox runs the tools in Docker or another backend, and it is off by default. `ollama launch openclaw` turns on web search. To turn the sandbox on, see [Sandboxing](https://docs.openclaw.ai/gateway/sandboxing) in OpenClaw's documentation.

[OpenClaw alternative for Windows and Linux](/compare/openclaw) compares OpenClaw and Hermes Agent with Ash, an agent app for Hearthscale whose commands run in a sandbox on devices that support it.

## Troubleshooting {#troubleshooting}

- If Ollama's onboarding offers no model, load the model first, for example with `ollama run qwen3.5:9b`. The guided setup considers only models that are loaded in memory, support tools and have a context of at least 16K. The command in [the Ollama section](#ollama) names the model itself.
- If OpenClaw answers with a cloud model, onboarding found another login. `openclaw models set ollama/qwen3.5:9b` makes the local model the default, and `openclaw models list` lists the references.
- If tool calls appear in the chat as text or JSON, check that the Ollama provider uses `http://127.0.0.1:11434` with `api: "ollama"`, not the `/v1` address. With other servers, the server's chat template must support tool calls. As a last step, `compat.supportsTools: false` on the model's entry runs the model without tools.
- If the first reply times out while Ollama loads the model, raise the time. A cold start of an Ollama model has 300 seconds by default. Set `timeoutSeconds: 600` under `models.providers.ollama`, or keep the model loaded with `params: { keep_alive: "15m" }` on its entry. For other slow servers, set `timeoutSeconds` on their provider.
- If OpenClaw reports a context error, compare `contextTokens` with the context the server loaded. Raise it within what the server holds, or load the model with a longer context. If the server rejects prompts that OpenClaw sends, lower `contextTokens` to the server's context.
- To test the connection without tools, run `openclaw infer model run --local --model ollama/qwen3.5:9b --prompt "Reply with exactly: pong" --json`. With `--gateway` in place of `--local`, the request goes through the Gateway. If both pass and agent turns fail, the cause is the model or its context, not the connection.
- If every request to Hearthscale fails with 401, the token in `~/.openclaw/.env` is missing or not the current one. Copy it again from **Settings → Model API** and run `openclaw gateway restart`. A 404 means that the model's id is not in `hearthscale model-api`.

## Sources {#sources}

Read on 12 December 2026.

- OpenClaw: [the repository](https://github.com/openclaw/openclaw) (MIT), [release 2026.12.10](https://github.com/openclaw/openclaw/releases/tag/v2026.12.10) and the npm package's Node.js requirement; the documentation's [Install](https://docs.openclaw.ai/install), [Getting started](https://docs.openclaw.ai/start/getting-started), [Windows](https://docs.openclaw.ai/platforms/windows), [Local models](https://docs.openclaw.ai/gateway/local-models), [Environment variables](https://docs.openclaw.ai/gateway/configuration/environment-variables), [Compaction](https://docs.openclaw.ai/concepts/compaction), [Context](https://docs.openclaw.ai/concepts/context), [Sandboxing](https://docs.openclaw.ai/gateway/sandboxing) and [Prompt injection](https://docs.openclaw.ai/gateway/security/prompt-injection).
- OpenClaw's provider pages: Ollama [setup](https://docs.openclaw.ai/providers/ollama/setup), [model discovery](https://docs.openclaw.ai/providers/ollama/model-discovery), [advanced configuration](https://docs.openclaw.ai/providers/ollama/advanced) (`num_ctx` and `contextTokens`) and [troubleshooting](https://docs.openclaw.ai/providers/ollama/troubleshooting); [LM Studio](https://docs.openclaw.ai/providers/lmstudio); the [llama.cpp provider](https://docs.openclaw.ai/plugins/llama-cpp), with the managed models; and the cap of 32,768 tokens in [`extensions/ollama/src/provider-models.ts`](https://github.com/openclaw/openclaw/blob/v2026.12.10/extensions/ollama/src/provider-models.ts).
- Ollama's documentation: [OpenClaw](https://docs.ollama.com/integrations/openclaw) and [Context length](https://docs.ollama.com/context-length); the launcher of `ollama launch openclaw`, [`cmd/launch/openclaw.go`](https://github.com/ollama/ollama/blob/v0.40.22/cmd/launch/openclaw.go), and the context it writes, in [`cmd/launch/model_inventory.go`](https://github.com/ollama/ollama/blob/v0.40.22/cmd/launch/model_inventory.go), in v0.40.22.
- LM Studio's documentation: [lms load](https://lmstudio.ai/docs/cli/local-models/load).
- llama.cpp's [server documentation](https://github.com/ggml-org/llama.cpp/blob/v1.1.1/tools/server/README.md) in v1.1.1: `-c`, `--alias`, `--host` and `--port`.
