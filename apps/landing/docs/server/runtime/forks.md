---
title: Add a fork
description: Use builds from a fork of a runtime, such as a llama.cpp that reads a newer file format.
---

A fork is another project's version of a runtime. Add one when a model needs something the original does not support yet. When a model in [My models](/docs/server/models/library#build) says that no installed build can read it, a fork that can is the way to run it.

::::steps
:::step

### Add the repository

On the runtime's card, under **Forks**, enter the fork's GitHub repository as `owner/name` and choose **Add**.
:::
:::step

### Use one of its builds

The fork's builds appear in **Build**, marked with the repository they come from. Install one and choose **Use this build**.
:::
::::

That build then runs every model of the runtime. Server refuses a repository that has no release laid out like the runtime's own for this computer. The music runtime takes no forks.

To remove a fork, choose the delete button beside it. This removes every build it brought and stops the one that runs.
