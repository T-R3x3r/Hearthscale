---
title: Developer policies
description: Follow the rules for Marketplace listings and releases.
---

Accept these policies when submitting a repository. Automated scans enforce some requirements. Hearthscale may remove listings that violate the policies even if their packages passed a scan.

## What is not allowed {#not-allowed}

- **Concealed code.** Minification is allowed. Hiding code behind escapes, character codes or decoded strings is not.
- **Dynamic code execution in a backend.** Do not use `eval`, `new Function`, the `Function` constructor reached through `.constructor`, Node's `vm` module, `import()` of any kind, or a `require` whose name is computed. No module may run code downloaded at runtime.
- **Undisclosed network access.** Declare the hosts your code reaches in `environment.network`.
- **Client-side telemetry.** A package must not send usage telemetry. Explain any server-side telemetry behind a disclosed host in the README and a linked privacy policy. Hearthscale's own [usage data](/docs/app/settings/privacy#share-reports) names a package only by its Marketplace id, and a package cannot add to it.
- **Dynamic ads.** Do not load ads over the network. Static ads must stay inside the app's views.
- **Self-updating code.** Publish updates as releases. Dependencies must not update themselves.
- **Network-loaded themes.** Theme stylesheets must not use `@import` or remote URLs, in any letter case. They also cannot use `!important`, and a theme holds only its manifest, stylesheets, `icons/` and `fonts/`.
- **Misleading branding.** Do not use the Hearthscale name to suggest that your app is an official Hearthscale product.

## Requirements to disclose {#allowed}

Closed-source packages are allowed. The scan inspects the built package. You can also link a private source repository for [build verification](/docs/developers/publish/verified-source).

State payment and account requirements in the manifest's `payment` field, and explain them in the README. Declare network hosts in `environment.network`, and ask for folders through Hearthscale while the app runs. Explain why the app needs that access.

## Include a licence {#licence}

Keep a LICENSE file that GitHub recognises in the repository. The Marketplace displays the licence GitHub reports, including **Other**, without ranking licences or interpreting their terms.

Retain the licences and attribution required by code you include from elsewhere.

## Removal and archiving {#removal}

Hearthscale may remove a listing for malicious behaviour, repeated policy violations or an unanswered request about a problem.

Users cannot install a removed listing from the Marketplace. Installed copies keep working, and the app's settings page says **No longer listed in the Marketplace**. Removal does not disable those copies remotely. A removed listing keeps its id and its repository: no one can list another package under that id or submit that repository again.

To withdraw your own listing, choose **Archive** on its dashboard. **Put it back** restores it. A listing built for an earlier app API major is withheld instead, until you publish a release for the current major.

When you delete your Hearthscale account, Hearthscale removes your listings the same way, and their ids and repositories stay taken.

## What the checks establish {#asserts}

Hearthscale checks that the downloaded package matches the scanned hash and comes from a release in the publisher's repository. When source verification succeeds, it also records that a build from the linked source matched the release.

These checks are not a security endorsement or a manual review. Read the access a package asks for and the publisher's information before you install it.
