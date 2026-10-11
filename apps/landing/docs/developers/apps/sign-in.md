---
title: Sign in to a service
description: Let your app use the user's account at an online service, with OAuth.
---

Your app can sign the user in to an online service, such as their calendar or their code host, and call the service's API for them. Hearthscale handles the OAuth flow: it shows a sign-in card, opens the browser or displays a device code, exchanges the authorization for tokens, stores them in the system keychain and refreshes them. Your backend sees only the access token.

## Register your app with the service {#before-you-start}

Register your app with the service as a desktop, native or public client. If the service asks for a redirect address, give `http://127.0.0.1/callback`. The browser comes back there, on a free port of the user's computer that changes each time. The service must accept a variable port for this loopback redirect.

Keep the client id. Some services, such as Google, also give desktop clients a client secret that the token exchange needs.

Then declare `oauth` in `uses`. In `environment.network`, name the API you call, and every host the sign-in talks to:

- the issuer, for its metadata;
- the hosts of its authorization, token and device endpoints;
- its registration endpoint, if you leave out `clientId`;
- its revocation endpoint, which a sign-out uses.

```json
{
  "uses": ["oauth"],
  "environment": {
    "kind": "process",
    "network": ["accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com"]
  }
}
```

If a sign-in needs a host the list does not name, it rejects with an error such as `oauth2.googleapis.com is not a host Calendar may reach; name it in environment.network`.

## Sign the user in {#sign-in}

Call `ctx.oauth.login` from the function of a tool declared `outbound`: a tool the agent calls, or a tool your view calls when the user clicks. In a tool that is not declared `outbound`, `login` rejects with `capability.denied: this tool is not declared outbound`. If you call it outside any tool call, such as from your own timer, its card shows over the window, and the sign-in ends when your backend stops.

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

If Hearthscale already holds a token for the issuer, for the same `clientId`, that covers the requested scopes, `login` returns `true` at once, with no card. If you leave out `clientId`, an existing token for any client of that issuer can satisfy the request. Otherwise the user sees a card titled with the host of the sign-in page and your app's name, such as **Sign in to accounts.google.com for Calendar?**. The card shows the site their browser opens and the scopes you ask for. **Sign in** opens their browser there. When the browser comes back, Hearthscale redeems the code and `login` returns `true`.

The card shows at every permission level: in the conversation if a turn called the tool, and over the window otherwise. The tool call's timeout pauses while the card is waiting.

`login` returns `false` in these cases:

- the user declines the card or leaves it unanswered for ten minutes;
- the service refuses the sign-in;
- the browser has not returned ten minutes after the user clicks **Sign in**;
- the user answered the card in a window that cannot open a browser;
- the call is cancelled, or your backend stops.

A card raised in a conversation while no window is open has no time limit. It waits until the user opens a window and answers it. For the device grant, the sign-in still ends when the code expires, and `login` returns `false`.

`login` rejects with an error if sign-in cannot start:

