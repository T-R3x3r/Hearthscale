# @hearthscale/app — the app contract

The one package with a stability promise (`docs/archive/PLATFORM.md` §7.5): the typed
surface every app is built against. Types only until Slice 3 forks the first
app host; `defineApp`, the `tool` helper and the esbuild preset land with it.

Everything here is wire-shaped: every method is asynchronous, every value is
JSON, handles are ids (`RootId`, `FileHandleRef`), and no callable crosses the
seam between the core and an app host.
