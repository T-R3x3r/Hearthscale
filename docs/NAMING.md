# Naming

**Chosen: Hearthscale** — `hearthscale.com`, available at standard registry
pricing (~$11/yr) as of 2026-07-23.

**Hearthscale everywhere a user can see it** — the site, the web app, the
desktop app (`tauri.conf.json` ships `productName: "Hearthscale"`), and every
document. There is no short form: "Hearth" was the original one and was dropped,
because two names for one product is two things to explain.

**Internal identifiers keep the `hearth` stem** and are not user-facing: the
`hearth-core` crate, the `hearthd` daemon binary, the roadmap `hearth` CLI, and
the `HEARTH_*` environment variables. Renaming those buys nothing and would
churn CI, the launch config and the integration tests. Rust doc comments inside
`client/app` still say "Hearth" in the same internal sense.

Endpoints read `https://simon-desktop.hearthscale.com/v1`.

## Why

- _Hearth_ — your own fire, in your own house. Private, local, yours, warm. It
  carries the "your data never leaves your building" half of the pitch without
  saying the word "private" like every other security vendor.
- _Scale_ — it reaches everywhere, and it goes from one machine to an org. That
  is the second half: local **and** available.
- It reads as networking infrastructure to the audience that has to trust it,
  and it survives the pivot to routing — a hearth network is exactly what a
  compute grid built out of local nodes looks like.
- Says both halves of "one click to bring your local AI online" in one word,
  which almost nothing available does.

## Method

~550 candidates were checked against Verisign RDAP (`rdap.verisign.com`), which
is the authoritative registry answer for `.com` — not a registrar's suggestion
engine. Sixteen came back unregistered. Every single dictionary word tested was
taken, including deep obscurities (`futtock`, `binturong`, `blackstart`,
`sallyport`), as were nearly all two-word compounds.

Namecheap could not be checked directly: it sits behind Cloudflare bot
protection and returns 403 to automated browsers, and working around bot
detection isn't something I'll do. Pricing was confirmed a different way —
`.com` has no registry-level premium tier, so any unregistered `.com` is standard
price everywhere. Porkbun's public pricing API reports **$11.08/yr**; Namecheap
is typically $11–15 for the same name. There is no scenario where an
RDAP-available `.com` costs "crazy expensive" — that only happens with aftermarket
listings, which by definition are already registered.

Other TLDs for the same name: `.io`, `.co`, `.sh` all unregistered too.

## Alternates (all verified available, same date)

Kept because switching later is a find-and-replace, and because they hedge the
one real risk below.

| Domain            | Read                                                         |
| ----------------- | ------------------------------------------------------------ |
| `hearthbeam.com`  | Same family, friendlier, slightly more consumer              |
| `hearthrelay.com` | Same family, most literal about the mechanism                |
| `inferbeacon.com` | Clearest meaning, but jargon-y and clunky to say             |
| `inferharbor.com` | Same                                                         |
| `localuplink.com` | Maximally descriptive, minimal brand — sounds like a feature |
| `cinderport.com`  | Evocative, meaning is opaque                                 |
| `homingwire.com`  | Nice image (homing pigeon), weaker as infra                  |
| `nimbleport.com`  | Generic                                                      |

Also available: `inferanchor.com`, `inferhouse.com`, `inferspan.com`,
`tensoranchor.com`, `beaconanchor.com`, `beamhold.com`, `weightport.com`,
`portvane.com`.

## One thing to check with a lawyer

Blizzard holds _Hearthstone_ as a mark for computer game software. Different
word, different class of goods, and dev-infrastructure buyers will never confuse
the two — but Blizzard enforces aggressively, so it's worth 30 minutes of a
trademark attorney's time before the name goes on a logo. `hearthbeam` and
`hearthrelay` are the cheap hedges if the answer comes back uncomfortable; both
keep the "hearth" family and are still free.
