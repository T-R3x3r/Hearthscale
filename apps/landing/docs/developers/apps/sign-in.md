---
title: Sign in to a service
description: Let your app use the person's account at an online service, with OAuth.
---

Your app can sign the person in to an online service of its own, such as their calendar or their code host, and call the service's API on their behalf. Hearthscale runs the OAuth grant for you: it shows the person a card, opens their browser or shows them a code, redeems the answer, keeps the tokens in the system keychain and refreshes them. Your backend only ever sees the access token.

## Before you start

Register your app with the service as a desktop, native or public client. Where the service asks for a redirect address, give `http://127.0.0.1/callback`: the browser comes back there, on a free port of the person's computer that changes each time, and services allow any port on a loopback address. Keep the client id; some services, such as Google, also give desktop clients a client secret that the token exchange needs.

Then declare `oauth` in `uses`, and name every host the sign-in talks to in `environment.network`: the issuer, for its metadata, and the hosts of its authorization, token and device endpoints, next to the API you call afterwards.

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

Call `ctx.oauth.login` from a tool body declared `outbound`, or from an `invoke` handler your page calls:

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

When a token for the issuer is already held and covers the scopes, `login` answers `true` at once, with no card. Otherwise the person sees a card, **Sign in to accounts.google.com for your app?**, with the scopes you ask for. **Sign in** opens their browser at the service; when the browser comes back, Hearthscale redeems the code and `login` answers `true`. It answers `false` when the person turns the card down, when the service refuses, or when the browser has not come back ten minutes after **Sign in**. The card shows at every permission level, in the conversation when a turn called the tool, and over the window otherwise. While it waits, the call's time limit stands still.

Only one sign-in to an issuer runs at a time: a second `login` for the same issuer waits for the first, then answers from the token it left.

## Call the service

Ask for the token each time you call the service, rather than keeping it:

```javascript
const token = await ctx.oauth.token(GOOGLE);
if (token === null) return 'Sign in to Google again first.';
const answer = await ctx.net.fetch({
  url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events',
  headers: { authorization: `Bearer ${token}` },
});
const events = JSON.parse(Buffer.from(answer.body, 'base64').toString('utf8'));
```

`token(issuer)` answers the access token. Past half its lifetime, Hearthscale refreshes it first with the refresh token the service gave. It answers `null` when no token is held, or when the token expired and could not be refreshed; call `login` again then.

## The fields

| Field          | What it is                                                                                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issuer`       | The service's authorization server: an https address with no query or fragment, exactly as its metadata names it. Hearthscale reads the endpoints from its RFC 8414 or OpenID metadata. The token is kept under this address.      |
| `clientId`     | Your client's id at the service. Leave it out only when the service registers clients itself (RFC 7591); Hearthscale then registers one under your app's name.                                                                     |
| `clientSecret` | For a service that wants one even from a desktop client. It ships inside your app, so it is not a secret from the person; services that give desktop clients a secret know this.                                                   |
| `scopes`       | The scopes to ask for. A later `login` that asks for a scope the token was not asked with shows the card again.                                                                                                                    |
| `resource`     | The resource the token is for (RFC 8707), when the service wants one.                                                                                                                                                              |
| `endpoints`    | `{ authorization?, token, device? }` for a service that publishes no metadata.                                                                                                                                                     |
| `grant`        | `"loopback"`, which is the default, opens the person's browser and comes back to their computer. `"device"` shows a code they enter at the service's address on any device, and suits a client the service registered for devices. |
| `params`       | More fields for the authorization address, such as Google's `access_type: "offline"`, which gets a refresh token. The fields of the protocol itself cannot be set.                                                                 |

Every endpoint must be https, or http on the person's own computer while you develop against a local server, and at a host your `network` lists.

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

The card shows the address and the code. The person enters the code there, on this computer or on another device, and `login` answers `true` once the service confirms it; the card closes on its own. **Not now** on the card stops the sign-in, and `login` answers `false`.

## Sign out

`ctx.oauth.logout(issuer)` forgets the tokens for that issuer. The person can do the same on your app's settings page, where **Sign-ins** lists every service your app is signed in to, with a **Log out** for each. Hearthscale forgets the tokens and does not tell the service; point the person to the service's own account page if they want to end the grant there too.

When the person removes your app, its tokens stay with its data, in case they install it again, until they delete what it left behind.
