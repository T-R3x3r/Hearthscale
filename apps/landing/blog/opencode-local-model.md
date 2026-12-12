---
title: 'OpenCode with a local model: Ollama, LM Studio and llama.cpp'
description: 'Set up OpenCode 2 with a local model from Ollama, LM Studio, llama.cpp or Hearthscale: the opencode.json config, the 64k context it needs, and the common errors.'
date: 2026-12-09
guides: claude-code-local-model, openclaw-local-model, local-llm-for-coding, best-local-llm, llama-cpp-windows, ollama-vs-lm-studio
---

OpenCode is an open source coding agent that runs in a terminal, as a desktop app or in a browser. It reads and edits the files of your project and runs commands through tool calls, and it has no model of its own. OpenCode 2 finds the models of Ollama, LM Studio and vLLM on your own device without setup, and you add any other server that answers OpenAI's API, such as llama.cpp's `llama-server` or Hearthscale, in its configuration file.

This guide shows how to install OpenCode on Windows and Linux, where its configuration file is, how much context a local model needs for it, and the setup for Ollama, LM Studio, llama.cpp and Hearthscale. The versions are OpenCode 2.5.0, published on 9 December 2026, Ollama 0.40.21 and llama.cpp v1.1.1. The [sources](#sources) are listed at the end.

## TL;DR {#tldr}

- Install OpenCode 2 with `npm install -g @opencode/cli`. The npm package `opencode-ai`, which Ollama's documentation and `ollama launch opencode` install on Windows, is OpenCode 1, version 1.19.6.
- Give the model a context of at least 64k tokens, as Ollama's documentation asks for OpenCode. Ollama loads a model with a context of 4k tokens on a graphics card with less than 24 GiB, so set its context length before you start OpenCode.
- Tell OpenCode the context that the server loaded, with `limit` in `opencode.json`. For an Ollama model, OpenCode reads the longest context the model was trained for, and for a server it does not find by itself, it assumes 200,000 tokens. When OpenCode assumes more context than the server loaded, it compacts the conversation too late.
- For llama.cpp, start `llama-server -hf unsloth/Qwen3.5-9B-GGUF -c 65536 --alias qwen3.5-9b` and add it as a provider with the package `@opencode/ai/providers/openai-compatible` and the address `http://127.0.0.1:9931/v1`, as in [the example below](#llama-cpp).
- OpenCode 2 sends model requests from one background server for your user account. An API key in an environment variable reaches that server through `opencode service set env`, not through the variables of your terminal.

## Which OpenCode version do you have? {#version}

OpenCode 2.0.0 was published on 11 September 2026, and it uses the same `opencode` command as OpenCode 1. Run `opencode --version` to see which one you have. Both are still published, under different names:

|                         | OpenCode 1                      | OpenCode 2                            |
| ----------------------- | ------------------------------- | ------------------------------------- |
| npm package             | `opencode-ai`                   | `@opencode/cli`                       |
| Install script          | `https://opencode.ai/install`   | `https://opencode.ai/v2/install`      |
| Providers in the config | `provider`, `npm` and `options` | `providers`, `package` and `settings` |
| Latest version          | 1.19.6                          | 2.5.0                                 |

Ollama's manual setup, and guides written before OpenCode 2, use OpenCode 1's format. OpenCode 2's migration guide states that OpenCode 1's supported configuration fields should keep working, and it maps `provider`, `npm` and `options` to their new names. This guide uses OpenCode 2's format.

When OpenCode is missing, `ollama launch opencode` installs it: on Windows with `npm install -g opencode-ai@latest`, and on Linux with the script at `https://opencode.ai/install`. Both install OpenCode 1, so install OpenCode 2 first if you want it.

## How do you install OpenCode on Windows? {#install}

OpenCode's documentation states that Windows package managers are not supported. On Windows, install OpenCode 2 in one of three ways:

- With npm, if Node.js is installed, run `npm install -g @opencode/cli`. The package selects the `opencode` program for your system when it installs.
- Download the standalone CLI for Windows x64, x64 (baseline) or ARM64 from [OpenCode's documentation](https://opencode.ai/docs/), extract it and add its folder to your path.
- Install OpenCode Desktop, which has installers for Windows x64 and ARM64.

On Linux, run `curl -fsSL https://opencode.ai/v2/install | bash`, which installs OpenCode in `~/.opencode/bin`, or use npm.

Open a terminal in your project's folder and run `opencode`. OpenCode 2 starts one shared background server for your user account, or connects to the one that is already running, and every OpenCode window uses it. That server holds the sessions, the configuration and the provider credentials, and it sends the requests to the model. `opencode --standalone` starts a private server for one window instead.

## Where is the OpenCode config file? {#config}

OpenCode reads its settings from `opencode.json`, or from `opencode.jsonc`, which allows comments and trailing commas. The global file applies to every project:

- Windows: `%USERPROFILE%\.config\opencode\opencode.json`
- Linux: `~/.config/opencode/opencode.json`

An `opencode.json` in a project's folder, or in its `.opencode` folder, applies to that project and overrides the global file where both set the same thing. `opencode debug paths config` prints the configuration folder, and the `OPENCODE_CONFIG_DIR` environment variable moves it. OpenCode reloads a configuration file when it changes.

The examples below go in the global file, so that the model works in every project. Each starts with `"$schema": "https://opencode.ai/config.json"`, which lets an editor check the file. `model` sets the default model, as the provider's id, a slash and the model's id. `/models` in OpenCode chooses another model for the current session.

## How much context does OpenCode need? {#context}

The context is the number of tokens that a model processes at once, the request and its answer together. OpenCode sends its instructions and the descriptions of its tools with every request, and the conversation grows with each file it reads. Ollama's documentation for OpenCode asks for a context of 64k tokens or more.

OpenCode keeps the conversation inside the context by compaction: when the conversation nears the limit, it replaces the older messages with a summary. By default, it keeps 15 percent of the context free, and at least 16k tokens, so with a context of 65,536 tokens compaction starts at about 49,000. Compaction cannot make room when OpenCode's instructions and tools alone take most of the context.

OpenCode takes the size of the context from the model's `limit.input`, capped at its `limit.context`. For Ollama and LM Studio, it reads a value from the server. For any other server, it assumes a context of 200,000 tokens and an answer of up to 32,000. When that number is larger than the context the server loaded, OpenCode compacts too late, and requests grow longer than the model's context. Set the context in two places: in the server, and as `limit` in `opencode.json`.

| Server      | Context without setup                                                                       | How to set it                                                                       | What OpenCode reads                                                     |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Ollama      | 4k tokens below 24 GiB of graphics memory, 32k from 24 to 48 GiB, 256k from 48 GiB          | The slider in Ollama's settings, or `OLLAMA_CONTEXT_LENGTH`                         | The longest context the model was trained for                           |
| LM Studio   | Chosen when you load the model                                                              | `lms load <model_key> --context-length 65536`                                       | The context of the loaded model, or the model's longest when not loaded |
| llama.cpp   | The model's own, lowered by `--fit` to fit in memory, and not below 4,096                   | `-c 65536`                                                                          | Nothing, so the 200,000 default applies                                 |
| Hearthscale | The longest context at which every layer fits on the graphics card, up to the model's limit | `context_tokens` in the request, or **Context length** in the model's Load settings | Nothing, so the 200,000 default applies                                 |

The context needs graphics memory beside the model's file, from about 1 GB to 14 GB at 65,536 tokens, depending on the model. [How much memory does the context take?](/blog/local-llm-for-coding#context) gives the number for each model.

## Which local model should you use? {#model}

The model must be made to use tools, because OpenCode reads files, edits them and runs commands through tool calls. OpenCode reads whether a model can use tools from Ollama's `tools` capability and LM Studio's `trained_for_tool_use`. For a model of a server that it does not find by itself, it assumes that the model can.

[Best local LLM for coding](/blog/local-llm-for-coding) compares the models for 8 to 32 GB of graphics memory on independent coding tests. It recommends Qwen 3.5 9B for a card with 8 to 12 GB and Qwen 3.6 35B-A3B at 3 bits for 16 GB. The examples below use Qwen 3.5 9B.

## How do you use OpenCode with Ollama? {#ollama}

1. Download the model:

   ```sh
   ollama pull qwen3.5:9b
   ```

2. Set Ollama's context length to 64k. In the Ollama app, move the context length slider in its settings. Without the app, start Ollama's server with the variable. In PowerShell:

   ```powershell
   $env:OLLAMA_CONTEXT_LENGTH="64000"; ollama serve
   ```

3. Start OpenCode and choose the model in `/models`. OpenCode finds Ollama at `http://127.0.0.1:11434` and lists each model that generates text as `ollama/` followed by its name, such as `ollama/qwen3.5:9b`.

After the first request, `ollama ps` shows the context that the model loaded with in the `CONTEXT` column, and in `PROCESSOR` how much of the model is on the graphics card.

OpenCode takes the context of an Ollama model from the model's metadata, which states the longest context the model was trained for, 262,144 tokens for Qwen 3.5 9B, and not the context Ollama loaded. Set the limits to Ollama's context length in `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "ollama/qwen3.5:9b",
  "providers": {
    "ollama": {
      "models": {
        "qwen3.5:9b": {
          "limit": { "context": 64000, "input": 64000, "output": 8192 }
        }
      }
    }
  }
}
```

Set `input` as well as `context`, because OpenCode's window is the input limit capped at the context limit, and a limit that the file leaves out keeps the value OpenCode read. For Ollama on another port or device, set `settings.baseURL` of the `ollama` provider to its address with `/v1`, such as `http://127.0.0.1:5678/v1`.

`ollama launch opencode` sets the limits for you. It loads the model you choose, reads the context Ollama loaded it with, and starts OpenCode with that context as the model's limits and a quarter of it, at most 8,192 tokens, for the answer. It passes them in the `OPENCODE_CONFIG_CONTENT` environment variable and writes no configuration file. With OpenCode 2, it starts OpenCode with `--standalone`, because the shared background server would not get that variable. The context itself still comes from Ollama's setting.

## How do you use OpenCode with LM Studio? {#lm-studio}

1. Start LM Studio's server:

   ```sh
   lms server start --port 1234
   ```

2. Load the model with a context of 65,536 tokens. `lms ls` lists the keys of your models.

   ```sh
   lms load <model_key> --context-length 65536
   ```

3. Start OpenCode and choose the model in `/models`. OpenCode finds LM Studio at `http://127.0.0.1:1234` and lists each language model as `lmstudio/` followed by its key.

OpenCode reads the context of the loaded model, and while the model is not loaded, the longest context the model reads. Load the model before you start OpenCode, or set its `limit` as for Ollama. If LM Studio requires authentication, set `apiKey` in the `settings` of the `lmstudio` provider to `{env:LMSTUDIO_API_KEY}`, and give that variable to OpenCode's server as described in [How do you give OpenCode an API key?](#api-keys)

## How do you use OpenCode with llama.cpp? {#llama-cpp}

OpenCode does not find llama.cpp by itself, so you add it as a provider. Start `llama-server` with a context of 65,536 tokens and an alias, the id by which requests name the model:

```sh
llama-server -hf unsloth/Qwen3.5-9B-GGUF -c 65536 --alias qwen3.5-9b
```

After llama.cpp's install script on Windows, the command is `llama serve`. `llama-server` listens on `http://127.0.0.1:9931` and applies the model's chat template with its Jinja engine by default, which tool calls need. [How to install llama.cpp on Windows](/blog/llama-cpp-windows) shows which build to install and how to start a model.

Then add llama.cpp to `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "llamacpp/qwen3.5-9b",
  "providers": {
    "llamacpp": {
      "name": "llama.cpp",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:9931/v1"
      },
      "models": {
        "qwen3.5-9b": {
          "name": "Qwen 3.5 9B",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 65536, "output": 8192 }
        }
      }
    }
  }
}
```

OpenCode sends the key of each entry under `models` as the model's id, so the key must match the `--alias`. Without `--alias`, `llama-server` names a model that you load with `-m` by the path of its file. Set `limit.context` to the value of `-c`.

### Router mode {#router}

Started with no model, `llama-server` runs in router mode: it serves every model in its cache and loads the one that a request names, with the options that you start it with, such as `-c 65536`. The router sets the ids itself and replaces an alias. To list them, run `(Invoke-RestMethod http://127.0.0.1:9931/models).data.id` in PowerShell, or `curl http://127.0.0.1:9931/models` on Linux. An id has the form `ggml-org/gemma-3-4b-it-GGUF:Q4_K_M`. Add an entry for each model you use, with a short key and the router's id as `modelID`:

```json
"qwen3.5-9b": {
  "modelID": "unsloth/Qwen3.5-9B-GGUF:Q4_K_M",
  "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
  "limit": { "context": 65536, "output": 8192 }
}
```

## How do you give OpenCode an API key? {#api-keys}

OpenCode 2 sends model requests from its background server, so `{env:NAME}` in `opencode.json` reads the environment of that server, not of your terminal. A variable that is not set becomes an empty string. Give the server a variable with `opencode service set env`:

```sh
opencode service set env HEARTHSCALE_MODEL_API_TOKEN <token>
```

The command stops the running server, and the next OpenCode command starts it with the new value. `opencode service unset env HEARTHSCALE_MODEL_API_TOKEN` removes the variable. For one window, start a private server with the variable instead, in PowerShell:

```powershell
$env:HEARTHSCALE_MODEL_API_TOKEN="<token>"; opencode --standalone
```

## How do you use OpenCode with Hearthscale? {#hearthscale}

Hearthscale is a free desktop app for Windows and Linux that runs AI models on your own devices. Hearthscale Server, which installs with it, downloads models from Hugging Face and runs them, with llama.cpp for chat models. OpenCode can use these models through Hearthscale's model API, which answers OpenAI's Chat Completions and Responses APIs and Anthropic's Messages API at `http://127.0.0.1:7286`.

1. In Hearthscale, open **Settings → Model API** and turn on **Let programs on this device use your models**. In a terminal, `hearthscale model-api on` does the same, and `hearthscale model-api` shows the address, the token, and each model with its id, its device and its context in tokens.
2. Give OpenCode's server the token with `opencode service set env HEARTHSCALE_MODEL_API_TOKEN <token>`, as [above](#api-keys).
3. Add Hearthscale to `opencode.json`, with the model's id as the key:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "hearthscale/qwen3.5-9b",
  "providers": {
    "hearthscale": {
      "name": "Hearthscale",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:7286/v1",
        "apiKey": "{env:HEARTHSCALE_MODEL_API_TOKEN}"
      },
      "body": { "context_tokens": 65536 },
      "models": {
        "qwen3.5-9b": {
          "name": "Qwen 3.5 9B",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 65536, "output": 8192 }
        }
      }
    }
  }
}
```

OpenCode adds `body` to every request. With `context_tokens`, the Server loads the model with at least that much context, with part of it in system memory if the graphics memory is short. If the device cannot hold that context, the Server refuses the request with a message that says why. When a prompt is longer than the context the model is loaded with, the Server loads the model again with room for the prompt and its answer, up to the longest context the model reads, and runs the request once more.

The model API serves the chat models of every Hearthscale Server that Hearthscale on this device uses, including the Servers of your other devices. A model on another device has an id with `@` and the device's name, such as `qwen3.6-35b-a3b@desk`. OpenCode then runs on your laptop, reads and edits the files there and runs its commands there, and only its requests to the model go to the other device, over an encrypted connection. The model API answers only while Hearthscale runs. To use only the models of the device that runs OpenCode, connect to the Server's local API at `http://127.0.0.1:7283/v1` instead, with the token from **Copy token** on the Server's **API & access** page. [Use the model API from other programs](/docs/app/extend/coding-tools#api) describes both, with their errors.

