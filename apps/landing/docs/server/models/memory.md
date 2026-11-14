---
title: Loaded models and memory
description: Keep models loaded, view memory usage, and understand how the Server plans loads and media jobs.
---

Open **Loaded** to see models in memory, their context lengths and speeds.
**Media jobs** shows running and waiting image, video, music, speech, transcription,
separation, upscaling and diarization jobs. **Memory decisions** explains loads, waits and refusals.

:::figure{caption="Loaded, with one model kept in memory."}
![The Loaded page with Qwen3 4B, Kept loaded, with its context, speed and memory line, a Keep loaded switch and an Unload button, then the Memory section and one memory decision.](/docs/images/server-loaded.jpg)
:::

## Keep a model loaded {#keep}

Turn on **Keep loaded** beside a model to retain it while idle. Models loaded
with **Load** start with this on. Manual unloading, a Server or runtime
restart, and **One at a time** media jobs can still unload them.

## When models unload {#unload}

Models not kept loaded unload after **Unload idle models after**, set in
[Model defaults](/docs/server/runtime/defaults). The Server also unloads idle
models to make room, considering their memory use and reload time.

If busy models or jobs hold the memory, the request waits for them, but only
where it fits once they finish; otherwise it is refused at once. If kept
models hold it, the Server uses more system memory or asks you to allow one
to unload.

