---
title: Sign in to a service
description: Let your app use the person's account at an online service, with OAuth.
---

Your app can sign the person in to an online service of its own, such as their calendar or their code host, and call the service's API on their behalf. Hearthscale runs the OAuth grant for you: it shows the person a card, opens their browser or shows them a code, redeems the answer, keeps the tokens in the system keychain and refreshes them. Your backend only ever sees the access token.

## Before you start

Register your app with the service as a desktop, native or public client. Where the service asks for a redirect address, give `http://127.0.0.1/callback`: the browser comes back there, on a free port of the person's computer that changes each time, and services allow any port on a loopback address. Keep the client id; some services, such as Google, also give desktop clients a client secret that the token exchange needs.

Then declare `oauth` in `uses`, and name every host the sign-in talks to in `environment.network`: the issuer, for its metadata, the hosts of its authorization, token and device endpoints, its registration endpoint when you leave `clientId` out, and its revocation endpoint, which a sign-out uses, next to the API you call afterwards. A sign-in that needs a host the list does not name rejects with words such as `oauth2.googleapis.com is not a host Calendar may reach; name it in environment.network`.

```json
{
  "uses": ["oauth"],
  "environment": {
    "kind": "process",
    "network": ["accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com"]
  }
}
```

## Sign in

Call `ctx.oauth.login` from a tool body declared `outbound`: a tool the agent calls, or one your view calls on the person's click:

```javascript
const GOOGLE = 'https://accounts.google.com';

const signedIn = await ctx.oauth.login({
  issuer: GOOGLE,
  clientId: '1234-abc.apps.googleusercontent.com',
  clientSecret: 'GOCSPX-…',
  scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
  params: { access_type: 'offline' },
});
if (!signedIn) return 'You did not sign in to Google, so I cannot read your calendar.';
```

Inside a tool body that is not declared `outbound`, `login` rejects with `capability.denied: this tool is not declared outbound`. Called outside any tool call, such as from a timer of your own, it shows its card over the window, and the sign-in ends when your backend stops.

When a token for the issuer is already held, for the same `clientId`, and covers the scopes, `login` answers `true` at once, with no card. Otherwise the person sees a card, **Sign in to accounts.google.com for your app?**, that names the site their browser opens and the scopes you ask for. **Sign in** opens their browser there; when the browser comes back, Hearthscale redeems the code and `login` answers `true`. The card shows at every permission level, in the conversation when a turn called the tool, and over the window otherwise. While it waits, the call's time limit stands still.

`login` answers `false` when the person or the service says no: the person turns the card down or leaves it for ten minutes, the service refuses the sign-in, or the browser has not come back ten minutes after **Sign in**. A card raised in a conversation while no window is open has no such limit: it waits until the person opens a window and answers it. `login` rejects with the reason when the sign-in cannot start: the request breaks a rule below, a host is not in your `network`, the service does not publish what the sign-in needs, or it does not answer within 30 seconds a request made before the card shows, such as the one for its metadata.

When you leave out `clientId`, Hearthscale registers a client as the sign-in starts. With the loopback grant, that happens after the person presses **Sign in**: when the registration fails, the person sees the reason, the card stays open for another try, and `login` waits on it.

Only one sign-in of your app to an issuer runs at a time: a second `login` for the same issuer waits for the first, then answers `true` at once when the first one's token covers it, or shows its own card.

## Call the service

Ask for the token each time you call the service, rather than keeping it:

```javascript
const token = await ctx.oauth.token(GOOGLE);
if (token === null) return 'Sign in to Google again first.';
const answer = await ctx.net.fetch({
  url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events',
  headers: { authorization: `Bearer ${token}` },
});
if (answer.status !== 200) return `Google answered ${answer.status}.`;
const bytes = Uint8Array.from(atob(answer.body), (c) => c.charCodeAt(0));
const events = JSON.parse(new TextDecoder().decode(bytes));
```

`ctx.net.fetch` needs the tool declared `outbound` too, and answers the status, the headers and the body in base64. `token(issuer)` answers the access token. Past half its lifetime, Hearthscale refreshes it first with the refresh token the service gave; a token the service gave no lifetime is never refreshed. It answers `null` when no token is held, or when the token expired and could not be refreshed; call `login` again then. A refresh that fails is written to your app's log.

