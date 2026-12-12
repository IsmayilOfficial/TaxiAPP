# takso-web

Vue 2 + Vuetify + Vuex + Vue Router + Socket.IO frontend for **TAXIAPP — Next Generation Mobility Platform**.

## Key Views

- **Public & Auth**: `/` (`Home.vue`), `/login` (`Login.vue`), `/register` (`RegisterUser.vue`), `/register-driver` (`RegisterDriver.vue`)
- **Customer**: `/customer` (`CustomerDashboard.vue`), `/booktaxi` (`BookTaxi.vue`), `/track/:id?` (`LiveTracking.vue`), `/history` (`RideHistory.vue`), `/profile` (`CustomerProfile.vue`)
- **Driver**: `/driver` / `/drivermonitor` (`DriverMonitor.vue`)
- **Operations Admin**: `/admin` (`AdminDashboard.vue`)

## Scripts

Run workspace commands from the repository root (`npm install`, `npm run dev`, `npm run build`, `npm run lint`), or directly inside `takso-web/`:

```bash
npm run serve   # Start local dev server on port 3000
npm run build   # Build production bundle to dist/
npm run lint    # Lint source files
npm run test:unit
```
