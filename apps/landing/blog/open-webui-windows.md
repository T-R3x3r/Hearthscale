---
title: 'How to install Open WebUI on Windows without Docker'
description: 'Install Open WebUI on Windows with uv, pip or the desktop app instead of Docker, and connect it to local models from Ollama, llama.cpp, LM Studio or Hearthscale.'
date: 2026-12-07
guides: llama-cpp-windows, opencode-local-model, claude-code-local-model, ollama-vs-lm-studio, best-local-llm, run-ai-locally
---

Open WebUI is a self-hosted web interface for chatting with AI models, with accounts for several people, documents, web search and tools. It has no models of its own: it connects to Ollama, and to any server that answers OpenAI's Chat Completions API, such as llama.cpp, LM Studio or a cloud provider. Its documentation recommends Docker for most installs, and its Docker instructions for Windows use Docker Desktop with WSL 2. The same documentation states that a native Windows install with pip, uv or Conda suits personal use.

This guide shows three ways to install Open WebUI on Windows without Docker, where Open WebUI keeps your chats, how to connect it to a model on your own device, and what to check when it does not start. The versions are Open WebUI 0.13.5, published on 25 November 2026, and Open WebUI Desktop 0.1.4, published on 2 November 2026. The [sources](#sources) are listed at the end.

## TL;DR {#tldr}

- The shortest way is uv. Install it with `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`, then run `$env:DATA_DIR="C:\open-webui\data"; uvx --python 3.12 open-webui@latest serve` in a new PowerShell window and open `http://localhost:8080`. uv downloads Python 3.12 if your device does not have it.
- Open WebUI runs on Python 3.11 and 3.12, and not on Python 3.13. For a pip install, create a virtual environment with Python 3.12 and run `python -m pip install open-webui` in it.
- Open WebUI Desktop is a Windows installer of 132 MB that downloads Python and Open WebUI for you and shows Open WebUI in its own window. It needs at least 5 GB of disk space.
- Set `DATA_DIR` to a folder outside the Python environment. Without it, a pip install keeps your chats inside the environment, where removing the environment deletes them, and uv can keep them in a temporary folder.
- Open WebUI finds Ollama at `http://localhost:11434` without setup. Add llama.cpp, LM Studio or Hearthscale under **Settings > Connections** as an OpenAI API connection, with the addresses in [the table below](#connect).

## Which install method should you use? {#methods}

| Method             | What you install first                 | Address                 | Update                            |
| ------------------ | -------------------------------------- | ----------------------- | --------------------------------- |
| uv                 | uv, which downloads Python 3.12        | `http://localhost:8080` | `@latest` in the command          |
| pip                | Python 3.11 or 3.12                    | `http://localhost:8080` | `pip install -U open-webui`       |
| Open WebUI Desktop | Nothing; Windows 10 or later           | `http://localhost:8080` | The app updates Open WebUI        |
| Docker             | Docker Desktop with its WSL 2 back end | `http://localhost:3000` | Pull the image and start it again |

With uv and pip, you install Open WebUI's package from PyPI. The package of version 0.13.5 is a download of 111 MB, and pip or uv installs the libraries it depends on with it, among them Sentence Transformers, which runs Open WebUI's own embedding model for documents. The desktop app installs Open WebUI for you. With Docker, the `:main` image is a download of 1.62 GB, and the `:slim` image of 197 MB leaves out the local embedding, document extraction and voice models and uses outside services for them.

Open WebUI's documentation recommends Docker for most installs and Linux for production. For one person on a Windows device, uv is the shortest install, pip gives you a Python environment that you manage yourself, and the desktop app needs no terminal.

## How do you install Open WebUI with uv? {#uv}

uv is a Python package manager from Astral. When a program needs a Python version that your device does not have, uv downloads that version, so you don't install Python yourself.

1. Open PowerShell and install uv:

   ```powershell
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
   ```

   The script installs uv in `%USERPROFILE%\.local\bin` and adds that folder to your path. Open a new PowerShell window, so that it finds `uv`.

2. Start Open WebUI:

   ```powershell
   $env:DATA_DIR="C:\open-webui\data"; uvx --python 3.12 open-webui@latest serve
   ```

3. When the log shows `Application startup complete`, open `http://localhost:8080` in your browser.

`uvx` runs Open WebUI from uv's cache, in an environment of its own, and `@latest` makes uv install the newest release of Open WebUI when one is available. `DATA_DIR` keeps your chats and settings in `C:\open-webui\data`. Without it, uv can keep them in a temporary folder that is deleted when the process ends. The first start takes longer than later ones, because uv downloads Python 3.12, Open WebUI and its libraries, and Open WebUI downloads its embedding model.

## How do you install Open WebUI with pip? {#pip}

With pip, you install Python yourself and keep Open WebUI in a virtual environment of its own. Open WebUI supports Python 3.11 and 3.12. Python 3.13 is not supported, because some of Open WebUI's libraries have no release for it, and an install on Python 3.13 fails or breaks when Open WebUI runs.

1. Install Python 3.12 from python.org, or with winget:

   ```powershell
   winget install Python.Python.3.12
   ```

2. Create a virtual environment with Python 3.12 and activate it:

   ```powershell
   py -3.12 -m venv C:\open-webui\venv
   C:\open-webui\venv\Scripts\Activate.ps1
   ```

3. Install Open WebUI and start it:

   ```powershell
   python -m pip install open-webui
   $env:DATA_DIR="C:\open-webui\data"; open-webui serve
   ```

If PowerShell refuses to run `Activate.ps1`, allow scripts for your user with `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`, as Python's documentation describes, and activate the environment again. To start Open WebUI later, activate the environment and run the last command again.

## Open WebUI Desktop {#desktop}

Open WebUI Desktop is an app for Windows, macOS and Linux from the Open WebUI team, published under the AGPL-3.0 licence. Its Windows installer, `open-webui-x64-setup.exe`, is 132 MB, and `open-webui-arm64-setup.exe` is the installer for Windows on Arm. When you choose **Get Started**, the app downloads Python and Open WebUI, starts Open WebUI and shows it in its window, and it keeps Open WebUI up to date. During setup, you can also have it install llama.cpp to run models; this option is off by default.

The app needs Windows 10 or later and at least 5 GB of disk space, and its README states that it collects no usage data. Ctrl+Shift+O brings its window forward. To update the app itself, turn on **Automatic desktop updates** in **Settings → About**, and it installs a new version when you quit. From version 0.1.4, a Windows installer is published even when signing it fails, so Windows can show an unknown publisher or a SmartScreen warning when you start it.

## Where does Open WebUI keep your chats? {#data}

Open WebUI keeps its database, your uploads and its vector store in one data folder, which `DATA_DIR` sets. In a pip or uv install that starts without `DATA_DIR`, the folder is `open_webui\data` inside the Python environment's `site-packages`, so removing or recreating the environment deletes your chats. Set `DATA_DIR` to a folder of your own each time you start Open WebUI, or once for your user:

```powershell
setx DATA_DIR C:\open-webui\data
```

`setx` applies to PowerShell windows that you open after it, not to the one you run it in.

`open-webui serve` signs the sessions of your browser with a key that it saves as `.webui_secret_key` in the folder you start it from. A new key signs everyone out, so start Open WebUI from the same folder each time, or set the `WEBUI_SECRET_KEY` environment variable. With Docker, the data is in the `open-webui` volume.

## What happens on the first start? {#first-start}

Before Open WebUI accepts connections, it loads its local embedding model, `sentence-transformers/all-MiniLM-L6-v2`, which it uses for documents and knowledge bases. On the first start, it downloads the model from Hugging Face, and at every later start it contacts Hugging Face to check it.

The first page asks you to create an admin account. The first account becomes the administrator of your Open WebUI, and sign-up turns off once it exists. The account is saved in your data folder, with the chats.

`open-webui serve` listens on all network interfaces, `0.0.0.0`, on port 8080, so other devices on your network can reach it. To keep it on your own device, start it with `--host 127.0.0.1`:

```powershell
open-webui serve --host 127.0.0.1 --port 8080
```

## How do you connect Open WebUI to a local model? {#connect}

Open WebUI finds Ollama on the same device at `http://localhost:11434` and lists it under **Manage Ollama API Connections**, so Ollama needs no setup. For any other model server, add an OpenAI API connection:

1. Open your avatar, then **Settings**, and choose **Connections** in the admin section.
2. Choose **Add Connection** next to **Manage OpenAI API Connections**.
3. Enter the URL and the API key of the server, from the table below.
4. Choose **Verify Connection**. Open WebUI asks the server for its `/models` list and shows **Server connection verified**.
5. Choose **Save**. The server's models appear in the model selector of a new chat.

| Server                            | URL                        | API key                                                |
| --------------------------------- | -------------------------- | ------------------------------------------------------ |
| Ollama                            | `http://localhost:11434`   | None, under **Manage Ollama API Connections**          |
| llama.cpp, `llama-server`         | `http://127.0.0.1:9931/v1` | None                                                   |
| LM Studio                         | `http://localhost:1234/v1` | None                                                   |
| Hearthscale, the model API        | `http://127.0.0.1:7286/v1` | The token from **Settings → Model API** in Hearthscale |
| Hearthscale Server, the local API | `http://127.0.0.1:7283/v1` | The token from **Copy token** in **API & access**      |

`llama-server` listens on port 9931 by default, and [How to install llama.cpp on Windows](/blog/llama-cpp-windows) shows how to install it and start a model. LM Studio answers on port 1234 after you start its server in LM Studio's **Local Server** tab. The addresses are those for Open WebUI installed with uv, pip or the desktop app on the same device. A Docker container reaches your device by the name `host.docker.internal`, and Hearthscale's model API refuses requests addressed to that name.

## Can Open WebUI work offline? {#offline}

Yes, after a first start with an internet connection. With a model server on your device, a chat needs no connection. Open WebUI itself contacts Hugging Face at each start to check its embedding model, and it checks for new versions of itself. The `OFFLINE_MODE` environment variable turns off both, and with them the downloads of models from Hugging Face:

```powershell
$env:OFFLINE_MODE="true"; $env:DATA_DIR="C:\open-webui\data"; open-webui serve
```

Start Open WebUI once without `OFFLINE_MODE`, so that it downloads its embedding model. On a new install with offline mode on, the model was never downloaded, and the first document you upload fails with `No embedding model is loaded`.

## How do you update Open WebUI? {#update}

- With uv, `open-webui@latest` in the command installs a newer release when you start Open WebUI.
- With pip, activate the virtual environment and run `pip install -U open-webui`, then start Open WebUI again.
- Open WebUI Desktop updates Open WebUI for you.

Your chats and settings stay in the data folder across updates.

## Troubleshooting {#troubleshooting}

- If pip reports that no version of `open-webui` matches, or the install fails, run `python --version` in the environment. Open WebUI needs Python 3.11 or 3.12. Installing Python 3.12 does not change an environment that you made with 3.13, so create a new one with `py -3.12 -m venv`.
- If Windows does not find `open-webui`, activate the virtual environment. The command is in the environment's `Scripts` folder.
- If the log stops after the Open WebUI banner and the page does not load, Open WebUI cannot reach Hugging Face to check its embedding model. Once the model is downloaded, set `RAG_EMBEDDING_MODEL_AUTO_UPDATE=false`, or set `OFFLINE_MODE=true`, before you start Open WebUI.
- If port 8080 is in use, start Open WebUI on another port, such as `open-webui serve --port 3000`.
- If speech to text fails and the log shows `Couldn't find ffmpeg or avconv`, install ffmpeg, which a pip or uv install does not include, with `winget install Gyan.FFmpeg`. Then start Open WebUI from a new PowerShell window, so that it finds `ffmpeg`.
- If the model selector is empty, open the connection under **Settings > Connections** and choose **Verify Connection**. Check the URL and the API key against the [table of servers](#connect).
- If Open WebUI runs in Docker, it cannot use Hearthscale's model API, which answers only requests addressed to `127.0.0.1` or `localhost` on the same device. Install Open WebUI with uv, pip or the desktop app.

## Open WebUI with Hearthscale {#hearthscale}

Hearthscale is a free desktop app for Windows and Linux that runs AI models on your own devices. Hearthscale Server, which installs with it, downloads models from Hugging Face and runs them, with llama.cpp for chat models. Open WebUI can use these models through Hearthscale's model API:

1. In Hearthscale, open **Settings → Model API** and turn on **Let programs on this device use your models**. The page shows the address, `http://127.0.0.1:7286/v1`, and the token, and lists the chat models of your devices with their ids. In a terminal, `hearthscale model-api on` turns it on, and `hearthscale model-api` shows the address and the token.
2. In Open WebUI, add an OpenAI API connection with that address and the token as the API key, and choose **Verify Connection**.

The model API serves the chat models of every Hearthscale Server that Hearthscale on this device uses, including the Servers of your other devices. For example, Open WebUI on a laptop can use a model that runs on the graphics card of your desktop, and each request goes to the Server of the model it names. The model API answers only while Hearthscale runs. To use only the models of the device that runs Open WebUI, connect to the Server's local API at `http://127.0.0.1:7283/v1` instead, with the token from **Copy token** on the Server's **API & access** page. [Use the model API from other programs](/docs/app/extend/coding-tools#api) and [Use the OpenAI-compatible API](/docs/server/api) describe both.

Hearthscale also has a chat of its own, Ash, an agent that works with your files, documents and code, and apps for dictation, meeting notes, pictures and music. You install no Docker or Python for them. [An Ollama GUI for Windows and Linux](/compare/ollama) compares Hearthscale with Open WebUI. [Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Sources {#sources}

Read on 7 December 2026.

- Open WebUI on GitHub: the [README](https://github.com/open-webui/open-webui), the [licence](https://github.com/open-webui/open-webui/blob/main/LICENSE), the Python versions in [`pyproject.toml`](https://github.com/open-webui/open-webui/blob/v0.13.5/pyproject.toml), the host and port of the [`serve` command](https://github.com/open-webui/open-webui/blob/v0.13.5/backend/open_webui/__init__.py), and [release v0.13.5](https://github.com/open-webui/open-webui/releases/tag/v0.13.5).
- The package of [open-webui 0.13.5](https://pypi.org/project/open-webui/0.13.5/) on PyPI and its size.
- Open WebUI's documentation: the [quick start](https://docs.openwebui.com/getting-started/quick-start), with the pip, uv, venv, Docker, WSL and desktop instructions, the Python versions and the Docker image sizes; [OpenAI-compatible connections](https://docs.openwebui.com/getting-started/quick-start/connect-a-provider/starting-with-openai-compatible); [understanding settings](https://docs.openwebui.com/getting-started/quick-start/settings); [updating](https://docs.openwebui.com/getting-started/updating); [startup failures](https://docs.openwebui.com/troubleshooting/startup); `DATA_DIR`, `OFFLINE_MODE` and `HF_HUB_OFFLINE` in the [environment variables](https://docs.openwebui.com/reference/env-configuration).
- [Open WebUI Desktop](https://github.com/open-webui/desktop), its README, its [changelog](https://github.com/open-webui/desktop/blob/main/CHANGELOG.md) and the assets of [release v0.1.4](https://github.com/open-webui/desktop/releases/tag/v0.1.4).
- uv: [installation](https://docs.astral.sh/uv/getting-started/installation/), the [install script](https://astral.sh/uv/install.ps1) and [Python versions](https://docs.astral.sh/uv/concepts/python-versions/).
- Python's documentation of [venv](https://docs.python.org/3/library/venv.html), for the execution policy of `Activate.ps1`, and Microsoft's documentation of [setx](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/setx).
- llama.cpp's [server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), for its default port.
