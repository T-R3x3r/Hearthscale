---
title: Access folders and files
description: Name the folders an agent works in, use the backend's mounts, and ask the user for a folder or a file.
---

Agents work in roots; backends use mounts. User grants add files or folders
to either. An agent's access outside its roots follows the permission level;
backends stay within mounts.

## Folders the agent can reach (`roots`) {#the-well-known-roots}

```json
"agent": { "roots": ["home", "workspace", "memory"] }
```

| Root        | What it is                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `home`      | The user's home folder, read-only for the file tools. A write follows the permission level, as below. Commands on Windows do not reach it.    |
| `workspace` | The app's workspace, `workspace/<app id>` in Hearthscale's data root, read-write. Projects are folders inside it.                             |
| `memory`    | In a project, the project's notes. Outside a project, the app's notes, if the user gives it the user-wide notes. Kept with the `memory` tool. |
| `project`   | The conversation's project folder, if the conversation is in a project. The agent gets it without naming it.                                  |

File tools also reach conversation attachments. `bash` starts in the folder
attached to the conversation when exactly one read-write folder is attached,
and in the app's workspace otherwise. The prompt lists attached folders first,
as the user's folders for the conversation, and tells the agent that the user
does not see the workspace. Allowed reads and writes need no approval; other
access follows [permission levels](/docs/developers/apps/permissions#levels).

Below Bypass, credential and browser-profile paths and writes to protected
Hearthscale data remain refused. Links, junctions and short names are resolved
before checking roots.

### Notes the agent keeps (`memory`)

Only the `memory` tool writes notes; file tools can read them. The prompt
includes `index.md`, shortened to its context budget. Memory must be enabled
in Settings. Project conversations use project notes; other conversations
use app notes only when **Your user-wide notes** enables them.
See [Agent memory](/docs/developers/apps/agent#memory).

### Folders and files the user adds

Attached folders and lasting folder grants become roots. **Allow once**
applies only to that call. An attached file outside writable folders becomes
a read-write root for that file alone, addressed by handle and filename.

The prompt lists roots. Messages name attached files by root and path, and
skills by the root containing `SKILL.md`; the agent reads them as needed.

## Folders the backend can reach (mounts) {#mounts-for-the-backend}

`ctx.mounts` lists `{ handle, path, mode }` at activation. Declare `roots`
for `ctx.roots.list()` and `ctx.fs`:

```javascript
for (const mount of ctx.mounts) {
  const { files } = await ctx.fs.list({ root: mount.handle, path: '' });
  await ctx.log('info', mount.path + ' holds ' + files.length + ' files');
}
```

Paths are `{ root: handle, path }`, relative with forward slashes. Links and
`..` cannot escape mounts. Reads cover the first 256 KiB; `offset` is a
1-based line and `limit` a line count. NUL bytes identify binary files,
which text reads refuse. Writes require read-write mounts and `mutating` tools.

| Mount          | What it is                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data`         | The app's folder in Hearthscale's data root, read-write, in every backend. Programs the backend runs can write it too. See [the app's data folder](/docs/developers/apps/storage#data). |
| Any other name | A folder or a file the user granted the app, `read` or `read-write`.                                                                                                                    |

Use `ctx.store` for `store.json`; invalid edits make store calls fail.

## Ask the user for a folder {#ask-for-a-folder}

```javascript
const mount = await ctx.roots.request('The photos to sort', 'folder');
```

Pass `folder` or `file`. The card appears in the calling conversation or over
the window. Tool timeouts pause while it waits. Mutating tools receive
read-write mounts; other requests receive read-only mounts.

The backend restarts after active calls and folder requests finish. Save the
handle and use it from a later call. Outside a call, the answer arrives before
the backend stops. It starts with the mount when next needed.

Refusal, dismissal or ten minutes without an answer returns `null`.
Conversation requests raised with no window open wait for a window and an answer.
Single-file mounts accept an empty path or the filename.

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

Declare `roots`. The picker needs a real click or key press and grants the
requested `read` or `read-write` mode. Cancellation returns `mount: null`.
Mount changes restart the backend after active work finishes.

Views can list mounts and read absolute paths through `hearthscale/fs/*` and
Git data through `hearthscale/vcs/*`. They cannot write through these APIs.
Paths outside grants or in credential folders are refused. See the
[bridge reference](/docs/developers/reference/bridge#roots).

## See and revoke grants {#what-the-person-sees}

Users revoke grants in Permissions or app settings. Revocation removes the
mount and immediately stops backends holding it. Mentioning a path in a
prompt grants no access.
