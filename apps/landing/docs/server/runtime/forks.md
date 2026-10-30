---
title: Add a fork
description: Use builds from a fork of a runtime, such as a version of llama.cpp that supports a newer file format.
---

A fork is another project's version of a runtime. Add one when a model needs something the original does not support yet. If a model in [My models](/docs/server/models/library#build) says that no installed build can read it, add a fork that can.

::::steps
:::step

### Add the repository

On the runtime's card, under **Forks**, enter the fork's GitHub repository as `owner/name` and choose **Add**.
:::
:::step

### Use one of its builds

The fork's builds appear in **Build**, marked with the repository they come from. Choose one and choose **Install**: it replaces the build the runtime used.
:::
::::

That build then runs every model that uses the runtime. Server reads a fork's releases the same way as the runtime's own releases. If no release of the fork has a build for this computer, named the way the runtime names its builds, Server refuses the repository. The Diffusers runtime does not support forks.

To remove a fork, choose the delete button beside it. This removes all of the fork's builds. If one of them is in use, the runtime stops.
