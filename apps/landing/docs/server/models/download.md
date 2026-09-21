---
title: Download a model
description: Find a model in Explore or import an existing GGUF from your computer.
---

Open **Explore** in Hearthscale Server. Filter by task, search for a model or paste a Hugging Face repository link into **Search or paste a model link**.

Already have a GGUF file? Use **Import model** in **My models** to add a managed copy without downloading it again.

## Choose a model

Read the model's description and capabilities before downloading. For an assistant that uses tools, choose a chat model that supports tool definitions. For questions about images, look for image-input support.

Select a repository to read its model card and download options. The card comes from the publisher; use it to understand intended use, requirements and license conditions.

Vision, tool-calling and reasoning icons appear together when the model declares those capabilities. An original repository can contain Transformers or Diffusers weights instead of a layout Server can download directly. Separately published quantizations appear under **Download source** in the same model page's **Download options**. Choose a publisher there to inspect its variants without leaving the original model's details.

Speech results also include Kokoro English, Kokoro Multilingual and Amy English voice packs from sherpa-onnx's official releases. These contain voice weights and their supporting text and pronunciation resources together.

## Choose a download

**Download options** lists the original repository and its declared quantizations, then the selected source's recognized variants and sizes. The actual publisher and repository stay visible. Quantization can reduce storage and memory at the cost of output quality. File size alone does not include the working memory needed to run a model.

Choose **Download** beside the variant you want. Sharded weights and required companion files are downloaded as one model variant. When this computer has no runtime for the model, the button reads **Install runtime and download** and opens a review: the runtime build Server will install and where it comes from, the model files, the bytes to download and keep, the free space, and whether the runtime is known to run here. Choose **Install and download** to start both; nothing is written before that. The runtime is installed and checked first, the model downloads beside it, and a runtime that fails its hardware check leaves the reason on the model page with **Retry**. A runtime installed this way is selected for its kind in [Runtime](/docs/server/runtime) when that kind had no selection.

When several vision projectors are offered, choose the companion intended for that model before downloading. The selected weights and projector form one model variant. Server verifies each file and can reuse matching files already in your library when downloading another pairing.

## Supported model layouts

| Task                    | Recognized files and resources                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Language and vision     | GGUF weights, complete GGUF shards and a selected vision projector when required.                                    |
| Embedding and reranking | GGUF models explicitly identified for feature extraction, similarity or document ranking.                            |
| Auxiliary draft models  | Recognized EAGLE3, DFlash, DSpark or MTP GGUF weights for speculative decoding.                                      |
| Image generation        | Supported complete diffusion checkpoints, or recognized separated weights with their required VAE and text encoders. |
| Transcription           | Whisper GGML weights for whisper.cpp, or matched Whisper ONNX encoder, decoder and token files for sherpa-onnx.      |
| Speech synthesis        | Supported Kokoro or VITS ONNX bundles with tokens, pronunciation data and any required voices or lexicons.           |

An extension alone does not establish compatibility. Server checks the repository task, tags and asset layout. Incomplete or unsupported companion layouts are refused. A runtime's upstream support for a model does not necessarily mean Server has an import and request adapter for it. Arbitrary ONNX, Safetensors, PyTorch or video models cannot be imported merely by selecting a file with that extension.

Use **Draft weights** to find auxiliary models. They appear in the library for use by a compatible main model and cannot answer chat requests on their own. See [speculative decoding settings](/docs/server/models/loading).

## Import a GGUF from this computer

Open **My models → Import model**, then **Choose GGUF** to select the model weights. For a vision model that needs a separate projector, use **Choose projector** to select its matching GGUF companion. Choose **Import** to begin.

For split GGUF weights, select the first shard and keep every shard in the same folder. Server checks the complete set before importing it.

Server inspects the model's metadata and copies supported files into its library. The original files stay where they are. Importing needs enough free space for the managed copy and does not load the model into memory. Unsupported files and incompatible companion choices report a reason.

Recognized auxiliary draft weights keep their draft task and appear in a compatible main model's speculative decoding settings. A projector cannot be imported as a standalone model. For other multi-file layouts that the local importer does not recognize, use the supported repository download in Explore.

Follow the import in **My models**. Wait for it to finish before loading or trying the model. **Cancel** pauses an active import until you choose **Resume import**; a failed import shows its reason and offers **Retry import**. An import interrupted by Server shutdown resumes at startup. Resuming copies all selected files again, so keep the source files available and unchanged until import completes.

Removing the imported model later removes only the Server's managed copy.

## Follow download progress

Open **My models** to see progress and any failure reason. **Finishing…** means the downloaded files are being verified or unpacked. Wait for completion before loading or trying the model.

**Cancel** stops the download and keeps its partial files. Its row remains **Paused** until you choose **Resume download**. A failed download retains its reason and offers **Retry download**. Partial files are reused when the download source supports resuming.

Downloads that were active when Server stopped resume on its next startup. Downloads you cancelled, and downloads that failed, remain paused across restarts. Use the row's trash control to remove its partial files and saved download request.

Downloaded files live in the Server's model library. Open the model's gear and **Info** to inspect its files. Downloading weights does not load them into memory.

## Gated or private repositories

If a repository requires Hugging Face access, open **Hugging Face access token** in Explore and choose **Save token** after entering it. The token needs access to that repository. Obtain any required access from its publisher.

Keep tokens out of screenshots and shared configuration files.

## If no download is offered

Read the reason in the details pane. Server may not recognize the model's architecture or required asset layout, or a suitable runtime package may not be offered for this computer.

If **Download source** offers a GGUF conversion, select it to inspect its files. For example, the original Qwen Image 2.1 Diffusers repository has separately published GGUF downloads that use stable-diffusion.cpp. Finetunes, adapters and merges remain separate choices in **Model tree**. A listed source still needs a recognized complete layout before Download becomes available.

If the repository or model card could not be read, check the error, network connection and access, then choose **Retry**.

Next: [manage the model library](/docs/server/models/library) or [adjust model settings](/docs/server/models/loading).

## Model families and memory fit

The **Model tree** shows the quantizations, finetunes, adapters and merges that
publishers declare on Hugging Face. Open a related repository to see its own
files and runtime requirements. A relationship does not mean every file format
can be executed by an installed runtime.

Some image models load separate weights beside their own: a VAE, CLIP or T5
text encoders, or a language-model text encoder. When the repository holds a
file whose name says which role it fills, the download includes it. When it
does not, Server looks through the model's family — the base model the
repository's card names and the most downloaded quantizations of that base,
which share the same companions — and offers what it finds in a menu per
role, with one file chosen: the file in the same quantization as the weights
you picked, or else the largest one. Change it in the menu, or choose
**Another repository…** to name any repository and pick a file from it;
**Found files** returns to the menu. The chosen file is pinned to its
repository's commit and checksum in the model's manifest, and the displayed
size includes every companion. A companion that does not fit the model fails
at render time with the runtime's own message.

Download options show green for estimated full GPU offload, blue for partial
GPU offload, and red when the model likely does not fit. Hover the indicator to
see the model size, memory budgets and assumptions. These are estimates:
context length, resolution, other running models and the runtime's memory
settings affect actual use. Enable CPU offloading for partial GPU execution.
