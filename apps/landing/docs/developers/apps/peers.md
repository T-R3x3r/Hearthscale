---
title: Connect computers in a room
description: Let your app exchange messages with the same app on other computers, in rooms the user opens or joins.
---

Rooms exchange your app's JSON messages between computers running the same
app. Connections are encrypted; the host forwards messages to other members.
Rooms grant no access to files, processes, credentials or platform APIs.

```json title="app.json"
"uses": ["peers"]
```

## Open a room

```javascript
const { room } = await call('hearthscale/peers/create');
ticketField.value = room.ticket;
```

Creation requires a user click. Share the returned `hearthscale://join` ticket
with another user.

| Field    | Value                                                                  |
| -------- | ---------------------------------------------------------------------- |
| `id`     | The room's id, the same on every member's computer.                    |
| `app`    | Your app's id.                                                         |
| `ticket` | The ticket.                                                            |
| `me`     | This computer's member id in the room.                                 |
| `opener` | The member that opened the room.                                       |
| `peers`  | The other members this computer is with now, in the order they joined. |

Members keep their room-specific ID until leaving or the room ends.

## Join a room

```javascript
const { room } = await call('hearthscale/peers/join');
if (room === null) return; // The user cancelled.
```

Joining requires a click and confirmation in Hearthscale's own sheet at every
permission level. The ticket reaches Hearthscale directly and admits only
the same app ID. Opening a ticket link fills the sheet but still requires **Join**.
Views receive `hearthscale/peers/changed` even for joins started outside them.

## Send and receive messages {#send-and-hear-messages}

```javascript
await call('hearthscale/peers/send', { room: room.id, data: { stroke: [12, 40, 18, 44] } });

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/peers/message') draw(params.room, params.from, params.data);
  if (method === 'hearthscale/peers/changed') showMembers(params.room);
  if (method === 'hearthscale/peers/ended') closeRoom(params.room);
};
```

`send` broadcasts up to 64 KiB of JSON to other members' views and backends.
The sender receives no echo.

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

`ctx.peers` supports listing, sending, leaving and events. Backends cannot
create or join rooms. Sending inside a tool requires `outbound`.
Room events start a stopped backend, so register listeners in `activate`.
The example also needs `store` to retain messages.

## How a room ends

A host leaving or quitting Hearthscale ends the room. A crash or network loss
causes members to retry instead. Disabling, updating or removing an app leaves its rooms.

## Reconnect to a room

Members reconnect automatically, including after restart, with the same ID.
Retries start immediately, then use a 1-second delay doubling to 10 seconds.
While disconnected, the room lists no other members and refuses sends.
`changed` reports disconnection and reconnection.

Messages are not retained. Resend document state when a member reconnects.

## Rooms on the settings page

App settings lists rooms and connection status. Hosts choose **End room**;
other members choose **Leave**.
