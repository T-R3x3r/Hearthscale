---
title: Access folders and files
description: Name the folders an agent works in, use the backend's mounts, and ask the user for a folder or a file.
---

Roots define the folders and files your app can access: those Hearthscale provides and those the user grants. An agent's access outside its roots depends on the permission level. A backend can access files only through its mounts.

## Folders the agent can reach (`roots`) {#the-well-known-roots}

Declare the agent's roots in `app.json`:

```json
"agent": { "roots": ["home", "workspace", "memory"] }
```

| Root        | What it is                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `home`      | The user's home folder, read-only for the file tools. A write follows the permission level, as below. Commands on Windows do not reach it.    |
| `workspace` | The app's workspace, `workspace/<app id>` in Hearthscale's data root, read-write. Projects are folders inside it.                             |
| `memory`    | In a project, the project's notes. Outside a project, the app's notes, if the user gives it the user-wide notes. Kept with the `memory` tool. |
| `project`   | The conversation's project folder, if the conversation is in a project. The agent gets it without naming it.                                  |

The core file tools `read`, `write`, `edit`, `find` and `grep` work inside these roots, and inside the folders and files the user attached to the conversation. `bash` runs in the app's workspace folder.

A read inside a root runs without asking. So does a write inside a root the agent may write. For access outside every root, or a write to a read-only root such as `home`, the permission level determines what happens:

- Supervised asks.
- Auto sends it to the review and refuses what fails it.
- Full access allows it.

At every level below Bypass all permissions, Hearthscale refuses a path in a folder that holds credentials or a browser profile, even inside a root. It also refuses a write into the protected parts of its data folder. Bypass all permissions allows every path.

Hearthscale resolves links, junctions and short names before checking access. The resolved path must be inside a root, or it is treated as outside every root.

### Notes the agent keeps (`memory`)

If the conversation has a memory store, an agent that names `memory` also gets the `memory` tool. It is the only way to keep or forget a note. The tool writes each note as a file with front matter, and adds a line to the folder's `index.md`. Every turn's prompt includes the current `index.md`, shortened to fit the memory index's prompt budget if necessary. The file tools read the notes but never write them.

A conversation has a memory store only while **Agents keep notes between conversations** is on in **Settings → Memory**. In a project, the store is the project's. Outside a project, it is the app's store for its conversations outside projects, if the user switches the app on under **Your user-wide notes** on the same page. See [Memory](/docs/developers/apps/agent#memory).

### Folders and files the user adds

A conversation gets more roots when the user attaches a folder to it, or answers a folder card with access for the conversation or always. **Allow once** lets only that one call through. A file the user attaches from outside the folders the agent may write becomes a root that holds only that file, read and write. The agent names the file by the root's handle and the file's name, and reaches nothing else through that root. The prompt lists each root, and says which ones hold one file.

A file or a skill the user names in a message reaches the agent as text at the end of that message. Attached files come as a list of roots and paths to open with `read`. A skill comes as the root to read its `SKILL.md` from.

## Folders the backend can reach (mounts) {#mounts-for-the-backend}

The backend sees its roots as mounts. A mount has a handle, a path and a mode. `ctx.mounts` lists them at activation. With `roots` in `uses`, `ctx.roots.list()` reads them again and `ctx.fs` works inside them.

```javascript
for (const mount of ctx.mounts) {
  const { files } = await ctx.fs.list({ root: mount.handle, path: '' });
  await ctx.log('info', mount.path + ' holds ' + files.length + ' files');
}
```

- A path is `{ root: handle, path }`: relative, with forward slashes. It never leaves the mount, through `..` or through a link.
- `ctx.fs.read` returns the text of the file's first 256 KiB. For a slice, set `offset` to the line to start at, counted from 1, and `limit` to the number of lines.
- A file with a NUL byte in its first 256 KiB is refused with `<path> is a binary file`.
- `write` and `edit` need a read-write mount. In a tool's function, the tool must be declared `mutating`.

| Mount          | What it is                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data`         | The app's folder in Hearthscale's data root, read-write, in every backend. Programs the backend runs can write it too. See [the app's data folder](/docs/developers/apps/storage#data). |
| Any other name | A folder or a file the user granted the app, `read` or `read-write`.                                                                                                                    |

The `data` folder also holds `store.json`, where Hearthscale keeps `ctx.store`. Do not edit that file: keep values with `ctx.store`. If `store.json` does not parse, every store call fails.

## Ask the user for a folder {#ask-for-a-folder}

```javascript
const mount = await ctx.roots.request('The photos to sort', 'folder');
```

The user sees a card with **Choose a folder**, or **Choose a file** if you pass `'file'`, and picks one. Hearthscale records the selection as a grant and exposes it as a mount. The request returns the new mount.

- If you ask from a tool call of a conversation, the card shows in that conversation. Otherwise it shows over the window.
- The tool call's timeout pauses while the user answers.
- From the function of a tool declared `mutating`, you get a read-write mount. Otherwise you get a read-only mount.
- A file's mount holds only that file. Name the file with `path: ''` or with its file name.

If you ask during a call, your backend restarts with the mount once its running calls and folder requests have ended. Use the mount from the next call on. If you ask outside any call, for example from your own timer, your backend gets the answer first. Then it stops, and starts again with the mount when it is next needed, as for every changed grant (see [Services](/docs/developers/apps/environment#services)).

The request returns `null` if the user refused or closed the card, or did not answer it for 10 minutes. A card raised in a tool call of a conversation while no window is open waits until a window opens and the user answers.

## Ask for a folder from a view {#view}

```javascript
button.onclick = async () => {
  const { mount } = await call('hearthscale/roots/request', {
    purpose: 'The photos to sort',
    shape: 'folder',
    mode: 'read-write',
  });
};
```

A view asks with its own button, through the `hearthscale/roots/request` extension. The app needs `roots` in `uses`.

The system's picker opens with your purpose as its title and the access on its button, such as **Let Photo Sorter read and change**. It opens only right after the user's own click or key press in your view. Any other call is refused.

The pick becomes a grant and a mount, with the `mode` you asked for, `read` or `read-write`. As with a backend's request, the backend restarts with the new mount once its running calls and folder requests have ended. `mount` is `null` if the user closed the picker.

With `roots`, a view can also list the app's mounts with `hearthscale/roots/list`, and read inside them, but never write:

- `hearthscale/fs/list`, `read`, `raw` and `icon` read folders and files by their absolute paths.
- `hearthscale/vcs/*` reads the git repository that a folder belongs to.

A path outside the folders the user gave the app is refused with `This path is outside the folders and files the person gave this app.` A path in a folder that holds credentials is also refused, with an error that says why. See [the view bridge](/docs/developers/reference/bridge#roots).

## See and revoke grants {#what-the-person-sees}

Every grant shows under **Settings → Permissions**, by app, and on the app's settings page. The user can revoke it in both places. Revoking the grant removes the mount and immediately stops any backend that holds it.

A path that a prompt mentions is not a grant.
