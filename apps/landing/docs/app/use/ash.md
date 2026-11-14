---
title: Work with Ash
description: Ask Ash about your files, work out figures from your data, make Word, Excel and PowerPoint files, tidy a folder and research a question on the web.
---

Ash is Hearthscale's assistant. Install it from the
[Marketplace](/docs/marketplace), then ask in your own words. Ash reads the
files in your home folder and in the folders you
[attach](/docs/app/use/files#folders) to a conversation, and works in a
private workspace.

For some tasks Ash follows a skill: steps written for that kind of task.
Type **/** in the composer to choose one yourself: **Data**, **Documents**,
**Tidy files**, **Deep research** or **Summarise**. See
[Use skills](/docs/app/extend/skills).

## Ask about your files {#files}

> What does my rental agreement say about pets?

Ash searches the places you added to
[File search](/docs/app/settings/file-search) and names the file and the
page it found. **Sources** under the answer opens each file Ash read at
its page.
Without File search, Ash looks for the words and the names of files in the
folders you attached and in your home folder.

## Work out figures from your data {#data}

> How much did I spend on groceries last month? The export is in Downloads.

For totals, averages, counts, filters, duplicates and charts, Ash writes a
Python program that reads the file itself, a CSV or a spreadsheet, and
answers with the figure the program printed, the period and the number of
rows it used. A chart shows in the answer, and its PNG file is saved in the
folder you attached. To keep the file, attach a folder with **Read and
write…** first: without one, the file stays in Ash's private workspace.

## Make Word, Excel and PowerPoint files {#documents}

> Turn my notes from the meeting into a Word document with a table of the
> decisions.

Ash reads the material, makes the file with Python, and reads the saved file
again to check it against your request. The file goes into the folder you
attached with **Read and write…**, and without one, into Ash's private
workspace. Ash changes an
existing file only when you ask, and otherwise saves a new file beside it.
Ash also reads Word, Excel, PowerPoint and PDF files page by page.

## Tidy a folder {#tidy}

> Sort the invoices in my Downloads folder into a folder called Invoices.

Ash lists every file of the folder, reads the first page of each document it
plans to move to check what the document is, and moves the files of each
kind into one folder. Duplicates are files with the same content, whatever
their names. Ash deletes duplicates only when you ask for that, and keeps one
copy of each. At the end, Ash counts the files again so that none is lost,
and lists what it moved or removed. Moves and deletions follow the app's
[permission level](/docs/app/settings/permissions#level).

## Research a question {#research}

> Research how well heat pumps work in old houses with radiators.

Deep research uses the [Browser](/docs/app/use/browser) app, so install it
first. Ash splits the question into two to five sub-questions and shows this
plan as a [question](/docs/app/use/composer#questions) on the composer.
Choose **Start** to begin, or **Change** to say what to change first.

For each sub-question, Ash searches the web and reads the pages it finds.
When you name sites in your request, Ash reads pages of those sites only.
A helper then sums up what the pages say about its sub-question, and quotes
the page for each finding. Two helpers work at a time. They show in the
banner above the composer, and a research can take a while.

Ash keeps only the findings whose quote is on a page Ash read. The answer
starts with two or three sentences that answer your question, then the
report: a section for each sub-question, with a numbered link after each
finding, and the list of sources. When no page answers a sub-question, or
the search fails, the section says so.
