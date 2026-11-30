---
title: 'Local AI music generator: ACE-Step 1.5, HeartMuLa and Stable Audio 3'
description: 'Make songs with AI on your own Windows or Linux device, free and offline: which music models sing, how long a song takes, and what each licence allows.'
date: 2026-11-30
guides: remove-vocals-from-a-song, local-ai-image-generator, run-ai-locally
---

A local AI music generator makes music from a written description on your own device, and some music models also sing lyrics that you write. Online services such as Suno generate the music on their own servers, and each plan limits how many songs you can make, download and use commercially. You can run open music models such as ACE-Step 1.5, HeartMuLa 3B and Stable Audio 3 on your own graphics card or processor instead, with no limit on the number of songs and no internet connection once the models are downloaded.

This post compares the six music models that Hearthscale Server runs: what each one generates, the size of its files, how it scored in a public listening test, how long a song took on the hardware that users reported, and what its licence allows you to do with the music. It then shows how to make and change a song in Music studio, a free app for Hearthscale on Windows and Linux. The [sources](#sources) for every number are listed at the end.

## TL;DR {#tldr}

- For songs with vocals, start with ACE-Step 1.5 Turbo. Its 8-bit file takes 6.19 GB, it sings lyrics in more than 50 languages, and its MIT licence allows commercial use.
- For instrumental music and sound effects, use Stable Audio 3. Its two Small models take 1.68 GB each and make pieces of up to 120 seconds. Its Medium model takes 3.58 GB and ranked second of 15 instrumental models in Music Arena's listening test, behind Google's Lyria 3 Pro.
- On a GeForce RTX 3060 with the CUDA build of audio.cpp, a 160-second ACE-Step 1.5 song took about 50 seconds. On the processor of a Ryzen AI Max+ 395 alone, a 120-second song took 348 seconds with ACE-Step's own program.
- ACE-Step 1.5 (MIT) and HeartMuLa 3B (Apache 2.0) allow commercial use. The licence of Stable Audio 3 allows it for people and organisations with less than US$1 million in annual revenue, and the licence of MiniMax-Music3 sets conditions for commercial products.

## Which music models can you run locally? {#models}

Hearthscale Server runs music models with audio.cpp, a C++ program for audio models built on ggml, the library that llama.cpp is also built on. audio.cpp loads each model from GGUF files. The Server's catalogue holds six music models, each in one download:

| Model                      | Vocals            | Download | Edits in Music studio           | Licence                  |
| -------------------------- | ----------------- | -------- | ------------------------------- | ------------------------ |
| ACE-Step 1.5 Turbo         | Yes               | 6.19 GB  | Style, bars, extend, instrument | MIT                      |
| HeartMuLa 3B               | Yes               | 7.66 GB  | None                            | Apache 2.0               |
| MiniMax-Music3             | Yes               | 8.45 GB  | None                            | MiniMax-Music3 Community |
| Stable Audio 3 Medium      | No                | 3.58 GB  | Style, bars, extend             | Stability AI Community   |
| Stable Audio 3 Small Music | No                | 1.68 GB  | Style, bars, extend             | Stability AI Community   |
| Stable Audio 3 Small SFX   | No, sound effects | 1.68 GB  | Style, bars, extend             | Stability AI Community   |

ACE-Step 1.5 was released on 28 January 2026 by ACE Studio and StepFun. It combines a language model, which turns a short request into a plan of the song with its structure, metadata and lyrics, with a diffusion transformer that generates the audio from that plan. The Turbo version takes 8 diffusion steps, where the base and SFT versions take 50. ACE-Step 1.5 sings lyrics in more than 50 languages, generates pieces from 10 seconds to 10 minutes long, and outputs 48 kHz stereo audio. In ACE-Step's own model table, adding a track, extracting a track and completing an accompaniment are tasks of the base version only. audio.cpp accepts them with the Turbo version as well. The XL versions, released on 2 April 2026, have a diffusion transformer of 4 billion parameters in place of 2 billion and are not in the Server's catalogue.

HeartMuLa 3B was released on 14 January 2026 by the HeartMuLa team, and its licence changed to Apache 2.0 on 20 January. It is a language model of 3 billion parameters that generates a song from lyrics and tags, with a codec that turns the result into 48 kHz stereo audio. Its model card lists Chinese, English, Japanese, Korean and Spanish. Hearthscale Server passes the style you describe to HeartMuLa as comma-separated tags.

MiniMax-Music3 was released on 13 August 2026 by MiniMax. It combines a language model of 8 billion parameters for the structure of the song, a second language model of 0.6 billion parameters for acoustic detail, and a flow-matching model that generates the audio. It needs lyrics, generates songs with vocals of up to five minutes, and outputs 32 kHz stereo audio. The Server downloads its language model and its flow transformer at 4 bits and its depth decoder at 8 bits.

Stable Audio 3 was released on 20 May 2026 by Stability AI, which states that it was trained on fully licensed data. It is a latent diffusion model built on a transformer, in three open versions: Small Music and Small SFX, with 433 million parameters each, which make pieces of up to 120 seconds, and Medium, with 1.4 billion parameters. Stable Audio 3 generates no intelligible vocals, was trained on English descriptions, and outputs 44.1 kHz stereo audio. A fourth version, Large, is available only through Stability AI's online API.

## How good are local music models? {#quality}

Music Arena is a listening test run by the Generative Creativity Lab at Carnegie Mellon University. Visitors write a prompt, listen to two pieces from two models whose names they cannot see, and vote for one. The leaderboard turns the votes into a score with the Bradley-Terry model and lists only models with 30 or more votes. The table shows scores and ranks for the votes up to 31 July 2026:

| Model                 | Access       | Instrumental | Vocal      |
| --------------------- | ------------ | ------------ | ---------- |
| Lyria 3 Pro           | Proprietary  | 1394, 1st    | 1107, 2nd  |
| Stable Audio 3 Medium | Open weights | 1333, 2nd    | Not listed |
| Riffusion FUZZ v1.0   | Proprietary  | 1225, 3rd    | 1132, 1st  |
| ElevenLabs Music v1   | Proprietary  | 1055, 6th    | 998, 6th   |
| ACE-Step 1.5 Turbo    | Open weights | 894, 10th    | 939, 8th   |

The instrumental list has 15 models and the vocal list has 9. For these models, the 95% confidence interval of each score is between ±24 and ±66 points. Stable Audio 3 Medium scored higher than every other open model on the instrumental list. On the vocal list, ACE-Step 1.5 Turbo ranks above the first ACE-Step, the only other open model there. HeartMuLa, MiniMax-Music3 and Suno are not on the leaderboard.

## How long does a song take? {#speed}

Music Arena also measures speed. On its own servers, with the times of open models normalised to an NVIDIA A6000, Stable Audio 3 Medium generated about 21 seconds of instrumental music for each second of the request, and ACE-Step 1.5 Turbo generated 2.4 seconds. These times cover the whole request, from the prompt to the finished audio.

On your own device, the time depends on the graphics card, the program and its build, the model and the length of the piece. These are times that users reported in the GitHub issues of audio.cpp, ACE-Step, HeartMuLa and ComfyUI:

| Device                                 | Model                                 | Program   | Music            | Time                  |
| -------------------------------------- | ------------------------------------- | --------- | ---------------- | --------------------- |
| GeForce RTX 3060, CUDA                 | ACE-Step 1.5                          | audio.cpp | 160 s            | 50 s                  |
| GeForce RTX 3060, Vulkan               | ACE-Step 1.5                          | audio.cpp | 175 s            | about 95 s            |
| GeForce RTX 3060                       | ACE-Step 1.5 Turbo, 8 steps           | ComfyUI   | 120 s            | about 60 s            |
| GeForce RTX 3090                       | ACE-Step 1.5 Turbo                    | ACE-Step  | 4 songs of 120 s | 14 to 18 s            |
| Radeon RX 9070 XT, ROCm                | ACE-Step 1.5 Base, 8 bits, 64 steps   | audio.cpp | 300 s            | 154 s                 |
| Radeon RX 9070 XT, ROCm                | Stable Audio 3 Small Music, 8 bits    | audio.cpp | 60 s             | 3.0 s                 |
| GeForce RTX 3060, Vulkan               | HeartMuLa 3B                          | audio.cpp | Not given        | 0.9 s for each second |
| GeForce RTX 3090                       | HeartMuLa 3B                          | heartlib  | 3 minutes        | about 3 minutes       |
| GeForce RTX 3090, CUDA                 | MiniMax-Music3, 4 bits                | audio.cpp | 32 s             | about 67 s            |
| Ryzen AI Max+ 395, the processor alone | ACE-Step 1.5 Turbo, 4B language model | ACE-Step  | 120 s            | 348 s                 |

These results are not a controlled test. Each person used their own settings and their own build of the program, and newer builds have changed the speed of some models. The owner of the RTX 3060 measured the CUDA and Vulkan builds of audio.cpp on the same card, and the CUDA build took about half the time. The two Radeon results used audio.cpp's build for ROCm, which Hearthscale Server does not install.

In September 2026, the maintainer of audio.cpp wrote that HeartMuLa needs about 12 GB of graphics memory. The RTX 3060 in the table has 12 GB, and its owner could use HeartMuLa on it only after setting `GGML_VK_ALLOW_SYSMEM_FALLBACK=1`, which lets the Vulkan build use system memory.

## How much VRAM do you need? {#memory}

audio.cpp places a music model in graphics memory itself, so the **Memory mode** setting of the Server does not apply to music models. The graphics card needs room for the model's files and for the working memory of the piece, which grows with its length. These are the peaks that the makers of the models and the developers of audio.cpp measured:

| Model                                     | Music         | Peak graphics memory | Measured by                            |
| ----------------------------------------- | ------------- | -------------------- | -------------------------------------- |
| Stable Audio 3 Small                      | 5 s and 120 s | 1.69 GB and 2.40 GB  | Stability AI, its own code, on an H200 |
| Stable Audio 3 Medium                     | 120 s         | 6.49 GB              | Stability AI, its own code, on an H200 |
| MiniMax-Music3, the files the Server uses | 30 s          | 9.8 GiB              | audio.cpp, on an RTX 5090              |
| ACE-Step 1.5 Turbo, 8 bits                | 300 s         | 12.2 GiB             | audio.cpp, on an RTX 5090              |
| HeartMuLa 3B                              | Not given     | About 12 GB          | audio.cpp                              |

ACE-Step's makers state that with their own Python program, ACE-Step 1.5 needs less than 4 GB of graphics memory when the language model is turned off and the rest of the model is offloaded to system memory.

Before you download a model, the model picker in Music studio shows how much memory it needs. The Server plans the memory of each job before it starts, and a piece that does not fit fails with a message that says what it needs.

## AMD, Intel and NVIDIA {#graphics-cards}

Hearthscale Server first installs the Vulkan build of audio.cpp, which runs on NVIDIA, AMD and Intel graphics cards. On Windows with an NVIDIA graphics card, the Server then installs the CUDA build in the background. On Linux, the Server installs the Vulkan build and the build for the processor alone. For chat models, [Local LLMs on NVIDIA GPUs](/blog/local-ai-nvidia-gpu) compares CUDA and Vulkan card by card, and [Run local AI on an AMD GPU](/blog/local-ai-amd-gpu) compares Vulkan and ROCm.

## Do you need a GPU? {#without-gpu}

No. audio.cpp has a build for the processor alone, which runs on every x64 processor, and Stability AI made the two Small models of Stable Audio 3 to run with no graphics card. On a Ryzen AI Max+ 395, ACE-Step's own program took 348 seconds for a 120-second song on the processor alone, and 48 seconds for a 109-second song on the Radeon graphics built into the same chip.

You can also use the graphics card of another device. Songs are made on this device or on a Hearthscale Server you paired with it, so you can make songs on a laptop with the graphics card of a desktop. The connection between them is end-to-end encrypted, with no port to open. See [Hearthscale Server](/server).

## Can you use the songs commercially? {#licences}

ACE-Step 1.5 is licensed under MIT, and its model card states: "You can strictly use the generated music for commercial purposes." HeartMuLa 3B is licensed under Apache 2.0, which also allows commercial use.

The Stability AI Community License of Stable Audio 3 allows free use, commercial use included, for people and organisations with less than US$1 million in annual revenue. Commercial use requires registration with Stability AI, and above that revenue the licence ends and an Enterprise licence is needed. Stability AI's licence page states that an individual creator who makes content at home pays no licence fee. You own what the model generates, as far as the law allows, and you may not use it to train a foundational generative AI model.

The MiniMax-Music3 Community License allows commercial use with conditions. A commercial product or service that uses the model must show "MiniMax-Music3" in its interface, and one whose yearly revenue is more than US$20 million needs written permission from MiniMax. The licence also forbids publishing generated content without stating clearly that it is machine-generated.

Models whose licence limits commercial use are marked in the model picker of Music studio. Read the licence on the model's Hugging Face page before you publish or sell a song.

## Getting started {#steps}

### Install Hearthscale and Music studio

[Download Hearthscale](/download) and install it on your Windows or Linux device. Hearthscale Server comes with it and installs audio.cpp, so there is nothing to set up by hand. Then find [Music studio](/marketplace/apps/music-studio) in the Marketplace and choose **Install**.

### Download a music model

When you first open Music studio, choose **Download** on the card of the music model recommended for your device. The first model offered is Stable Audio 3 Small Music, which makes music with no vocals. For songs with vocals, open the model picker beside **Make** and download ACE-Step 1.5 Turbo, HeartMuLa 3B or MiniMax-Music3. To write lyrics and to use **Ask**, you also need a chat model, which you choose on Music studio's page in **Settings → Apps**.

### Describe the song

Type a few words, such as "warm lo-fi beat with soft piano and rain", pick a style and choose **Make**. With a model that sings, write the lyrics by section, or choose **Write lyrics** for a draft from your chat model. For a piece with no vocals, turn on **Instrumental**. **Takes to choose from**, in Music studio's settings, sets how many takes of each new piece you get, up to four. Each take adds to the wait.

![Music studio with a song made from a description, split into its drums and its other parts on their own tracks](/shots/hero-music-studio-light.webp)

## Changing a song {#edit}

Only the changes that the chosen model can make appear in a clip's menu:

- **Change style** makes the clip again in the style you describe, with **Amount of change** from close to the original to far from it.
- **Redo bars** makes the bars you select again and keeps the rest of the clip.
- **Extend** adds the number of seconds you choose to the end of the clip.
- **Add instrument** adds a part over the clip, such as drums, bass, guitar, strings or vocals.

ACE-Step 1.5 offers all four changes, and Stable Audio 3 offers the first three. HeartMuLa and MiniMax-Music3 make new pieces only. Each change comes as a new take beside the clip's own sound, and you keep the one you like. With a chat model, you can also type what to change in **Ask** beside the timeline, and undo each change in one step.

![Music studio with five tracks of the song Sunday morning, the second of two takes of the piano clip, and Change style open with the words "The same melody on a warm string quartet"](/shots/music-studio-change-style.webp)

To take a song apart, choose **Split into stems** in a clip's menu, and the vocals, drums, bass and the rest go on tracks of their own. [How to remove vocals from a song](/blog/remove-vocals-from-a-song) compares the separation models. When the mix is done, choose **Export** to save the song as a WAV file, or each track as a file of its own.

## ComfyUI, ACE-Step's own app and Suno {#compare}

| Program         | Systems                                | Graphics                                                            | Install                                                      | Music models                                            |
| --------------- | -------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------- |
| Music studio    | Windows, Linux                         | NVIDIA, AMD, Intel, or the processor                                | Hearthscale's installer, then the Marketplace                | ACE-Step 1.5, HeartMuLa, MiniMax-Music3, Stable Audio 3 |
| ACE-Step 1.5    | Windows, Linux, macOS                  | NVIDIA recommended; also AMD with ROCm, Intel, Apple, the processor | Python 3.11 or 3.12, or a package for Windows with CUDA 12.8 | ACE-Step 1.5                                            |
| ComfyUI 0.46.0  | Windows, Linux, macOS on Apple silicon | NVIDIA, AMD, Intel Arc, Apple silicon, or the processor             | Comfy Desktop, a folder for Windows, or Python               | ACE-Step 1.5, Stable Audio 3, MiniMax Music 3, Yue 2    |
| audio.cpp 0.9.6 | Windows, Linux, macOS                  | NVIDIA, AMD, Apple silicon, or the processor                        | A release archive, run from the command line or as a server  | ACE-Step 1.5, HeartMuLa, MiniMax-Music3, Stable Audio 3 |

ACE-Step's own program has a Gradio web interface and a REST API, and its install guide asks for Python 3.11 or 3.12. ComfyUI added ACE-Step 1.5 in version 0.12.0 on 3 February 2026, Stable Audio 3 in version 0.22.0 on 20 May 2026 and MiniMax Music 3 in version 0.33.1 on 13 August 2026. HeartMuLa is not built into ComfyUI, and HeartMuLa's own heartlib is a command-line script for Python 3.10 that runs on NVIDIA's CUDA by default. audio.cpp, the program inside Hearthscale Server, also runs on its own from the command line or as a server, with no Python.

Suno generates songs in its online service. On 30 November 2026, its pricing page listed a Free plan with 50 song credits a day, no monthly song downloads and no commercial rights, and a Pro plan at 10 USD a month or 96 USD a year, with 2,500 song credits and 20 song downloads a month and commercial use rights. Suno's terms allow commercial use only of songs downloaded on a paid plan. A local model has no limit on songs or downloads, and its licence sets what you may do with the music.

## Using the API {#api}

Hearthscale Server also makes music through the local API. An audio.cpp music model runs as a `music` job: send `kind`, `model`, `input` and `priority` to `POST /control/renders`, with the token from **API & access** in the Server window:

```sh
curl http://127.0.0.1:7283/control/renders \
  -H "Authorization: Bearer $HEARTHSCALE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"kind": "music", "model": "YOUR_MODEL_ID", "priority": "interactive", "input": {"prompt": "warm lo-fi beat with soft piano and rain", "seconds": 60}}'
```

`seconds` is an upper limit, from 1 to 300. For a model that sings, add `lyrics`. The response is a `jobId`, not the music. Read `GET /control/renders/{jobId}` until its `state` is `completed`, then read the WAV file once from `GET /control/renders/{jobId}/outputs/0`. Each model in `GET /control/models` lists the fields that its music job takes. See [Follow a job's progress](/docs/server/api/media#jobs).

For more about making songs with Hearthscale, see [AI music generator](/ai-music-generator), and for pictures, [How to run an AI image generator locally](/blog/local-ai-image-generator).

## Sources {#sources}

Read on 30 November 2026. File sizes are from the Server's model catalogue and the file lists of Hugging Face, in GB of 10⁹ bytes.

- ACE-Step 1.5: [README](https://github.com/ACE-Music/ACE-Step-1.5), [model card](https://huggingface.co/ACE-Music/Ace-Step1.5), [paper](https://arxiv.org/abs/2602.00744), [installation](https://github.com/ACE-Music/ACE-Step-1.5/blob/main/docs/en/INSTALL.md) and the release date in the [README of the first ACE-Step](https://github.com/ace-step/ACE-Step).
- HeartMuLa: [heartlib](https://github.com/HeartMuLa/heartlib) and the [model card](https://huggingface.co/HeartMuLa/HeartMuLa-oss-3B).
- Stable Audio 3: [repository](https://github.com/Stability-AI/stable-audio-3), with the memory table and the [prompting guide](https://github.com/Stability-AI/stable-audio-3/blob/main/docs/guides/prompting.md); [Medium](https://huggingface.co/stabilityai/stable-audio-3-medium); [announcement](https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models); the [Stability AI Community License](https://stability.ai/community-license-agreement) and the [licence page](https://stability.ai/license).
- MiniMax-Music3: [model card](https://huggingface.co/MiniMaxAI/MiniMax-Music3), [licence](https://huggingface.co/MiniMaxAI/MiniMax-Music3/blob/main/LICENSE) and [announcement](https://www.minimax.io/blog/minimax-music-3-0-next-generation-open-weights-production-ready-versatile-music-model).
- audio.cpp: [README](https://github.com/0xShug0/audio.cpp), [release 0.9.6](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.6), [the ACE-Step routes](https://github.com/0xShug0/audio.cpp/blob/main/docs/models/ace_step.md), and the GGUF files in [audio.cpp-gguf](https://huggingface.co/audio-cpp/audio.cpp-gguf) and [MiniMax-Music3-GGUF](https://huggingface.co/audio-cpp/MiniMax-Music3-GGUF), whose card holds the MiniMax-Music3 memory measurement.
- Listening test: [Music Arena](https://music-arena.org/), votes through 31 July 2026, and its [paper](https://arxiv.org/abs/2507.20900).
- Times and memory: audio.cpp issues [383](https://github.com/0xShug0/audio.cpp/issues/383) and [389](https://github.com/0xShug0/audio.cpp/issues/389) (RTX 3060, version 0.7, August and September 2026), [434](https://github.com/0xShug0/audio.cpp/issues/434) (HeartMuLa on the RTX 3060, September 2026), [1005](https://github.com/0xShug0/audio.cpp/issues/1005#issuecomment-6294333596) and [1071](https://github.com/0xShug0/audio.cpp/issues/1071#issuecomment-6397845689) (RX 9070 XT, October 2026), and pull requests [241](https://github.com/0xShug0/audio.cpp/pull/241#issuecomment-5300178399) (RTX 3090, August 2026) and [1073](https://github.com/0xShug0/audio.cpp/pull/1073) (RTX 5090); ACE-Step issue [248](https://github.com/ACE-Music/ACE-Step-1.5/issues/248#issuecomment-3873439425) (RTX 3090, February 2026) and pull request [340](https://github.com/ACE-Music/ACE-Step-1.5/pull/340) (Ryzen AI Max+ 395, February 2026); ComfyUI issue [12271](https://github.com/Comfy-Org/ComfyUI/issues/12271#issuecomment-3848565676) (February 2026); heartlib issue [14](https://github.com/HeartMuLa/heartlib/issues/14#issuecomment-3765761322) (January 2026).
- Other programs: ComfyUI [README](https://github.com/Comfy-Org/ComfyUI) and releases [0.12.0](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.12.0), [0.22.0](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.22.0), [0.33.1](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.33.1) and [0.46.0](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.46.0); Suno [pricing](https://suno.com/pricing) and [Terms of Service](https://suno.com/terms) of 3 September 2026.