A service can also revoke a token before it expires, for example when the person ends the grant on the service's own account page. Hearthscale cannot know this, so `token` still answers that token and `login` still answers `true` at once. When the service answers `401` to a token, call `ctx.oauth.logout(issuer)`, then `login` again. Do the same when it answers `403` because the token lacks a scope: the person may have turned that scope down on the service's consent page, and a new sign-in asks them again.

## The fields

| Field          | What it is                                                                                                                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issuer`       | The service's authorization server: an https address with no query or fragment, exactly as its metadata names it. Hearthscale reads the endpoints from its RFC 8414 or OpenID metadata. The token is kept under this address.                                                                  |
| `clientId`     | Your client's id at the service. Leave it out only when the service registers clients itself (RFC 7591); Hearthscale then registers one under your app's name.                                                                                                                                 |
| `clientSecret` | For a service that wants one even from a desktop client. It ships inside your app, so it is not a secret from the person; services that give desktop clients a secret know this.                                                                                                               |
| `scopes`       | The scopes to ask for, each a name with no spaces. Hearthscale keeps them with the scopes the service says it granted, and the person sees the granted ones under **Sign-ins**. A later `login` that asks for a scope the held sign-in neither asked for nor was granted shows the card again. |
| `resource`     | The resource the token is for (RFC 8707), when the service wants one.                                                                                                                                                                                                                          |
| `endpoints`    | `{ authorization?, token, device? }` for a service that publishes no metadata.                                                                                                                                                                                                                 |
| `grant`        | `"loopback"`, which is the default, opens the person's browser and comes back to their computer. `"device"` shows a code they enter at the service's address on any device, and suits a client the service registered for devices.                                                             |
| `params`       | More fields for the authorization address of the `loopback` grant, such as Google's `access_type: "offline"`, which gets a refresh token. Each value is a string, and the fields of the protocol itself cannot be set.                                                                         |

The issuer and every endpoint must be https, or http on the person's own computer while you develop against a local server, and every endpoint must be at a host your `network` lists. The address where the person enters a device code must be https, or on their own computer, too. A request that breaks these rules rejects with the reason.

A new sign-in replaces what is held for the issuer, its scopes and its refresh token, so name every scope your app needs in each `login`, not only the one the current tool uses. A service that answers a new sign-in with no refresh token leaves your app with none. A service may grant fewer scopes than you asked for, or name a scope another way in its answer; a later `login` for the same scopes still answers `true` at once, because a second card would not change the service's answer.

## A service without metadata

Some services, such as GitHub, publish no authorization-server metadata. Name the endpoints yourself. This signs in to GitHub with the device grant, which needs no client secret once you enable the device flow in your GitHub app's settings:

```javascript
await ctx.oauth.login({
  issuer: 'https://github.com',
  clientId: 'Ov23liAbCdEf0123',
  grant: 'device',
  endpoints: {
    device: 'https://github.com/login/device/code',
    token: 'https://github.com/login/oauth/access_token',
  },
  scopes: ['repo'],
});
```

The card shows the address and the code. The person enters the code there, on this computer or on another device, and `login` answers `true` once the service confirms it; the card closes on its own. The card stays open as long as the code is valid, which the service sets with the code. **Not now** on the card, or a code that expires first, stops the sign-in, and `login` answers `false`. **Done** closes the card, and the sign-in still ends when the service confirms the code.

## Sign out

`ctx.oauth.logout(issuer)` signs your app out of that issuer. The person can do the same on your app's settings page, where **Sign-ins** lists every service your app is signed in to, with a **Sign out** for each.

Hearthscale forgets the tokens, whatever the service answers. When the issuer's metadata names a revocation endpoint (RFC 7009), as Google's does, Hearthscale also asks the service there to end the access: it sends the refresh token, or the access token when there is none, with your client's id and secret as the token request sends them. The revocation endpoint's host must be in your `network`: when it is not, the service is not asked, the words say that your app may not reach that host, and your app's log names the host to add. `logout` answers `null` when the service confirmed it or names no revocation endpoint. It answers the reason in words when the service did not confirm it, because the service may then still hold the access; show those words to the person, who can end the access on the service's own account page. A service that publishes no metadata, where you name the endpoints yourself, is not told.

When the person removes your app, its tokens stay with its data, in case they install it again, until they delete what it left behind, under **Left behind** on the Permissions page of Settings. Hearthscale then signs your app out of each service as `logout` does, at the revocation endpoint it kept from the sign-in, since your manifest is gone; it sends the revoke only to an https endpoint, and shows the person the words when a service does not confirm it.
