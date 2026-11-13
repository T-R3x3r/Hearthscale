---
title: Search what your app keeps
description: Put documents in the device's index, ask for a folder, and search by meaning and by words.
---

Each device keeps one index. It holds the folders the user added, or the
whole device, and the documents apps put there. Your app searches the
documents it put and the files of every place it may read.

```json title="app.json"
"uses": ["index"]
```

## Put a document {#put}

```javascript
const passages = await ctx.index.put({
  source: 'note:42',
  title: 'Garden plan',
  pages: [{ text: 'Plant the beans after the last frost.' }],
});
```

The source names the document for your app. A second `put` with the same
source replaces the first. Give `page` on each page when the document has
page numbers, and a search answers it with each passage.

The index cuts each page into passages of about 350 tokens, at headings
first, then at paragraph ends. A passage never spans two pages.
`ctx.index.remove(source)` removes a document and returns `true` when there
was one. Only your app finds what it put.

## Search {#search}

```javascript
const hits = await ctx.index.search('when do the beans go in', 5);
// [{ id: 'a17', source: 'note:42', title: 'Garden plan', text: '…', score: 0.03 }]
```

A search ranks passages by their words and by their meaning, and joins the
two orders, with the meaning weighing more. Where the user's Server has a
graphics card, a rerank model reads the best passages of both orders, and
they come first. The default limit is 10, and a search answers at most
three passages of one file.

Each hit gives the passage and its score; a higher score is a better
answer. A passage of a document your app put gives its source, title and
page. A passage of a file gives the file's absolute path as `source`, the
file's name as `title`, its `page` and the page's `label`, such as
`Slide 4`, the first and the last line of the passage on its page as
`start` and `end`, and the `place` it lies in. A file that matches by its
name alone, such as a photo, answers with a line of its name, folder, size
and date.

A search reaches only the files your app may read at that moment. When the
user takes a folder away from your app, its files leave your results at
once.

The index makes meanings with the device's embedding model on a Hearthscale
Server, this device's or a paired one, so what it reads never goes to a
cloud provider. Words are searchable as soon as a document is put or a
file is read; meanings follow. A search waits at most eight seconds for the
Server's models. When they do not answer in that time, the search answers
without them: with words alone, or without the rerank model's order.

## Ask for a folder {#watch}

```javascript
const notes = ctx.mounts.find((mount) => mount.handle !== 'data');
await ctx.index.watch({ root: notes.handle, path: '' });
```

`watch` takes a folder the user gave your app and makes it a place of the
device's index. Your app's own `data` folder is never a place; put what it
keeps there with `put`. The user sees it among the places, with your app's
name, and can remove it. Every app that may read the folder finds its
files. The index reads PDF, Word, Excel, PowerPoint, OpenDocument
spreadsheets and plain text, and keeps every other file by its name. A
scanned page goes to the device's vision model, which copies out its text. It
reads a file again when its content changes, and leaves out hidden files
and folders, links and junctions, `node_modules`, `.git` and other build
folders.

The place stays while your app may read the folder. It goes when the user
takes the folder away from your app or removes the place.
`ctx.index.unwatch({ root, path })` lets go of it; the place stays while the
user or another app still holds it.

Removing your app, or an update that drops `index` from `uses`, removes the
documents it put and lets go of the places it asked for.
