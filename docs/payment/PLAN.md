# Payments

The next thing to build: the Supporter plan and the Enterprise licence, paid
through Stripe. Until it is built, Hearthscale is free: the Pricing page
shows both plans with a disabled **Coming soon** button, and the Terms say
that no licence is needed during early access and that only a future version
of the Terms makes one necessary.

## Decided

- **Stripe** takes the payments.
- **The prices** (`AGENTS.md`, "What is decided" 6): the Supporter plan at
  5 USD a month; the Enterprise licence at 20 USD per user a month or 200 USD
  per user a year. Hearthscale and its first-party apps stay free.
- **What the site already promises**: the Supporter plan funds development,
  gives early access to new releases and can be cancelled at any time; the
  Enterprise licence is for long-term use at work and gives a featured
  organisation, priority support and invoiced billing.

## Waits on the owner

1. **What the Supporter plan gives in the product.** Every install can already
   pick the Beta release channel, so "early access to new releases" either
   becomes a gate on Beta or stays a promise of the site alone.
2. **What the Enterprise licence gives and how it holds.** A record and an
   invoice alone, or an entitlement the client reads and shows.
3. **Seats.** Accounts belong to one person today; a licence for many users
   needs an organisation that holds the seats, and a way to give a seat to a
   member.
4. **Self-service or by request.** Whether an organisation buys on the site,
   or the licence stays behind the enterprise request form with an invoice
   sent from Stripe.
5. **Tax and the seller.** The legal seller and its tax registration, and
   whether Stripe Tax collects VAT. The site states prices in USD.
6. **The Terms and the date the licence starts.** The version of the Terms
   that sets out the paid plans, and when long-term use at work starts to
   need a licence.
7. **The share of a paid app** that Hearthscale keeps (the Terms say "a
   share", with no number).

## Design

### Stripe

- Billing with Checkout Sessions in `mode: 'subscription'` for the purchase,
  and the Customer Portal for a change of plan or seats, the payment method,
  invoices and cancellation. Stripe hosts both pages, so no card data
  reaches our servers.
- Two products with Prices, never the old `plan` object: Supporter monthly,
  Enterprise monthly and yearly with the number of seats as the quantity.
  The api finds each Price by its `lookup_key`, so no Price id stands in the
  code.
- The api calls Stripe with a restricted key (`rk_`) that holds only the
  permissions these calls need, one for test mode and one for live mode.
  Keys are never logged and never reach the site or the client.

### The api (`apps/api`)

- `POST /api/billing/checkout`: a signed-in account names a plan (and seats
  for Enterprise); the answer is the Checkout Session's address. One Stripe
  customer per account, made at the first checkout.
- `POST /api/billing/portal`: a signed-in account with a customer gets a
  Customer Portal session's address.
- `POST /api/billing/webhook`: mounted before `express.json()`, since the
  signature check needs the raw body; every event is checked against
  `STRIPE_WEBHOOK_SECRET` and handled once by its id. It takes
  `checkout.session.completed`, `customer.subscription.created`, `.updated`
  and `.deleted`, `invoice.paid` and `invoice.payment_failed`. The webhook is
  the only source of a plan's state; the return from Checkout only shows a
  page.
- Without `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET`, the billing routes
  answer 503 in words, as the PostHog routes do.
- Deleting an account cancels its subscription at once; the invoices stay
  with Stripe for as long as the law keeps them, as the privacy policy says.

### The database (`packages/db`)

One migration: `billing_customer` (account, Stripe customer), `subscription`
(Stripe id, customer, plan, status, seats, end of the period, cancel at its
end) and `billing_event` (the ids of the events handled).

### The site (`apps/landing`)

- Pricing: each plan's button starts its checkout, through the sign-in on
  `/account` first when there is no session, and returns to the page.
- The account page shows the plan and its renewal, with **Manage** into the
  Customer Portal.
- Every new part comes from `packages/ui`.

### The client

Only once the owner decides what a plan gives: the account answer the
desktop reads carries the plan, and the Account tab shows it.

### Deploy

`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` as GitHub secrets, passed to
the `app` container in `.github/workflows/deploy.yml`. The live webhook
endpoint is `https://hearthscale.com/api/billing/webhook`.

## Later: paid Marketplace apps

The listing fact `payment` exists; nothing sells an app, or the headless apps
bundled with one. It stands on the
accounts and the records above: Stripe Connect with Accounts v2 and
Stripe-hosted onboarding for publishers, a Checkout Session per purchase
with an application fee for Hearthscale's share, and a check of the purchase
when the platform installs a paid app (`apps/platform/apps/src/market.rs`).

## Order

1. The owner answers the questions above.
2. The Stripe CLI on the build PC; `stripe login`; the products and Prices in
   test mode.
3. The migration, the three routes and the webhook, against
   `stripe listen --forward-to` a local api.
4. The Pricing buttons and the account page.
5. The client's Account tab, if a plan gives anything in the product.
6. The Terms and the privacy policy for the paid plans, with their date.
7. Live mode: the live restricted key and webhook endpoint, the secrets, a
   deploy, one real purchase and its refund, and Stripe's go-live checklist.

## Checks by hand

In test mode, through the real site: a purchase of each plan with a card
that succeeds, one that asks for 3D Secure and one that is declined; a
change of seats and a cancellation in the Customer Portal; a failed renewal
(`stripe trigger invoice.payment_failed`); the same event sent twice; and the
deletion of an account with a subscription.