- the request breaks a [rule below](#the-fields);
- a host is not in your `network`;
- the service does not publish what the sign-in needs;
- a request made before the card shows fails, or gets no answer within 30 seconds, such as the request for the metadata or for a device code.

If you leave out `clientId`, Hearthscale registers a client as the sign-in starts. With the loopback grant, this happens after the user presses **Sign in**. If the registration fails, a system notification tells the user why, the card stays open for another try, and `login` keeps waiting.

Only one sign-in of your app to an issuer runs at a time. A second `login` for the same issuer waits for the first. Then it returns `true` at once if the first one's token covers it, or shows its own card.

## Call the service's API {#call-the-service}

Request the token each time you call the service rather than caching it.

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

- `ctx.net.fetch` also needs the tool to be declared `outbound`. It returns the status, the headers and the body in base64.
- `token(issuer)` returns the access token. If the token is past half its lifetime, Hearthscale first refreshes it with the refresh token the service gave. A token that the service gave no lifetime is never refreshed.
- `token` returns `null` if no token is held, or if the token expired and could not be refreshed. Call `login` again then.
- Hearthscale writes a failed refresh to your app's log.

A service can also revoke a token before it expires, for example when the user ends the grant on the service's account page. Hearthscale cannot know this, so `token` still returns that token and `login` still returns `true` at once. If the service answers `401` to a token, call `ctx.oauth.logout(issuer)`, then `login` again.

Do the same if the service answers `403` because the token lacks a scope. The user may have turned that scope down on the service's consent page, and a new sign-in asks them again.

## Fields of a sign-in request {#the-fields}

| Field          | What it is                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issuer`       | The service's authorization server: an https address with no query or fragment, exactly as its metadata names it. Hearthscale reads the endpoints from its RFC 8414 or OpenID metadata, and keeps the token under this address. |
| `clientId`     | Your client's id at the service. Leave it out only if the service registers clients itself (RFC 7591). Hearthscale then registers one under your app's name.                                                                    |
| `clientSecret` | For a service that wants one even from a desktop client. It ships inside your app, so it is not secret from the user. Services that give desktop clients a secret know this.                                                    |
| `scopes`       | The scopes to ask for, each a name with no spaces.                                                                                                                                                                              |
| `resource`     | The resource the token is for (RFC 8707), if the service wants one.                                                                                                                                                             |
| `endpoints`    | `{ authorization?, token, device? }` for a service that publishes no metadata.                                                                                                                                                  |
| `grant`        | `"loopback"`, the default, opens the user's browser and comes back to their computer. `"device"` shows a code they enter at the service's address on any device, and suits a client the service registered for devices.         |
| `params`       | More fields for the authorization address of the `loopback` grant, such as Google's `access_type: "offline"`, which gets a refresh token. Each value is a string, and you cannot set the protocol's own fields.                 |

The issuer and every endpoint must be https, or http on the user's own computer while you develop against a local server. Every endpoint must be at a host your `network` lists. The address where the user enters a device code must also be https, or on their own computer. A request that breaks these rules rejects with an error that says why.

Hearthscale keeps the scopes you ask for with the scopes the service says it granted. The user sees the granted ones under **Sign-ins**. A later `login` that asks for a scope the held sign-in neither asked for nor was granted shows the card again.

A new sign-in replaces what is held for the issuer, including its scopes and its refresh token. So name every scope your app needs in each `login`, not only the scope the current tool uses. If the service answers a new sign-in with no refresh token, your app has none.

A service may grant fewer scopes than you asked for, or name a scope another way in its answer. A later `login` for the same scopes still returns `true` at once, because a second card would not change the service's answer.

## Sign in to a service without metadata {#a-service-without-metadata}

Some services, such as GitHub, publish no authorization server metadata. Name the endpoints yourself. This example signs in to GitHub with the device grant, which needs no client secret once you enable the device flow in your GitHub app's settings.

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

The card shows the address and the code. The user enters the code at that address, on this computer or on another device. `login` returns `true` once the service confirms the code, and the card closes.

The card stays open as long as the code is valid. The service sets this time with the code.

- **Not now** on the card, or a code that expires first, stops the sign-in, and `login` returns `false`.
- **Done** closes the card. The sign-in still ends when the service confirms the code.

## Sign the user out {#sign-out}

`ctx.oauth.logout(issuer)` signs your app out of that issuer. The user can do the same on your app's settings page: **Sign-ins** lists every service your app is signed in to, each with **Sign out**.

Hearthscale forgets the tokens, whatever the service answers. If the issuer's metadata names a revocation endpoint (RFC 7009), as Google's does, Hearthscale also asks the service there to end the access. It sends the refresh token, or the access token if there is no refresh token, with your client's id and secret as the token request sends them.

The revocation endpoint's host must be in your `network`. If it is not, the service is not asked, the returned text says that your app may not reach that host, and your app's log names the host to add.

- `logout` returns `null` if the service confirmed the revocation, if it names no revocation endpoint, or if your app was not signed in.
- If the service does not confirm revocation, `logout` returns an explanation because access may still be active at the service. Show this text to the user, who can end the access on the service's account page.
- A service that publishes no metadata, where you name the endpoints yourself, is not told.

When the user removes your app, its tokens stay with its data, in case they install it again. They stay until the user deletes what the app left behind, under **Left behind** on the Permissions page of Settings. Hearthscale then signs your app out of each service as `logout` does. Because your manifest is gone, it uses the revocation endpoint it kept from the sign-in. It sends the revocation only to an https endpoint, and shows the user the text when a service does not confirm it.
