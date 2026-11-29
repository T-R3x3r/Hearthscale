---
title: How to transcribe audio to text for free, offline
description: Turn a recording, an interview or a voice memo into text on your own device, with Whisper or Parakeet. Free and offline, with no minute limit and no account, on Windows and Linux.
date: 2026-11-21
guides: remove-vocals-from-a-song, local-ai-without-gpu, run-ai-locally
---

To transcribe audio to text, you need a speech recognition model: a model trained on many hours of speech and the words said in it. With such a model, a recording becomes text. Whisper, from OpenAI, and Parakeet, from NVIDIA, are two that you can download and run yourself.

With an online transcription service, you upload your recording, and the free plan limits what you can transcribe. This guide shows how to transcribe on your own device with Meeting notes, a free app for Hearthscale on Windows and Linux: with no cloud service, no account and no limit on minutes or files. It also compares the speech models on public tests, and the other ways to transcribe. The [sources](#sources) of every number are at the end.

## The short answer {#short-answer}

- **Open the recording in Meeting notes.** Choose **Transcribe a recording**, pick the sound file, then choose **Transcribe**. You get a transcript with the time of each line, and notes of what was said. See [the steps](#steps).
- **Choose Parakeet or Whisper.** On the Hugging Face Open ASR Leaderboard, Parakeet TDT 0.6B v3 had about 7 word errors in every 100 English words, and Whisper large-v3 about 8. Parakeet v3 supports 25 European languages, and Whisper 99. See [Which speech model to choose](#models).
- **It costs nothing and works offline.** Once Hearthscale, Meeting notes and the models are on your device, you can turn the internet connection off. The recording stays on your device.

## Transcribe a recording, step by step {#steps}

### Install Hearthscale and Meeting notes

[Download Hearthscale](/download) and install it on your Windows or Linux device. Hearthscale Server, which runs the models, comes with it. Then find [Meeting notes](/marketplace/apps/meeting-notes) in the Marketplace and choose **Install**.

### Download the models

The introduction of Meeting notes offers a transcription model and a chat model recommended for your device: download both. You need the chat model for the notes. Notes from a chat model under about 4 billion parameters often repeat the transcript, so choose a larger one if your device can run it.

In **Settings → Apps → Meeting notes**, choose your languages under **Models**, then a speech model for them. A diarization model, to tell the speakers apart, is optional.

### Transcribe the recording

On the start page of Meeting notes, choose **Transcribe a recording** and pick the sound file, such as an MP3, WAV, M4A or FLAC file. Then choose **Transcribe**. The recording becomes a meeting like any other, with a transcript and notes. With a diarization model, each line of the transcript also shows who said it.

Names of people and companies, and jargon, are hard to hear. Add them to **Words to know** in the settings of Meeting notes, separated by commas, and the text uses your spelling.

### Use the text

- **Read and search it.** Each line shows its time. **Search meetings** finds every recording whose transcript holds the words you type, and **Ask** answers questions about one recording or all of them.
- **Copy or save it.** **Copy notes** copies the notes, and **Export meeting** saves the notes and the transcript as a Markdown file, with the speaker and the time of each line.

Each meeting is a folder of Markdown files on your device. The sound is not kept.

## Which speech model to choose {#models}

The Hugging Face Open ASR Leaderboard tests speech models on the same recordings and counts their word error rate (WER): the share of the words that are wrong, missing or added, against what was said. The lower it is, the better. The board removes punctuation and capitals before it counts. Its English average covers nine test sets: seven public ones, such as AMI, Earnings22 and SPGISpeech, and two private sets of scripted and conversational speech. These are models that Hearthscale Server can run, from version 1.16.2 of the board, of 20 November 2026:

| Model                           | Languages                          | Word errors, English | Licence     |
| ------------------------------- | ---------------------------------- | -------------------- | ----------- |
| Qwen3-ASR 1.7B                  | 30, and 22 Chinese dialects        | 6.15%                | Apache 2.0  |
| Parakeet TDT 0.6B v2            | English                            | 6.93%                | CC BY 4.0   |
| Parakeet TDT 0.6B v3            | 25 European languages              | 7.04%                | CC BY 4.0   |
| Qwen3-ASR 0.6B                  | 30, and 22 Chinese dialects        | 7.07%                | Apache 2.0  |
| Whisper large-v3                | 99                                 | 8.24%                | Apache 2.0  |
| Whisper large-v3-turbo          | 99                                 | 8.75%                | MIT         |
| Nemotron 3.5 ASR Streaming 0.6B | 40 locales, 32 ready to transcribe | 11.09%               | OpenMDW-1.1 |

- **Parakeet TDT 0.6B v3** is the first choice for English and the main European languages: few errors, and the fastest of these models on the board. It has 600 million parameters, and its text has punctuation, capitals and the time of each word. The board's paper notes that the languages v3 adds over v2 come at the cost of English accuracy, and the table shows it: for English alone, v2 has a few fewer errors.
- **Whisper large-v3** supports the most languages, 99, so it is the choice for a language outside the lists of the others. It has 1.55 billion parameters. Whisper large-v3-turbo is the same model with 4 decoder layers in place of 32: faster, with a few more errors.
- **Qwen3-ASR** had the fewest errors of these models, and it is the one to try for Chinese and its dialects.
- **Nemotron 3.5 ASR Streaming** is made for live speech: the words appear while they are spoken. For a recording, the models in the rows above have fewer errors.

On the board's graphics card, Parakeet TDT 0.6B v3 was about 13 times as fast as Whisper large-v3, and about 8 times as fast as Whisper large-v3-turbo. The board tests the original models on a data-centre graphics card. Hearthscale Server runs files converted for whisper.cpp, NeMo-Speech.cpp and transcribe.cpp, often quantized to a smaller size, so the speed on your device is not the board's.

In Hearthscale, the row of a speech model shows a grade from A to F for the errors on a public test set that its Hugging Face card states: A under 5%, B under 10%, C under 20%, D under 30%, and F above that. The row also shows how long 30 seconds of speech took on reference hardware.

### German, French and Spanish {#languages}

The board's multilingual tab tests read speech, from the FLEURS, Common Voice and Multilingual LibriSpeech sets. These are the word error rates of three of the models:

| Model                  | German | French | Spanish |
| ---------------------- | ------ | ------ | ------- |
| Whisper large-v3       | 4.0%   | 6.24%  | 3.35%   |
| Whisper large-v3-turbo | 6.12%  | 6.74%  | 3.85%   |
| Parakeet TDT 0.6B v3   | 4.12%  | 5.4%   | 3.71%   |

These test sets are of read speech, so do not compare them with the English average above, which includes meetings and conversations.

### Smaller Whisper models {#small-models}

The smaller a Whisper model, the less memory it needs, and the more errors its text has. On the board's version of 13 June 2026, with other test sets than the tables above, the English-only Whisper models had these word error rates: medium.en 8.66%, small.en 9.24%, base.en 11.1% and tiny.en 13.78%, against 7.95% for Whisper large-v3.

## Graphics card or processor {#hardware}

You don't need a graphics card to transcribe. Hearthscale Server runs Whisper models with whisper.cpp on the processor. These are the sizes that whisper.cpp states for its models:

| Model                     | Download | Memory     |
| ------------------------- | -------- | ---------- |
| tiny                      | 75 MiB   | ~273 MB    |
| base                      | 142 MiB  | ~388 MB    |
| small                     | 466 MiB  | ~852 MB    |
| medium                    | 1.5 GiB  | ~2.1 GB    |
| large                     | 2.9 GiB  | ~3.9 GB    |
| large-v3-turbo            | 1.5 GiB  | Not stated |
| large-v3-turbo, quantized | 547 MiB  | Not stated |

Hearthscale Server runs a Parakeet, Qwen3-ASR or Nemotron model with NeMo-Speech.cpp or transcribe.cpp, on the graphics card where it can. The model's **Hardware** setting is **Automatic** at first: if the model fails on the graphics card, Hearthscale Server moves it to the processor and transcribes the recording again. The first time a device runs such a model on its graphics card, the first answer takes about 15 seconds longer. NeMo-Speech.cpp runs on Windows and Linux x64.

A recording can be any length. Where the engine cannot hear it whole, Hearthscale Server cuts it into parts. A longer recording needs more memory, and one too long for the memory free fails before it starts.

## Other ways to transcribe {#compare}

You can also transcribe with Buzz, a free app for Whisper, or with an online service such as TurboScribe or Otter.

|                           | Meeting notes                       | Buzz 1.4.5                                  | TurboScribe Free                              | Otter Basic                                                           |
| ------------------------- | ----------------------------------- | ------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| Price                     | Free                                | Free                                        | Free; Unlimited 10 USD a month, billed yearly | Free; Pro 8.33 USD a user a month, billed yearly                      |
| Where speech becomes text | On your device                      | On your device                              | Online                                        | Online                                                                |
| Limit                     | None                                | None                                        | 3 files a day, each up to 30 minutes          | 300 minutes a month, 30 minutes a conversation, 3 file imports in all |
| Works offline             | Yes                                 | Yes                                         | No                                            | No                                                                    |
| Languages                 | Those of the model: 99 with Whisper | Those of the Whisper model                  | 98+                                           | 6                                                                     |
| Runs on                   | Windows and Linux                   | Windows, Linux, and Macs with Apple silicon | A browser                                     | A browser and Otter's apps                                            |

- **Buzz** is open source under the MIT licence. With Buzz, you can also transcribe video files and YouTube links, and export TXT, SRT and VTT files: choose it for subtitles. With Meeting notes, you export Markdown, with the notes and the speakers.
- **TurboScribe** uses Whisper, online. On the free plan, you upload one file at a time, and your files wait longer than those of paid plans.
- **Otter Basic** counts recordings and imported files in one pool of 300 minutes a month. Otter transcribes English, Spanish, French, German, Japanese and Chinese.

## Transcribe from your own programs {#api}

Hearthscale Server transcribes through an OpenAI-compatible API too. Send a multipart form with `model` and `file` to `POST /v1/audio/transcriptions`, with the token from **API & access** in the Server window:

```sh
curl http://127.0.0.1:7283/v1/audio/transcriptions \
  -H "Authorization: Bearer $HEARTHSCALE_TOKEN" \
  -F model=YOUR_MODEL_ID \
  -F file=@recording.wav
```

The file must be mono, 16-bit PCM WAV, up to 25 MiB: at 16 kHz, about 13 minutes. Convert another file with ffmpeg:

```sh
ffmpeg -i interview.mp3 -ac 1 -ar 16000 -c:a pcm_s16le recording.wav
```

For a longer recording, send a transcription job, which takes a recording of any length and gives its timed segments. To transcribe sound as it comes, open a stream. See [Transcription](/docs/server/api/media#transcription) and [Follow a job's progress](/docs/server/api/media#jobs).

To type with your voice in any program instead, use [Dictation](/dictation): hold Ctrl+Shift+Space and speak, and the text appears where you type. For meetings as they happen, see [AI meeting notes](/ai-meeting-notes). New to local AI? Start with [How to run AI locally on Windows and Linux](/blog/run-ai-locally).

[Download Hearthscale](/download) for Windows or Linux. Hearthscale and Meeting notes are free, and you need no account.

## Sources {#sources}

Read on 21 November 2026.

- Hugging Face Open ASR Leaderboard: [the leaderboard](https://huggingface.co/spaces/hf-audio/open_asr_leaderboard), version 1.16.2 of 20 November 2026, with its English table, its multilingual tab, its version of 13 June 2026 and its notes on the test sets; [the evaluation code](https://github.com/huggingface/open_asr_leaderboard); the paper [Open ASR Leaderboard](https://arxiv.org/abs/2510.06961).
- Model cards: [Whisper large-v3](https://huggingface.co/openai/whisper-large-v3), [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo), [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), [Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2), [Qwen3-ASR 1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), [Qwen3-ASR 0.6B](https://huggingface.co/Qwen/Qwen3-ASR-0.6B) and [Nemotron 3.5 ASR Streaming 0.6B](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b).
- whisper.cpp: [the README](https://github.com/ggml-org/whisper.cpp), with the memory of each model, and [the models README](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md).
- Buzz: [the README](https://github.com/chidiwilliams/buzz) and [the release of version 1.4.5](https://github.com/chidiwilliams/buzz/releases/tag/v1.4.5).
- TurboScribe: [pricing](https://turboscribe.ai/pricing) and [the home page](https://turboscribe.ai/).
- Otter: [pricing](https://otter.ai/pricing).
