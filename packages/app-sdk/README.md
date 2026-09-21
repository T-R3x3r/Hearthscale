# @hearthscale/app — the app contract

The typed surface every app is built against, and the one package with a
stability promise: the manifest types and `app.schema.json`, `defineApp`, the
`tool` helper, and the `AppContext` the forked host serves — `tools`, `roots`,
`prompt`, `sessions`, `store`, `connectors`, `ask`, `events`, `call`, `files`,
`readers`, `schedules`, `inference` and `models`.

Everything here is wire-shaped: every method is asynchronous, every value is
JSON, handles are ids, and no callable crosses the seam between the core and
an app host. A required field is never added to an existing shape.
