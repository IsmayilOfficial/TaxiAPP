# TAXIAPP — Next Generation Mobility Platform

Modern full-stack ride-hailing ecosystem built for **Tartu, Estonia**, uniting a dark-first Vue.js passenger, driver, and operations experience with an Express + TypeScript dispatch server, PostgreSQL (Cloud SQL + Drizzle ORM), Firebase Authentication, Socket.IO real-time updates, and Google Maps Platform routing.

---

## Screenshots

### Ride Booking Workbench (`/booktaxi`)
Interactive Google Maps route preview, pickup/destination autocomplete, draggable map pins, live ETA and distance calculation, promo code validation, and five vehicle categories (**Economy**, **Comfort**, **Business**, **Premium**, **XL**).

![TAXIAPP Ride Booking Workbench](docs/screenshots/booking-workbench.jpg)

### Live Ride Tracking (`/track`)
Real-time 7-stage trip lifecycle stepper (`REQUESTED` → `MATCHING` → `ACCEPTED` → `DRIVER_ARRIVING` → `DRIVER_ARRIVED` → `IN_PROGRESS` → `COMPLETED`), live driver location updates over Socket.IO, fare breakdown, driver profile, and safety/cancellation controls.

![TAXIAPP Live Ride Tracking](docs/screenshots/live-tracking.jpg)

### Operations Admin Portal (`/admin`)
Enterprise fleet command center with live KPIs, 7-day revenue and trip trends, driver verification approvals, booking oversight, promo campaign management, broadcast notifications, audit logs, and CSV exports.

![TAXIAPP Operations Admin Portal](docs/screenshots/admin-portal.jpg)

---

## Architecture

- **Frontend (`takso-web/`)**: Vue 2, Vuex, Vue Router, Vuetify 1.3, Socket.IO Client, Firebase Web SDK, and `@googlemaps/js-api-loader` with a dark-first (`#101114` / `#191B20` / `#C6FF00`) and light-mode theme system.
- **Backend (`server.ts` & `src/server/`)**: Modular Node.js + Express + TypeScript API server (`/api/v1/*`) + Socket.IO real-time service running on port `3000`.
- **Database (`src/db/`)**: PostgreSQL (Cloud SQL) via Drizzle ORM (`users`, `driver_profiles`, `vehicles`, `bookings`, `saved_locations`, `promotions`, `payments`, `transactions`, `ratings`, `notifications`, `audit_logs`) with automatic startup seeding.
- **Authentication (`src/server/middleware/auth.ts` & `src/lib/firebase-admin.ts`)**: Dual verification supporting signed JWTs (`bcryptjs` password hashing) and Firebase ID tokens synced via `/api/v1/auth/firebase-sync`.
- **Maps & Routing (`src/server/routes/maps.ts`)**: Server-side Google Maps Platform proxy for Places Autocomplete, Place Details, Geocoding, and Traffic-Aware Routes API with deterministic Haversine + Tartu landmark fallback.

---

## Key Features

### Customer Experience
- **Landing & Quick Booking (`/`)**: Hero showcase, quick fare estimator, service tiers, safety highlights, driver recruitment CTA, and FAQ.
- **Customer Dashboard (`/customer` / `/dashboard`)**: Active ride banner, wallet summary, recent trips, saved locations, active promotions, and notifications.
- **Advanced Ride Booking (`/booktaxi`)**: Autocomplete search, current location detection, draggable map markers, promo validation, scheduled pickups, payment method selection (`wallet`, `cash`, `card`), and nearest verified driver dispatch.
- **Live Ride Tracking (`/track/:id?`)**: Real-time Socket.IO status transitions, live driver ETA, fare breakdown, and post-ride driver rating.
- **Ride History & Profile (`/history`, `/profile`)**: Filterable trip ledger, profile & password management, wallet top-ups (`€1–€500`), and saved locations.

### Driver Portal (`/driver` / `/drivermonitor`)
- Availability toggle (`Available`, `Busy`, `Off-duty`, `Invisible`) and live GPS coordinate updates.
- Real-time dispatch inbox with **Accept** and **Decline** (automatic next-driver reassignment) plus trip status progression through completion and automatic `85% / 15%` driver/platform settlement.
- Earnings breakdown and vehicle registration management.

### Operations Admin Portal (`/admin`)
- First-run **Initialize Administrator Account** flow (`/api/v1/auth/claim-admin`) gated when an admin already exists or by `ADMIN_PASSCODE`.
- Real-time KPIs, 7-day volume/revenue chart, driver verification (`verified`, `pending`, `suspended`), booking cancellation, promotion creation/toggling, user notifications broadcast, audit trail, and CSV report export.

---

## Security & Reliability Safeguards

- **Transport & Origin Controls**: Helmet security headers, explicit CORS origin allowlist enforced across Express HTTP and Socket.IO handshakes, and rate limiting on `/api/v1` and authentication routes.
- **Authentication & Role Access**: Timing-safe JWT / Firebase token verification, strict role checks across customer, driver, and admin/operator endpoints, and ownership validation on individual bookings and saved locations.
- **Input & Data Protection**: Parameterized Drizzle ORM queries, sanitized profile `avatarUrl` schemes (blocking `javascript:` / `data:` URIs), redacted driver contact/license fields for non-admin callers, server-side fare & commission computation inside database transactions, and expiry enforcement on promo codes.
- **Payment Webhook Integrity**: Stripe webhook signature verification using HMAC-SHA256 timestamped digests and `crypto.timingSafeEqual` on raw request bodies.

