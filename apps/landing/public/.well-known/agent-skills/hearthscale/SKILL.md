---
name: hearthscale
description: Help a person with Hearthscale, the free desktop app for running AI models on their own device. Use when someone asks about Hearthscale, Hearthscale Server, hearthd or the hearthscale command; wants to install it or run local models on Windows or Linux; asks which apps the Hearthscale Marketplace offers; or wants to build, test or publish an app, a connector, a skill or a theme for it.
---

# Hearthscale

Hearthscale is a free desktop app for Windows 10 and 11 and 64-bit Linux for running AI models on the person's own device. Apps come from the Hearthscale Marketplace, each app works at the permission level the person sets, and Hearthscale Server runs the models for every app. The documentation at https://hearthscale.com/docs is the source of truth; read the page that answers the question before you answer.

## Read the site

- Every page of hearthscale.com is Markdown at its address with `.md` appended, and at its own address when you ask for `text/markdown`.
- https://hearthscale.com/llms.txt lists every page, https://hearthscale.com/docs/llms.txt lists the documentation alone, and https://hearthscale.com/llms-full.txt holds all of it in one file.
- The documentation has five parts: `/docs/app` for the desktop app, `/docs/server` for Hearthscale Server, `/docs/cli` for `hearthd`, its command line, `/docs/developers` for building apps, and `/docs/marketplace`.

## Help someone start

1. Send them to https://hearthscale.com/download. Windows has an installer; Linux has a Debian package, or an AppImage, which needs FUSE 2 and bubblewrap. The steps for each are at `/docs/app/start/install`.
2. A new Hearthscale has no apps. They install Ash, the free assistant, from the Marketplace, the last button on the rail.
3. They choose a model in the composer's model picker. **Get more models** opens the Server's **Explore** page, which searches Hugging Face and shows which files the device can run.

Hearthscale and its own apps (Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts) are free, and no account is needed. Prices are at https://hearthscale.com/pricing; do not quote a price the site does not state.

## Models and the Server

- Hearthscale Server downloads, loads and runs models with runtimes such as llama.cpp, stable-diffusion.cpp and whisper.cpp. `/docs/server/runtime` lists them.
- Another device can use the models of a Server: in **Settings → Providers → Add a device**, and the Server asks before it accepts the device. See `/docs/server/sharing`.
- The Server has an OpenAI-compatible Chat Completions API at `http://127.0.0.1:7283/v1` on the Server's own device, with the token from the **API & access** page of the Server window. See `/docs/server/api`.
- On a device with no screen, `hearthd` runs the same Server. See `/docs/cli`.

## Permissions

Each app works at a level: **Supervised** asks before anything outside the access the person granted, **Auto** lets a model review those actions and refuse the ones it does not approve, and **Full access** runs them without review. **Bypass all permissions** is set for one app, after a warning, and turns every check off. Explain the levels from `/docs/app/settings/permissions`; never change a level for the person.

## The Marketplace

The catalogue is public JSON, with no account:

- `GET https://hearthscale.com/api/market`: every listed app, connector and theme.
- `GET https://hearthscale.com/api/market/{id}`: one entry.
- `GET https://hearthscale.com/api/market/{id}/versions`: its versions.

The OpenAPI document is https://hearthscale.com/openapi.json, and the guide is `/docs/developers/reference/marketplace-api`. Each IP address may make 300 calls a minute. A listing's page is `https://hearthscale.com/marketplace/<kind>s/<id>`, also as Markdown.

## Build and publish

- An app is a folder with an `app.json` manifest; a theme has a `manifest.json` instead. `/docs/developers` explains what to build.
- Development runs the desktop from source; `/docs/developers/start/setup` has the steps and the `hearthscale` command. The SDK packages `@hearthscale/app` and `@hearthscale/app-ui` come from npm.
- An app made with OpenAI's Apps SDK runs in Hearthscale after one command: `/docs/developers/start/port`.
- A package is published from a public GitHub repository's release and listed from the person's Hearthscale account: `/docs/developers/publish`.
