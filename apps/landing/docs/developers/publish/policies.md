---
title: Developer policies
description: Follow the requirements for Marketplace listings and releases.
---

Accept these policies when submitting a repository. Automated scans enforce some requirements. Hearthscale may remove listings that violate the policies even when their packages passed a scan.

## Not allowed {#not-allowed}

- **Concealed code.** Minification is allowed. Hiding code behind escapes, character codes or decoded strings is not.
- **Dynamic code execution.** Do not use `eval`, `new Function`, Node's `vm` module, `import()` of any kind, a `require` whose name is computed, or code downloaded at runtime.
- **Undisclosed network access.** Declare the hosts your code reaches in `environment.network`, or in a connector's `endpoints`.
- **Client-side telemetry.** Extensions must not send usage telemetry. Explain any server-side telemetry behind a disclosed host in the README and a linked privacy policy.
- **Dynamic ads.** Do not load ads over the network. Static ads must stay within the extension's own interface.
- **Self-updating code.** Publish updates as releases. Dependencies must not update themselves.
- **Network-loaded themes.** Theme stylesheets must not use `@import` or remote URLs. They also cannot use `!important`, and a theme holds only its manifest, stylesheets, `icons/` and `fonts/`.
- **Misleading branding.** Do not use the Hearthscale name to suggest your extension is an official Hearthscale product.

## Disclose these requirements {#allowed}

Closed-source extensions are allowed. The scan inspects the built package; a private source repository can also be linked for [build verification](/docs/developers/publish/verified-source).

State payment and account requirements in the manifest's `payment` field and explain them in the README. Declare network hosts in `environment.network` and ask for folders through the platform as the app runs. Explain why the extension needs that access.

## Include a licence {#licence}

Keep a LICENSE file that GitHub recognises in the repository. The Marketplace displays the licence GitHub reports, including **Other**, without ranking licences or interpreting their terms.

Retain the licences and attribution required by code you include from elsewhere.

## Removal and archiving {#removal}

Hearthscale may remove a listing for malicious behavior, repeated policy violations or an unanswered request about a problem.

A removed listing cannot be installed from the Marketplace. Installed copies keep working, and an app's or plugin's settings page says it is no longer listed. Removal does not remotely disable those copies.

To withdraw your own listing, choose **Archive** on its dashboard. **Put it back** restores it; a listing built for an earlier app API major is withheld instead, until you publish a release for the current one.

## What the checks establish {#asserts}

Hearthscale checks that the downloaded package matches the scanned hash and comes from a release in the publisher's repository. When source verification succeeds, it also records that a build from the linked source matched the release.

These checks are not a security endorsement or a manual review. Read the requested access and publisher information when deciding whether to install an extension.
