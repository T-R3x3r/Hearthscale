---
title: Connect computers in a room
description: Let your app exchange messages with the same app on other computers, in rooms the user opens or joins.
---

A room connects your app on this computer with the same app on other computers, for a shared board, a game or a document that two people edit together. The members exchange only the JSON messages your app defines. Joining a room grants no access to another computer's files, processes, credentials or platform APIs. Each member has an encrypted connection to the computer that opened the room, which passes every message on to the other members.

```json title="app.json"
"uses": ["peers"]
```

With `peers` in `uses`, the enable card lists **Talks to itself on other computers, in rooms you open or join**.

## Open a room

```javascript
const { room } = await call('hearthscale/peers/create');
ticketField.value = room.ticket;
```

A view opens a room when the user clicks, and shows the room's ticket for the user to pass on. The ticket is a `hearthscale://join?app=<id>&ticket=<…>` link. The other user opens the link, or pastes it into the join sheet.

| Field    | Value                                                                  |
| -------- | ---------------------------------------------------------------------- |
| `id`     | The room's id, the same on every member's computer.                    |
| `app`    | Your app's id.                                                         |
| `ticket` | The ticket.                                                            |
| `me`     | This computer's member id in the room.                                 |
| `opener` | The member that opened the room.                                       |
| `peers`  | The other members this computer is with now, in the order they joined. |

Each member gets a new id for each room and keeps it until it leaves or the room ends.

## Join a room

```javascript
const { room } = await call('hearthscale/peers/join');
if (room === null) return; // The user cancelled.
```

A view asks to join when the user clicks. Hearthscale then asks the user for the ticket in its own sheet, **Join a room with** and your app's name, at every permission level. The ticket does not pass through your app before the join, so your app cannot choose a room for the user.

A ticket admits only the same app, by its id. Another app cannot join with that ticket.

When the user opens a ticket's link, Hearthscale opens your app and the same sheet, with the ticket filled in. The user still presses **Join**. Your views then get `hearthscale/peers/changed` for a room they did not ask to join.

## Send and receive messages {#send-and-hear-messages}

```javascript
await call('hearthscale/peers/send', { room: room.id, data: { stroke: [12, 40, 18, 44] } });

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/peers/message') draw(params.room, params.from, params.data);
  if (method === 'hearthscale/peers/changed') showMembers(params.room);
  if (method === 'hearthscale/peers/ended') closeRoom(params.room);
};
```

`send` delivers `data`, at most 64 KiB as JSON, to every other member. Their views and backend receive it. The sender does not receive its own message.

| Method                      | What it does                                                         |
| --------------------------- | -------------------------------------------------------------------- |
| `hearthscale/peers/rooms`   | Lists the rooms the app is in.                                       |
| `hearthscale/peers/leave`   | Takes the app out of a room.                                         |
| `hearthscale/peers/changed` | Comes when the app enters a room, and when a member joins or leaves. |
| `hearthscale/peers/ended`   | Comes when the app is out of a room.                                 |

### Rooms in the backend

```javascript title="backend.js"
export default {
  activate(ctx) {
    ctx.peers.on('message', ({ room, from, data }) => {
      void ctx.store.set(`last:${room}:${from}`, data);
    });
  },
};
```

The backend uses `ctx.peers` for the same operations: `list()`, `send(room, data)`, `leave(room)`, and `on('message')`, `on('changed')` and `on('ended')`. This backend keeps the last message of each member, which needs `store` in `uses` too.

- A backend cannot open or join a room. The user does that through a view.
- In a tool's function, `send` needs the tool to be declared `outbound`.
- While the app is in a room, a message or a change to the room starts the backend if it is not running. So a listener set in `activate` receives it.

## How a room ends

A room ends for every member when the computer that opened it leaves the room, or when Hearthscale on that computer quits. If that computer crashes or loses its network instead, the room does not end: the other members keep trying to connect again, and show **Joining again**.

The app leaves its rooms when the user disables, updates or removes it.

## Reconnect to a room

A member keeps its place until it leaves or the room ends. If its connection drops, or it falls far behind the room's messages and the opener lets it go, the platform reconnects to the opener automatically. It tries at once, then waits 1 second and doubles the wait each time, up to 10 seconds, until the opener answers. After a restart, its platform joins the room again with the same member id.

While a member is out of reach, its room lists no other member, and `send` is refused with `the room is out of reach until the platform joins it again`. `hearthscale/peers/changed` comes when it goes out of reach and again when it is back.

Rooms do not retain messages. A disconnected member misses messages sent while it was away. If your app shares a document, send the missing state when `hearthscale/peers/changed` reports that the member has reconnected.

## Rooms on the settings page

The app's settings page lists its rooms under **Rooms**, one row per room, such as **With 1 other computer**, **No one else yet** or **Joining again**. A room this computer opened has **End room**, and a room it joined has **Leave**.
