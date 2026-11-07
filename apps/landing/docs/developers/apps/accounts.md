---
title: Use the user's accounts
description: Read the user's mail, calendar and other accounts, which Hearthscale holds and the user attaches to your app.
---

Your app never signs the user in and never keeps a password. Hearthscale holds
the user's accounts. The user attaches an account to your app, and your
backend reads its credential: an access token that Hearthscale refreshes, or
the fields the user filled in, such as a server and a password.

## Declare the accounts you use {#declare}

Name each kind of account in `accounts`, with the reason you use it:

```json
{
  "accounts": [{ "provider": "mail-server", "purpose": "Reads and sends your mail." }]
}
```

| Field      | Meaning                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `provider` | The kind of account. See [Kinds of account](#kinds).                                                             |
| `scopes`   | OAuth scopes your app needs beyond the kind's own. The user's sign-in for your app asks for these and no others. |
| `purpose`  | Why your app uses the account. The account card shows it.                                                        |

Each entry is a consent fact. The enable card shows "Uses the Mail server
accounts you connect to it".

Do not list an account's servers in `environment.network`. The servers of an
account attached to your app are hosts your backend reaches.

## Kinds of account {#kinds}

| `provider`        | The user fills in                                                         | Servers                                   |
| ----------------- | ------------------------------------------------------------------------- | ----------------------------------------- |
| `mail-server`     | Email address, password, IMAP server, SMTP server, user name if different | The two servers the user names            |
| `calendar-server` | User name, password, server address                                       | The host of the address                   |
| `icloud`          | Apple Account email, app-specific password                                | iCloud's mail servers and `*.icloud.com`  |
| `fastmail`        | Email address, app password                                               | Fastmail's mail, CalDAV and CardDAV hosts |
| `yahoo`           | Email address, app password                                               | Yahoo's mail and CalDAV hosts             |

A server field takes `host` or `host:port`. A package can add more kinds; see
[Add a kind of account](#providers).

## Ask for an account {#add}

Call `ctx.accounts.add(provider)` from the tool your view calls when the user
clicks a button such as **Add account**:

```javascript
const account = await ctx.accounts.add('mail-server');
if (account === null) return 'No account was added.';
```

Hearthscale shows a card at every permission level, because only the user can
give an account. It asks only inside a call that a user's click started; at
other times the call is refused.

- If the user holds accounts of that kind that your app does not have yet,
  the card offers them, and **Add another account**.
- For a kind the user fills in, a form asks for its fields. A password field
  hides what the user types.
- For a kind that signs in with OAuth, a sign-in card opens the user's
  browser. Your app gets a separate sign-in, with separate scopes.

`add` returns the account, now attached to your app, or `null` when the user
says no. Call it again for an OAuth account to sign in again.

## Read the credential {#credential}

`ctx.accounts.list()` returns the accounts attached to your app. Ask for the
credential each time you connect:

```javascript
const [account] = await ctx.accounts.list();
const credential = await ctx.accounts.credential(account.id);
if (credential.kind === 'fields') {
  const { imap, address, username, password } = credential.fields;
  const [host, port = '993'] = imap.split(':');
  const connection = await ctx.net.connect(host, Number(port), true);
}
```

A filled-in account returns `{ kind: 'fields', fields }`: every field the
user filled in, the password included. An OAuth account returns
`{ kind: 'oauth', accessToken }`. Hearthscale refreshes the token past half
its lifetime. When the sign-in ended and cannot refresh, `credential` rejects;
the user signs in again in Settings or through your `add`.

`list` and `add` return accounts with these fields:

| Field          | Meaning                                                   |
| -------------- | --------------------------------------------------------- |
| `id`           | The account's id, for `credential`.                       |
| `provider`     | The kind of account.                                      |
| `providerName` | The kind's name, such as `iCloud`.                        |
| `name`         | The account's name: its email address or user name.       |
| `hosts`        | The servers it reaches, as `environment.network` writes.  |
| `lapsed`       | `true` when your app's sign-in ended and needs a new one. |

Your app sees no other app's use of an account.

## What the user controls {#settings}

Settings › Connectors lists every account. Each has a switch for each app
that uses its kind, **Sign in again** for an app whose sign-in ended, and
**Remove**. Turning an app off ends the app's sign-in for that account. A service
revokes the sign-in only when no other app still holds one for the same
account, because some services end every sign-in of a client at once.

Uninstalling your app detaches the accounts it uses. An account stays with the
user, also when your app was the only one that held it: Settings ›
Connectors lists it, attached to no app, with its password in the keychain,
until the user removes it. Installed again, your app holds no account until
it calls `add`, and the card offers the accounts the user kept. An account
of a kind that only your package adds stays too, but no app can attach it
while no enabled package adds that kind.

Your app's sign-ins stay with the retained data of the app, and Hearthscale does not
revoke them at the service. Deleting the app's **Left behind** data deletes
them from the keychain.

## Add a kind of account {#providers}

An app adds kinds of account in `providers`. A kind the user fills in:

```json
{
  "id": "proton-bridge",
  "providers": [
    {
      "id": "proton-bridge",
      "name": "Proton Mail Bridge",
      "kind": "fields",
      "fields": [
        { "name": "address", "label": "Email address", "kind": "text" },
        { "name": "password", "label": "Bridge password", "kind": "secret" }
      ],
      "hosts": ["127.0.0.1:1143", "127.0.0.1:1025"]
    }
  ]
}
```

| Field    | Meaning                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------ |
| `id`     | Your package's id, or an id that starts with it and a dash. It cannot take the id of a kind Hearthscale names.           |
| `name`   | What the user reads.                                                                                                     |
| `kind`   | `fields` for a kind the user fills in, `oauth` for a sign-in.                                                            |
| `fields` | For `fields`: `[{ name, label, kind, optional? }]`. The first `text` field names the account, and the user must fill it. |
| `oauth`  | For `oauth`: where the account signs in. See below.                                                                      |
| `hosts`  | The servers every account of this kind reaches. `*` is refused.                                                          |

A field's `kind` is `text`, `secret` (kept in the keychain), `host` (a server
as `host[:port]`, which the account reaches) or `url` (an address whose host
the account reaches).

A kind that signs in with OAuth names `oauth`:

| Field           | Meaning                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `issuer`        | The authorization server's address.                                                                           |
| `authorization` | The authorization endpoint.                                                                                   |
| `token`         | The token endpoint.                                                                                           |
| `revocation`    | The revocation endpoint (RFC 7009), if the service has one.                                                   |
| `userinfo`      | The OpenID Connect `userinfo` address. Its `email`, else `preferred_username`, else `sub`, names the account. |
| `clientId`      | The client the service registered. It must accept `http://127.0.0.1/callback` on any port.                    |
| `clientSecret`  | Only for a service that demands one from a desktop client. It is not secret.                                  |
| `scopes`        | The scopes every sign-in asks for, such as `openid` and `email`.                                              |
| `params`        | The service's own fields on the authorization address, such as `access_type`.                                 |

Every endpoint is an `https:` address, or `http:` on the user's device. Each
kind a package adds is a consent fact, and so is each of its `hosts` and each
endpoint a sign-in reaches, so an update that changes them waits for the
user's review.
