# Hearthscale mobile app

The phone surface: a **remote control for the desktop harness** (decided
2026-08-15, `docs/mvp/08-product-vision.md`). It dials the desktop over iroh,
sends intent and renders the turn — including consent cards, under the
standing grant created when the phone was paired on the desktop. No
credentials, no tools, nothing sensitive stored on the phone.

**Technology deliberately undecided.** Native Swift on iOS is the preferred
direction; React Native (sharing `packages/contract` types) is the fallback.
The choice is deferred until the desktop harness has something worth
controlling — do not scaffold either stack before then.
