# Tartu Takso — STRS Taxi Network

Smart Taxi Reservation System (STRS) web application for booking rides, matching nearby drivers, managing driver availability, and completing trips.

## Architecture

- **Frontend (`takso-web/`)**: Vue 2, Vuex, Vue Router, Vuetify, and `vue2-google-maps`
- **Backend (`server.js`)**: Node.js + Express API server (`/api/v1/*`) with JWT authentication, `bcryptjs` password hashing, and an in-memory seeded datastore serving the built SPA on port `3000`

## Features

- **Customer Flow**: Register or sign in, choose pickup and destination locations on `/booktaxi`, view distance/ETA/fare estimates, get matched with the nearest available driver, and rate completed drivers.
- **Driver Flow**: Register or sign in, open `/drivermonitor` to update availability (`Available`, `Busy`, `Off-duty`, `Invisible`), accept or decline incoming ride requests, and close completed trips with fare settlement.

## Demo Accounts

The server pre-seeds demo accounts in memory on startup:

| Role | Email | Password |
| --- | --- | --- |
| Customer | `customer@bar.com` | `somePassword` |
| Driver (Available) | `driver1@bar.com` | `somePassword` |
| Driver (Available) | `driver2@bar.com` | `somePassword` |
| Driver (Available) | `driver3@bar.com` | `somePassword` |
| Driver (Invisible) | `driver4@bar.com` | `somePassword` |

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. (Optional) Copy `.env.example` to `.env` and fill in `VUE_APP_GOOGLE_MAPS_API_KEY`, `JWT_SECRET`, or Firebase keys.
3. Build the frontend and start the server on port `3000`:
   ```bash
   npm run dev
   ```

## Available Scripts

- `npm run dev` — Builds `takso-web` and starts `server.js` on `http://0.0.0.0:3000`
- `npm run build` — Builds the `takso-web` production bundle into `takso-web/dist`
- `npm start` — Starts `server.js` (expects `takso-web/dist` to be built)
- `npm run lint` — Runs ESLint across `takso-web`

## API Endpoints (`/api/v1`)

- `POST /sign_up` — Register a customer (`role_id: 1`) or driver (`role_id: 2`)
- `POST /sign_in` — Authenticate and receive a JWT
- `DELETE /logout` — Sign out
- `POST /book_a_car` — Match nearest available driver and create a booking
- `GET /get_order_for_drivers` — Fetch ride requests assigned to the authenticated driver
- `PATCH /accept_order` — Accept a ride request
- `PATCH /reject_order` — Decline and reassign a ride request
- `PATCH /ride_complete` — Complete trip and settle customer/driver wallet balances
- `PATCH /rate_driver` — Submit a customer rating for a driver
- `PATCH /update_driver_location` — Update driver coordinates
- `PATCH /update_status` — Update driver availability status
