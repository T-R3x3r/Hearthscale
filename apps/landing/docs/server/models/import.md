---
title: Import a model file
description: Add a GGUF file that is already on your device.
---

Already have a GGUF file? Import it to use it without downloading it again, or use a model another app keeps [where it is](#in-place).

::::steps
:::step

### Choose the file

Open **My models**, choose **Import model**, then **Choose GGUF**. For a model split into parts, choose the first part and keep every part in the same folder.
:::
:::step

### Add a projector

A vision model with a separate projector needs it as well: choose **Choose projector**. Skip this step for other models.
:::
:::step

### Import

Choose **Import**. Server checks the file and copies it into the library. Your original file stays where it is.
:::
::::

Follow the import in **My models**. **Cancel** pauses it until you choose **Resume import**. Keep the original file in place until the import completes.

Deleting an imported model removes only Server's copy.

## Use models from LM Studio, Ollama and other apps {#in-place}

Server finds the language models that LM Studio, Ollama, Msty, Jan and GPT4All keep on this device, and those in the Hugging Face and llama.cpp download caches. **Import model** lists them under **Models in other apps**. Choose **Use in place** beside one to add it to your library with no copy: Server reads the file where it is, and the other app doesn't need to run.

Server never changes or deletes the other app's file. Deleting the model in Server removes it from your library only. If the other app deletes or moves the file, **My models** shows the model as unavailable with the reason and offers only its delete button. Server can't run a file whose path holds a `#` or `;`, a line break, or a space at its start or end.
