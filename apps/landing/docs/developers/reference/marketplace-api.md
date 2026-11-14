---
title: Marketplace API
description: Read the Marketplace's catalogue from your own program, with no account and no key.
---

The Marketplace's catalogue is public. Your program can read every listed app, connector and theme over HTTPS, from any origin, with no account and no key. The OpenAPI document at `https://hearthscale.com/openapi.json` describes each route and its answers, and `https://hearthscale.com/.well-known/api-catalog` names that document for tools that look for it there.

## Read the catalogue {#routes}

| Route                           | Answer                                                                    |
| ------------------------------- | ------------------------------------------------------------------------- |
| `GET /api/market`               | Every listed entry, as `{ "entries": [...] }`.                            |
| `GET /api/market/{id}`          | One entry, by its id, such as `ash`.                                      |
| `GET /api/market/{id}/versions` | The versions of the entry that passed the scan, newest first, with dates. |

```sh
curl https://hearthscale.com/api/market/ash
```

An entry holds what its [listing](/docs/marketplace#listing) shows: its kind, name, description, publisher, version, price, size, licence, downloads and rating, and for an app or a connector, the access it asks for. The `MarketEntry` schema of the OpenAPI document lists every field.

Name a Hearthscale version in `hearthscale`, such as `GET /api/market?hearthscale=0.4.0`, to get each entry at the newest release that version runs. A pre-release, such as `0.4.0-rc.1`, counts as its version. An entry with no such release is left out. Without `hearthscale`, the catalogue answers as it does for Hearthscale 0.3 and earlier: each entry at its newest release that sets no [lowest version](/docs/developers/apps/manifest#hearthscale). `GET /api/market/{id}` answers the release the entry lists now.

The catalogue carries an `ETag`. Send it back in `If-None-Match`, and the answer is `304 Not Modified` while nothing in the catalogue has changed.

## Handle errors {#errors}

Every error is JSON with `ok` set to `false` and the reason in `error`:

```json
{ "ok": false, "error": "No such entry" }
```

An id that no listed entry has answers `404`, and a `hearthscale` that is not a version answers `400`.

## Stay within the limit {#limit}

Each IP address can make 300 calls a minute across the three routes. Every answer says where you stand:

| Header             | Value                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| `RateLimit-Policy` | `"minute";q=300;w=60`: 300 calls in a window of 60 seconds.                |
| `RateLimit`        | `"minute";r=…;t=…`: the calls left, and the seconds until the window ends. |

A call over the limit answers `429` with `Retry-After`, the seconds to wait before the next call.

## Read the Marketplace's pages {#pages}

Every page of the [Marketplace website](/marketplace) is also Markdown at its address with `.md` appended, such as `https://hearthscale.com/marketplace/apps/ash.md`, and at its own address when your request asks for `text/markdown`.
