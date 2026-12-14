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
- Review ride completion and ledger settlement as a separate high-priority task before handling real money.

## Deployment checklist

1. Configure `JWT_SECRET` in the deployment environment before rollout.
2. Confirm no production secret is stored in Git.
3. Keep wallet top-ups and card payment methods disabled until provider reconciliation is implemented.
4. Run backend type checks, frontend build, lint, and integration tests in CI.
5. Review the resulting pull request before merging.
