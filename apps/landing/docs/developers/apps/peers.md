---
title: Rooms
description: Let your app talk to itself on other computers, in rooms the person opens or joins.
---

A room joins your app on this computer with the same app on other computers, for a shared board, a game or a document two people edit together. The members exchange the messages your app defines, as JSON, and nothing else: no file, process or credential of either computer crosses a room, and no member reaches the other's platform. Rooms run over an encrypted connection between the computers.

Name `peers` in `uses`. The enable card says that the app talks to itself on other computers, in rooms the person opens or joins.

```json title="app.json"
"uses": ["peers"]
```

## Open a room

A view opens a room on the person's click, and shows its ticket for the person to pass on. The ticket is a `hearthscale://join?app=<id>&ticket=<…>` link: the other person opens it, or pastes it in the join sheet.

```javascript
const { room } = await call('hearthscale/peers/create');
ticketField.value = room.ticket;
```

A room is `{ id, app, ticket, me, opener, peers }`: its id, the same on every member's computer, the ticket, this computer's member id in the room, the member that opened it, and the other members this computer is with now, in the order they came. Each member id is new for each room, and stays the member's while it keeps its place.

## Join a room

A view asks to join on the person's click, and Hearthscale asks the person for the ticket in a sheet of its own, **Join a room with** your app, at every permission level:

```javascript
const { room } = await call('hearthscale/peers/join');
if (room === null) return; // The person cancelled.
```

The ticket never passes through your app before the join, so your app cannot choose a room for the person. A ticket admits only the same app, by its id: a member of another app is turned away.

When the person opens a ticket's link, Hearthscale opens your app and the same sheet with the ticket filled in, and the person still presses **Join**. Your views then hear `hearthscale/peers/changed` for a room they did not ask to join.

## Send and hear messages

```javascript
await call('hearthscale/peers/send', { room: room.id, data: { stroke: [12, 40, 18, 44] } });

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/peers/message') draw(params.room, params.from, params.data);
  if (method === 'hearthscale/peers/changed') showMembers(params.room);
  if (method === 'hearthscale/peers/ended') closeRoom(params.room);
};
```

`send` delivers `data`, at most 64 KiB as JSON, to every other member, whose views and backend hear it; the sender does not hear itself. `hearthscale/peers/changed` comes when the app enters a room and when a member comes or goes, and `hearthscale/peers/ended` when the app is out of a room. `hearthscale/peers/rooms` lists the rooms the app is in, and `hearthscale/peers/leave` takes it out of one.

The backend does the same with `ctx.peers`: `list()`, `send(room, data)`, `leave(room)`, and `on('message')`, `on('changed')` and `on('ended')`. A backend cannot open or join a room; the person does that through a view. Inside a tool body, `send` needs a tool declared `outbound`. While the app is in a room, a message or a change of the room starts the backend when it is not running, so a listener set in `activate` hears it. This backend keeps the last message of each member, with `store` in `uses` as well:

```javascript title="backend.js"
export default {
  activate(ctx) {
    ctx.peers.on('message', ({ room, from, data }) => {
      void ctx.store.set(`last:${room}:${from}`, data);
    });
  },
};
```

## How a room ends

A room ends for every member when the computer that opened it leaves it, and when Hearthscale stops on that computer. The app leaves its rooms when the person disables, updates or removes it.

A member keeps its place until it leaves or the room ends. When its connection drops, or it falls far behind the room's messages and is let go, its platform dials the opener again on its own, at once and then at waits that double from 1 to 10 seconds, until the opener answers; after a restart, its platform joins the room again with the same member id. While it is out of reach, its room lists no other member, `send` is refused, and `hearthscale/peers/changed` comes when it goes out of reach and again when it is back.

No message is kept. A member that was away misses what was sent meanwhile, so an app that shares a document sends what a member lacks when `hearthscale/peers/changed` tells it the member is back.

The person sees the app's rooms on its settings page under **Rooms**, one row per room, such as **With 1 other computer**, **No one else yet** or **Joining again**, with **End room** for a room this computer opened and **Leave** for one it joined.
