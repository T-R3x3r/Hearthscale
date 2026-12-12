---
title: 'Claude Code with a local model: Ollama, LM Studio and llama.cpp'
description: 'Run Claude Code on a local model from Ollama, LM Studio, llama.cpp or Hearthscale: the environment variables, the context it needs, and the common errors.'
date: 2026-12-10
guides: local-llm-for-coding, opencode-local-model, openclaw-local-model, best-local-llm, llama-cpp-windows, ollama-vs-lm-studio
---

Claude Code is Anthropic's coding agent for the terminal. It reads and edits the files of your project and runs commands through tool calls, and it sends every request to Anthropic's Messages API. Ollama, LM Studio and llama.cpp's `llama-server` answer that API on your own device, so Claude Code can run on a local model: you set `ANTHROPIC_BASE_URL` to the address of the server and start Claude Code with the name of the model. Your prompts and files then go to your own server, and the requests use no Claude plan or API credits.

This guide shows how to install Claude Code on Windows and Linux, which variables point it at a local server, how much context the model needs and how to tell Claude Code that context, and the setup for Ollama, LM Studio, llama.cpp and Hearthscale. The versions are Claude Code 2.1.337, Ollama 0.40.21 and llama.cpp v1.1.1. The [sources](#sources) are listed at the end.

## TL;DR {#tldr}

- Set `ANTHROPIC_BASE_URL` to the server, such as `http://localhost:11434` for Ollama, and `ANTHROPIC_AUTH_TOKEN` to any value that the server accepts, then start `claude --model` with the name of the model.
- Tell Claude Code the context that the server loaded, with `CLAUDE_CODE_MAX_CONTEXT_TOKENS`. Since version 2.1.323, Claude Code assumes a context of 1 million tokens for a model that it does not know, so without the variable it compacts the conversation too late.
- Give the model a context of at least 64k tokens, as Ollama's documentation asks for Claude Code. Ollama loads a model with a context of 4k tokens on a graphics card with less than 24 GiB.
- `ollama launch claude` sets the variables, the context included, and offers to install Claude Code when it is missing. The manual setups in Ollama's and LM Studio's documentation do not set the context.
- Set `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL` and `ANTHROPIC_DEFAULT_HAIKU_MODEL` to the same model. Claude Code starts some of its helper agents on the `haiku` and `sonnet` aliases, which otherwise name Anthropic models that your server does not have.

## How do you install Claude Code on Windows and Linux? {#install}

Claude Code runs on Windows 10 version 1809 or later, Ubuntu 20.04 or later, Debian 10 or later and Alpine Linux 3.19 or later, with 4 GB of memory or more. Install it with Anthropic's native installer. On Windows, run it in PowerShell, with no administrator rights needed:

```powershell
irm https://claude.ai/install.ps1 | iex
```

On Linux:

```sh
curl -fsSL https://claude.ai/install.sh | bash
```

Then run `claude --version`, which prints the version, such as `2.1.337 (Claude Code)`. If the terminal does not find `claude`, open a new terminal. On Windows, Claude Code runs commands through its PowerShell tool, or through Git Bash when [Git for Windows](https://git-scm.com/downloads/win) is installed. When `ollama launch claude` does not find Claude Code, it asks to run the same installer.

## Which variables point Claude Code at a local server? {#variables}

Claude Code reads the address and the credential of its API from environment variables:

| Variable                                                                                          | Value for a local server                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_BASE_URL`                                                                              | The address of the server without `/v1`, such as `http://localhost:11434`                                                                    |
| `ANTHROPIC_AUTH_TOKEN`                                                                            | Any value, such as `ollama`, or the server's token when it requires one. Claude Code sends it as `Authorization: Bearer`.                    |
| `ANTHROPIC_API_KEY`                                                                               | Empty. Claude Code sends this variable to the server as `x-api-key`, so a key that you set for Anthropic's API would reach the local server. |
| `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL` | The name of the model, so that the `opus`, `sonnet` and `haiku` aliases name it                                                              |
| `CLAUDE_CODE_MAX_CONTEXT_TOKENS`                                                                  | The context that the server loaded, in tokens. See [How much context does Claude Code need?](#context)                                       |

Name the model with `--model` when you start Claude Code, or with `ANTHROPIC_MODEL`. `--model` and the `/model` command win over `ANTHROPIC_MODEL`. For Ollama with Qwen 3.5 9B, set the variables for one window in PowerShell and start Claude Code in your project's folder:

```powershell
$env:ANTHROPIC_BASE_URL = "http://localhost:11434"
$env:ANTHROPIC_AUTH_TOKEN = "ollama"
$env:ANTHROPIC_DEFAULT_OPUS_MODEL = "qwen3.5:9b"
$env:ANTHROPIC_DEFAULT_SONNET_MODEL = "qwen3.5:9b"
$env:ANTHROPIC_DEFAULT_HAIKU_MODEL = "qwen3.5:9b"
$env:CLAUDE_CODE_MAX_CONTEXT_TOKENS = "64000"
Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction Ignore
claude --model qwen3.5:9b
```

On Linux, `export` the same variables, and `ANTHROPIC_API_KEY` as an empty value:

```sh
export ANTHROPIC_BASE_URL=http://localhost:11434
export ANTHROPIC_AUTH_TOKEN=ollama
export ANTHROPIC_API_KEY=""
export ANTHROPIC_DEFAULT_OPUS_MODEL=qwen3.5:9b
export ANTHROPIC_DEFAULT_SONNET_MODEL=qwen3.5:9b
export ANTHROPIC_DEFAULT_HAIKU_MODEL=qwen3.5:9b
export CLAUDE_CODE_MAX_CONTEXT_TOKENS=64000
claude --model qwen3.5:9b
```

The variables of a terminal apply to that window and to the programs started from it. To keep them for one project, put them in the `env` block of the project's `.claude/settings.local.json`. The `env` of a settings file wins over the variables of the terminal. The file `%USERPROFILE%\.claude\settings.json` on Windows, `~/.claude/settings.json` on Linux, applies to every project, and also to your sessions with an Anthropic account. In Claude Code, run `/status`: the `Anthropic base URL` line shows where the requests go.

## How much context does Claude Code need? {#context}

The context is the number of tokens that a model processes at once, the request and its answer together. Claude Code sends its instructions and the descriptions of its tools with every request, and the conversation grows with each file that it reads. Ollama's documentation asks for a context of at least 64k tokens for Claude Code, and LM Studio's for more than about 25k.

Claude Code keeps a conversation inside the context by compaction: when the conversation reaches the context of the model, Claude Code replaces it with a summary. It knows the context of Anthropic's models. For any other model name, such as `qwen3.5:9b`, it assumes a context of 1 million tokens, and it shows a warning at the start that it does not recognize the model. A local server loads a much shorter context, so without a correction the conversation grows past the context of the model before Claude Code compacts it.

Set `CLAUDE_CODE_MAX_CONTEXT_TOKENS` to the context that the server loaded. For a model name that does not start with `claude-`, the variable applies on its own. `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `--autocompact` and `/autocompact` take no value below 100,000 tokens, so they cannot set the context of a local model.

| Server      | Context without setup                                                                       | How to set it                                               | Token counting |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------- |
| Ollama      | 4k tokens below 24 GiB of graphics memory, 32k from 24 to 48 GiB, 256k from 48 GiB          | The slider in Ollama's settings, or `OLLAMA_CONTEXT_LENGTH` | No             |
| LM Studio   | Chosen when you load the model                                                              | `lms load <model_key> --context-length 65536`               | No             |
| llama.cpp   | The model's own, lowered by `--fit` to fit in memory, and not below 4,096                   | `-c 65536`                                                  | Yes            |
| Hearthscale | The longest context at which every layer fits on the graphics card, up to the model's limit | **Context length** in the model's Load settings             | Yes            |

Token counting is the route `/v1/messages/count_tokens`. Without it, Claude Code estimates the size of the conversation from its characters. The context needs graphics memory beside the model's file, from about 1 GB to 14 GB at 65,536 tokens, depending on the model. [How much memory does the context take?](/blog/local-llm-for-coding#context) gives the number for each model.

## Which local model should you use? {#model}

The model must be made to use tools, because Claude Code reads files, edits them and runs commands through tool calls. Ollama's library lists these models under [tools](https://ollama.com/search?c=tools). In Hearthscale's Explore, an icon on a result shows that the model can use tools.

[Best local LLM for coding](/blog/local-llm-for-coding) compares the models for 8 to 32 GB of graphics memory on independent coding tests. It recommends Qwen 3.5 9B for a card with 8 to 12 GB, Qwen 3.6 35B-A3B at 3 bits for 16 GB and Qwen 3.8 27B for 24 GB. On Terminal-Bench 4.1, four current cloud models solved 59 to 65 percent of the tasks, and the local models 0 to 29 percent. Give a small model such as Qwen 3.5 9B small changes that are easy to check. The examples in this guide use Qwen 3.5 9B.

## How do you use Claude Code with Ollama? {#ollama}

1. Download the model:

   ```sh
   ollama pull qwen3.5:9b
   ```

2. Set Ollama's context length to 64k. In the Ollama app, move the context length slider in its settings. Without the app, start Ollama's server with the variable. In PowerShell:

   ```powershell
   $env:OLLAMA_CONTEXT_LENGTH="64000"; ollama serve
   ```

3. Start Claude Code in your project's folder with Ollama's launcher:

   ```sh
   ollama launch claude --model qwen3.5:9b
   ```

`ollama launch claude` starts Claude Code with the address of your Ollama server as `ANTHROPIC_BASE_URL`, `ollama` as the token and an empty API key, and with the model as `opus`, `sonnet`, `haiku` and the model of subagents. It reads the context that Ollama serves the model with and passes it as `CLAUDE_CODE_MAX_CONTEXT_TOKENS`. It also sets `CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST`, so Claude Code ignores an address or a key in your settings files, and it turns off Claude Code's error reports, the `/feedback` command and the quality surveys. It sets all of these in Claude Code's environment for that start only. Without `--model`, it asks you to choose a model. `--yes`, which needs `--model`, skips the questions and downloads the model when it is missing, and words after `--` go to Claude Code unchanged.

The manual setup in Ollama's documentation sets the address, the token and the empty API key, but not the context or the aliases. For a manual setup, use all the variables of [the example above](#variables).

After the first request, `ollama ps` shows the context that the model loaded with in the `CONTEXT` column, and in `PROCESSOR` how much of the model is on the graphics card. Ollama's Anthropic API does not support `/v1/messages/count_tokens`, `tool_choice` or `cache_control` blocks. A model whose name ends in `:cloud`, such as `gemma4:cloud`, runs on Ollama's servers, not on your device.

## How do you use Claude Code with LM Studio? {#lm-studio}

LM Studio answers Anthropic's Messages API at `/v1/messages` on the port of its server.

1. Start LM Studio's server:

   ```sh
   lms server start --port 1234
   ```

2. Load the model with a context of 65,536 tokens. `lms ls` lists the keys of your models.

   ```sh
   lms load <model_key> --context-length 65536
   ```

3. Set the variables of [the example above](#variables) with these values, the three `ANTHROPIC_DEFAULT_*_MODEL` variables set to the model's key, and start Claude Code. In PowerShell:

   ```powershell
   $env:ANTHROPIC_BASE_URL = "http://localhost:1234"
   $env:ANTHROPIC_AUTH_TOKEN = "lmstudio"
   $env:CLAUDE_CODE_ATTRIBUTION_HEADER = "0"
   $env:CLAUDE_CODE_MAX_CONTEXT_TOKENS = "65536"
   claude --model <model_key>
   ```

`CLAUDE_CODE_ATTRIBUTION_HEADER=0`, which LM Studio's guide sets, makes Claude Code leave out the attribution block at the start of its system prompt. The block holds Claude Code's version and a fingerprint of the conversation, and a server other than Anthropic's reads it as part of the prompt. If **Require Authentication** is on in LM Studio, set `ANTHROPIC_AUTH_TOKEN` to an LM Studio API token. LM Studio then accepts the token as `Authorization: Bearer` or as `x-api-key`.

## How do you use Claude Code with llama.cpp? {#llama-cpp}

`llama-server` answers Anthropic's Messages API at `/v1/messages` and counts tokens at `/v1/messages/count_tokens`. Start it with a context of 65,536 tokens and an alias, the name by which requests name the model:

```sh
llama-server -hf unsloth/Qwen3.5-9B-GGUF -c 65536 --alias qwen3.5-9b
```

After llama.cpp's install script on Windows, the command is `llama serve`. `llama-server` listens on `http://127.0.0.1:9931` and applies the model's chat template with its Jinja engine by default, which tool calls need. [How to install llama.cpp on Windows](/blog/llama-cpp-windows) shows which build to install and how to start a model.

Then set the variables of [the example above](#variables) with these values, the three `ANTHROPIC_DEFAULT_*_MODEL` variables set to `qwen3.5-9b`, and start Claude Code. In PowerShell:

```powershell
$env:ANTHROPIC_BASE_URL = "http://127.0.0.1:9931"
$env:ANTHROPIC_AUTH_TOKEN = "llama"
$env:CLAUDE_CODE_MAX_CONTEXT_TOKENS = "65536"
claude --model qwen3.5-9b
```

Without `-c`, `llama-server` loads the context of the model, lowered by `--fit` to what fits in memory, so set `-c` to know the number to give Claude Code. Started with no model, `llama-server` runs in router mode and names each model by an id of the form `unsloth/Qwen3.5-9B-GGUF:Q4_K_M`. [Router mode](/blog/opencode-local-model#router) shows how to list the ids.

## How do you use Claude Code with Hearthscale? {#hearthscale}

Hearthscale is a free desktop app for Windows and Linux that runs AI models on your own devices. Hearthscale Server, which installs with it, downloads models from Hugging Face and runs them, with llama.cpp for chat models. Hearthscale's model API answers Anthropic's Messages API at `http://127.0.0.1:7286` with the chat models of all your devices, and Hearthscale starts Claude Code set up for the model you choose:

1. Open **Settings → Model API** and turn on **Let programs on this device use your models**.
2. Under **Coding tools**, choose a model in the menu on the card of Claude Code.
3. Choose **Open in a folder…** and select your project's folder. Your default terminal app opens in that folder, and Claude Code starts there on the model you chose.

In a terminal, `hearthscale launch claude` does the same in the current folder. If the model API is off, the command turns it on and says so. Without `--model`, it lists the models and asks for a number:

```text
$ hearthscale launch claude
the model API is now on at http://127.0.0.1:7286
  1  Qwen3.5 9B, This device
  2  Qwen3.6 35B-A3B, desk
model number: 2
```

The command gives Claude Code `--model` with the model's id, and `ANTHROPIC_BASE_URL`, `ANTHROPIC_MODEL`, the `ANTHROPIC_DEFAULT_*_MODEL` variables and `CLAUDE_CODE_MAX_CONTEXT_TOKENS` with the model's context, both in its environment and in an inline `--settings`, which wins over the `env` of your own settings files. The token goes only in its environment, as `ANTHROPIC_AUTH_TOKEN`. Hearthscale changes no file of Claude Code, so `claude` started on its own keeps your usual setup and account.

A model on another device has an id with `@` and the device's name, such as `qwen3.6-35b-a3b@desk`. Claude Code then runs on your laptop, reads and edits the files there and runs its commands there, and only its requests to the model go to the other device, over an encrypted connection. That device gets no access to the files, commands or credentials of the device that runs Claude Code.

The Server gives a model the longest context at which every layer fits on the graphics card, up to the model's limit, and Hearthscale passes that context to Claude Code. To ask for a longer one, set **Context length** in the model's Load settings. The layers that do not fit on the card then go to system memory, which makes the model slower. When a prompt is longer than the context the model is loaded with, the Server loads the model again with room for the prompt and its answer, up to the longest context the model reads. A prompt longer than that ends with Anthropic's own error, `prompt is too long: <tokens> tokens > <context> maximum`.

[Use Claude Code and Codex with your models](/docs/app/extend/coding-tools) describes the model API, with its errors, and [Claude Code with local models](/claude-code-local-models) shows the setup. [Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## What does Claude Code still send to Anthropic? {#anthropic}

With a local server, your prompts, your files and the model's answers go only to that server. Claude Code still makes some requests of its own: usage metrics, reports you send with `/feedback`, session quality surveys, its update checks, and a safety check that sends Anthropic the host name of each address that its WebFetch tool opens. The metrics never include your code, prompts or file paths. Claude Code's system requirements list an internet connection.

To turn these requests off, add this to Claude Code's settings file, `~/.claude/settings.json`, on Windows `%USERPROFILE%\.claude\settings.json`:

```json
{
  "env": {
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"
  },
  "skipWebFetchPreflight": true
}
```

`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turns off all of these but the WebFetch check, automatic updates included, so update Claude Code yourself with `claude update`. `skipWebFetchPreflight` turns off the WebFetch check. The settings apply to every Claude Code session, also with your Anthropic account.

## Troubleshooting {#troubleshooting}

- If `/status` shows no `Anthropic base URL` line, the variables did not reach Claude Code. Start `claude` from the window in which you set them, and check that the `env` of a settings file does not set other values.
- If Claude Code warns `Model "qwen3.5:9b" isn't recognized · context assumed to be 1m tokens`, set `CLAUDE_CODE_MAX_CONTEXT_TOKENS` to the context that the server loaded. The warning no longer appears once Claude Code uses the context you gave it.
- If a request fails because the model is not found, the name after `--model`, or one of the `ANTHROPIC_DEFAULT_*_MODEL` variables, is not a model of the server. `ollama list`, `lms ls` and llama.cpp's `/v1/models` list the names, and `hearthscale model-api` the ids.
- If the answers lose track of what happened earlier in a session, compare the context that the server loaded with `CLAUDE_CODE_MAX_CONTEXT_TOKENS`. `ollama ps` shows Ollama's, and the `-c` value is llama.cpp's.
- If a request times out while a model partly in system memory processes a long prompt, raise `API_TIMEOUT_MS`, the time in milliseconds that each request has to receive its response headers, 600,000 by default. [Prompt processing speed](/blog/local-llm-for-coding#speed) gives the wait for a long prompt on each kind of device.
- If Claude Code warns at the start about two credentials, run `/status` to see which one is active. `/logout` removes a saved sign-in, so that only the token of the variable remains.
- If every request to Hearthscale fails with 401 and `The request does not carry the model API's token.`, the `env` of your own Claude Code settings sets `ANTHROPIC_AUTH_TOKEN`, and that token replaces the model API's. Remove it from the settings file.

## Sources {#sources}

Read on 10 December 2026.

- Claude Code's documentation: [Advanced setup](https://code.claude.com/docs/en/setup), [Environment variables](https://code.claude.com/docs/en/env-vars), [Model configuration](https://code.claude.com/docs/en/model-config) (compaction and the context of a model that Claude Code does not recognize), [Connect Claude Code to an LLM gateway](https://code.claude.com/docs/en/llm-gateway-connect), the [gateway compatibility guide](https://code.claude.com/docs/en/llm-gateway-protocol) (the context of 1 million tokens since 2.1.323, token counting and the attribution block), [Subagents](https://code.claude.com/docs/en/sub-agents) and [Data usage](https://code.claude.com/docs/en/data-usage).
- The npm package [@anthropic-ai/claude-code](https://www.npmjs.com/package/@anthropic-ai/claude-code), version 2.1.337 of 4 December 2026.
- Ollama's documentation: [Claude Code](https://docs.ollama.com/integrations/claude-code), [Anthropic compatibility](https://docs.ollama.com/api/anthropic-compatibility) and [Context length](https://docs.ollama.com/context-length); the Claude Code launcher of `ollama launch`, [`cmd/launch/claude.go`](https://github.com/ollama/ollama/blob/v0.40.21/cmd/launch/claude.go) and the context it reads in [`cmd/launch/launch.go`](https://github.com/ollama/ollama/blob/v0.40.21/cmd/launch/launch.go), in v0.40.21.
- LM Studio's documentation: [Claude Code](https://lmstudio.ai/docs/integrations/claude-code), the [Anthropic-compatible endpoints](https://lmstudio.ai/docs/developer/anthropic-compat) and [lms load](https://lmstudio.ai/docs/cli/local-models/load).
- llama.cpp's [server documentation](https://github.com/ggml-org/llama.cpp/blob/v1.1.1/tools/server/README.md) in v1.1.1: `/v1/messages`, `/v1/messages/count_tokens`, the port, `-c`, `--fit`, `--jinja` and `--alias`.
