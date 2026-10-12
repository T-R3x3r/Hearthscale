# Telemetry plan

Add telemetry before the friends release using PostHog Cloud EU. Use T3 Code
as a reference for wiring explicit product events into PostHog; Hearthscale's
own requirements determine the events, identities and reporting. This is a
scope outline, not an implementation design.

## Scope

- Track installations, first launches, versions, updates, active use and
  retention, alongside account activity and onboarding.
- Keep installation, account and Server identities separate and relate them
  where known. Distinguish Server ownership from actual use, and background
  uptime from active use.
- Measure apps opened, named actions, settings changes and foreground time.
- Collect model downloads, loads, usage, runtimes, quantisation, performance
  and failures, linked to hardware such as CPU, GPU, RAM and VRAM. Include
  local versus remote inference and approximate country of use.
- Add website analytics for visits, referral sources, download clicks,
  sign-ups and Marketplace activity. Keep download clicks and first launches
  separate; a click does not prove a completed download or installation.
- Provide one Privacy switch for usage telemetry and model-performance
  reports, on by default and available to everyone. Disabling it stops
  collection and sending, clears unsent telemetry and persists across
  restarts. Do not backfill activity from periods when telemetry was disabled.
- Run the website's analytics in PostHog's cookieless mode, with nothing
  stored on the visitor's device and no banner (owner, 2026-10-12).
- Keep events explicit and validated, with reliable delivery during offline
  use. Show exactly what is recorded and sent. Exclude conversations, prompts,
  outputs, files, credentials and arbitrary user text. Disable session replay,
  and automatic capture in the app and the Server; the website keeps
  PostHog's automatic capture (owner, 2026-10-12).
- Build an authenticated dashboard at `admin.hearthscale.com` combining
  usage, retention, accounts, installations, Servers and model/hardware data.
- Update onboarding, Privacy settings, the privacy policy, website claims
  and documentation to match the collection and controls.

## Owner setup

1. Create a [PostHog Cloud EU](https://eu.posthog.com) account and a production
   project named Hearthscale for the desktop, Server and website.
2. Start with the free allowance and keep spending at $0. If billing is
   enabled, set explicit spending limits.
3. Keep session replay disabled, and automatic capture disabled except on
   the website; verify IP storage is disabled.
4. Complete the DPA through PostHog's
   [legal dashboard](https://app.posthog.com/legal).
5. Have the project ID and ingestion token ready for implementation. Supply
   any private dashboard query key securely; it belongs only on our backend.
6. Configure `admin.hearthscale.com` when the dashboard is ready to deploy.
7. Before release, review the default-on collection policy and settle the
   retention and deletion wording. An opt-out switch alone does not establish
   legal permission to collect telemetry.

Detailed event definitions, identity handling and implementation steps come
after this outline.
