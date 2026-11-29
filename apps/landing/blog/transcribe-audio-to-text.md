---
title: How to transcribe audio to text for free, offline
description: Turn a recording, an interview or a voice memo into text on your own device, with Whisper or Parakeet. Free and offline, with no minute limit and no account, on Windows and Linux.
date: 2026-11-21
guides: remove-vocals-from-a-song, local-ai-without-gpu, run-ai-locally
---

To transcribe audio for free and offline, run a speech recognition model on your own device. A speech recognition model is trained on many hours of speech and the words said in it, so it can turn a recording into text. Whisper, from OpenAI, and Parakeet, from NVIDIA, are two that you can download and run yourself.

In Meeting notes, a free app for Hearthscale on Windows and Linux, choose **Transcribe a recording**, pick the sound file, then choose **Transcribe**. You get a transcript with the time of each line, and notes on what was said. Once Hearthscale, Meeting notes and the models are installed, you can disconnect from the internet, and the recording never leaves your device. [The steps](#steps) below cover the setup.

An online transcription service works the other way round. You upload your recording, and the free plan limits what you can transcribe. With Meeting notes, you need no cloud service and no account, and nothing limits the minutes or files you transcribe.

For the speech model, choose Parakeet or Whisper. On the Hugging Face Open ASR Leaderboard, Parakeet TDT 0.6B v3 averaged about 7 word errors per 100 English words, and Whisper large-v3 about 8. Parakeet v3 supports 25 European languages, and Whisper supports 99. [Which speech model to choose](#models) compares them with other models, and the [sources](#sources) of every number are at the end.

## How to transcribe a recording {#steps}

### Install Hearthscale and Meeting notes

[Download Hearthscale](/download) and install it on your Windows or Linux device. Hearthscale Server, which runs the models, is installed with it. Then find [Meeting notes](/marketplace/apps/meeting-notes) in the Marketplace and choose **Install**.

### Download the models

The introduction in Meeting notes shows a transcription model and a chat model recommended for your device. Download both, because you need the chat model for the notes. Notes from a chat model under about 4 billion parameters often repeat the transcript, so choose a larger one if your device can run it.

Then open **Settings → Apps → Meeting notes**. Under **Models**, choose your languages, then a speech model for them. You can also add a diarization model to tell the speakers apart, but it is optional.

### Transcribe the recording

On the Meeting notes start page, choose **Transcribe a recording** and pick the sound file, such as an MP3, WAV, M4A or FLAC file. Then choose **Transcribe**. The recording becomes a meeting like any other, with a transcript and notes. If you added a diarization model, each line of the transcript also shows who said it.

Names of people and companies are hard to transcribe correctly, and so is jargon. Add them to **Words to know** in the Meeting notes settings, separated by commas, and the transcript uses your spelling.

### Use the transcript

Each line of the transcript shows its time. To find a recording later, type a few words into **Search meetings**, which finds every recording whose transcript contains them. With **Ask**, you can ask questions about one recording or all of them.

To take the text somewhere else, use **Copy notes** to copy the notes, or **Export meeting** to save the notes and the transcript as a Markdown file, with the speaker and the time of each line.

Each meeting is stored as a folder of Markdown files on your device. The sound itself is not kept.

## Which speech model to choose {#models}

The Hugging Face Open ASR Leaderboard tests speech models on the same recordings and measures their word error rate (WER), the share of words that are wrong, missing or added compared with what was said. Lower is better. The board strips punctuation and capitals before it counts. Its English average covers nine test sets: seven public ones, such as AMI, Earnings22 and SPGISpeech, and two private sets of scripted and conversational speech. The table shows models that Hearthscale Server can run, from version 1.16.2 of the board, dated 20 November 2026.

| Model                           | Languages                          | English word error rate | Licence     |
| ------------------------------- | ---------------------------------- | ----------------------- | ----------- |
| Qwen3-ASR 1.7B                  | 30, and 22 Chinese dialects        | 6.15%                   | Apache 2.0  |
| Parakeet TDT 0.6B v2            | English                            | 6.93%                   | CC BY 4.0   |
| Parakeet TDT 0.6B v3            | 25 European languages              | 7.04%                   | CC BY 4.0   |
| Qwen3-ASR 0.6B                  | 30, and 22 Chinese dialects        | 7.07%                   | Apache 2.0  |
| Whisper large-v3                | 99                                 | 8.24%                   | Apache 2.0  |
| Whisper large-v3-turbo          | 99                                 | 8.75%                   | MIT         |
| Nemotron 3.5 ASR Streaming 0.6B | 40 locales, 32 ready to transcribe | 11.09%                  | OpenMDW-1.1 |

For English and the main European languages, start with **Parakeet TDT 0.6B v3**. Its error rate is low, and it was the fastest of these models on the board. The model has 600 million parameters, and its text includes punctuation, capitals and the time of each word. The board's paper notes that the languages v3 adds over v2 come at the cost of English accuracy, and the table shows it: for English alone, v2 has slightly fewer errors.

For a language that the others don't cover, use **Whisper large-v3**, which supports the most languages, 99. It has 1.55 billion parameters. Whisper large-v3-turbo is the same model with 4 decoder layers in place of 32, so it is faster but has a few more errors.

**Qwen3-ASR** had the fewest errors of these models, and it is the one to try for Chinese and its dialects.

**Nemotron 3.5 ASR Streaming** is made for live speech, where the words appear while they are spoken. For a recording, the models above it in the table have fewer errors.

On the board's graphics card, Parakeet TDT 0.6B v3 was about 13 times as fast as Whisper large-v3, and about 8 times as fast as Whisper large-v3-turbo. The speed on your device will differ, because the board tests the original models on a data-centre graphics card, while Hearthscale Server runs files converted for whisper.cpp, NeMo-Speech.cpp and transcribe.cpp, often quantized to a smaller size.

In Hearthscale, each speech model's row shows a grade from A to F, based on the error rate that the model's Hugging Face card states for a public test set: A is under 5%, B under 10%, C under 20%, D under 30%, and F anything above that. The row also shows how long 30 seconds of speech took on reference hardware.

### German, French and Spanish {#languages}

The board's multilingual tab tests read speech, from the FLEURS, Common Voice and Multilingual LibriSpeech sets. The table gives the word error rates of three of the models.

| Model                  | German | French | Spanish |
| ---------------------- | ------ | ------ | ------- |
| Whisper large-v3       | 4.0%   | 6.24%  | 3.35%   |
| Whisper large-v3-turbo | 6.12%  | 6.74%  | 3.85%   |
| Parakeet TDT 0.6B v3   | 4.12%  | 5.4%   | 3.71%   |

Because these sets are read speech, don't compare their numbers with the English average above, which includes meetings and conversations.

### Smaller Whisper models {#small-models}

A smaller Whisper model needs less memory, but its text has more errors. The board's version of 13 June 2026, which used different test sets from the tables above, lists these word error rates for the English-only Whisper models: medium.en 8.66%, small.en 9.24%, base.en 11.1% and tiny.en 13.78%. Whisper large-v3 had 7.95% on the same version.

## Graphics card or processor {#hardware}

You don't need a graphics card to transcribe. Hearthscale Server runs Whisper models on the processor with whisper.cpp, and the table gives the sizes that whisper.cpp states for them.

| Model                     | Download | Memory     |
| ------------------------- | -------- | ---------- |
| tiny                      | 75 MiB   | ~273 MB    |
| base                      | 142 MiB  | ~388 MB    |
| small                     | 466 MiB  | ~852 MB    |
| medium                    | 1.5 GiB  | ~2.1 GB    |
| large                     | 2.9 GiB  | ~3.9 GB    |
| large-v3-turbo            | 1.5 GiB  | Not stated |
| large-v3-turbo, quantized | 547 MiB  | Not stated |

Hearthscale Server runs Parakeet, Qwen3-ASR and Nemotron models with NeMo-Speech.cpp or transcribe.cpp, and uses the graphics card where it can. Each model's **Hardware** setting starts at **Automatic**. With that setting, if the model fails on the graphics card, Hearthscale Server moves it to the processor and transcribes the recording again. The first time a device runs one of these models on its graphics card, the first transcription takes about 15 seconds longer. NeMo-Speech.cpp runs on Windows and Linux x64.

A recording can be any length. When the engine can't process it in one piece, Hearthscale Server cuts it into parts. A longer recording needs more memory, though, and one that is too long for the available memory fails before it starts.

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

Buzz is open source under the MIT licence. With Buzz, you can also transcribe video files and YouTube links and export TXT, SRT and VTT files, so choose it if you need subtitles. In Meeting notes, you export Markdown instead, with the notes and the speakers.

TurboScribe runs Whisper online. On the free plan, you upload one file at a time, and your files wait longer than those on paid plans. Otter Basic counts recordings and imported files against one pool of 300 minutes a month, and Otter transcribes English, Spanish, French, German, Japanese and Chinese.

## Transcribe from your own programs {#api}

Hearthscale Server also has an OpenAI-compatible API for transcription. Send a multipart form with `model` and `file` to `POST /v1/audio/transcriptions`, with the token from **API & access** in the Server window:

```sh
curl http://127.0.0.1:7283/v1/audio/transcriptions \
  -H "Authorization: Bearer $HEARTHSCALE_TOKEN" \
  -F model=YOUR_MODEL_ID \
  -F file=@recording.wav
```

The file must be a mono, 16-bit PCM WAV file of up to 25 MiB, which is about 13 minutes at 16 kHz. To convert another file, use ffmpeg:

```sh
ffmpeg -i interview.mp3 -ac 1 -ar 16000 -c:a pcm_s16le recording.wav
```

For a longer recording, send a transcription job instead. A job takes a recording of any length and returns its timed segments. To transcribe sound as it comes in, open a stream. See [Transcription](/docs/server/api/media#transcription) and [Follow a job's progress](/docs/server/api/media#jobs).

If you would rather type with your voice in any program, use [Dictation](/dictation): hold Ctrl+Shift+Space, speak, and the text appears where you type. For meetings as they happen, see [AI meeting notes](/ai-meeting-notes). For a first introduction to local AI, read [How to run AI locally on Windows and Linux](/blog/run-ai-locally).

[Download Hearthscale](/download) for Windows or Linux, and transcribe your first recording in Meeting notes. Both are free, and you don't need an account.

## Sources {#sources}

Accessed on 21 November 2026.

- Hugging Face Open ASR Leaderboard: [the leaderboard](https://huggingface.co/spaces/hf-audio/open_asr_leaderboard), version 1.16.2 of 20 November 2026, with its English table, its multilingual tab, its version of 13 June 2026 and its notes on the test sets; [the evaluation code](https://github.com/huggingface/open_asr_leaderboard); the paper [Open ASR Leaderboard](https://arxiv.org/abs/2510.06961).
- Model cards: [Whisper large-v3](https://huggingface.co/openai/whisper-large-v3), [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo), [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), [Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2), [Qwen3-ASR 1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), [Qwen3-ASR 0.6B](https://huggingface.co/Qwen/Qwen3-ASR-0.6B) and [Nemotron 3.5 ASR Streaming 0.6B](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b).
- whisper.cpp: [the README](https://github.com/ggml-org/whisper.cpp), with the memory of each model, and [the models README](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md).
- Buzz: [the README](https://github.com/chidiwilliams/buzz) and [the release of version 1.4.5](https://github.com/chidiwilliams/buzz/releases/tag/v1.4.5).
- TurboScribe: [pricing](https://turboscribe.ai/pricing) and [the home page](https://turboscribe.ai/).
- Otter: [pricing](https://otter.ai/pricing).
