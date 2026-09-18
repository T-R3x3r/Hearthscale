---
title: Download a model
description: Find a model in Explore and choose a compatible download.
---

Open **Explore** in Hearthscale Server. Search for a model or paste a Hugging Face model repository link into **Search or paste a model link**.

## Choose a model

Read the model's description and capabilities before downloading. For an assistant that uses tools, choose a chat model that supports tool definitions. For questions about images, look for image-input support.

The model card comes from its publisher. Use it to understand intended use and any requirements or license conditions.

## Choose a download

Select a model to open its details. **Download options** lists the files Server recognizes for the available engines, with a size beside each option.

Quantization reduces the memory and storage used for model weights. Different quantizations can trade output quality for a smaller footprint. Start with a size your computer can comfortably run; the file size alone does not include working memory for the conversation.

Choose **Download** beside your preferred option.

:::figure{caption="Compare the available files in Download options before starting a download."}
![Explore showing a model search and Qwen3 4B download options with quantization names and file sizes.](/docs/images/server-explore.jpg)
:::

## Follow progress

Open **My models** to see download progress and any failure reason. Wait for completion before starting the model. **Cancel** stops a download; a failed download can be retried from its row.

Downloaded files live in the Server's model library. The path is shown with the model's details.

## Gated or private repositories

If a repository requires Hugging Face access, use the **Hugging Face token** field in Explore and choose **Save**. The token needs access to that repository. Any required repository access must be obtained from its publisher.

Keep tokens out of screenshots and shared configuration files.

## If no download is offered

**No file in this repository runs on this machine** means Server did not find a supported candidate. A model name on Hugging Face does not guarantee that its files match a supported runtime.

If the repository or model card could not be read, check the error, network connection and access, then choose **Retry**.

Next: [manage the model library](/docs/server/models/library) or [adjust load settings](/docs/server/models/loading).
