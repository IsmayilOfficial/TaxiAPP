<template>
  <div class="tx-admin-root">
    <!-- Admin RBAC Gate / First-Run Bootstrap -->
    <div v-if="!isAdminUser" class="tx-container tx-page" style="display: flex; align-items: center; justify-content: center;">
      <div class="tx-card tx-card-elevated" style="width: 100%; max-width: 480px; padding: 28px;">
        <div class="tx-kicker">OPERATIONS PORTAL ACCESS</div>
        <h1 style="font-size: 26px; margin: 4px 0 8px;">
          {{ adminStatus.adminExists ? 'Administrator Sign In' : 'Initialize Administrator Account' }}
        </h1>
        <p class="tx-muted" style="font-size: 13.5px; margin: 0 0 20px;">
          {{ adminStatus.adminExists
            ? 'Restricted to verified administrators and dispatch operators.'
            : 'No administrator exists yet. Create the primary administrator account for this TAXIAPP deployment.' }}
        </p>

        <div v-if="$store.getters.isAuthenticated" class="tx-surface-sub" style="padding: 12px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
          <span style="font-size: 13px;">Signed in as <strong>{{ $store.getters.user }}</strong> (non-admin role).</span>
          <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="$store.dispatch('logOut')">Sign Out</button>
        </div>

        <div v-if="authError" class="tx-alert-err">{{ authError }}</div>

        <form v-if="adminStatus.adminExists" @submit.prevent="signInAdmin" style="display: flex; flex-direction: column; gap: 12px;">
          <div>
            <label class="tx-label">Admin Email</label>
            <input v-model.trim="loginEmail" type="email" required class="tx-input" />
          </div>
          <div>
            <label class="tx-label">Password</label>
            <input v-model="loginPassword" type="password" required class="tx-input" />
          </div>
          <button type="submit" class="tx-btn tx-btn-primary" style="margin-top: 6px;">Sign In to Operations</button>
        </form>

        <form v-else @submit.prevent="claimFirstAdmin" style="display: flex; flex-direction: column; gap: 12px;">
          <div>
            <label class="tx-label">Administrator Name</label>
            <input v-model.trim="claimName" type="text" required class="tx-input" placeholder="Operations Lead" />
          </div>
          <div>
            <label class="tx-label">Administrator Email</label>
            <input v-model.trim="claimEmail" type="email" required class="tx-input" placeholder="admin@taxiapp.local" />
          </div>
          <div>
            <label class="tx-label">New Strong Password (Min 8 chars)</label>
            <input v-model="claimPassword" type="password" required minlength="8" class="tx-input" />
          </div>
          <div v-if="adminStatus.passcodeConfigured">
            <label class="tx-label">Setup Passcode</label>
            <input v-model="claimPasscode" type="password" required class="tx-input" />
          </div>
          <button type="submit" class="tx-btn tx-btn-primary" style="margin-top: 6px;">Initialize Admin Access</button>
        </form>
      </div>
    </div>

    <!-- Full 13-Section Operations Control Center -->
    <div v-else class="tx-admin-layout">
      <aside class="tx-admin-sidebar">
        <div class="tx-kicker" style="padding: 4px 10px 10px;">CONTROL CENTER</div>
        <button
          v-for="sec in sections"
          :key="sec.id"
          type="button"
          class="tx-side-btn"
          :class="{ 'is-active': activeSection === sec.id }"
          @click="selectSection(sec.id)"
        >
          <i class="material-icons" style="font-size: 17px;">{{ sec.icon }}</i>
          <span style="flex: 1;">{{ sec.label }}</span>
          <span
            v-if="sec.id === 'sos' && activeSosCount > 0"
            class="tx-sos-count-badge tx-mono"
          >
            {{ activeSosCount }}
          </span>
        </button>
      </aside>

      <main class="tx-admin-main">
        <!-- Global Active SOS Alert Banner -->
        <div
          v-if="activeSosCount > 0"
          class="tx-admin-sos-banner"
          role="alert"
        >
          <div style="display: flex; align-items: center; gap: 12px;">
            <i class="material-icons" style="font-size: 22px; color: #FFFFFF;">emergency</i>
            <div>
              <strong style="color: #FFFFFF;">
                {{ activeSosCount }} ACTIVE SOS {{ activeSosCount === 1 ? 'INCIDENT' : 'INCIDENTS' }}
              </strong>
              <span style="color: #FFE5E7; font-size: 13px; margin-left: 8px;">
                Latest: {{ activeSosList[0].bookingCode }} · {{ activeSosList[0].userName }} ({{ activeSosList[0].role }}) at {{ Number(activeSosList[0].latitude).toFixed(4) }}, {{ Number(activeSosList[0].longitude).toFixed(4) }}
              </span>
            </div>
          </div>
          <button
            type="button"
            class="tx-btn tx-btn-sm"
            style="background: #FFFFFF; color: #B91C1C;"
            @click="openSosIncident(activeSosList[0])"
          >
            Inspect Incident
          </button>
        </div>
        <!-- 1. OVERVIEW -->
        <section v-if="activeSection === 'overview'">
          <div class="tx-admin-head">
            <div>
              <h1 style="font-size: 26px; margin: 0;">Operations Overview</h1>
              <div class="tx-muted" style="font-size: 13px;">Real-time fleet performance, commission ledger, and alerts</div>
            </div>
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <input v-model="dateFrom" type="date" class="tx-input" style="width: auto;" />
              <input v-model="dateTo" type="date" class="tx-input" style="width: auto;" />
              <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="loadOverview">Filter</button>
            </div>
          </div>

          <div v-if="overview" class="tx-grid-4" style="margin-bottom: 20px;">
            <div class="tx-card">
              <div class="tx-label">Gross Revenue</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700; color: var(--tx-accent-text);">
                €{{ overview.kpis.grossRevenue.toFixed(2) }}
              </div>
              <div class="tx-muted" style="font-size: 12px;">Commission (15%): €{{ overview.kpis.platformCommission.toFixed(2) }}</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">Rides Completed / Active</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">
                {{ overview.kpis.completedRides }} <span class="tx-muted" style="font-size: 16px;">/ {{ overview.kpis.activeRides }}</span>
              </div>
              <div class="tx-muted" style="font-size: 12px;">Cancelled: {{ overview.kpis.cancelledRides }}</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">Fleet Drivers</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">
                {{ overview.kpis.onlineDrivers }} Online
              </div>
              <div class="tx-muted" style="font-size: 12px;">{{ overview.kpis.verifiedDrivers }}/{{ overview.kpis.totalDrivers }} verified</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">Users &amp; Quality</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">{{ overview.kpis.avgRating }} ★</div>
              <div class="tx-muted" style="font-size: 12px;">{{ overview.kpis.totalCustomers }} riders registered</div>
            </div>
          </div>

          <div v-if="overview" class="tx-grid-2">
            <!-- SVG Revenue & Ride Bar Chart -->
            <div class="tx-card">
              <h3 style="margin: 0 0 14px;">7-Day Revenue Trend (€)</h3>
              <div class="tx-chart-bars">
                <div v-for="d in overview.chartSeries" :key="d.date" class="tx-bar-col">
                  <div class="tx-mono" style="font-size: 11px; color: var(--tx-accent-text);">€{{ d.revenue.toFixed(0) }}</div>
                  <div class="tx-bar-track">
                    <div class="tx-bar-fill" :style="{ height: barHeight(d.revenue) }"></div>
                  </div>
                  <div class="tx-mono tx-muted" style="font-size: 10.5px;">{{ d.date.slice(5) }}</div>
                </div>
              </div>
            </div>

            <!-- Operational Alerts -->
            <div class="tx-card">
              <h3 style="margin: 0 0 14px;">Operational &amp; Security Alerts</h3>
              <div v-if="overview.alerts.length === 0" class="tx-empty">No active alerts detected.</div>
              <div v-else style="display: flex; flex-direction: column; gap: 10px;">
                <div v-for="a in overview.alerts" :key="a.title" class="tx-surface-sub" style="padding: 12px 14px;">
                  <div style="font-weight: 700; font-size: 14px;">{{ a.title }}</div>
                  <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">{{ a.detail }}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 2. CUSTOMERS -->
        <section v-if="activeSection === 'customers'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Customers ({{ customers.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead>
                <tr><th>ID</th><th>Name</th><th>Email</th><th>Mobile</th><th>Rides</th><th>Total Spent</th><th>Wallet</th></tr>
              </thead>
              <tbody>
                <tr v-for="c in customers" :key="c.id">
                  <td class="tx-mono">#{{ c.id }}</td>
                  <td>{{ c.fullName }}</td>
                  <td>{{ c.email }}</td>
                  <td>{{ c.mobileNumber }}</td>
                  <td class="tx-num">{{ c.totalRides }}</td>
                  <td class="tx-num">€{{ Number(c.totalSpent).toFixed(2) }}</td>
                  <td class="tx-num">€{{ Number(c.walletBalance).toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 3. DRIVERS + VERIFICATION -->
        <section v-if="activeSection === 'drivers'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Drivers &amp; Verification ({{ drivers.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead>
                <tr><th>Driver</th><th>License</th><th>Vehicle</th><th>Availability</th><th>Rating</th><th>Verification</th><th>Actions</th></tr>
              </thead>
              <tbody>
                <tr v-for="d in drivers" :key="d.id">
                  <td>
                    <div style="font-weight: 700;">{{ d.fullName }}</div>
                    <div class="tx-muted" style="font-size: 12px;">{{ d.email }}</div>
                  </td>
                  <td class="tx-mono">{{ d.licenseNumber }}</td>
                  <td>
                    <span v-if="d.vehicle">{{ d.vehicle.make }} {{ d.vehicle.model }} · {{ d.vehicle.plateNumber }}</span>
                    <span v-else class="tx-muted">—</span>
                  </td>
                  <td>{{ d.availabilityStatus }}</td>
                  <td class="tx-num">{{ Number(d.averageRating).toFixed(2) }} ★</td>
                  <td>
                    <span class="tx-status-tag" :class="d.verificationStatus === 'verified' ? 'tx-status-tag--success' : d.verificationStatus === 'suspended' ? 'tx-status-tag--error' : 'tx-status-tag--warning'">
                      {{ d.verificationStatus }}
                    </span>
                  </td>
                  <td style="display: flex; gap: 6px;">
                    <button type="button" class="tx-btn tx-btn-primary tx-btn-sm" @click="verifyDriver(d.id, 'verified')">Verify</button>
                    <button type="button" class="tx-btn tx-btn-danger tx-btn-sm" @click="verifyDriver(d.id, 'suspended')">Suspend</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 4. RIDE MANAGEMENT -->
        <section v-if="activeSection === 'rides'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Ride Management ({{ bookings.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead>
                <tr><th>Code</th><th>Customer</th><th>Driver</th><th>Route</th><th>Fare</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                <tr v-for="b in bookings" :key="b.id">
                  <td class="tx-mono">{{ b.bookingCode }}</td>
                  <td>{{ b.customerName }}</td>
                  <td>{{ b.driverName }}</td>
                  <td>{{ b.pickupAddress }} → {{ b.destinationAddress }}</td>
                  <td class="tx-num">€{{ Number(b.finalFare || b.estimatedFare).toFixed(2) }}</td>
                  <td><span class="tx-status-tag">{{ b.status }}</span></td>
                  <td>
                    <button
                      v-if="!['COMPLETED', 'CANCELLED'].includes(b.status)"
                      type="button"
                      class="tx-btn tx-btn-danger tx-btn-sm"
                      @click="adminCancelBooking(b.id)"
                    >
                      Cancel
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 5. LIVE OPERATIONS -->
        <section v-if="activeSection === 'live'" class="tx-card">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px;">
            <div>
              <h2 style="margin: 0;">Live Fleet Operations Map</h2>
              <div class="tx-muted" style="font-size: 13px;">
                Real-time Socket.IO driver telemetry · Click any vehicle marker or active ride below to inspect route &amp; status
              </div>
            </div>
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <button v-if="selectedOpsBooking" type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="clearOpsOverlay">
                Clear Route Overlay
              </button>
              <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="refreshLiveOps">
                Refresh Fleet
              </button>
            </div>
          </div>

          <interactive-route-map
            mode="fleet"
            :fleet-drivers="liveDrivers"
            :active-bookings="activeOpsBookings"
            :pickup="selectedOpsPickup"
            :destination="selectedOpsDest"
            :driver-location="selectedOpsDriverLoc"
            :driver-info="selectedOpsDriverInfo"
            :encoded-polyline="selectedOpsPolyline"
            :trip-status="selectedOpsBooking ? selectedOpsBooking.status : ''"
            :estimated-duration-seconds="Number(selectedOpsBooking ? selectedOpsBooking.durationSeconds || 0 : 0)"
            :estimated-distance-meters="Number(selectedOpsBooking ? selectedOpsBooking.distanceMeters || 0 : 0)"
            height="520px"
            @select-driver="onSelectFleetDriver"
          />

          <div class="tx-grid-2" style="margin-top: 16px;">
            <div class="tx-surface-sub" style="padding: 14px;">
              <div class="tx-label">Selected Vehicle Unit</div>
              <div v-if="selectedFleetDriver">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                  <strong style="font-size: 15px;">{{ selectedFleetDriver.fullName || selectedFleetDriver.driver_name }}</strong>
                  <span class="tx-status-tag" :class="selectedFleetDriver.status === 'Available' ? 'tx-status-tag--success' : 'tx-status-tag--warning'">
                    {{ selectedFleetDriver.status }}
                  </span>
                </div>
                <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">
                  <span v-if="selectedFleetDriver.vehicle">
                    {{ selectedFleetDriver.vehicle.make }} {{ selectedFleetDriver.vehicle.model }} · {{ selectedFleetDriver.vehicle.plateNumber }} ({{ selectedFleetDriver.vehicle.category }})
                  </span>
                  <span v-else>Verified Fleet Unit</span>
                </div>
                <div class="tx-mono" style="font-size: 12px; margin-top: 6px; color: var(--tx-accent-text);">
                  {{ Number(selectedFleetDriver.latitude).toFixed(5) }}, {{ Number(selectedFleetDriver.longitude).toFixed(5) }}
                  · ★ {{ Number(selectedFleetDriver.averageRating || 4.8).toFixed(2) }}
                </div>
              </div>
              <div v-else class="tx-muted" style="font-size: 13px;">
                Click any cab marker on the map to inspect live coordinates, vehicle tier, and rating.
              </div>
            </div>

            <div class="tx-surface-sub" style="padding: 14px;">
              <div class="tx-label">Active Dispatch Routes ({{ activeOpsBookings.length }})</div>
              <div v-if="activeOpsBookings.length === 0" class="tx-muted" style="font-size: 13px;">
                No active dispatches in progress right now.
              </div>
              <div v-else style="display: flex; flex-direction: column; gap: 8px; max-height: 150px; overflow-y: auto;">
                <button
                  v-for="b in activeOpsBookings"
                  :key="b.id"
                  type="button"
                  class="tx-ops-trip-btn"
                  :class="{ 'is-selected': selectedOpsBooking && selectedOpsBooking.id === b.id }"
                  @click="inspectOpsBooking(b)"
                >
                  <div style="display: flex; justify-content: space-between; width: 100%; font-size: 12.5px;">
                    <strong class="tx-mono">{{ b.bookingCode }} · {{ b.driverName || 'Unassigned' }}</strong>
                    <span class="tx-mono" style="color: var(--tx-accent-text);">{{ b.status }}</span>
                  </div>
                  <div class="tx-muted" style="font-size: 11.5px; text-align: left;">
                    {{ b.pickupAddress }} → {{ b.destinationAddress }}
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 5B. SOS INCIDENT CENTER -->
        <section v-if="activeSection === 'sos'" style="display: flex; flex-direction: column; gap: 18px;">
          <div class="tx-card">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
              <div>
                <div class="tx-kicker" style="color: var(--tx-error);">SAFETY &amp; EMERGENCY RESPONSE</div>
                <h2 style="margin: 2px 0 0;">SOS Incident Center</h2>
                <div class="tx-muted" style="font-size: 13px;">
                  Monitor live emergency triggers, inspect GPS coordinates, and log safety resolutions.
                </div>
              </div>
              <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                <button
                  type="button"
                  class="tx-btn tx-btn-sm"
                  :class="sosFilter === 'all' ? 'tx-btn-primary' : 'tx-btn-ghost'"
                  @click="sosFilter = 'all'"
                >
                  All ({{ sosAlerts.length }})
                </button>
                <button
                  type="button"
                  class="tx-btn tx-btn-sm"
                  :class="sosFilter === 'ACTIVE' ? 'tx-btn-danger' : 'tx-btn-ghost'"
                  @click="sosFilter = 'ACTIVE'"
                >
                  Active ({{ activeSosCount }})
                </button>
                <button
                  type="button"
                  class="tx-btn tx-btn-sm"
                  :class="sosFilter === 'CLOSED' ? 'tx-btn-secondary' : 'tx-btn-ghost'"
                  @click="sosFilter = 'CLOSED'"
                >
                  Closed ({{ sosAlerts.length - activeSosCount }})
                </button>
                <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="loadSosAlerts">
                  Refresh
                </button>
              </div>
            </div>
          </div>

          <div v-if="filteredSosAlerts.length === 0" class="tx-empty">
            <i class="material-icons" style="font-size: 36px; color: var(--tx-success);">verified_user</i>
            <div style="font-weight: 700; margin-top: 8px;">No SOS incidents matching filter</div>
            <div style="font-size: 13px; margin-top: 4px;">
              All active trips are operating normally. Live SOS triggers will appear here automatically.
            </div>
          </div>

          <div v-else class="tx-grid-2" style="grid-template-columns: 0.92fr 1.28fr; align-items: start;">
            <!-- Left Queue -->
            <div class="tx-card" style="display: flex; flex-direction: column; gap: 10px; max-height: 680px; overflow-y: auto;">
              <div class="tx-label" style="margin-bottom: 2px;">Incident Queue ({{ filteredSosAlerts.length }})</div>
              <button
                v-for="al in filteredSosAlerts"
                :key="al.id"
                type="button"
                class="tx-ops-trip-btn"
                :class="{
                  'is-selected': selectedSosAlert && selectedSosAlert.id === al.id,
                  'is-sos-active': al.status === 'ACTIVE',
                }"
                @click="selectSosAlert(al)"
              >
                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 8px;">
                  <strong class="tx-mono" style="font-size: 13px;">
                    {{ al.bookingCode }} · {{ al.userName }}
                  </strong>
                  <span
                    class="tx-status-tag"
                    :class="al.status === 'ACTIVE' ? 'tx-status-tag--error' : al.status === 'FALSE_ALARM' ? 'tx-status-tag--warning' : 'tx-status-tag--success'"
                  >
                    {{ al.status }}
                  </span>
                </div>
                <div class="tx-muted" style="font-size: 12px; text-align: left;">
                  Triggered by <strong style="text-transform: uppercase;">{{ al.role }}</strong> · {{ new Date(al.createdAt).toLocaleString() }}
                </div>
                <div class="tx-mono" style="font-size: 11.5px; color: var(--tx-accent-text); text-align: left;">
                  {{ Number(al.latitude).toFixed(5) }}, {{ Number(al.longitude).toFixed(5) }}
                  <span v-if="al.currentAddress"> · {{ al.currentAddress }}</span>
                </div>
              </button>
            </div>

            <!-- Right Inspector + Live Map Pin -->
            <div v-if="selectedSosAlert" class="tx-card tx-card-elevated" style="display: flex; flex-direction: column; gap: 14px;">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap;">
                <div>
                  <div class="tx-kicker">INCIDENT #{{ selectedSosAlert.id }} · RIDE {{ selectedSosAlert.bookingCode }}</div>
                  <h3 style="margin: 4px 0 0;">
                    {{ selectedSosAlert.userName }}
                    <span class="tx-muted" style="font-size: 13px; font-weight: 500;">({{ selectedSosAlert.role }})</span>
                  </h3>
                </div>
                <span
                  class="tx-status-tag"
                  :class="selectedSosAlert.status === 'ACTIVE' ? 'tx-status-tag--error' : selectedSosAlert.status === 'FALSE_ALARM' ? 'tx-status-tag--warning' : 'tx-status-tag--success'"
                >
                  {{ selectedSosAlert.status }}
                </span>
              </div>

              <interactive-route-map
                mode="tracking"
                :pickup="selectedSosMapPin"
                :destination="selectedSosDestPin"
                :driver-location="selectedSosDriverPin"
                :trip-status="selectedSosAlert.bookingStatus || 'IN_PROGRESS'"
                :live-telemetry="selectedSosAlert.status === 'ACTIVE'"
                height="280px"
              />

              <div class="tx-grid-2">
                <div class="tx-surface-sub" style="padding: 12px;">
                  <div class="tx-label">Coordinates &amp; Location</div>
                  <div class="tx-mono" style="font-size: 13px; font-weight: 700; color: var(--tx-accent-text);">
                    {{ Number(selectedSosAlert.latitude).toFixed(6) }}, {{ Number(selectedSosAlert.longitude).toFixed(6) }}
                  </div>
                  <div class="tx-muted" style="font-size: 12px; margin-top: 4px;">
                    {{ selectedSosAlert.currentAddress || 'GPS coordinate fix recorded' }}
                  </div>
                  <div class="tx-muted" style="font-size: 11.5px; margin-top: 4px;">
                    Emergency dial: {{ selectedSosAlert.emergencyNumber || '112' }} · Contacts notified: {{ selectedSosAlert.contactsNotifiedCount || 0 }}
                  </div>
                </div>

                <div class="tx-surface-sub" style="padding: 12px;">
                  <div class="tx-label">Trip &amp; Vehicle Details</div>
                  <div style="font-size: 12.5px;">
                    <strong>Rider:</strong> {{ selectedSosAlert.riderName }}
                    <span v-if="selectedSosAlert.riderPhone" class="tx-mono tx-muted">({{ selectedSosAlert.riderPhone }})</span>
                  </div>
                  <div style="font-size: 12.5px; margin-top: 4px;">
                    <strong>Driver:</strong> {{ selectedSosAlert.driverName }}
                    <span v-if="selectedSosAlert.driverPhone" class="tx-mono tx-muted">({{ selectedSosAlert.driverPhone }})</span>
                  </div>
                  <div class="tx-muted" style="font-size: 12px; margin-top: 4px;">
                    {{ selectedSosAlert.vehicleInfo }}
                  </div>
                </div>
              </div>

              <div v-if="selectedSosAlert.notes" class="tx-surface-sub" style="padding: 10px 12px; font-size: 12.5px;">
                <strong>Notes:</strong> {{ selectedSosAlert.notes }}
              </div>

              <div v-if="selectedSosAlert.status === 'ACTIVE'" style="border-top: 1px solid var(--tx-border); padding-top: 14px;">
                <label class="tx-label">Dispatcher Resolution Note</label>
                <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                  <input
                    v-model.trim="sosResolveNote"
                    type="text"
                    class="tx-input"
                    style="flex: 1; min-width: 220px;"
                    placeholder="e.g. Verified passenger & driver safe via phone callback..."
                  />
                  <button
                    type="button"
                    class="tx-btn tx-btn-primary tx-btn-sm"
                    :disabled="resolvingSosId === selectedSosAlert.id"
                    @click="resolveAdminSos(selectedSosAlert.id, 'RESOLVED')"
                  >
                    Mark Resolved
                  </button>
                  <button
                    type="button"
                    class="tx-btn tx-btn-secondary tx-btn-sm"
                    :disabled="resolvingSosId === selectedSosAlert.id"
                    @click="resolveAdminSos(selectedSosAlert.id, 'FALSE_ALARM')"
                  >
                    False Alarm
                  </button>
                </div>
              </div>
              <div v-else class="tx-muted" style="font-size: 12px;">
                Resolved at {{ selectedSosAlert.resolvedAt ? new Date(selectedSosAlert.resolvedAt).toLocaleString() : 'Recorded' }}
              </div>
            </div>
          </div>
        </section>

        <!-- 6. VEHICLES -->
        <section v-if="activeSection === 'vehicles'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Registered Vehicles ({{ vehicles.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead>
                <tr><th>Plate</th><th>Make &amp; Model</th><th>Category</th><th>Seats</th><th>Driver</th><th>Status</th></tr>
              </thead>
              <tbody>
                <tr v-for="v in vehicles" :key="v.id">
                  <td class="tx-mono" style="font-weight: 700;">{{ v.plateNumber }}</td>
                  <td>{{ v.year }} {{ v.make }} {{ v.model }} ({{ v.color }})</td>
                  <td>{{ v.category }}</td>
                  <td class="tx-num">{{ v.capacity }}</td>
                  <td>{{ v.driverName }}</td>
                  <td>{{ v.verificationStatus }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 7. PAYMENTS -->
        <section v-if="activeSection === 'payments'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Payments ({{ payments.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead><tr><th>ID</th><th>Booking</th><th>Amount</th><th>Method</th><th>Provider</th><th>Status</th></tr></thead>
              <tbody>
                <tr v-for="p in payments" :key="p.id">
                  <td class="tx-mono">#{{ p.id }}</td>
                  <td class="tx-mono">#{{ p.bookingId }}</td>
                  <td class="tx-num">€{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</td>
                  <td>{{ p.method }}</td>
                  <td>{{ p.provider }}</td>
                  <td><span class="tx-status-tag">{{ p.status }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 8. TRANSACTIONS -->
        <section v-if="activeSection === 'transactions'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Financial Ledger ({{ transactions.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th><th>Fee</th><th>Driver Payout</th></tr></thead>
              <tbody>
                <tr v-for="tx in transactions" :key="tx.id">
                  <td class="tx-mono" style="font-size: 12px;">{{ new Date(tx.createdAt).toLocaleString() }}</td>
                  <td class="tx-mono">{{ tx.type }}</td>
                  <td>{{ tx.description }}</td>
                  <td class="tx-num">€{{ Number(tx.amount).toFixed(2) }}</td>
                  <td class="tx-num">€{{ Number(tx.platformCommission).toFixed(2) }}</td>
                  <td class="tx-num">€{{ Number(tx.driverPayout).toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 9. PROMOTIONS -->
        <section v-if="activeSection === 'promotions'" class="tx-card">
          <h2 style="margin: 0 0 14px;">Promotions Manager</h2>
          <form @submit.prevent="createPromo" class="tx-grid-4" style="margin-bottom: 18px; align-items: end;">
            <div>
              <label class="tx-label">Code</label>
              <input v-model.trim="promoForm.code" type="text" required class="tx-input" placeholder="SPRING25" />
            </div>
            <div>
              <label class="tx-label">Title</label>
              <input v-model.trim="promoForm.title" type="text" required class="tx-input" placeholder="25% Spring Offer" />
            </div>
            <div>
              <label class="tx-label">Discount %</label>
              <input v-model.number="promoForm.discountPercent" type="number" min="1" max="75" class="tx-input" />
            </div>
            <button type="submit" class="tx-btn tx-btn-primary">Create Promo</button>
          </form>

          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead><tr><th>Code</th><th>Title</th><th>Discount</th><th>Max</th><th>Status</th><th></th></tr></thead>
              <tbody>
                <tr v-for="pr in promotions" :key="pr.id">
                  <td class="tx-mono" style="color: var(--tx-accent-text); font-weight: 700;">{{ pr.code }}</td>
                  <td>{{ pr.title }}</td>
                  <td class="tx-num">{{ pr.discountPercent }}%</td>
                  <td class="tx-num">€{{ Number(pr.maxDiscount).toFixed(2) }}</td>
                  <td>{{ pr.isActive ? 'Active' : 'Paused' }}</td>
                  <td>
                    <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="togglePromo(pr)">
                      {{ pr.isActive ? 'Pause' : 'Activate' }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 10. REVIEWS -->
        <section v-if="activeSection === 'reviews'" class="tx-card">
          <h2 style="margin: 0 0 16px;">Post-Ride Ratings &amp; Feedback ({{ reviews.length }})</h2>
          <div class="tx-table-wrap">
            <table class="tx-table">
              <thead><tr><th>Trip</th><th>Direction</th><th>Rider</th><th>Driver</th><th>Score</th><th>Tags &amp; Comment</th><th>Date</th></tr></thead>
              <tbody>
                <tr v-for="r in reviews" :key="r.id">
                  <td class="tx-mono">{{ r.bookingCode || `#${r.bookingId}` }}</td>
                  <td>
                    <span class="tx-status-tag" :class="r.raterRole === 'driver' ? 'tx-status-tag--warning' : 'tx-status-tag--success'">
                      {{ r.raterRole === 'driver' ? 'Driver → Rider' : 'Rider → Driver' }}
                    </span>
                  </td>
                  <td>{{ r.customerName }}</td>
                  <td>{{ r.driverName }}</td>
                  <td class="tx-mono" style="color: var(--tx-accent-text);">{{ r.score }}/5 ★</td>
                  <td>
                    <div v-if="r.tags && r.tags.length" class="tx-muted" style="font-size: 12px;">
                      {{ r.tags.join(' · ') }}
                    </div>
                    <div>{{ r.comment || '—' }}</div>
                  </td>
                  <td class="tx-mono" style="font-size: 12px;">{{ new Date(r.createdAt).toLocaleDateString() }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 11. NOTIFICATIONS -->
        <section v-if="activeSection === 'notifications'" class="tx-card">
          <h2 style="margin: 0 0 14px;">System Broadcasts</h2>
          <form @submit.prevent="sendBroadcast" class="tx-grid-3" style="margin-bottom: 18px; align-items: end;">
            <div>
              <label class="tx-label">Title</label>
              <input v-model.trim="broadcast.title" type="text" required class="tx-input" placeholder="Service Update" />
            </div>
            <div>
              <label class="tx-label">Target Audience</label>
              <select v-model="broadcast.targetRole" class="tx-select">
                <option value="all">All Users</option>
                <option value="customer">Customers Only</option>
                <option value="driver">Drivers Only</option>
              </select>
            </div>
            <button type="submit" class="tx-btn tx-btn-primary">Send Broadcast</button>
            <div style="grid-column: 1 / -1;">
              <label class="tx-label">Message</label>
              <input v-model.trim="broadcast.message" type="text" required class="tx-input" placeholder="Announcement message..." />
            </div>
          </form>
        </section>

        <!-- 12. REPORTS -->
        <section v-if="activeSection === 'reports'" class="tx-card">
          <h2 style="margin: 0 0 10px;">Export Operations Reports</h2>
          <p class="tx-muted" style="font-size: 14px; margin-bottom: 18px;">
            Download a complete CSV export of all bookings, fare settlements, and payment statuses.
          </p>
          <button type="button" class="tx-btn tx-btn-primary" @click="downloadCsvReport">
            Download Bookings CSV Report
          </button>
        </section>

        <!-- 13. SETTINGS & AUDIT LOGS -->
        <section v-if="activeSection === 'settings'" style="display: flex; flex-direction: column; gap: 18px;">
          <div v-if="settings" class="tx-card">
            <h2 style="margin: 0 0 12px;">Platform Configuration</h2>
            <div class="tx-grid-3">
              <div class="tx-surface-sub" style="padding: 14px;">
                <div class="tx-label">Commission Split</div>
                <div class="tx-num" style="font-size: 18px; font-weight: 700;">
                  {{ settings.driverPayoutPercent }}% Driver / {{ settings.platformCommissionPercent }}% Platform
                </div>
              </div>
              <div class="tx-surface-sub" style="padding: 14px;">
                <div class="tx-label">Google Maps API</div>
                <div style="font-weight: 700;">{{ settings.integrations.googleMaps ? 'Configured' : 'Missing Key' }}</div>
              </div>
              <div class="tx-surface-sub" style="padding: 14px;">
                <div class="tx-label">Stripe Card Gateway</div>
                <div style="font-weight: 700;">{{ settings.integrations.stripePayments ? 'Configured' : 'Unconfigured (Pending)' }}</div>
              </div>
            </div>
          </div>

          <div class="tx-card">
            <h3 style="margin: 0 0 12px;">Security &amp; Audit Logs</h3>
            <div class="tx-table-wrap">
              <table class="tx-table">
                <thead><tr><th>Timestamp</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
                <tbody>
                  <tr v-for="log in auditLogs" :key="log.id">
                    <td class="tx-mono" style="font-size: 12px;">{{ new Date(log.createdAt).toLocaleString() }}</td>
                    <td class="tx-mono">{{ log.action }}</td>
                    <td>{{ log.entityType }} #{{ log.entityId }}</td>
                    <td>{{ log.details }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  </div>
</template>

<script>
import InteractiveRouteMap from '../components/InteractiveRouteMap.vue';
import { apiRequest } from '../services/api';

export default {
  name: 'AdminDashboardPage',
  components: { InteractiveRouteMap },
  data() {
    return {
      adminStatus: { adminExists: true, passcodeConfigured: false },
      loginEmail: '',
      loginPassword: '',
      claimName: 'Fleet Administrator',
      claimEmail: '',
      claimPassword: '',
      claimPasscode: '',
      authError: '',
      activeSection: 'overview',
      sections: [
        { id: 'overview', label: 'Overview', icon: 'dashboard' },
        { id: 'sos', label: 'SOS Incidents', icon: 'emergency' },
        { id: 'customers', label: 'Customers', icon: 'people' },
        { id: 'drivers', label: 'Drivers', icon: 'local_taxi' },
        { id: 'rides', label: 'Ride Management', icon: 'route' },
        { id: 'live', label: 'Live Operations', icon: 'map' },
        { id: 'vehicles', label: 'Vehicles', icon: 'directions_car' },
        { id: 'payments', label: 'Payments', icon: 'payments' },
        { id: 'transactions', label: 'Transactions', icon: 'receipt_long' },
        { id: 'promotions', label: 'Promotions', icon: 'local_offer' },
        { id: 'reviews', label: 'Reviews', icon: 'star' },
        { id: 'notifications', label: 'Notifications', icon: 'campaign' },
        { id: 'reports', label: 'Reports', icon: 'download' },
        { id: 'settings', label: 'Settings & Logs', icon: 'settings' },
      ],
      dateFrom: '',
      dateTo: '',
      overview: null,
      sosAlerts: [],
      sosFilter: 'all',
      selectedSosAlert: null,
      sosResolveNote: '',
      resolvingSosId: null,
      customers: [],
      drivers: [],
      bookings: [],
      vehicles: [],
      payments: [],
      transactions: [],
      promotions: [],
      reviews: [],
      auditLogs: [],
      settings: null,
      selectedFleetDriverId: null,
      selectedOpsBooking: null,
      selectedOpsPolyline: '',
      promoForm: { code: '', title: '', discountPercent: 15, maxDiscount: 10 },
      broadcast: { title: '', message: '', targetRole: 'all' },
    };
  },
  computed: {
    role() {
      return this.$store.getters.role;
    },
    isAdminUser() {
      return this.role === 3 || this.role === 4;
    },
    liveDrivers() {
      return this.$store.getters['booking/driverList'] || [];
    },
    selectedFleetDriver() {
      if (!this.selectedFleetDriverId) return null;
      return this.liveDrivers.find((d) => Number(d.driverId || d.id) === Number(this.selectedFleetDriverId)) || null;
    },
    activeOpsBookings() {
      const activeStatuses = ['REQUESTED', 'MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS'];
      return (this.bookings || []).filter((b) => activeStatuses.includes(b.status));
    },
    selectedOpsPickup() {
      if (!this.selectedOpsBooking) return null;
      return { lat: Number(this.selectedOpsBooking.pickupLat), lng: Number(this.selectedOpsBooking.pickupLng) };
    },
    selectedOpsDest() {
      if (!this.selectedOpsBooking) return null;
      return { lat: Number(this.selectedOpsBooking.destinationLat), lng: Number(this.selectedOpsBooking.destinationLng) };
    },
    selectedOpsDriverLoc() {
      if (!this.selectedOpsBooking || !this.selectedOpsBooking.driverId) return null;
      const drv = this.liveDrivers.find((d) => Number(d.driverId || d.driver_id) === Number(this.selectedOpsBooking.driverId));
      if (!drv) return null;
      return {
        lat: Number(drv.latitude),
        lng: Number(drv.longitude),
        heading: drv.heading,
        speed: drv.speed,
        updatedAt: drv.updatedAt,
      };
    },
    selectedOpsDriverInfo() {
      if (!this.selectedOpsBooking || !this.selectedOpsBooking.driverId) return null;
      return this.liveDrivers.find((d) => Number(d.driverId || d.driver_id) === Number(this.selectedOpsBooking.driverId)) || null;
    },
    activeSosList() {
      return (this.sosAlerts || []).filter((a) => a.status === 'ACTIVE');
    },
    activeSosCount() {
      return this.activeSosList.length;
    },
    filteredSosAlerts() {
      if (this.sosFilter === 'ACTIVE') return this.activeSosList;
      if (this.sosFilter === 'CLOSED') return (this.sosAlerts || []).filter((a) => a.status !== 'ACTIVE');
      return this.sosAlerts || [];
    },
    selectedSosMapPin() {
      if (!this.selectedSosAlert) return null;
      return {
        lat: Number(this.selectedSosAlert.pickupLat || this.selectedSosAlert.latitude),
        lng: Number(this.selectedSosAlert.pickupLng || this.selectedSosAlert.longitude),
      };
    },
    selectedSosDestPin() {
      if (!this.selectedSosAlert) return null;
      return {
        lat: Number(this.selectedSosAlert.destinationLat || this.selectedSosAlert.latitude),
        lng: Number(this.selectedSosAlert.destinationLng || this.selectedSosAlert.longitude),
      };
    },
    selectedSosDriverPin() {
      if (!this.selectedSosAlert) return null;
      return {
        lat: Number(this.selectedSosAlert.latitude),
        lng: Number(this.selectedSosAlert.longitude),
        updatedAt: this.selectedSosAlert.createdAt,
      };
    },
  },
  watch: {
    isAdminUser(val) {
      if (val) {
        this.loadOverview();
        this.loadSosAlerts();
      }
    },
  },
  mounted() {
    window.addEventListener('taxiapp:sos-alert', this.onRealtimeSosAlert);
    if (this.isAdminUser) {
      this.loadOverview();
      this.loadSosAlerts();
    } else {
      this.checkAdminStatus();
    }
  },
  beforeDestroy() {
    window.removeEventListener('taxiapp:sos-alert', this.onRealtimeSosAlert);
  },
  methods: {
    async checkAdminStatus() {
      try {
        this.adminStatus = await apiRequest('/auth/admin-status');
      } catch {
        this.adminStatus = { adminExists: true, passcodeConfigured: false };
      }
    },
    async signInAdmin() {
      this.authError = '';
      try {
        await this.$store.dispatch('signIn', { email: this.loginEmail, password: this.loginPassword });
      } catch (err) {
        this.authError = err.message || 'Sign in failed';
      }
    },
    async claimFirstAdmin() {
      this.authError = '';
      try {
        await this.$store.dispatch('claimAdmin', {
          fullName: this.claimName,
          email: this.claimEmail,
          password: this.claimPassword,
          passcode: this.claimPasscode,
        });
      } catch (err) {
        this.authError = err.message || 'Unable to initialize admin';
      }
    },
    barHeight(val) {
      if (!this.overview) return '8px';
      const max = Math.max(10, ...this.overview.chartSeries.map((c) => c.revenue));
      return `${Math.max(8, Math.round((val / max) * 120))}px`;
    },
    async selectSection(id) {
      this.activeSection = id;
      if (id === 'overview') await this.loadOverview();
      if (id === 'sos') await this.loadSosAlerts();
      if (id === 'customers') this.customers = (await apiRequest('/admin/customers')).data || [];
      if (id === 'drivers') this.drivers = (await apiRequest('/admin/drivers')).data || [];
      if (id === 'rides') this.bookings = (await apiRequest('/admin/bookings')).data || [];
      if (id === 'live') await this.refreshLiveOps();
      if (id === 'vehicles') this.vehicles = (await apiRequest('/admin/vehicles')).data || [];
      if (id === 'payments') this.payments = (await apiRequest('/admin/payments')).data || [];
      if (id === 'transactions') this.transactions = (await apiRequest('/admin/transactions')).data || [];
      if (id === 'promotions') this.promotions = (await apiRequest('/admin/promotions')).data || [];
      if (id === 'reviews') this.reviews = (await apiRequest('/admin/reviews')).data || [];
      if (id === 'settings') {
        const [setRes, logRes] = await Promise.all([
          apiRequest('/admin/settings'),
          apiRequest('/admin/audit-logs'),
        ]);
        this.settings = setRes;
        this.auditLogs = logRes.data || [];
      }
    },
    async loadSosAlerts() {
      try {
        const res = await apiRequest('/admin/sos-alerts');
        this.sosAlerts = (res && res.data) || [];
        if (this.selectedSosAlert) {
          const fresh = this.sosAlerts.find((a) => a.id === this.selectedSosAlert.id);
          this.selectedSosAlert = fresh || this.sosAlerts[0] || null;
        } else {
          this.selectedSosAlert = this.activeSosList[0] || this.sosAlerts[0] || null;
        }
      } catch (err) {
        console.error('Failed to load SOS alerts:', err);
      }
    },
    onRealtimeSosAlert() {
      if (this.isAdminUser) {
        this.loadSosAlerts();
      }
    },
    selectSosAlert(al) {
      this.selectedSosAlert = al;
      this.sosResolveNote = '';
    },
    openSosIncident(al) {
      this.activeSection = 'sos';
      if (al) this.selectedSosAlert = al;
      this.loadSosAlerts();
    },
    async resolveAdminSos(alertId, status) {
      this.resolvingSosId = alertId;
      try {
        await apiRequest(`/admin/sos-alerts/${alertId}/resolve`, {
          method: 'POST',
          body: { status, notes: this.sosResolveNote },
        });
        this.sosResolveNote = '';
        await this.loadSosAlerts();
        this.$store.dispatch('notification/pushToast', {
          title: 'SOS Incident Updated',
          message: `Incident #${alertId} marked as ${status.replace('_', ' ')}.`,
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Update Failed',
          message: err.message || 'Unable to resolve incident.',
          variant: 'error',
        });
      } finally {
        this.resolvingSosId = null;
      }
    },
    async refreshLiveOps() {
      const [, bookingsRes] = await Promise.all([
        this.$store.dispatch('booking/fetchDrivers'),
        apiRequest('/admin/bookings'),
      ]);
      this.bookings = (bookingsRes && bookingsRes.data) || [];
    },
    onSelectFleetDriver(driver) {
      if (!driver) return;
      const drvId = Number(driver.driverId || driver.id);
      this.selectedFleetDriverId = drvId;
      const activeMatch = this.activeOpsBookings.find((b) => Number(b.driverId) === drvId);
      if (activeMatch) {
        this.inspectOpsBooking(activeMatch);
      }
    },
    async inspectOpsBooking(booking) {
      this.selectedOpsBooking = booking;
      this.selectedOpsPolyline = '';
      if (booking.driverId) {
        this.selectedFleetDriverId = booking.driverId;
      }
      const route = await this.$store.dispatch('booking/fetchRoutePolyline', {
        pickupLat: booking.pickupLat,
        pickupLng: booking.pickupLng,
        destinationLat: booking.destinationLat,
        destinationLng: booking.destinationLng,
      });
      if (route && route.encodedPolyline) {
        this.selectedOpsPolyline = route.encodedPolyline;
      }
    },
    clearOpsOverlay() {
      this.selectedOpsBooking = null;
      this.selectedOpsPolyline = '';
    },
    async loadOverview() {
      const qs = new URLSearchParams();
      if (this.dateFrom) qs.set('from', this.dateFrom);
      if (this.dateTo) qs.set('to', this.dateTo);
      this.overview = await apiRequest(`/admin/overview?${qs.toString()}`);
    },
    async verifyDriver(id, verificationStatus) {
      await apiRequest(`/admin/drivers/${id}/verify`, {
        method: 'PATCH',
        body: { verificationStatus },
      });
      this.drivers = (await apiRequest('/admin/drivers')).data || [];
    },
    async adminCancelBooking(id) {
      await apiRequest(`/admin/bookings/${id}/cancel`, {
        method: 'PATCH',
        body: { reason: 'Cancelled by operations portal' },
      });
      this.bookings = (await apiRequest('/admin/bookings')).data || [];
    },
    async createPromo() {
      await apiRequest('/admin/promotions', { method: 'POST', body: this.promoForm });
      this.promoForm = { code: '', title: '', discountPercent: 15, maxDiscount: 10 };
      this.promotions = (await apiRequest('/admin/promotions')).data || [];
    },
    async togglePromo(pr) {
      await apiRequest(`/admin/promotions/${pr.id}`, {
        method: 'PATCH',
        body: { isActive: !pr.isActive },
      });
      this.promotions = (await apiRequest('/admin/promotions')).data || [];
    },
    async sendBroadcast() {
      const res = await apiRequest('/admin/notifications/broadcast', {
        method: 'POST',
        body: this.broadcast,
      });
      this.broadcast = { title: '', message: '', targetRole: 'all' };
      this.$store.dispatch('notification/pushToast', {
        title: 'Broadcast Sent',
        message: `Delivered to ${res.count} users.`,
        variant: 'success',
      });
    },
    async downloadCsvReport() {
      const res = await apiRequest('/admin/reports/export', { rawResponse: true });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'taxiapp-bookings-report.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
  },
};
</script>

<style scoped>
.tx-admin-layout {
  display: grid;
  grid-template-columns: 240px 1fr;
  min-height: calc(100vh - 68px);
}
.tx-admin-sidebar {
  background: var(--tx-surface);
  border-right: 1px solid var(--tx-border);
  padding: 18px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tx-side-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--tx-muted);
  font-size: 13.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.tx-side-btn:hover {
  color: var(--tx-text);
  background: var(--tx-surface-2);
}
.tx-side-btn.is-active {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
}
.tx-admin-main {
  padding: 24px 28px 60px;
  overflow-x: hidden;
}
.tx-admin-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.tx-chart-bars {
  height: 170px;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 10px;
  align-items: end;
}
.tx-bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.tx-bar-track {
  width: 100%;
  max-width: 34px;
  height: 120px;
  background: var(--tx-surface-2);
  border-radius: 8px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.tx-bar-fill {
  width: 100%;
  background: var(--tx-accent);
  border-radius: 6px 6px 0 0;
  transition: height 200ms ease;
}
.tx-kicker {
  font-family: var(--tx-font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--tx-accent-text);
  letter-spacing: 0.08em;
}
.tx-alert-err {
  background: rgba(255, 92, 104, 0.14);
  border: 1px solid rgba(255, 92, 104, 0.4);
  color: var(--tx-error);
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13.5px;
  margin-bottom: 14px;
}
.tx-ops-trip-btn {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid var(--tx-border);
  background: var(--tx-surface);
  color: var(--tx-text);
  cursor: pointer;
}
.tx-ops-trip-btn.is-selected {
  border-color: var(--tx-accent);
  background: var(--tx-accent-soft);
}
.tx-ops-trip-btn.is-sos-active {
  border-color: var(--tx-error-border);
  background: var(--tx-error-soft);
}
.tx-sos-count-badge {
  background: var(--tx-error);
  color: #FFFFFF;
  font-size: 11px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 999px;
}
.tx-admin-sos-banner {
  background: #B91C1C;
  color: #FFFFFF;
  border-radius: 14px;
  padding: 12px 16px;
  margin-bottom: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  box-shadow: 0 8px 24px rgba(185, 28, 28, 0.35);
}
@media (max-width: 900px) {
  .tx-admin-layout { grid-template-columns: 1fr; }
  .tx-admin-sidebar {
    flex-direction: row;
    overflow-x: auto;
    border-right: none;
    border-bottom: 1px solid var(--tx-border);
  }
  .tx-side-btn { white-space: nowrap; }
}
</style>
