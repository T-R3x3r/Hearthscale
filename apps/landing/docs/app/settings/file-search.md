---
title: File search
description: Add folders or your whole device to the file index, so agents can search what your files say, and see how far the index has read them.
---

The file index lets an agent search your documents by their words and their meaning. Nothing is indexed until you add a place. Open **Settings → File search** to add and remove places and to see how far the index has read each one.

## Add a place {#add-place}

Choose **Add**, then:

- **Folder…** to pick one folder. Everything inside it is indexed.
- **This device…** to index every fixed drive. Hearthscale leaves out system and program folders, caches, dependency and build folders, hidden folders, and the folders that hold passwords and browser profiles. The first pass can take hours.

Hearthscale reads the words of each file first, so a search by words works within minutes. The meanings follow, made by the embedding model on your Server; on a device without a graphics card, they can take hours.

## What each place shows

- **Files**: every file the index found, by name.
- **Words**: whether the words of every file are searchable, or how many are read so far.
- **Meanings**: whether every passage has its meaning, or how many have it so far.
- **Pages with no text**: pages such as scans. Choose **Read pages** to have the vision model on your Server read them.
- **Files not read in full**: choose **Show** for each file the index could not read, or read only in part, with the reason.

At the top, **Meanings model** names the embedding model and the device whose Server runs it. File text goes to that Server, which can be one of your paired devices.

**Remove** takes a place out of the index. The files themselves stay where they are.

## Search in one place

An agent searches every place it may read. To keep a conversation's searches to one place, choose **+** in the composer, then **Search in** and the place. The place shows as a chip above the message box; remove the chip to search every place again.

## Sources

When an agent searched your files, the answer shows **Sources**: each file and page it found. Choose one to open the file at that page.