---

## Demo Accounts

Startup seeding (`src/server/services/seed.ts`) populates sample data on an empty database:

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Customer | `customer@bar.com` | `somePassword` | €85.00 starter wallet, sample trips & saved places |
| Driver (`Economy`) | `driver1@bar.com` | `somePassword` | Verified, `Available` |
| Driver (`Comfort`) | `driver2@bar.com` | `somePassword` | Verified, `Available` |
| Driver (`Business`) | `driver3@bar.com` | `somePassword` | Verified, `Available` |
| Driver (`Premium`) | `driver4@bar.com` | `somePassword` | Verified, `Available` |
| Driver (`XL`) | `driver5@bar.com` | `somePassword` | `pending` verification (excluded from dispatch until verified in `/admin`) |
| Administrator | First-run setup | Set via `/admin` | Claimed on `/admin` via `/api/v1/auth/claim-admin` (optionally gated by `ADMIN_PASSCODE`) |

---

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate values as needed:
   - `PORT` (default `3000`)
   - `VITE_GOOGLE_MAPS_API_KEY` (Google Maps JS, Places, Geocoding, and Routes APIs)
   - `ADMIN_PASSCODE` (optional passcode protecting `/api/v1/auth/claim-admin`)
   - `INITIAL_ADMIN_EMAIL` (optional default admin hint)
   - `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` (optional live card payments & webhook verification)
   - `FCM_SERVER_KEY` (optional push notification relay)
3. **Build and start the server on port `3000`**:
   ```bash
   npm run dev
   ```

---

## Available Scripts

- `npm run dev` — Builds `takso-web` and starts `tsx server.ts` on `http://0.0.0.0:3000`
- `npm run build` — Compiles the `takso-web` production bundle to `takso-web/dist`
- `npm start` — Starts `tsx server.ts` (expects `takso-web/dist` to be built)
- `npm run lint` — Runs ESLint across `takso-web`

---

## API Reference (`/api/v1`)

### Authentication & Session
- `POST /sign_up` (alias `POST /users`) — Register a customer (`role_id: 1`) or driver (`role_id: 2`)
- `POST /sign_in` — Authenticate with email/password and receive a signed JWT
- `POST /auth/firebase-sync` — Verify a Firebase ID token and synchronize local user profile
- `GET /auth/session` — Fetch current authenticated user session
- `GET /auth/admin-status` & `POST /auth/claim-admin` — Check or initialize administrator access
- `DELETE /logout` — Sign out

### Customers, Profile & Payments
- `GET /my_users` & `GET /users/dashboard` — Current profile, active trip, recent bookings, and spending overview
- `PATCH /users/profile` & `PATCH /users/password` — Update profile details (with URL sanitization) or password
- `GET /users/saved-locations`, `POST /users/saved-locations`, `DELETE /users/saved-locations/:id` — Manage favorite places
- `GET /promotions` — List active promotions
- `PATCH /add_to_customer_wallet` & `GET /payments/summary` — Wallet top-up and payment/transaction ledger
- `POST /payments/webhook` — HMAC-verified Stripe webhook receiver
- `GET /notifications`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read` — In-app notification center

### Bookings & Maps
- `POST /bookings/estimate` — Server-side distance, ETA, promo validation, and 5-tier fare quote
- `POST /book_a_car` — Create a booking and dispatch the nearest verified available driver
- `GET /bookings/active`, `GET /bookings`, `GET /bookings/summary`, `GET /bookings/:id` — Query rider/driver trips
- `PATCH /bookings/:id/status` — Update ride stage (`DRIVER_ARRIVING`, `DRIVER_ARRIVED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`)
- `PATCH /rate_driver` — Submit a 1–5 star driver rating
- `GET /maps/config`, `POST /maps/autocomplete`, `POST /maps/place-details`, `POST /maps/geocode`, `POST /maps/route` — Google Maps Platform proxy endpoints

### Drivers & Dispatch
- `GET /get_drivers` & `GET /fetch_driver` — Query fleet status (contact/license fields redacted for non-admin callers)
- `PATCH /update_driver_location` & `PATCH /update_status` — Update live GPS coordinates and availability
- `GET /get_order_for_drivers`, `PATCH /accept_order`, `PATCH /reject_order`, `PATCH /ride_complete` — Manage ride assignments and completion
- `GET /driver/dashboard`, `GET /driver/earnings`, `PATCH /driver/profile`, `PATCH /driver/vehicle` — Driver portal analytics and vehicle info

### Operations Admin (`admin` / `operator` roles)
- `GET /admin/overview`, `GET /admin/customers`, `GET /admin/drivers`, `PATCH /admin/drivers/:id/verify`
- `GET /admin/bookings`, `PATCH /admin/bookings/:id/cancel`, `GET /admin/vehicles`
- `GET /admin/payments`, `GET /admin/transactions`, `GET /admin/promotions`, `POST /admin/promotions`, `PATCH /admin/promotions/:id`
- `GET /admin/reviews`, `GET /admin/notifications`, `POST /admin/notifications/broadcast`
- `GET /admin/reports/export`, `GET /admin/audit-logs`, `GET /admin/settings`
