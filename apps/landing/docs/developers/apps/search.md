---
title: Search the user's files
description: Let your agent search the places the user adds to file search, search them from your backend and your views, and keep your own documents in the index.
---

Each device keeps one file index. It holds the places the user adds in
[Settings → File search](/docs/app/settings/file-search) and the documents
apps put in it. Nothing is indexed until a place is added. Your agent
searches the index with the core `file_search` tool, your backend with
`ctx.index`, and your views through the bridge.

## Places {#places}

A place is a folder, or **This device**: every fixed drive. The user adds
places in Settings, and your backend can [ask for a folder](#watch) the user
gave your app.

The index reads the text of PDF, Word, Excel, PowerPoint and OpenDocument
spreadsheet files, and of plain-text files such as `.txt`, `.md`, `.csv` and
`.json`. It skips documents over 200 MiB and text files over 20 MiB. Every
other file, such as a photo, is found by its name, folder, size and date. A
page with no text, such as a scan, goes to the vision model of the Server on
this device, which copies out its text: as soon as the page is found where
that model runs on a graphics card, and otherwise when the user chooses
**Read pages**.

Every place leaves out hidden files and folders, links and junctions,
`node_modules`, `.git` and other dependency and build folders, and the
folders that hold credentials and browser profiles. **This device** also
leaves out the system's folders and program folders. A file that is kept
only in the cloud, such as an online-only OneDrive file, is never
downloaded.

Words are searchable within minutes, and meanings follow. The device's
embedding model makes the meanings on a Hearthscale Server, this device's or
a paired one, so file text never goes to a cloud provider. When the first
place is added, the Server installs the embedding model it recommends,
unless one is set already, and on a Server with a graphics card the rerank
model it recommends too.

The index reads a file again when its content changes. Beside the system's
file events, it checks the disk when a place is added or the platform
starts, after it misses events, after the device wakes, and every 30
minutes. It waits while a turn of any conversation runs, while the device
runs on battery, and while it saves power.

## Let your agent search (`file_search`) {#file-search}

```json title="app.json"
"agent": { "tools": ["read", "file_search"] }
```

`file_search` finds the passages that best answer the agent's queries, by
their words and by their meaning. Each hit names its file, its page and
lines, and the root and path that `read` opens the file by, so the agent can
read more of the page.

| Argument  | Value                                                                  |
| --------- | ---------------------------------------------------------------------- |
| `queries` | Required. One or more queries, searched together.                      |
| `phrase`  | `true` finds only passages that hold each query's words in this order. |
| `limit`   | How many hits to answer: 8 by default, at most 20.                     |

The search reaches what the conversation may read without an approval card: the files
inside its [roots](/docs/developers/apps/roots), its attached folders
included. At **Full access** it reaches every file outside the credential and
browser-profile folders, and at **Bypass all permissions** every file. The
documents your app [put](#put) in the index are searched too.

The user can keep a conversation's searches to one place with
[**Search in**](/docs/developers/views/slots#search-place) in the composer.
The search then reads that place only, and none of your app's documents.

When the best two hits, or the only one, lie in one file whose text fits in
45% of the room the call has in the context window, the answer gives that
file whole first. The answer fits in that room and says how many hits did
not fit. Its first line says what was searched and how.

Each hit of a file comes with a link to the file at its page, which the
agent opens with `read` for more. A file the answer gives whole, which its
structured result names in `whole`, shows under the answer in
[Sources](/docs/developers/apps/files#cited), and so does each file the
agent reads; the other hits show none. The
[turn block](/docs/developers/apps/agent-loop#prompt) names the places the
conversation can search, and says to use `file_search` for what files say
and `find` for file names.

While the index holds no place, the turn block says so, and a search
answers that it reads nothing. The answer sends the agent to the files
themselves, in the attached folders and the home folder that the
conversation reaches: to `grep` for words and `find` for names, when the
agent has both, and to the same commands in `bash` for the first of these
folders, when it has `bash`.

## Search from your app {#search}

```json title="app.json"
"uses": ["index"]
```

From your backend:

```javascript
const hits = await ctx.index.search('when do the beans go in', 5);
// [{ id: 'a17', source: 'note:42', title: 'Garden plan', text: '…', score: 0.03 }]
```

From a view, through the [bridge](/docs/developers/reference/bridge#index):

```javascript
const { hits, unavailable } = await call('hearthscale/index/search', {
  query: 'when do the beans go in',
  limit: 5,
});
```

Your app's search reaches the documents it put and the files of every place
it may read now: the folders the user gave it. When the user takes a folder
away from your app, its files leave your results at once. The default limit
is 10. A view can also keep a search to one place and choose its parts, and
it learns which parts could not run.

A search ranks passages by their words and by their meaning and joins the
two orders, with the meaning weighing three times the words. Where the
user's Server runs models on a graphics card, the rerank model orders the
best passages, and they come first. A search answers at most three passages
of one file. It waits at most eight seconds for the Server's models, and
answers without a model that does not answer in that time.

| Field           | Value                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `id`            | Names the passage while it is in the index.                                                                |
| `source`        | The source of a document your app put, or the file's absolute path.                                        |
| `title`         | The document's title, or the file's name.                                                                  |
| `page`, `label` | The page number, from 1, and the page's name, such as `Slide 4` or a sheet's name.                         |
| `start`, `end`  | For a file, the first and the last line of the passage on its page, from 1.                                |
| `place`         | For a file, the id of the place it lies in.                                                                |
| `text`          | The passage. A file that matches by its name alone answers with a line of its name, folder, size and date. |
| `score`         | How well the passage answers the query. A higher score is a better answer.                                 |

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
page numbers, and a search answers it with each passage. Only your app finds
what it put.

The index cuts each page into passages of about 350 tokens, at headings
first, then at paragraph ends. A passage never spans two pages. The words of
a document are searchable at once, and its meaning follows.
`ctx.index.remove(source)` removes a document and returns `true` when there
was one.

## Ask for a folder {#watch}

```javascript
const notes = ctx.mounts.find((mount) => mount.handle !== 'data');
await ctx.index.watch({ root: notes.handle, path: '' });
```

`watch` takes a folder the user gave your app and makes it a place of the
device's index. Your app's own `data` folder is never a place: put what your
app keeps there with `put`. The user sees the place in Settings, with your
app's name, and can remove it. Every app that may read the folder finds its
files.

The place stays while your app may read the folder. It goes when the user
takes the folder away from your app or removes the place.
`ctx.index.unwatch({ root, path })` lets go of it, and returns `true` when
your app had asked for it. The place stays while the user or another app
still holds it.

Removing your app, or an update that drops `index` from `uses`, removes the
documents it put and lets go of the places it asked for.
