---
title: How to remove vocals from a song for free, offline
description: Remove the vocals from any song, or split it into vocals, drums, bass and more, on your own device. Free and offline, with no minute limit, on Windows and Linux.
date: 2026-11-20
updated: 2026-12-12
guides: local-ai-music-generator, transcribe-audio-to-text, run-ai-locally
---

To remove the vocals from a song, you split it into stems: one track for the vocals, and others for the drums, the bass and the rest. The split is done with a separation model: a model trained on songs whose stems are known, to tell the vocals and each instrument apart. Mute the vocals and you have an instrumental, or a karaoke version. Keep the vocals alone and you have an acapella.

Online vocal removers need an internet connection, and many limit what you can split for free. This guide shows how to do it on your own device with Music studio, a free app for Hearthscale on Windows and Linux: with no cloud service, no account and no limit on minutes or songs. It also compares the separation models and the other ways to remove vocals. The [sources](#sources) of every fact about them are at the end.

## TL;DR {#tldr}

- **Split the song into stems, then mute or export the vocals.** In Music studio, open the song, open the clip's menu and choose **Split into stems**. Each stem goes on a track of its own. See [the steps](#steps).
- **Choose HTDemucs for four stems:** vocals, drums, bass and the rest. HTDemucs 6 stems also has guitar and piano, and Mel-Band RoFormer is made for the vocals. See [Which separation model to choose](#models).
- **It costs nothing and works offline.** Once Hearthscale, Music studio and the model are on your device, you can turn the internet connection off. Every split happens on your device.

## How to remove vocals {#steps}

### Install Hearthscale and Music studio

[Download Hearthscale](/download) and install it on your Windows or Linux device. Hearthscale Server, which runs the models, comes with it. Then find [Music studio](/marketplace/apps/music-studio) in the Marketplace and choose **Install**.

### Choose a separation model

On Music studio's page in **Settings → Apps**, choose the separation model, such as HTDemucs, a 62 MB download.

### Open the song

Drop a WAV, MP3, FLAC, OGG or M4A file on Music studio, or open the file with Music studio. Start from the best copy of the song you have: a WAV or FLAC file keeps detail that a small MP3 has already lost.

### Split it into stems

Open the clip's menu and choose **Split into stems**. The vocals, drums, bass and the rest each go on a track of their own, named after the stem. The split happens on your device, and you can split as many songs as you like.

### Mute or export the vocals

- **For an instrumental or a karaoke version,** mute the vocals track with **M** and export the song as a WAV file.
- **For an acapella,** hear the vocals track alone with **S**, and export each track as a file of its own, in a folder you choose. The vocals are in their own file.
- **To practise along,** mute the instrument you play, such as the bass or the drums, and play with the rest.

Each stem is a clip like any other: you can move, loop, trim and fade it, and set its track's volume and pan. Save a stem as a snippet, such as a drum loop, and drop it into another song in that song's tempo and key. With Music studio, you can also make songs from a few words: see [AI music generator](/ai-music-generator).

## Which model should you use? {#models}

Hearthscale Server offers three separation models, all three under the MIT licence.

| Model             | Stems                                     | Download |
| ----------------- | ----------------------------------------- | -------- |
| HTDemucs          | Vocals, drums, bass and other             | 62 MB    |
| HTDemucs 6 stems  | Vocals, drums, bass, guitar, piano, other | 42 MB    |
| Mel-Band RoFormer | Made for the vocals                       | 252 MB   |

- **HTDemucs** is Hybrid Transformer Demucs, the fourth version of Demucs, made by Simon Rouard, Francisco Massa and Alexandre Défossez at Meta. It is the model that Demucs uses by default, trained on the MUSDB HQ dataset and 800 more songs. Choose it first.
- **HTDemucs 6 stems** is the same kind of model with a guitar and a piano stem. Its authors call it experimental: in their tests, the guitar stem was of acceptable quality, and the piano stem had a lot of bleeding and artifacts. Bleeding means that some of the other instruments stay in a stem.
- **Mel-Band RoFormer** is a newer kind of separation model, built on overlapping frequency bands on the mel scale, which follows how people hear pitch. The model in Hearthscale Server is made to separate the vocals from the rest.

No split is perfect on every song. To find the best result for a song, split it with two models and listen to both.

## How good is the split? {#quality}

Separation models are compared by their SDR (signal-to-distortion ratio) on the MUSDB HQ test set, 50 songs whose stems are known. SDR is in decibels: the higher it is, the closer each stem is to the real one. These are the overall SDRs that the Demucs authors give for the four stems:

| Model                      | Extra songs in training | Overall SDR |
| -------------------------- | ----------------------- | ----------- |
| Open-Unmix                 | None                    | 5.3 dB      |
| Spleeter                   | 25,000                  | 5.9 dB      |
| Demucs v2                  | None                    | 6.3 dB      |
| KUIELAB-MDX-Net            | None                    | 7.5 dB      |
| Hybrid Demucs (v3)         | None                    | 7.7 dB      |
| Band-Split RNN             | 1,700 mixes             | 9.0 dB      |
| HT Demucs, fine-tuned (v4) | 800                     | 9.0 dB      |

The fine-tuned HT Demucs is four models in one, one for each stem, and a split takes four times as long. The HTDemucs in Hearthscale Server is the single model; its authors say that the fine-tuned version might be a bit better. Spleeter, from Deezer, is 3.1 dB behind the fine-tuned HT Demucs.

An SDR is an average over many songs. On one song, a stem can sound better or worse than the number says, so trust your ears.

## Other vocal removers {#compare}

You can also remove vocals with Ultimate Vocal Remover, a free app, or with an online service such as vocalremover.org, LALAL.AI or Moises.

|                            | Music studio                                  | Ultimate Vocal Remover 6                                                         | vocalremover.org            | LALAL.AI Starter                                        |
| -------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------- |
| Price                      | Free                                          | Free                                                                             | Free                        | Free; Lite 6.75 EUR a month, billed yearly              |
| Where the split happens    | On your device                                | On your device                                                                   | Online                      | On LALAL.AI's servers                                   |
| Limit                      | None                                          | None                                                                             | Not stated                  | 10 minutes, counted once for each stem; files to 200 MB |
| Stems                      | Vocals, drums, bass, other; guitar and piano  | Depends on the model: Roformer, MDX-Net, VR, Demucs and more                     | Vocals and the instrumental | Vocals, instrumental, drums, bass and more              |
| Works offline              | Yes                                           | Yes                                                                              | No                          | No                                                      |
| Systems                    | Windows and Linux                             | Windows; macOS and Linux later                                                   | Browser                     | Browser, desktop and phone apps                         |
| Graphics cards             | NVIDIA, AMD and Intel, or the processor alone | NVIDIA from the GTX 900 series, AMD Radeon and Intel Arc, or the processor alone | None needed                 | None needed                                             |
| Also makes and mixes songs | Yes                                           | Mixes stems; makes no songs                                                      | No                          | No                                                      |

- **Ultimate Vocal Remover** (UVR) is open source under the MIT licence. UVR6, a rewrite of the app, came out for Windows on 11 December 2026. It runs newer model architectures such as BS-Roformer and Mel-Band Roformer beside MDX-Net, VR and Demucs, and it lets you listen to the stems and mix them before you save them. The installer for NVIDIA cards is about 1.8 GB. A version for macOS follows, then one for Linux; until then, version 5.6 of September 2023 is the one for those systems. Its Download Center holds models from across the community.
- **vocalremover.org** works in the browser and gives you two tracks: a karaoke version and the isolated vocals.
- **LALAL.AI** counts the minutes as the length of the file times the number of stem types. Its Pro plan, 13.50 EUR a month billed yearly, adds processing on the device in its desktop app.
- **Moises** has a free tier with a limited number of uploads each month.

## Do you need a GPU? {#hardware}

You don't need a graphics card to split songs. Hearthscale Server runs the separation models with audio.cpp, which has builds for graphics cards and for the processor alone. On Windows and Linux, the Server installs the Vulkan build, which runs on NVIDIA, AMD and Intel graphics cards. On Windows with an NVIDIA card, it moves to the faster CUDA build in the background. A graphics card makes each split faster.

Hearthscale for Windows on Arm has music turned off, and Hearthscale doesn't run on macOS yet.

## Using the API {#api}

Hearthscale Server splits songs through its API too. Send the file to `POST /control/uploads`, then send a job to `POST /control/renders` with `kind` set to `separation`, the `model`, the `priority`, and an `input` with the upload as `audio`. The file must be a 44.1 kHz PCM WAV recording, mono or stereo, of any length. Name the stems to keep in `stems`, such as `["vocals"]`, or leave it out to keep them all. When the job is done, read one WAV for each stem, such as `vocals.wav`. See [Follow a job's progress](/docs/server/api/media#jobs).

New to local AI? Start with [How to run AI locally on Windows and Linux](/blog/run-ai-locally). The same Server also runs models for [dictation](/dictation), [meeting notes](/ai-meeting-notes) and [pictures](/ai-image-generator).

[Download Hearthscale](/download) for Windows or Linux. Hearthscale and Music studio are free, and you need no account.

## Sources {#sources}

Read on 20 November 2026; Ultimate Vocal Remover read again on 12 December 2026.

- Demucs: [the README](https://github.com/facebookresearch/demucs/blob/main/README.md), with the comparison of SDRs, the models and the notes on the 6-stem model; the paper [Hybrid Transformers for Music Source Separation](https://arxiv.org/abs/2211.08553); [the fork its author maintains](https://github.com/adefossez/demucs), with the [checkpoint of HTDemucs](https://github.com/adefossez/demucs/blob/main/demucs/remote/htdemucs.yaml) and of [HT Demucs, fine-tuned](https://github.com/adefossez/demucs/blob/main/demucs/remote/htdemucs_ft.yaml).
- audio.cpp: [the separation models](https://github.com/0xShug0/audio.cpp/blob/v0.9.5/docs/audio_tools.md) and [the GGUF files and their licences](https://huggingface.co/audio-cpp/audio.cpp-gguf).
- Ultimate Vocal Remover: [the README](https://github.com/Anjok07/ultimatevocalremovergui), [releases](https://github.com/Anjok07/ultimatevocalremovergui/releases) and [the release of UVR6](https://github.com/Anjok07/ultimatevocalremovergui/releases/tag/v6.0.0).
- [vocalremover.org](https://vocalremover.org/).
- LALAL.AI: [plans and questions](https://www.lalal.ai/pricing/).
- Moises: [pricing and questions](https://moises.ai/pricing/).