`hearthscale launch claude` and `hearthscale launch codex` start Claude Code or Codex on the same models and set them up for the model you choose. See [Claude Code with local models](/claude-code-local-models). [Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Troubleshooting {#troubleshooting}

- If `/models` shows no Ollama model, check that Ollama answers at `http://127.0.0.1:11434/api/tags`. OpenCode lists only the models that generate text, so an embedding model does not appear.
- If OpenCode reports `Model unavailable: provider/model`, the id is not in the configuration, or the server no longer lists the model. The reference uses the key of the entry under `models`, not its `modelID`.
- If `No model is available for session` appears, no provider has a model that OpenCode can use. Check that the server runs, then choose a model in `/models`.
- If the answers lose track of what happened earlier in a session, compare the context that the server loaded with `limit` in `opencode.json`. `ollama ps` shows Ollama's, and the `-c` value is llama.cpp's.
- If a request fails with a transport error after several minutes, the server took longer than OpenCode waits: up to five minutes for the response headers and fifteen minutes between the parts of a streamed answer. A model partly in system memory can take that long to process a long prompt. OpenCode retries a timed-out request up to three times. Set `headerTimeout` or `chunkTimeout` in the provider's `settings` to a number of milliseconds, such as `900000`, or to `false` for no limit. [Prompt processing speed](/blog/local-llm-for-coding#speed) gives the wait for a long prompt on each kind of device.
- If Hearthscale answers 401, OpenCode's server has no token or an old one. Run `opencode service set env HEARTHSCALE_MODEL_API_TOKEN <token>` again with the token that `hearthscale model-api` shows.
- If a change to `opencode.json` has no effect, check that no project file overrides it, and restart the background server with `opencode service restart`.
- OpenCode writes its log to `~/.local/share/opencode/log/opencode.log`, on Windows `%USERPROFILE%\.local\share\opencode\log\opencode.log`, and `opencode debug paths log` prints the folder. The lines with `role=server` show the activity of the providers and the tools.

## Sources {#sources}

Read on 9 December 2026.

- OpenCode on GitHub: the [repository](https://github.com/anomalyco/opencode) and its [MIT licence](https://github.com/anomalyco/opencode/blob/dev/LICENSE), [release v2.5.0](https://github.com/anomalyco/opencode/releases/tag/v2.5.0), the folders in [`paths.rs`](https://github.com/anomalyco/opencode/blob/v2.5.0/packages/cli-rs/crates/local/src/paths.rs), and the discovery of [Ollama](https://github.com/anomalyco/opencode/blob/v2.5.0/packages/core/src/plugin/provider/ollama.ts) and [LM Studio](https://github.com/anomalyco/opencode/blob/v2.5.0/packages/core/src/plugin/provider/lmstudio.ts) models.
- OpenCode's documentation: the [install instructions](https://opencode.ai/docs/), [Config](https://opencode.ai/docs/config), [Providers](https://opencode.ai/docs/providers), [Models](https://opencode.ai/docs/models), [Compaction](https://opencode.ai/docs/compaction), the [CLI](https://opencode.ai/docs/cli), [CLI providers](https://opencode.ai/docs/cli/providers), [Troubleshooting](https://opencode.ai/docs/troubleshooting) and [Migrate from V1](https://opencode.ai/docs/migrate-v1).
- The npm packages [@opencode/cli](https://www.npmjs.com/package/@opencode/cli) and [opencode-ai](https://www.npmjs.com/package/opencode-ai), with their versions and dates.
- Ollama's documentation: [OpenCode](https://docs.ollama.com/integrations/opencode) and [Context length](https://docs.ollama.com/context-length); the OpenCode launcher of `ollama launch`, [`cmd/launch/opencode.go`](https://github.com/ollama/ollama/blob/v0.40.21/cmd/launch/opencode.go) in v0.40.21; the [qwen3.5](https://ollama.com/library/qwen3.5) tags.
- The context length of Qwen 3.5 9B, `max_position_embeddings` in its [configuration](https://huggingface.co/Qwen/Qwen3.5-9B/blob/main/config.json) on Hugging Face.
- LM Studio's documentation: [lms load](https://lmstudio.ai/docs/cli/local-models/load) and the [lms CLI](https://lmstudio.ai/docs/cli).
- llama.cpp's [server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md): the port, `-c`, `--fit`, `--jinja`, `--alias` and router mode.
