---
title: Sign in to a service
description: Let your app use the user's account at an online service, with OAuth.
---

Use `ctx.oauth` to sign users in to a service. Hearthscale handles the browser
or device-code flow, keychain storage and token refresh. Your backend receives
the access token.

## Register your app with the service {#before-you-start}

Register a desktop, native or public client. For browser sign-in, the service
must accept `http://127.0.0.1/callback` with a variable loopback port. Keep its
client ID and any desktop-client secret required for token exchange.

Declare `oauth` and every host used for metadata, authorization, tokens,
registration, revocation and API calls:

```json
{
  "uses": ["oauth"],
  "environment": {
    "kind": "process",
    "network": ["accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com"]
  }
}
```

## Sign the user in {#sign-in}

Call `login` from an `outbound` tool:

```javascript
const GOOGLE = 'https://accounts.google.com';
const signedIn = await ctx.oauth.login({
  issuer: GOOGLE,
  clientId: '1234-abc.apps.googleusercontent.com',
  scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
  params: { access_type: 'offline' },
});
if (!signedIn) return 'Sign-in was not completed.';
```

Include `clientSecret` if the registered desktop client requires one.
An existing token for the issuer, client and requested scopes returns `true`
without a card. Otherwise a card asks the user at every permission level.
Omitting `clientId` allows an existing token for any client of that issuer;
without one, the service must support dynamic registration.

`login` returns `false` for refusal, cancellation, service rejection, an
unavailable browser or an expired sign-in. Invalid requests, undeclared hosts
and failures before the card appears reject with an error. Pre-card requests
time out after 30 seconds. Concurrent logins to the same issuer are serialized.

Cards and browser callbacks each have a ten-minute timeout. A conversation
card raised with no window open waits for a window and an answer instead.
Device codes expire when the service says. The tool timeout pauses while the
card waits. Calls outside a tool show over the window and end if the backend stops.
On a computer with no desktop window, the person answers the card and signs
in with [`hearthscale app login <app>`](/docs/developers/reference/cli#app-login).

## Call the service's API {#call-the-service}

Request the token for each call rather than caching it:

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

`ctx.net.fetch` requires an `outbound` tool and returns a base64 body.
`token` refreshes tokens past half their lifetime; tokens without a reported
lifetime are not refreshed. Missing or expired, unrefreshable tokens return `null`.

If the service returns `401`, or `403` for a missing scope, call `logout` and
then `login`. Hearthscale cannot detect early revocation from a cached token.

## Fields of a sign-in request {#the-fields}

| Field          | Meaning                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| `issuer`       | Exact authorization-server URL, without query or fragment. Endpoints come from RFC 8414 or OpenID metadata. |
| `clientId`     | Registered client ID; omit only for dynamic registration (RFC 7591).                                        |
| `clientSecret` | Only for public desktop clients that require it. It ships in the app and cannot be confidential.            |
| `scopes`       | Scope names, each without spaces.                                                                           |
| `resource`     | Optional target resource (RFC 8707).                                                                        |
| `endpoints`    | `{ authorization?, token, device? }` when metadata is unavailable.                                          |
| `grant`        | `loopback` (default) for the browser; `device` for a device code.                                           |
| `params`       | Extra string-valued loopback authorization parameters; protocol fields cannot be overridden.                |

Issuer, endpoints and device-code entry URLs require HTTPS, except HTTP on
the user's computer for local development. Endpoint hosts must be declared.

Always request all needed scopes. A new login replaces the issuer's stored
scopes and refresh token. Previously requested scopes can satisfy later login
checks even when the service granted fewer; handle API authorization errors.

## Sign in to a service without metadata {#a-service-without-metadata}

Supply endpoints explicitly. For GitHub, enable the device flow in your app's
settings, then:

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

The user enters the code at the displayed address. **Done** closes the card;
the call completes when the service confirms. **Not now** or code expiry
returns `false`.

## Sign the user out {#sign-out}

`ctx.oauth.logout(issuer)` removes local tokens and requests revocation when
metadata provides an allowed endpoint. Users can also choose **Sign out** in
the app's settings.

It returns `null` after confirmed revocation, when no endpoint is published,
or when already signed out. Unconfirmed revocation returns an explanation;
show it so the user can revoke access at the service. Explicit endpoints for
services without metadata do not provide revocation.

Uninstalling keeps tokens with the app's retained data. Deleting that data
under **Left behind** signs out of each service and reports unconfirmed revocations.
