---
title: Search what your app keeps
description: Put documents in the shared index, keep a folder in it, and search by meaning and by words.
---

The shared index keeps text for every app in one place on the computer. An
app finds only what it put there itself.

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

The index cuts each page into passages of about 1,200 characters at
paragraph ends. `ctx.index.remove(source)` removes a document and returns
`true` when there was one.

## Search {#search}

```javascript
const hits = await ctx.index.search('when do the beans go in', 5);
// [{ source: 'note:42', title: 'Garden plan', text: '…', score: 0.03 }]
```

A search ranks passages by their words and, when an embedding model serves
your app, by their meaning, and joins the two orders. When a rerank model
serves your app, it puts the best of them in order. Your app's model of a kind
is the one the user picked for it, else the one of that kind's role, else
the recommended one. The default limit is 10. Each hit gives the passage,
its source, title, page and score; a higher score is a better answer.

The index sends text only to models on a Hearthscale Server, this
computer's or a paired one, so what an app keeps in it never goes to a
cloud provider. When the app's embedding or rerank model is on another
provider, the index works as if there were none.

A document keeps the vectors of the embedding model that served your app
when it was put. Without one, the index keeps only its words. After that
model changes, put the document again; watched files are read again with
the new model at once. While the Server is stopped, a watched file that did
not change keeps its vectors.

## Keep a folder in the index {#watch}

```javascript
await ctx.index.watch({ root: 'data', path: 'notes' });
```

`watch` takes a path in one of the app's mounts. The index reads every text
file at or under it, under the source `file:<mount>/<path>`, and reads a
file again when it changes. A text file is UTF-8 with no NUL and at most
1 MiB; names that start with a dot, links and junctions are left out. The
watch continues after a restart while the app may still read the path. It
rests while the app is disabled or waits for a review, and it ends, with
the documents it read, when the user takes the folder away.

`ctx.index.unwatch({ root, path })` stops the watch and removes what it put.

Removing the app, or an update of the app that drops `index` from `uses`,
removes all of its documents and watches.
