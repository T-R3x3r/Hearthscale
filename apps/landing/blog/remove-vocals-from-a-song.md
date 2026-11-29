---
title: How to remove vocals from a song for free, offline
description: Remove the vocals from any song, or split it into vocals, drums, bass and more, on your own device. Free and offline, with no minute limit, on Windows and Linux.
date: 2026-11-20
guides: transcribe-audio-to-text, local-ai-image-generator, run-ai-locally
---

Removing the vocals from a song means splitting it into stems: one track for the vocals, and others for the drums, the bass and the rest. Mute the vocals and you have an instrumental, or a karaoke version. Keep only the vocals and you have an acapella. In Music studio, a free app for Hearthscale on Windows and Linux, open the song, open the clip's menu and choose **Split into stems**. Each stem goes on a track of its own, where you can mute or export it. [The steps](#steps) below explain each part.

The split comes from a separation model, trained on songs whose stems are known so that it can tell the vocals and each instrument apart. Start with HTDemucs, which gives you four stems: vocals, drums, bass and the rest. HTDemucs 6 stems adds guitar and piano, and Mel-Band RoFormer is made for the vocals. [Which separation model to choose](#models) compares the three.

Every split happens on your device, with no cloud service and no account, and there is no limit on minutes or songs. When Hearthscale, Music studio and the model are installed, the internet connection can stay off. Online vocal removers, by contrast, need a connection, and many limit what you can split for free. Every fact about the models and the other tools comes from the [sources](#sources) at the end.

## Remove the vocals with Music studio {#steps}

### Install Hearthscale and Music studio

Install Hearthscale on your Windows or Linux device from the [download page](/download). Hearthscale Server, which runs the models, comes with it. Then open the Marketplace, find [Music studio](/marketplace/apps/music-studio) and choose **Install**.

### Choose a separation model

Open **Settings → Apps**, go to the Music studio page and choose a separation model. HTDemucs, a 62 MB download, is a good one to start with.

### Open the song

Drop a WAV, MP3, FLAC, OGG or M4A file onto Music studio, or open it with Music studio. Use the best copy of the song you have, because a WAV or FLAC file keeps detail that a small MP3 has already lost.

### Split it into stems

Open the clip's menu and choose **Split into stems**. The vocals, drums, bass and the rest each get a track of their own, named after the stem. The split runs on your device, and you can split as many songs as you like.

### Mute or export the vocals

- **For an instrumental or a karaoke version,** mute the vocals track with **M**, then export the song as a WAV file.
- **For an acapella,** solo the vocals track with **S** to hear it alone, then export each track as a separate file into a folder you choose. The vocals get a file of their own.
- **To practise along,** mute the instrument you play, such as the bass or the drums, and play with the rest.

Each stem is an ordinary clip, so you can move, loop, trim and fade it, and set the volume and pan of its track. You can also save a stem as a snippet, such as a drum loop, and drop it into another song in that song's tempo and key. To make songs from a few words in Music studio, see [AI music generator](/ai-music-generator).

## Which separation model to choose {#models}

Hearthscale Server has three separation models, all under the MIT licence.

| Model             | Stems                                     | Download |
| ----------------- | ----------------------------------------- | -------- |
| HTDemucs          | Vocals, drums, bass and other             | 62 MB    |
| HTDemucs 6 stems  | Vocals, drums, bass, guitar, piano, other | 42 MB    |
| Mel-Band RoFormer | Made for the vocals                       | 252 MB   |

Start with **HTDemucs**. Its full name is Hybrid Transformer Demucs, the fourth version of Demucs, made by Simon Rouard, Francisco Massa and Alexandre Défossez at Meta. It is the default model in Demucs, trained on the MUSDB HQ dataset and 800 more songs.

**HTDemucs 6 stems** is the same kind of model with a guitar and a piano stem added. Its authors call it experimental. In their tests, the guitar stem was of acceptable quality, but the piano stem had a lot of bleeding and artifacts. Bleeding means that some of the other instruments stay in a stem.

**Mel-Band RoFormer** is a newer kind of separation model, built on overlapping frequency bands on the mel scale, which follows how people hear pitch. The one in Hearthscale Server is made to separate the vocals from the rest.

No split is perfect on every song. For the best result, split a song with two models and listen to both.

## Separation quality {#quality}

Separation models are compared by their SDR (signal-to-distortion ratio) on the MUSDB HQ test set, 50 songs whose stems are known. SDR is measured in decibels, and the higher it is, the closer each stem is to the real one. The Demucs authors give these overall SDRs for the four stems.

| Model                      | Extra songs in training | Overall SDR |
| -------------------------- | ----------------------- | ----------- |
| Open-Unmix                 | None                    | 5.3 dB      |
| Spleeter                   | 25,000                  | 5.9 dB      |
| Demucs v2                  | None                    | 6.3 dB      |
| KUIELAB-MDX-Net            | None                    | 7.5 dB      |
| Hybrid Demucs (v3)         | None                    | 7.7 dB      |
| Band-Split RNN             | 1,700 mixes             | 9.0 dB      |
| HT Demucs, fine-tuned (v4) | 800                     | 9.0 dB      |

The fine-tuned HT Demucs is four models in one, one per stem, so a split with it takes four times as long. The HTDemucs in Hearthscale Server is the single model, and the Demucs authors say that the fine-tuned version might be a bit better. Spleeter, from Deezer, is 3.1 dB behind the fine-tuned HT Demucs.

An SDR is an average over many songs. On any one song, a stem can sound better or worse than the number suggests, so trust your ears.

## Other ways to remove vocals {#compare}

For the same job, there is Ultimate Vocal Remover, a free app, and there are online services such as vocalremover.org, LALAL.AI and Moises.

|                            | Music studio                                  | Ultimate Vocal Remover 5.6                  | vocalremover.org            | LALAL.AI Starter                                        |
| -------------------------- | --------------------------------------------- | ------------------------------------------- | --------------------------- | ------------------------------------------------------- |
| Price                      | Free                                          | Free                                        | Free                        | Free; Lite 6.75 EUR a month, billed yearly              |
| Where the split happens    | On your device                                | On your device                              | Online                      | On LALAL.AI's servers                                   |
| Limit                      | None                                          | None                                        | Not stated                  | 10 minutes, counted once for each stem; files to 200 MB |
| Stems                      | Vocals, drums, bass, other; guitar and piano  | Depends on the model: VR, MDX-Net or Demucs | Vocals and the instrumental | Vocals, instrumental, drums, bass and more              |
| Works offline              | Yes                                           | Yes                                         | No                          | No                                                      |
| Systems                    | Windows and Linux                             | Windows, macOS, and Linux from source       | Browser                     | Browser, desktop and phone apps                         |
| Graphics cards             | NVIDIA, AMD and Intel, or the processor alone | NVIDIA from the GTX 1060 6GB; AMD limited   | None needed                 | None needed                                             |
| Also makes and mixes songs | Yes                                           | No                                          | No                          | No                                                      |

Ultimate Vocal Remover (UVR) is open source under the MIT licence, and most of its models were trained by its own developers. Version 5.6 came out in September 2023, and the developer has announced UVR6 for Windows on 11 December 2026, with macOS and Linux after it.

On vocalremover.org, which works in the browser, you get two tracks: a karaoke version and the isolated vocals. LALAL.AI counts the minutes as the length of the file times the number of stem types. Its Pro plan, 13.50 EUR a month billed yearly, adds on-device processing in the LALAL.AI desktop app. Moises has a free tier with a limited number of uploads each month.

## Graphics card or processor {#hardware}

A graphics card makes each split faster, but you don't need one. Hearthscale Server runs the separation models with audio.cpp, which has builds for graphics cards and for the processor alone. On Windows and Linux, the Server installs the Vulkan build, which runs on NVIDIA, AMD and Intel graphics cards. On Windows with an NVIDIA card, Hearthscale Server moves to the faster CUDA build in the background.

Music is turned off in Hearthscale for Windows on Arm, and Hearthscale doesn't run on macOS yet.

## Split songs from your own programs {#api}

You can also split songs through the Hearthscale Server API. Upload the file with `POST /control/uploads`, then send a job to `POST /control/renders` with `kind` set to `separation`, the `model`, the `priority`, and an `input` with the upload as `audio`. The file must be a 44.1 kHz PCM WAV recording, mono or stereo, and it can be any length. To keep only some stems, name them in `stems`, such as `["vocals"]`, or leave it out to keep them all. When the job is done, read one WAV file for each stem, such as `vocals.wav`. See [Follow a job's progress](/docs/server/api/media#jobs).

The same Hearthscale Server also runs models for [dictation](/dictation), [meeting notes](/ai-meeting-notes) and [pictures](/ai-image-generator). If local AI is new to you, start with [How to run AI locally on Windows and Linux](/blog/run-ai-locally).

To split your first song, [download Hearthscale](/download) for Windows or Linux. Hearthscale and Music studio are free, and you don't need an account.

## Sources {#sources}

Accessed on 20 November 2026.

- Demucs: [the README](https://github.com/facebookresearch/demucs/blob/main/README.md), with the comparison of SDRs, the models and the notes on the 6-stem model; the paper [Hybrid Transformers for Music Source Separation](https://arxiv.org/abs/2211.08553); [the fork its author maintains](https://github.com/adefossez/demucs), with the [checkpoint of HTDemucs](https://github.com/adefossez/demucs/blob/main/demucs/remote/htdemucs.yaml) and of [HT Demucs, fine-tuned](https://github.com/adefossez/demucs/blob/main/demucs/remote/htdemucs_ft.yaml).
- audio.cpp: [the separation models](https://github.com/0xShug0/audio.cpp/blob/v0.9.5/docs/audio_tools.md) and [the GGUF files and their licences](https://huggingface.co/audio-cpp/audio.cpp-gguf).
- Ultimate Vocal Remover: [the README](https://github.com/Anjok07/ultimatevocalremovergui), [releases](https://github.com/Anjok07/ultimatevocalremovergui/releases) and [the UVR6 announcement](https://github.com/Anjok07/ultimatevocalremovergui/issues/2399).
- [vocalremover.org](https://vocalremover.org/).
- LALAL.AI: [plans and questions](https://www.lalal.ai/pricing/).
- Moises: [pricing and questions](https://moises.ai/pricing/).
