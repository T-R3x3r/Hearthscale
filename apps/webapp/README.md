# @hearthscale/webapp — the frozen web chat

The `app.hearthscale.com` product surface (chat, devices, pairing) and the
`admin.hearthscale.com` operator console.

**Status: frozen demo** (see `docs/mvp/08-product-vision.md`). The web surface
is capped at basic chat against a paired device; new product capability lands
in `apps/desktop`. The chat pages still import types from the deleted
`@hearthscale/protocol` package and the removed broker relay, so this app does
not build on this branch until it is rewired to the new transport and
`packages/contract`. The frontend is kept as the working reference for that
rewiring.