Searches of your files use an embedding model and, with a graphics card, a
rerank model. Such a model never waits for another model: it loads at once
beside the models in memory, with any part the graphics card cannot hold in
system memory. On a graphics card with no room left for it, it runs on the
processor alone. Its process runs at a lower priority than your other
models, so they get the processor first. The Server unloads another model
for it only where **Models loaded at once** or system memory leaves no
other room, and only an idle model that is not kept loaded and has answered
no request for 2 minutes. Its context is one batch, 2,048 tokens, unless
its [Load settings](/docs/server/models/settings#load) set another.

Once its request has ended, such a model gives way to the others. A chat
model plans its context as though the idle model had unloaded, and unloads
it where it needs that room. A chat model that loaded with less context
while such a model ran loads again with its full context at its next
request.

Hearthscale starts loading the selected model when you type or attach a file
or folder, so it can be ready when you send.

## How the Server plans a load {#plan}

Before loading, the Server estimates memory for the model, runtime and prompt
cache at the requested context length. It keeps 1 GB of system memory free for
other programs, in addition to the memory they use now. On Windows, the load must also fit what
the system can still commit: Windows' commit limit, RAM and page file
together, which counts graphics memory too. This includes what the page
files can still grow by, up to their largest size: no more than the
computer's RAM in all, and never into the free space each disk keeps for
other files, a tenth of the disk and at most 32 GiB. The Server keeps 1 GB
of what Windows can still commit for other programs: a program that cannot
commit fails, it does not slow the computer.

To make a model fit, the Server can unload idle models, put more of the model
in system memory, wait for busy models or shorten the context. It never goes
below a request's minimum context; automatic reductions also respect
**Minimum automatic context** in [Model defaults](/docs/server/runtime/defaults):
32,768 tokens unless you set another, or a model's own longest context where
that is shorter.

With no context set, a model gets the longest context at which every layer
fits on the graphics card. Where no context fits that way, the model keeps
the context it gets with no other model loaded, with the memory other
programs use as it is, and at least the minimum automatic context. The
layers that do not fit on the card go to system memory, which makes the
model slower. The context gets shorter only where
system memory cannot hold those layers either. Once the other models free
the card, the model loads again with every layer on the card at its next
request. A prompt longer than the context loads the model again with more.

If the model is too large, the refusal names the limit that stops it and what
to change: the system memory free, where closing other programs helps, or
Windows' commit limit, where a larger page file helps too. Free space on the
page file's disk, or set a larger size for it in Windows' settings. Check the estimate before loading in
[My models](/docs/server/models/library#memory), the model's
[Load settings](/docs/server/models/settings#load), or Hearthscale's model picker.
Before a runtime build's first load, the estimate counts the size of the
build's files for the runtime's own memory; later loads use the measured
overhead.

## Use all memory {#all-memory}

Turn on **Use all memory** in [Model defaults](/docs/server/runtime/defaults)
to run a model the Server would otherwise refuse. The Server then keeps no
memory free, and memory that other programs use no longer blocks a load or stops a job.
It still unloads idle models first, and waits for busy ones where the load
fits once they finish. On the graphics card, a load still takes what is free
and puts the rest in system memory.

The system now decides what fits. It moves other programs to the page file,
so the device can get slow. A model larger than the device's memory stays
refused.

## Graphics and system memory {#split}

Model layers that do not fit on the graphics card run in system memory.
**Weight memory → Keep in RAM** avoids rereading weights from disk during
replies; **Memory mapped** lets the system manage them.

On Windows, memory moved off a full graphics card can make replies much
slower. **Loaded** shows how much moved. If more than 256 MiB moved and the
model is not kept loaded, the Server unloads it when idle and replans its next
load using available memory.

## See what uses memory {#view}

Each loaded model shows graphics memory, system memory and possible growth.
**Estimated** means the system has not yet reported the process's usage.

**Memory** separates model usage, other programs and reserved memory, and
shows room for another model. **Memory decisions** records why the Server
unloaded, reduced, delayed or refused a load or job.

## Run media jobs beside chat models {#media}

The Server estimates each job from the model, request size and earlier
measurements. A runtime can reserve far more memory than it uses, so the
Server counts the memory a job uses against free memory and, on Windows,
the memory it reserves against what the system can still commit. Until a
job ends, the rest of its estimate counts as taken for every other load
and job.

A model's first job on a runtime build uses, in this order, the model's
jobs on other builds of the runtime, then the jobs of the build's other
models, then the size of its files. With nothing measured, a job that runs
on the graphics card counts its main weights on the card, and its other
files, such as text encoders and a VAE, in system memory, where a runtime
keeps them when the card has no room for them beside its work. A first job
that does not fit that way is refused only if it does not fit with all its
files on the card either, so every model gets a first run that the Server
can measure. stable-diffusion.cpp also keeps weights on disk where memory has
no room for them, so the first job of one of its models starts with what is
free and runs slower. The Server can draw images in tiles to reduce graphics
memory. Jobs that still cannot fit wait for busy models or are refused
before starting.

On Windows, the Server counts the system memory a job uses once: its
working set, or the system memory a graphics card uses for it where that
is more, as when a full card's driver moves memory there. An integrated
graphics adapter's memory counts as the job's graphics memory, which is
system memory on such a computer.

A job that grows past its estimate is stopped in three cases:

- Free memory falls below the reserved amount and what loaded models and
  other jobs may still take.
- On Windows, what the system can still commit falls below the same.
- The job uses more system memory than models may take beside the other
  models and jobs, within the limits in Model defaults.

A stopped job's use counts as the least a job of its size needs, until a
job of that size runs to its end. A job that ran while the graphics card was
full counts the model's main weights on the card, where the runtime puts
them when the card has room.

The estimate in My models and on a model's card is the check a job of that
size meets as it starts. It changes when the memory free changes, when the
Server's own models and jobs load or end, and when a job of the model is
measured or stopped.

In [Model defaults](/docs/server/runtime/defaults), **Run media and language
models** controls image, video, music, separation and upscaling jobs:

- **Automatic** runs them beside chat models when memory permits, unloading
  idle models or waiting for busy ones when necessary.
- **One at a time** waits for chat requests to finish, then unloads all chat
  models, including kept models, before starting the job.

Speech, transcription and diarization run on the processor in their own
queue.

## Unload a model {#stop-a-model}

Choose **Unload** in **Loaded** or **My models**. If the model is answering a
request, finish or cancel that request first.
