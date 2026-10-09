---
title: Roots
description: The folders an agent works in, and the mounts a backend reaches.
---

An app works on disk inside its roots: the folders the platform names for it, and the folders and files the person granted. An agent's file tools reach a path outside them only as the permission level decides, and a backend never leaves its mounts.

## The well-known roots

An agent names its roots in the manifest:

```json
"agent": { "roots": ["home", "workspace", "memory"] }
```

| Root        | What it is                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `home`      | The person's home folder, read-only for the file tools; a write goes by the permission level, as below. Commands on Windows do not reach it. |
| `workspace` | The app's own workspace, `workspace/<app id>` in Hearthscale's data root, read-write. Projects are folders inside it.                        |
| `memory`    | In a project, the project's notes; outside one, the app's notes when the person gives it the user-wide notes. Kept with `memory`.            |
| `project`   | The conversation's project folder, when the conversation is in a project; an agent gets it on its own.                                       |

The core file tools, `read`, `write`, `edit`, `find` and `grep`, work inside these roots and inside the folders and files the person attached to the conversation. `bash` runs in the app's workspace folder. A read inside a root runs without asking, and so does a write inside a root the agent may write. A path outside every root, and a write into a read-only root such as `home`, go by the permission level: Supervised asks, Auto sends it to the review and refuses what fails it, and Full access allows it. A path counts where it really lies: one that leads through a link, a junction or a short name belongs to the root that holds the place it leads to, or lies outside every root.

With a memory store, an agent that names `memory` also gets the `memory` tool, the one way to keep or forget a note: it writes each note as a file with its front matter and a line in the folder's `index.md`, which the agent reads at the start of every conversation. The file tools read the notes and never write them. In a project the store is the project's; outside one, it is the app's store for its conversations outside projects, when the person switches the app on under **Your user-wide notes** in **Settings → Memory**. See [Compose the agent](/docs/developers/apps/agent#memory).

A conversation's roots grow when the person attaches a folder to it, or answers a folder card. A file the person attaches from outside the folders the agent may write becomes a root of its own that holds only that file, read and write: the agent names it by the root's handle and the file's name, and reaches nothing else through it. The prompt lists each root, and says which ones hold one file.

A file or a skill the person names in a message reaches the agent as words at the end of that message: the attached files as a list of roots and paths to open with `read`, and a skill as the root to read its `SKILL.md` from.

## Mounts for the backend

The backend sees its roots as mounts: a handle, a path and a mode. `ctx.mounts` lists them at activation; with `roots` in `uses`, `ctx.roots.list()` reads them again and `ctx.fs` works inside them:

```javascript
for (const mount of ctx.mounts) {
  const { files } = await ctx.fs.list({ root: mount.handle, path: '' });
  await ctx.log('info', mount.path + ' holds ' + files.length + ' files');
}
```

A path is `{ root: handle, path }`, relative, with forward slashes, and never leaves the mount, through `..` or through a link. `ctx.fs.read` answers the text of the file's first 256 KiB; for a slice, `offset` is the line to start at, counted from 1, and `limit` the number of lines. A file that holds a NUL byte is refused as binary. `write` and `edit` need a read-write mount and, inside a tool body, a tool declared `mutating`.

| Mount          | What it is                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data`         | The app's own folder in Hearthscale's data root, read-write, in every backend. The programs the backend runs may write it too. See [the app's own folder](/docs/developers/apps/storage#data). |
| Any other name | A folder or a file the person granted the app, `read` or `read-write`.                                                                                                                         |

The `data` folder also holds `store.json`, where Hearthscale keeps `ctx.store`. Leave that file to Hearthscale and keep values with `ctx.store`: a `store.json` that does not parse makes every store call fail.

## Ask for a folder

A backend that needs a folder of the person's asks for one:

```javascript
const mount = await ctx.roots.request('The photos to sort', 'folder');
```

The person sees a card with **Choose a folder**, or **Choose a file** when you pass `'file'`, picks one, and the pick becomes a grant, the grant a mount. Asked from a tool call of a conversation, the card shows in that conversation, and over the window otherwise. Inside a call, the call's time stands still until the person answers. You get a read-write mount when you ask from inside a tool body declared `mutating`, and a read-only mount otherwise. A file's mount holds that one file: name it with `path: ''` or its file name. The request answers the new mount. Asked inside a call, your backend restarts with the mount once its calls and folder requests in flight have ended, so use it from the next call on. Asked outside any call, for example from a timer of your own, the answer reaches your backend first, and the backend then stops and starts again with the mount at its next need, as it does for every changed grant (see [Services](/docs/developers/apps/environment#services)). `null` means the person refused or closed the card, or the card went unanswered for 10 minutes; a card raised inside a tool call of a conversation while no window is open waits until a window opens and the person answers.

## Ask from a view {#view}

A view asks with a button of its own, through the `hearthscale/roots/request` extension:

```javascript
button.onclick = async () => {
  const { mount } = await call('hearthscale/roots/request', {
    purpose: 'The photos to sort',
    shape: 'folder',
    mode: 'read-write',
  });
};
```

The system's picker opens with your purpose as its title and the access on its button, such as **Let Photo Sorter read and change**. It opens only right after the person's own click or key press in your view: any other call is refused. The pick becomes a grant and a mount, with the `mode` you asked for, `read` or `read-write`. The app needs `roots` in `uses`. As with a backend's request, the backend restarts with the new mount once its calls and folder requests in flight have ended, and `mount` is `null` when the person closed the picker.

With `roots`, a view also lists the app's mounts with `hearthscale/roots/list`, and reads, never writes, inside them: `hearthscale/fs/list`, `read`, `raw` and `icon` read folders and files by their absolute paths, and `hearthscale/vcs/*` reads the git repository a folder belongs to. A path outside the folders the person gave the app is refused with `This path is outside the folders and files the person gave this app.`, and a path in a folder that holds credentials is refused in words too. See [the view bridge](/docs/developers/reference/bridge#roots).

## What the person sees

Every grant shows under **Settings → Permissions**, by app, and on the app's settings page, and the person can revoke it there. The mount goes with it, and a backend that holds the mount stops at once. A path a prompt mentions is not a grant.
