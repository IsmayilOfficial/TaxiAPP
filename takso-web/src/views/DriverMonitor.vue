<template>
  <div class="tx-container tx-page">
    <div v-if="loading && !dash" class="tx-skeleton" style="height: 320px;"></div>

    <template v-else-if="dash">
      <!-- Driver Header & Persistent Availability -->
      <div class="tx-drv-head">
        <div>
          <div class="tx-kicker">
            DRIVER CONSOLE · {{ dash.profile.verificationStatus.toUpperCase() }}
          </div>
          <h1 style="font-size: 28px; margin: 4px 0 2px;">{{ userName }}</h1>
          <div class="tx-muted" style="font-size: 13.5px;">
            <span v-if="dash.vehicle">
              {{ dash.vehicle.make }} {{ dash.vehicle.model }} · {{ dash.vehicle.plateNumber }} ({{ dash.vehicle.category }})
            </span>
            <span v-else>No active vehicle configured</span>
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <button
            type="button"
            class="tx-btn tx-btn-sm"
            :class="gpsStreaming ? 'tx-btn-primary' : 'tx-btn-secondary'"
            @click="toggleLiveGpsStream"
          >
            <i class="material-icons" style="font-size: 16px;">{{ gpsStreaming ? 'sensors' : 'gps_fixed' }}</i>
            {{ gpsStreaming ? 'Streaming Live GPS' : 'Live GPS Stream' }}
          </button>

          <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="syncBrowserGps">
            <i class="material-icons" style="font-size: 16px;">my_location</i>
            Sync GPS
          </button>

          <select
            :value="dash.profile.availabilityStatus"
            class="tx-select"
            style="width: auto; min-width: 150px;"
            @change="changeAvailability($event.target.value)"
          >
            <option value="Available">Available</option>
            <option value="Busy">Busy</option>
            <option value="Off-duty">Off-duty</option>
            <option value="Invisible">Invisible</option>
          </select>
        </div>
      </div>

      <div v-if="dash.profile.verificationStatus !== 'verified'" class="tx-card" style="margin-bottom: 18px; border-color: var(--tx-warning);">
        <strong>Verification Pending:</strong>
        <span class="tx-muted" style="margin-left: 6px; font-size: 13.5px;">
          Your license ({{ dash.profile.licenseNumber }}) is awaiting operations verification before automated dispatch assigns new riders.
        </span>
      </div>

      <!-- Sub-navigation Tabs -->
      <div class="tx-tabs">
        <button type="button" class="tx-tab" :class="{ 'is-active': activeTab === 'dispatch' }" @click="activeTab = 'dispatch'">
          Dispatch &amp; Active Ride
        </button>
        <button type="button" class="tx-tab" :class="{ 'is-active': activeTab === 'earnings' }" @click="openEarnings">
          Earnings &amp; Payouts
        </button>
        <button type="button" class="tx-tab" :class="{ 'is-active': activeTab === 'profile' }" @click="activeTab = 'profile'">
          Driver &amp; Vehicle Profile
        </button>
      </div>

      <!-- TAB 1: DISPATCH & ACTIVE RIDE -->
      <div v-if="activeTab === 'dispatch'">
        <!-- KPI Cards -->
        <div class="tx-grid-4" style="margin-bottom: 20px;">
          <div class="tx-card">
            <div class="tx-label">Today's Payout</div>
            <div class="tx-num" style="font-size: 26px; font-weight: 700; color: var(--tx-accent-text);">
              €{{ Number(dash.stats.todayEarnings).toFixed(2) }}
            </div>
          </div>
          <div class="tx-card">
            <div class="tx-label">Weekly Payout</div>
            <div class="tx-num" style="font-size: 26px; font-weight: 700;">
              €{{ Number(dash.stats.weeklyEarnings).toFixed(2) }}
            </div>
          </div>
          <div class="tx-card">
            <div class="tx-label">Completed Rides</div>
            <div class="tx-num" style="font-size: 26px; font-weight: 700;">
              {{ dash.stats.completedRides }}
            </div>
          </div>
          <div class="tx-card">
            <div class="tx-label">Driver Rating</div>
            <div class="tx-num" style="font-size: 26px; font-weight: 700;">
              {{ Number(dash.stats.averageRating).toFixed(2) }} ★
            </div>
            <div class="tx-muted" style="font-size: 12px;">Acceptance {{ dash.stats.acceptanceRate }}%</div>
          </div>
        </div>

        <div class="tx-grid-2">
          <!-- Left: Incoming Requests + Active Ride Controls -->
          <div style="display: flex; flex-direction: column; gap: 18px;">
            <!-- Incoming Ride Requests -->
            <div class="tx-card">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <h3 style="margin: 0; font-size: 18px;">Incoming Requests</h3>
                <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="refreshAll">Refresh</button>
              </div>

              <div v-if="dash.incomingRequests.length === 0" class="tx-empty">
                No incoming requests in queue. Keep status set to <strong>Available</strong> to receive rides.
              </div>
              <div v-else style="display: flex; flex-direction: column; gap: 12px;">
                <div v-for="req in dash.incomingRequests" :key="req.id" class="tx-surface-sub" style="padding: 16px;">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span class="tx-mono" style="color: var(--tx-accent-text); font-weight: 700;">
                      {{ req.bookingCode }} · {{ req.vehicleCategory }}
                    </span>
                    <span class="tx-num" style="font-weight: 700;">
                      Fare €{{ Number(req.estimatedFare).toFixed(2) }}
                    </span>
                  </div>
                  <div style="margin-top: 8px; font-size: 14px;">
                    <strong>Pickup:</strong> {{ req.pickupAddress }}
                  </div>
                  <div style="margin-top: 4px; font-size: 14px;">
                    <strong>Drop-off:</strong> {{ req.destinationAddress }}
                  </div>
                  <div class="tx-muted" style="font-size: 12.5px; margin-top: 6px;">
                    Rider: {{ req.customerName }} · {{ req.distanceText }} · {{ req.durationText }} · {{ (req.paymentMethod || 'wallet').toUpperCase() }}
                  </div>
                  <div style="display: flex; gap: 10px; margin-top: 12px;">
                    <button type="button" class="tx-btn tx-btn-primary tx-btn-sm" @click="acceptReq(req.id)">
                      Accept Dispatch
                    </button>
                    <button type="button" class="tx-btn tx-btn-danger tx-btn-sm" @click="rejectReq(req.id)">
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Active Ride Lifecycle Manager -->
            <div class="tx-card">
              <h3 style="margin: 0 0 12px; font-size: 18px;">Active Trip Management</h3>
              <div v-if="!dash.activeRide" class="tx-empty">
                No active ride right now. Accept an incoming dispatch to manage trip stages.
              </div>
              <div v-else>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                  <span class="tx-mono" style="font-weight: 700;">{{ dash.activeRide.bookingCode }}</span>
                  <span class="tx-status-tag tx-status-tag--accent">
                    {{ dash.activeRide.status.replace(/_/g, ' ') }}
                  </span>
                </div>
                <div class="tx-surface-sub" style="padding: 14px; font-size: 13.5px;">
                  <div><strong>Rider:</strong> {{ dash.activeRide.customerName }} ({{ dash.activeRide.customerPhone || 'No phone' }})</div>
                  <div style="margin-top: 4px;"><strong>Pickup:</strong> {{ dash.activeRide.pickupAddress }}</div>
                  <div style="margin-top: 4px;"><strong>Destination:</strong> {{ dash.activeRide.destinationAddress }}</div>
                  <div v-if="dash.activeRide.rideInstructions" style="margin-top: 4px;">
                    <strong>Note:</strong> {{ dash.activeRide.rideInstructions }}
                  </div>
                  <div class="tx-mono" style="margin-top: 8px; color: var(--tx-accent-text);">
                    Est. Fare €{{ Number(dash.activeRide.estimatedFare).toFixed(2) }} · Net Share (85%) €{{ (Number(dash.activeRide.estimatedFare) * 0.85).toFixed(2) }} · {{ (dash.activeRide.paymentMethod || 'wallet').toUpperCase() }}
                  </div>
                </div>

                <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px;">
                  <button
                    v-if="dash.activeRide.status === 'ACCEPTED'"
                    type="button"
                    class="tx-btn tx-btn-primary"
                    @click="advanceStatus(dash.activeRide.id, 'DRIVER_ARRIVING')"
                  >
                    En Route to Pickup
                  </button>
                  <button
                    v-if="dash.activeRide.status === 'DRIVER_ARRIVING'"
                    type="button"
                    class="tx-btn tx-btn-primary"
                    @click="advanceStatus(dash.activeRide.id, 'DRIVER_ARRIVED')"
                  >
                    Arrived at Pickup
                  </button>
                  <button
                    v-if="dash.activeRide.status === 'DRIVER_ARRIVED'"
                    type="button"
                    class="tx-btn tx-btn-primary"
                    @click="advanceStatus(dash.activeRide.id, 'IN_PROGRESS')"
                  >
                    Start Trip
                  </button>
                  <button
                    v-if="dash.activeRide.status === 'IN_PROGRESS'"
                    type="button"
                    class="tx-btn tx-btn-primary"
                    :disabled="completingRideId === dash.activeRide.id"
                    @click="completeActiveRide(dash.activeRide.id)"
                  >
                    {{
                      completingRideId === dash.activeRide.id
                        ? 'Completing...'
                        : dash.activeRide.paymentMethod === 'cash'
                          ? 'Complete Trip & Confirm Cash'
                          : 'Complete & Settle Fare'
                    }}
                  </button>
                  <button
                    type="button"
                    class="tx-btn tx-btn-secondary tx-btn-sm"
                    @click="driverChatOpen = true"
                  >
                    <i class="material-icons" style="font-size: 15px;">chat</i>
                    Chat
                  </button>
                  <button
                    type="button"
                    class="tx-btn tx-btn-danger tx-btn-sm"
                    @click="driverSosOpen = true"
                  >
                    <i class="material-icons" style="font-size: 15px;">emergency</i>
                    SOS
                  </button>
                  <button
                    v-if="['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED'].includes(dash.activeRide.status)"
                    type="button"
                    class="tx-btn tx-btn-danger tx-btn-sm"
                    @click="advanceStatus(dash.activeRide.id, 'CANCELLED')"
                  >
                    Cancel
                  </button>
                </div>
                <div v-if="dash.activeRide.status !== 'IN_PROGRESS'" class="tx-muted" style="font-size: 12px; margin-top: 8px;">
                  Progress the ride to <strong>In Progress</strong> upon passenger pickup before completing and settling the fare.
                </div>
              </div>
            </div>

            <!-- Audited Cash-Collection Confirmation Queue -->
            <div class="tx-card" v-if="dash.pendingCashConfirmations && dash.pendingCashConfirmations.length > 0" style="border-color: var(--tx-warning);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <div>
                  <div class="tx-kicker" style="color: var(--tx-warning);">AUDITED SETTLEMENT REQUIRED</div>
                  <h3 style="margin: 2px 0 0; font-size: 18px;">Pending Cash Confirmations ({{ dash.pendingCashConfirmations.length }})</h3>
                </div>
              </div>
              <p class="tx-muted" style="font-size: 12.5px; margin: 0 0 12px;">
                Completed cash rides remain pending in the platform ledger until you attest that physical cash was received from the rider.
              </p>
              <div style="display: flex; flex-direction: column; gap: 10px;">
                <div v-for="c in dash.pendingCashConfirmations" :key="c.id" class="tx-surface-sub" style="padding: 14px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <span class="tx-mono" style="font-weight: 700;">{{ c.bookingCode }}</span>
                      <span class="tx-muted" style="margin-left: 6px; font-size: 13px;">{{ c.customerName || 'Rider' }}</span>
                    </div>
                    <span class="tx-status-tag tx-status-tag--warning tx-num">
                      €{{ Number(c.finalFare || c.estimatedFare).toFixed(2) }} CASH DUE
                    </span>
                  </div>
                  <div class="tx-muted" style="font-size: 12.5px; margin-top: 6px;">
                    {{ c.pickupAddress }} → {{ c.destinationAddress }}
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap;">
                    <span class="tx-mono tx-muted" style="font-size: 12px;">
                      85% Net Share: €{{ (Number(c.finalFare || c.estimatedFare) * 0.85).toFixed(2) }}
                    </span>
                    <button
                      type="button"
                      class="tx-btn tx-btn-primary tx-btn-sm"
                      :disabled="confirmingCashId === c.id"
                      @click="openCashConfirmModal(c)"
                    >
                      <i class="material-icons" style="font-size: 15px;">verified_user</i>
                      Review &amp; Confirm Cash
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Post-Ride Passenger Feedback Queue -->
            <div v-if="dash.pendingPassengerRatings && dash.pendingPassengerRatings.length > 0" class="tx-card">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <div>
                  <div class="tx-kicker">POST-RIDE FEEDBACK</div>
                  <h3 style="margin: 2px 0 0; font-size: 18px;">Rate Recent Passengers ({{ dash.pendingPassengerRatings.length }})</h3>
                </div>
              </div>
              <p class="tx-muted" style="font-size: 12.5px; margin: 0 0 12px;">
                Share quick feedback on pickup accuracy and rider courtesy for recently completed trips.
              </p>
              <div style="display: flex; flex-direction: column; gap: 10px;">
                <div v-for="r in dash.pendingPassengerRatings" :key="r.id" class="tx-surface-sub" style="padding: 13px 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
                  <div style="min-width: 0; flex: 1;">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <span class="tx-mono" style="font-weight: 700;">{{ r.bookingCode }}</span>
                      <span aria-hidden="true" class="tx-muted">·</span>
                      <span style="font-weight: 600;">{{ r.customerName || 'Rider' }}</span>
                      <span class="tx-mono tx-muted" style="font-size: 12px;">★ {{ Number(r.customerAverageRating || 5).toFixed(2) }}</span>
                    </div>
                    <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">
                      {{ r.pickupAddress }} → {{ r.destinationAddress }}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="tx-btn tx-btn-secondary tx-btn-sm"
                    @click="openPassengerFeedback(r)"
                  >
                    <i class="material-icons" style="font-size: 15px;">star_rate</i>
                    Rate Rider
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Driver Navigation Map -->
          <div class="tx-card" style="padding: 12px;">
            <interactive-route-map
              mode="tracking"
              :pickup="mapPickup"
              :destination="mapDest"
              :driver-location="driverMapLocation"
              :driver-info="driverMapInfo"
              :encoded-polyline="routePolyline"
              :trip-status="activeMapTrip ? activeMapTrip.status : ''"
              :estimated-duration-seconds="Number(activeMapTrip ? activeMapTrip.durationSeconds || 0 : 0)"
              :estimated-distance-meters="Number(activeMapTrip ? activeMapTrip.distanceMeters || 0 : 0)"
              :live-telemetry="gpsStreaming"
              height="480px"
            />
            <div class="tx-muted" style="font-size: 12px; padding: 10px 6px 2px; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
              <span>
                Current driver coordinates: <span class="tx-mono">{{ Number(driverMapLocation.lat).toFixed(4) }}, {{ Number(driverMapLocation.lng).toFixed(4) }}</span>
              </span>
              <span v-if="gpsStreaming" class="tx-mono" style="color: var(--tx-accent-text);">● Broadcasting GPS telemetry</span>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 2: EARNINGS & PAYOUTS -->
      <div v-if="activeTab === 'earnings'">
        <div v-if="!earnings" class="tx-skeleton" style="height: 220px;"></div>
        <template v-else>
          <div class="tx-grid-4" style="margin-bottom: 20px;">
            <div class="tx-card">
              <div class="tx-label">Wallet Balance</div>
              <div class="tx-num" style="font-size: 28px; font-weight: 700; color: var(--tx-accent-text);">
                €{{ Number(earnings.walletBalance).toFixed(2) }}
              </div>
              <div class="tx-muted" style="font-size: 12px;">85% net share per completed trip</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">Today ({{ earnings.daily.rides }} rides)</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">€{{ earnings.daily.netPayout.toFixed(2) }}</div>
              <div class="tx-muted" style="font-size: 12px;">Commission: €{{ earnings.daily.commission.toFixed(2) }}</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">Last 7 Days ({{ earnings.weekly.rides }} rides)</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">€{{ earnings.weekly.netPayout.toFixed(2) }}</div>
              <div class="tx-muted" style="font-size: 12px;">Gross: €{{ earnings.weekly.gross.toFixed(2) }}</div>
            </div>
            <div class="tx-card">
              <div class="tx-label">This Month ({{ earnings.monthly.rides }} rides)</div>
              <div class="tx-num" style="font-size: 26px; font-weight: 700;">€{{ earnings.monthly.netPayout.toFixed(2) }}</div>
              <div class="tx-muted" style="font-size: 12px;">Commission (15%): €{{ earnings.monthly.commission.toFixed(2) }}</div>
            </div>
          </div>

          <!-- Shift Cash vs Wallet & Withdrawn Summary -->
          <div v-if="earnings.summary" class="tx-card" style="margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px;">
              <div>
                <div class="tx-kicker">SHIFT PERFORMANCE TELEMETRY</div>
                <h3 style="margin: 2px 0 0; font-size: 17px;">Completed Trips Breakdown ({{ earnings.summary.totalRides }} rides)</h3>
              </div>
              <span class="tx-mono tx-muted" style="font-size: 12.5px;">
                Total Gross Fares: €{{ Number(earnings.summary.totalGross || 0).toFixed(2) }}
              </span>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 12px;">
              <div class="tx-surface-sub" style="padding: 12px 14px;">
                <div class="tx-label">Wallet Fares</div>
                <div class="tx-num" style="font-size: 20px; font-weight: 700;">
                  €{{ Number(earnings.summary.walletFares || 0).toFixed(2) }}
                </div>
              </div>
              <div class="tx-surface-sub" style="padding: 12px 14px;">
                <div class="tx-label">Cash Collected</div>
                <div class="tx-num" style="font-size: 20px; font-weight: 700;">
                  €{{ Number(earnings.summary.cashCollected || 0).toFixed(2) }}
                </div>
              </div>
              <div class="tx-surface-sub" style="padding: 12px 14px;">
                <div class="tx-label">Platform Fee (15%)</div>
                <div class="tx-num" style="font-size: 20px; font-weight: 700;">
                  €{{ Number(earnings.summary.platformCommission || 0).toFixed(2) }}
                </div>
              </div>
              <div class="tx-surface-sub" style="padding: 12px 14px;">
                <div class="tx-label">Passenger Tips (100%)</div>
                <div class="tx-num" style="font-size: 20px; font-weight: 700; color: var(--tx-success);">
                  €{{ Number(earnings.summary.totalTips || 0).toFixed(2) }}
                </div>
              </div>
              <div class="tx-surface-sub" style="padding: 12px 14px;">
                <div class="tx-label">Total Withdrawn</div>
                <div class="tx-num" style="font-size: 20px; font-weight: 700; color: var(--tx-accent-text);">
                  €{{ Number(earnings.summary.totalWithdrawn || 0).toFixed(2) }}
                </div>
              </div>
            </div>
          </div>

          <!-- Passenger Compliment Badges Recognition -->
          <div class="tx-card" style="margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px;">
              <div>
                <div class="tx-kicker">RIDER RECOGNITION</div>
                <h3 style="margin: 2px 0 0; font-size: 17px;">Driver Compliment Badges</h3>
              </div>
              <span class="tx-mono tx-muted" style="font-size: 12px;">Earned from completed trip reviews</span>
            </div>
            <div class="tx-grid-3">
              <div
                v-for="badge in complimentBadges"
                :key="badge.id"
                class="tx-surface-sub"
                style="padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px;"
              >
                <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                  <span
                    style="width: 34px; height: 34px; border-radius: 10px; background: var(--tx-accent-soft); color: var(--tx-accent-text); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;"
                  >
                    <i class="material-icons" style="font-size: 18px;">{{ badge.icon }}</i>
                  </span>
                  <div style="min-width: 0;">
                    <div style="font-weight: 700; font-size: 13px;">{{ badge.label }}</div>
                    <div class="tx-muted" style="font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{{ badge.hint }}</div>
                  </div>
                </div>
                <span class="tx-status-tag tx-status-tag--accent tx-num">
                  {{ Number((earnings.complimentCounts && earnings.complimentCounts[badge.id]) || 0) }}
                </span>
              </div>
            </div>
          </div>

          <!-- IBAN Payout Withdrawal Form + History -->
          <div class="tx-grid-2" style="margin-bottom: 20px;">
            <div class="tx-card">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 12px;">
                <div>
                  <div class="tx-kicker">BANK SETTLEMENT</div>
                  <h3 style="margin: 2px 0 0; font-size: 18px;">Withdraw to IBAN</h3>
                </div>
                <span class="tx-status-tag tx-status-tag--accent tx-num">
                  Avail €{{ Number(earnings.walletBalance || 0).toFixed(2) }}
                </span>
              </div>
              <p class="tx-muted" style="font-size: 12.5px; margin: 0 0 14px;">
                Transfer available driver wallet funds directly to your verified SEPA IBAN account. Minimum withdrawal is €1.00.
              </p>

              <form @submit.prevent="submitPayout" style="display: flex; flex-direction: column; gap: 12px;">
                <div>
                  <label class="tx-label">Destination IBAN</label>
                  <input
                    v-model.trim="payoutForm.bankAccount"
                    type="text"
                    class="tx-input tx-mono"
                    placeholder="EE382200221020145685"
                    autocomplete="off"
                    required
                  />
                </div>
                <div>
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <label class="tx-label" style="margin: 0;">Withdrawal Amount (EUR)</label>
                    <button
                      type="button"
                      class="tx-btn tx-btn-ghost tx-btn-sm"
                      style="padding: 2px 8px; font-size: 11px;"
                      :disabled="Number(earnings.walletBalance || 0) < 1"
                      @click="setMaxPayout"
                    >
                      Use Max (€{{ Number(earnings.walletBalance || 0).toFixed(2) }})
                    </button>
                  </div>
                  <input
                    v-model="payoutForm.amount"
                    type="number"
                    min="1"
                    step="0.01"
                    class="tx-input tx-num"
                    placeholder="25.00"
                    required
                  />
                </div>

                <div v-if="payoutError" class="tx-modal-error" style="margin-top: 0;">
                  <i class="material-icons" style="font-size: 16px;">error_outline</i>
                  <span>{{ payoutError }}</span>
                </div>

                <button
                  type="submit"
                  class="tx-btn tx-btn-primary"
                  :disabled="submittingPayout || Number(earnings.walletBalance || 0) < 1"
                  style="align-self: flex-start;"
                >
                  <i class="material-icons" style="font-size: 17px;">account_balance</i>
                  {{ submittingPayout ? 'Processing Transfer...' : 'Request IBAN Payout' }}
                </button>
              </form>
            </div>

            <div class="tx-card">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <div>
                  <div class="tx-kicker">TRANSFER ARCHIVE</div>
                  <h3 style="margin: 2px 0 0; font-size: 18px;">IBAN Payout History</h3>
                </div>
                <span class="tx-mono tx-muted" style="font-size: 12px;">
                  {{ (earnings.payouts || []).length }} transfer{{ (earnings.payouts || []).length === 1 ? '' : 's' }}
                </span>
              </div>

              <div v-if="!earnings.payouts || earnings.payouts.length === 0" class="tx-empty">
                No IBAN withdrawals requested yet.
              </div>
              <div v-else class="tx-table-wrap">
                <table class="tx-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>IBAN</th>
                      <th>Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="p in earnings.payouts" :key="p.id">
                      <td>
                        <div class="tx-mono" style="font-weight: 700; font-size: 12px;">{{ p.payoutRef }}</div>
                        <div class="tx-muted" style="font-size: 11px;">{{ new Date(p.processedAt || p.createdAt).toLocaleDateString() }}</div>
                      </td>
                      <td class="tx-mono" style="font-size: 12px;">{{ maskIban(p.bankAccount) }}</td>
                      <td class="tx-num" style="font-weight: 700;">€{{ Number(p.amount || 0).toFixed(2) }}</td>
                      <td>
                        <span class="tx-status-tag tx-status-tag--success">
                          {{ (p.status || 'processed').toUpperCase() }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="tx-card">
            <h3 style="margin: 0 0 14px;">Payout &amp; Settlement Ledger</h3>
            <div v-if="earnings.transactions.length === 0" class="tx-empty">No payout transactions recorded yet.</div>
            <div v-else class="tx-table-wrap">
              <table class="tx-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Settlement</th>
                    <th>Description</th>
                    <th>Platform Fee (15%)</th>
                    <th>Driver Impact</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="tx in earnings.transactions" :key="tx.id">
                    <td class="tx-mono" style="font-size: 12px;">{{ new Date(tx.createdAt).toLocaleString() }}</td>
                    <td>
                      <span
                        class="tx-status-tag"
                        :class="
                          tx.type === 'payout'
                            ? 'tx-status-tag--accent'
                            : tx.type === 'driver_cash_collected'
                              ? 'tx-status-tag--warning'
                              : 'tx-status-tag--success'
                        "
                      >
                        {{
                          tx.type === 'payout'
                            ? 'IBAN Withdrawal'
                            : tx.type === 'driver_tip'
                              ? 'Passenger Tip'
                              : tx.type === 'driver_cash_collected'
                                ? 'Cash Confirmed'
                                : 'Wallet Earning'
                        }}
                      </span>
                    </td>
                    <td>{{ tx.description }}</td>
                    <td class="tx-num tx-muted">€{{ Number(tx.platformCommission).toFixed(2) }}</td>
                    <td
                      class="tx-num"
                      :style="{
                        fontWeight: 700,
                        color: tx.type === 'payout' ? 'var(--tx-text)' : 'var(--tx-success)'
                      }"
                    >
                      {{ tx.type === 'payout' ? `-€${Math.abs(Number(tx.driverPayout)).toFixed(2)}` : `+€${Number(tx.driverPayout).toFixed(2)}` }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </div>

      <!-- TAB 3: DRIVER & VEHICLE PROFILE -->
      <div v-if="activeTab === 'profile'" class="tx-grid-2">
        <div class="tx-card">
          <h3 style="margin: 0 0 14px;">Driver Information</h3>
          <form @submit.prevent="saveDriverProfile" style="display: flex; flex-direction: column; gap: 12px;">
            <div>
              <label class="tx-label">Full Name</label>
              <input v-model.trim="driverForm.fullName" type="text" class="tx-input" required />
            </div>
            <div>
              <label class="tx-label">Mobile Number</label>
              <input v-model.trim="driverForm.mobileNumber" type="tel" class="tx-input" />
            </div>
            <div>
              <label class="tx-label">License Number</label>
              <input v-model.trim="driverForm.licenseNumber" type="text" class="tx-input" required />
            </div>
            <button type="submit" class="tx-btn tx-btn-primary" style="align-self: flex-start;">Save Driver Info</button>
          </form>
        </div>

        <div class="tx-card">
          <h3 style="margin: 0 0 14px;">Active Vehicle</h3>
          <form @submit.prevent="saveVehicle" style="display: flex; flex-direction: column; gap: 12px;">
            <div class="tx-grid-2">
              <div>
                <label class="tx-label">Make</label>
                <input v-model.trim="vehicleForm.make" type="text" class="tx-input" required />
              </div>
              <div>
                <label class="tx-label">Model</label>
                <input v-model.trim="vehicleForm.model" type="text" class="tx-input" required />
              </div>
            </div>
            <div class="tx-grid-3">
              <div>
                <label class="tx-label">Plate Number</label>
                <input v-model.trim="vehicleForm.plateNumber" type="text" class="tx-input" required />
              </div>
              <div>
                <label class="tx-label">Year</label>
                <input v-model.number="vehicleForm.year" type="number" class="tx-input" />
              </div>
              <div>
                <label class="tx-label">Color</label>
                <input v-model.trim="vehicleForm.color" type="text" class="tx-input" />
              </div>
            </div>
            <div>
              <label class="tx-label">Fleet Category</label>
              <select v-model="vehicleForm.category" class="tx-select">
                <option value="Economy">Economy</option>
                <option value="Comfort">Comfort</option>
                <option value="Business">Business</option>
                <option value="Premium">Premium</option>
                <option value="XL">XL (6 Seats)</option>
              </select>
            </div>
            <button type="submit" class="tx-btn tx-btn-primary" style="align-self: flex-start;">Save Vehicle</button>
          </form>
        </div>
      </div>
    </template>

    <!-- Audited Cash-Collection Confirmation Modal -->
    <div v-if="cashModalBooking" class="tx-modal-backdrop" @click.self="closeCashConfirmModal">
      <div class="tx-modal" role="dialog" aria-modal="true" aria-labelledby="cash-modal-title">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
          <div>
            <div class="tx-kicker" style="color: var(--tx-warning);">AUDITED CASH SETTLEMENT</div>
            <h2 id="cash-modal-title" style="margin: 4px 0 0; font-size: 22px;">Confirm Cash Collection</h2>
          </div>
          <button
            type="button"
            class="tx-btn tx-btn-ghost tx-btn-sm"
            :disabled="confirmingCashId === cashModalBooking.id"
            aria-label="Close modal"
            @click="closeCashConfirmModal"
          >
            <i class="material-icons" style="font-size: 18px;">close</i>
          </button>
        </div>

        <div class="tx-surface-sub" style="padding: 14px; margin-top: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span class="tx-mono" style="font-weight: 700; color: var(--tx-accent-text);">
              {{ cashModalBooking.bookingCode }}
            </span>
            <span class="tx-status-tag tx-status-tag--warning">
              CASH PENDING
            </span>
          </div>
          <div style="font-size: 13.5px; margin-top: 8px;">
            <strong>Rider:</strong> {{ cashModalBooking.customerName || 'Rider' }}
            <span v-if="cashModalBooking.customerPhone" class="tx-muted">({{ cashModalBooking.customerPhone }})</span>
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">
            {{ cashModalBooking.pickupAddress }} → {{ cashModalBooking.destinationAddress }}
          </div>
        </div>

        <div class="tx-cash-breakdown" style="margin-top: 14px;">
          <div class="tx-cash-breakdown-item">
            <span class="tx-label" style="margin-bottom: 4px;">Cash Due (100%)</span>
            <span class="tx-num" style="font-size: 20px; font-weight: 700; color: var(--tx-accent-text);">
              €{{ cashModalAmounts.total.toFixed(2) }}
            </span>
          </div>
          <div class="tx-cash-breakdown-item">
            <span class="tx-label" style="margin-bottom: 4px;">Platform Fee (15%)</span>
            <span class="tx-num tx-muted" style="font-size: 17px; font-weight: 700;">
              -€{{ cashModalAmounts.commission.toFixed(2) }}
            </span>
          </div>
          <div class="tx-cash-breakdown-item">
            <span class="tx-label" style="margin-bottom: 4px;">Your Net Share (85%)</span>
            <span class="tx-num" style="font-size: 20px; font-weight: 700; color: var(--tx-success);">
              €{{ cashModalAmounts.driverShare.toFixed(2) }}
            </span>
          </div>
        </div>

        <div style="margin-top: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <label for="cash-receipt-note" class="tx-label" style="margin-bottom: 0;">Receipt Verification Note (Optional)</label>
            <span class="tx-mono tx-muted" style="font-size: 11px;">{{ cashModalNote.length }}/240</span>
          </div>
          <input
            id="cash-receipt-note"
            v-model.trim="cashModalNote"
            type="text"
            maxlength="240"
            class="tx-input"
            style="margin-top: 6px;"
            placeholder="e.g., Exact cash received at drop-off..."
          />
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px;">
            <button
              v-for="preset in cashNotePresets"
              :key="preset"
              type="button"
              class="tx-btn tx-btn-ghost tx-btn-sm"
              @click="applyCashNotePreset(preset)"
            >
              {{ preset }}
            </button>
          </div>
        </div>

        <label class="tx-attest-box" :class="{ 'is-checked': cashModalAttested }">
          <input v-model="cashModalAttested" type="checkbox" class="tx-attest-checkbox" />
          <span style="font-size: 13px; line-height: 1.45;">
            I confirm I physically received
            <strong class="tx-num">€{{ cashModalAmounts.total.toFixed(2) }}</strong>
            in cash from <strong>{{ cashModalBooking.customerName || 'the rider' }}</strong>
            for trip <span class="tx-mono">{{ cashModalBooking.bookingCode }}</span>.
            This confirmation is permanently logged in the settlement audit trail.
          </span>
        </label>

        <div v-if="cashModalError" class="tx-modal-error" role="alert">
          <i class="material-icons" style="font-size: 18px;">error_outline</i>
          <span>{{ cashModalError }}</span>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; margin-top: 18px;">
          <button
            type="button"
            class="tx-btn tx-btn-ghost"
            :disabled="confirmingCashId === cashModalBooking.id"
            @click="closeCashConfirmModal"
          >
            Confirm Later
          </button>
          <button
            type="button"
            class="tx-btn tx-btn-primary"
            :disabled="!cashModalAttested || confirmingCashId === cashModalBooking.id"
            @click="submitCashConfirmation"
          >
            <i class="material-icons" style="font-size: 17px;">verified</i>
            {{
              confirmingCashId === cashModalBooking.id
                ? 'Recording Audit...'
                : `Confirm €${cashModalAmounts.total.toFixed(2)} Collected`
            }}
          </button>
        </div>
      </div>
    </div>

    <!-- Post-Ride Passenger Rating & Feedback Modal -->
    <post-ride-feedback-modal
      :visible="Boolean(feedbackBooking)"
      :booking="feedbackBooking"
      role="driver"
      @close="feedbackBooking = null"
      @submitted="onFeedbackSubmitted"
    />

    <!-- SOS Emergency Modal -->
    <sos-emergency-modal
      :visible="driverSosOpen"
      :booking="dash ? dash.activeRide : null"
      :live-coords="liveCoords"
      @close="driverSosOpen = false"
    />

    <!-- In-App Trip Chat Modal -->
    <chat-modal
      v-if="dash && dash.activeRide"
      v-model="driverChatOpen"
      :booking-id="dash.activeRide.id"
      :peer-name="dash.activeRide.customerName || 'Rider'"
      :current-user="$store.getters.userProfile || { id: dash.profile ? dash.profile.userId : 0 }"
    />
  </div>
</template>

<script>
import InteractiveRouteMap from '../components/InteractiveRouteMap.vue';
import PostRideFeedbackModal from '../components/PostRideFeedbackModal.vue';
import SosEmergencyModal from '../components/SosEmergencyModal.vue';
import ChatModal from '../components/ChatModal.vue';
import { DRIVER_COMPLIMENT_BADGES } from '../constants/compliments';

export default {
  name: 'DriverMonitorPage',
  components: { InteractiveRouteMap, PostRideFeedbackModal, SosEmergencyModal, ChatModal },
  data() {
    return {
      activeTab: 'dispatch',
      completingRideId: null,
      confirmingCashId: null,
      driverSosOpen: false,
      driverChatOpen: false,
      cashModalBooking: null,
      cashModalNote: '',
      cashModalAttested: false,
      cashModalError: '',
      cashNotePresets: ['Exact cash received', 'Change provided', 'Rider receipt confirmed'],
      feedbackBooking: null,
      payoutForm: { bankAccount: '', amount: '' },
      submittingPayout: false,
      payoutError: '',
      routePolyline: '',
      lastRouteKey: '',
      gpsStreaming: false,
      gpsWatchId: null,
      lastGpsSentAt: 0,
      liveCoords: null,
      driverForm: { fullName: '', mobileNumber: '', licenseNumber: '' },
      vehicleForm: { make: '', model: '', plateNumber: '', year: 2024, color: '', category: 'Economy' },
      complimentBadges: DRIVER_COMPLIMENT_BADGES,
    };
  },
  computed: {
    dash() {
      return this.$store.getters['driver/dashboard'];
    },
    earnings() {
      return this.$store.getters['driver/earnings'];
    },
    loading() {
      return this.$store.state.driver.loading;
    },
    userName() {
      return this.$store.getters.user || 'Driver';
    },
    activeMapTrip() {
      return this.dash && (this.dash.activeRide || (this.dash.incomingRequests && this.dash.incomingRequests[0]) || null);
    },
    mapPickup() {
      if (this.activeMapTrip) {
        return { lat: this.activeMapTrip.pickupLat, lng: this.activeMapTrip.pickupLng };
      }
      return null;
    },
    mapDest() {
      if (this.activeMapTrip) {
        return { lat: this.activeMapTrip.destinationLat, lng: this.activeMapTrip.destinationLng };
      }
      return null;
    },
    driverMapLocation() {
      if (this.liveCoords) return this.liveCoords;
      const p = this.dash && this.dash.profile;
      return {
        lat: p ? Number(p.latitude) : 58.3801,
        lng: p ? Number(p.longitude) : 26.7221,
        updatedAt: p ? p.updatedAt : null,
      };
    },
    driverMapInfo() {
      if (!this.dash) return null;
      return {
        fullName: this.userName,
        averageRating: this.dash.profile.averageRating,
        availabilityStatus: this.dash.profile.availabilityStatus,
        vehicle: this.dash.vehicle || null,
      };
    },
    cashModalAmounts() {
      if (!this.cashModalBooking) {
        return { total: 0, commission: 0, driverShare: 0 };
      }
      const total = Number(Number(this.cashModalBooking.finalFare || this.cashModalBooking.estimatedFare || 0).toFixed(2));
      const commission = Number((total * 0.15).toFixed(2));
      const driverShare = Number((total - commission).toFixed(2));
      return { total, commission, driverShare };
    },
  },
  watch: {
    dash(val) {
      if (!val) return;
      const up = this.$store.getters.userProfile || {};
      this.driverForm = {
        fullName: up.fullName || '',
        mobileNumber: up.mobileNumber || '',
        licenseNumber: val.profile.licenseNumber || '',
      };
      if (val.vehicle) {
        this.vehicleForm = { ...val.vehicle };
      }
      this.syncTripPolyline();
    },
  },
  mounted() {
    this.refreshAll();
  },
  beforeDestroy() {
    this.stopGpsStream();
  },
  methods: {
    async syncTripPolyline() {
      const trip = this.activeMapTrip;
      if (!trip) {
        this.routePolyline = '';
        this.lastRouteKey = '';
        return;
      }
      const key = `${Number(trip.pickupLat).toFixed(5)},${Number(trip.pickupLng).toFixed(5)}->${Number(trip.destinationLat).toFixed(5)},${Number(trip.destinationLng).toFixed(5)}`;
      if (key === this.lastRouteKey && this.routePolyline) return;
      this.lastRouteKey = key;
      const res = await this.$store.dispatch('booking/fetchRoutePolyline', {
        pickupLat: trip.pickupLat,
        pickupLng: trip.pickupLng,
        destinationLat: trip.destinationLat,
        destinationLng: trip.destinationLng,
      });
      if (res && res.encodedPolyline) {
        this.routePolyline = res.encodedPolyline;
      }
    },
    async refreshAll() {
      try {
        await this.$store.dispatch('driver/fetchDashboard');
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Driver Error', message: err.message, variant: 'error' });
      }
    },
    openEarnings() {
      this.activeTab = 'earnings';
      this.$store.dispatch('driver/fetchEarnings');
    },
    async changeAvailability(status) {
      try {
        await this.$store.dispatch('driver/updateStatus', status);
        this.$store.dispatch('notification/pushToast', { title: 'Status Updated', message: `Driver status set to ${status}` });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Error', message: err.message, variant: 'error' });
      }
    },
    toggleLiveGpsStream() {
      if (this.gpsStreaming) {
        this.stopGpsStream();
        this.$store.dispatch('notification/pushToast', {
          title: 'Live GPS Paused',
          message: 'Continuous location broadcast stopped.',
        });
        return;
      }
      if (!navigator.geolocation) {
        this.$store.dispatch('notification/pushToast', {
          title: 'GPS Unavailable',
          message: 'Browser geolocation is not supported on this device.',
          variant: 'error',
        });
        return;
      }
      this.gpsStreaming = true;
      this.gpsWatchId = navigator.geolocation.watchPosition(
        async (pos) => {
          const { latitude, longitude, heading, speed } = pos.coords;
          this.liveCoords = {
            lat: latitude,
            lng: longitude,
            heading: Number.isFinite(heading) ? heading : undefined,
            speed: Number.isFinite(speed) ? speed : undefined,
            updatedAt: new Date().toISOString(),
          };
          const now = Date.now();
          if (now - this.lastGpsSentAt < 4000) return;
          this.lastGpsSentAt = now;
          try {
            await this.$store.dispatch('driver/updateLocation', {
              latitude,
              longitude,
              heading: Number.isFinite(heading) ? heading : undefined,
              speed: Number.isFinite(speed) ? speed : undefined,
            });
          } catch {
            // Keep UI responsive; next watch tick retries
          }
        },
        () => {
          this.stopGpsStream();
          this.$store.dispatch('notification/pushToast', {
            title: 'Location Denied',
            message: 'Browser geolocation permission was not granted.',
            variant: 'error',
          });
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    },
    stopGpsStream() {
      if (this.gpsWatchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(this.gpsWatchId);
        this.gpsWatchId = null;
      }
      this.gpsStreaming = false;
    },
    syncBrowserGps() {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude, longitude, heading, speed } = pos.coords;
          this.liveCoords = {
            lat: latitude,
            lng: longitude,
            heading: Number.isFinite(heading) ? heading : undefined,
            speed: Number.isFinite(speed) ? speed : undefined,
            updatedAt: new Date().toISOString(),
          };
          await this.$store.dispatch('driver/updateLocation', {
            latitude,
            longitude,
            heading: Number.isFinite(heading) ? heading : undefined,
            speed: Number.isFinite(speed) ? speed : undefined,
          });
          await this.refreshAll();
          this.$store.dispatch('notification/pushToast', {
            title: 'GPS Updated',
            message: `Location broadcasted (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
            variant: 'success',
          });
        },
        () => {
          this.$store.dispatch('notification/pushToast', {
            title: 'Location Denied',
            message: 'Browser geolocation permission was not granted.',
            variant: 'error',
          });
        }
      );
    },
    async acceptReq(id) {
      try {
        await this.$store.dispatch('driver/acceptOrder', id);
        this.$store.dispatch('notification/pushToast', { title: 'Dispatch Accepted', message: 'Proceed to pickup.', variant: 'success' });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Accept Failed', message: err.message, variant: 'error' });
      }
    },
    async rejectReq(id) {
      await this.$store.dispatch('driver/rejectOrder', id);
    },
    async advanceStatus(id, status) {
      try {
        await this.$store.dispatch('driver/updateRideStatus', { id, status });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Transition Error', message: err.message, variant: 'error' });
      }
    },
    async completeActiveRide(id) {
      if (this.completingRideId === id) return;
      this.completingRideId = id;
      try {
        const res = await this.$store.dispatch('driver/completeRide', id);
        const b = res && res.booking;
        if (b && b.paymentMethod === 'cash' && b.paymentStatus === 'pending') {
          this.openCashConfirmModal(b);
          this.$store.dispatch('notification/pushToast', {
            title: 'Trip Completed · Cash Due',
            message: `Collect €${Number(b.finalFare || b.estimatedFare).toFixed(2)} in cash and confirm settlement.`,
            variant: 'info',
          });
        } else if (b && b.paymentStatus === 'paid') {
          this.$store.dispatch('notification/pushToast', {
            title: 'Ride Settled',
            message: `Payout €${Number(res.driver_amount || 0).toFixed(2)} credited to wallet.`,
            variant: 'success',
          });
          if (!b.driverRating) {
            this.openPassengerFeedback(b);
          }
        } else {
          this.$store.dispatch('notification/pushToast', {
            title: 'Trip Completed',
            message: 'Trip finished; payment confirmation is still pending.',
            variant: 'info',
          });
          if (b && !b.driverRating) {
            this.openPassengerFeedback(b);
          }
        }
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Completion Failed', message: err.message, variant: 'error' });
      } finally {
        this.completingRideId = null;
      }
    },
    openPassengerFeedback(booking) {
      this.feedbackBooking = booking;
    },
    async onFeedbackSubmitted() {
      this.feedbackBooking = null;
      await this.refreshAll();
    },
    openCashConfirmModal(booking) {
      this.cashModalBooking = booking;
      this.cashModalNote = '';
      this.cashModalAttested = false;
      this.cashModalError = '';
    },
    closeCashConfirmModal() {
      if (this.cashModalBooking && this.confirmingCashId === this.cashModalBooking.id) return;
      this.cashModalBooking = null;
      this.cashModalNote = '';
      this.cashModalAttested = false;
      this.cashModalError = '';
    },
    applyCashNotePreset(preset) {
      this.cashModalNote = preset;
    },
    async submitCashConfirmation() {
      if (!this.cashModalBooking) return;
      if (!this.cashModalAttested) {
        this.cashModalError = 'Please attest that you physically received the cash fare before submitting.';
        return;
      }
      const target = this.cashModalBooking;
      this.confirmingCashId = target.id;
      this.cashModalError = '';
      try {
        const res = await this.$store.dispatch('driver/confirmCash', {
          id: target.id,
          note: this.cashModalNote,
        });
        this.cashModalBooking = null;
        this.cashModalNote = '';
        this.cashModalAttested = false;
        this.$store.dispatch('notification/pushToast', {
          title: 'Cash Collection Audited',
          message: `Confirmed €${Number(res.confirmedAmount || 0).toFixed(2)} cash collected (85% net share €${Number(res.driverShare || 0).toFixed(2)}).`,
          variant: 'success',
        });
        const updatedBooking = (res && res.booking) || target;
        if (updatedBooking && !updatedBooking.driverRating) {
          this.openPassengerFeedback(updatedBooking);
        }
      } catch (err) {
        this.cashModalError = err.message || 'Unable to confirm cash collection.';
        this.$store.dispatch('notification/pushToast', {
          title: 'Confirmation Failed',
          message: this.cashModalError,
          variant: 'error',
        });
      } finally {
        this.confirmingCashId = null;
      }
    },
    async saveDriverProfile() {
      await this.$store.dispatch('driver/updateDriverProfile', this.driverForm);
      this.$store.dispatch('notification/pushToast', { title: 'Saved', message: 'Driver profile updated.', variant: 'success' });
    },
    async saveVehicle() {
      await this.$store.dispatch('driver/updateVehicle', this.vehicleForm);
      this.$store.dispatch('notification/pushToast', { title: 'Saved', message: 'Vehicle details updated.', variant: 'success' });
    },
    setMaxPayout() {
      const avail = Number((this.earnings && this.earnings.walletBalance) || 0);
      this.payoutForm.amount = avail > 0 ? avail.toFixed(2) : '';
      this.payoutError = '';
    },
    maskIban(iban) {
      const clean = String(iban || '').replace(/\s+/g, '').toUpperCase();
      if (clean.length <= 8) return clean;
      return `${clean.slice(0, 4)} •••• ${clean.slice(-4)}`;
    },
    async submitPayout() {
      this.payoutError = '';
      const cleanIban = String(this.payoutForm.bankAccount || '').replace(/\s+/g, '').toUpperCase();
      const amount = Number(Number(this.payoutForm.amount).toFixed(2));
      const available = Number((this.earnings && this.earnings.walletBalance) || 0);

      if (!/^[A-Z]{2}[0-9A-Z]{12,30}$/.test(cleanIban)) {
        this.payoutError = 'Enter a valid SEPA IBAN (e.g. EE382200221020145685).';
        return;
      }
      if (!Number.isFinite(amount) || amount < 1) {
        this.payoutError = 'Minimum withdrawal amount is €1.00.';
        return;
      }
      if (amount > available) {
        this.payoutError = `Amount exceeds available wallet balance (€${available.toFixed(2)}).`;
        return;
      }

      this.submittingPayout = true;
      try {
        const res = await this.$store.dispatch('driver/requestPayout', {
          amount,
          bankAccount: cleanIban,
        });
        const ref = (res && res.data && res.data.payoutRef) || 'PAYOUT';
        this.payoutForm.amount = '';
        this.$store.dispatch('notification/pushToast', {
          title: 'IBAN Payout Processed',
          message: `€${amount.toFixed(2)} transferred (${ref}).`,
          variant: 'success',
        });
      } catch (err) {
        this.payoutError = err.message || 'Unable to process payout request.';
        this.$store.dispatch('notification/pushToast', {
          title: 'Payout Failed',
          message: this.payoutError,
          variant: 'error',
        });
      } finally {
        this.submittingPayout = false;
      }
    },
  },
};
</script>

<style scoped>
.tx-kicker {
  font-family: var(--tx-font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--tx-accent-text);
  letter-spacing: 0.08em;
}
.tx-drv-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.tx-tabs {
  display: flex;
  gap: 8px;
  border-bottom: 1px solid var(--tx-border);
  padding-bottom: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.tx-tab {
  background: transparent;
  border: 1px solid var(--tx-border);
  color: var(--tx-muted);
  padding: 8px 14px;
  border-radius: 9px;
  font-weight: 600;
  font-size: 13.5px;
  cursor: pointer;
}
.tx-tab.is-active {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
}
.tx-cash-breakdown {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.tx-cash-breakdown-item {
  background: var(--tx-surface-2);
  border: 1px solid var(--tx-border);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
}
.tx-attest-box {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--tx-surface-2);
  border: 1px solid var(--tx-border-strong);
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}
.tx-attest-box.is-checked {
  border-color: var(--tx-accent);
  background: rgba(198, 255, 0, 0.08);
}
.tx-attest-checkbox {
  margin-top: 3px;
  width: 17px;
  height: 17px;
  accent-color: var(--tx-accent);
  cursor: pointer;
  flex-shrink: 0;
}
.tx-modal-error {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255, 92, 104, 0.14);
  border: 1px solid rgba(255, 92, 104, 0.4);
  color: var(--tx-error);
  font-size: 13px;
}
@media (max-width: 560px) {
  .tx-cash-breakdown {
    grid-template-columns: 1fr;
  }
}
</style>