# Security hardening — Phase 1

This phase closes unsafe defaults and prevents unverified wallet credits. It is a safety baseline, not a declaration that the payment system is production-ready.

## Required environment

- `JWT_SECRET`: required for application-issued JWTs; use at least 32 random characters. Generate one with `openssl rand -hex 32`. Store it in the deployment secret manager. Never commit a real secret.
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`: do not enable card payments until the payment-intent and webhook reconciliation flow is implemented and tested.

## Changes in this phase

- Application JWT signing fails closed when `JWT_SECRET` is missing or shorter than 32 characters. Firebase ID-token verification remains a separate authentication path.
- The legacy wallet top-up endpoint no longer credits a balance based on a client-submitted amount.
- The Stripe webhook checks signature freshness (five-minute tolerance) and does not claim successful settlement until event reconciliation exists.
- Booking estimate and create endpoints validate geographic coordinates and derive distance/time estimates on the server. Client-submitted distance and duration are not used for fare calculation.

## Important limitations and next work

- The current distance/time calculation is a conservative straight-line multiplier, not a road-routing result. Integrate a trusted routing provider on the server before production pricing; do not present this estimate as a guaranteed fare.
- Implement Stripe PaymentIntents, persist provider IDs, verify event type and amount/currency/customer ownership, and enforce idempotency before re-enabling wallet top-ups or card rides.
- Add automated tests for JWT configuration, malformed coordinates, forged distance/duration, wallet credit rejection, webhook signature freshness, duplicate events, and payment state transitions.
- Ride completion now requires the assigned driver or an admin, and only an `IN_PROGRESS` ride can be completed. The booking status is claimed with a conditional update inside the transaction to prevent replayed completion requests from paying twice.
- Wallet settlement uses an atomic balance-checked debit. A driver wallet credit and paid ledger entries are created only after that debit succeeds.
- Cash rides remain `pending` in the platform ledger because cash collection happens offline and is not verified by the server. The app must not treat a completed cash ride as a captured electronic payment.
- Driver availability is reserved atomically when a ride is assigned; a decline releases the driver and atomically reserves an eligible replacement, preventing overlapping assignments.
- Add an explicit, audited cash-collection confirmation workflow and a refund/dispute workflow before production financial operations.

## Phase 2 — ride settlement safeguards

The ride-completion transaction was hardened on the same feature branch. A completed ride cannot be completed again to create another payout. Customers cannot trigger completion. Wallet debits are conditional and atomic; unsettled rides do not create paid ledger entries or driver wallet credits. Cash settlement intentionally remains pending until a verified cash-collection process exists.

These changes still require automated concurrency/integration tests against PostgreSQL. Do not treat this branch as production-ready until those tests pass.

## Deployment checklist

1. Configure `JWT_SECRET` in the deployment environment before rollout.
2. Confirm no production secret is stored in Git.
3. Keep wallet top-ups and card payment methods disabled until provider reconciliation is implemented.
4. Run backend type checks, frontend build, lint, and integration tests in CI.
5. Review the resulting pull request before merging.
