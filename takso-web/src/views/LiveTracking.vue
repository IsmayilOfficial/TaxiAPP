<template>
  <div class="tx-container tx-page">
    <div v-if="loading" class="tx-skeleton" style="height: 360px;"></div>

    <div v-else-if="!booking" class="tx-empty">
      <i class="material-icons" style="font-size: 38px; color: var(--tx-accent);">near_me</i>
      <h2 style="margin: 10px 0 6px;">No Active Ride</h2>
      <p class="tx-muted">Book a vehicle to monitor live dispatch, arrival countdown, and route progress.</p>
      <router-link to="/booktaxi" class="tx-btn tx-btn-primary" style="margin-top: 12px;">
        Book a Ride
      </router-link>
    </div>

    <div v-else class="tx-grid-2" style="grid-template-columns: 1.05fr 1.25fr; align-items: start;">
      <!-- Left Telemetry & Driver Details -->
      <div style="display: flex; flex-direction: column; gap: 18px;">
        <div class="tx-card tx-card-elevated">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div class="tx-kicker">DISPATCH {{ booking.bookingCode }}</div>
              <h1 style="font-size: 24px; margin: 4px 0 0;">
                {{ booking.status.replace(/_/g, ' ') }}
              </h1>
            </div>
            <span class="tx-status-tag" :class="statusTagClass">
              {{ booking.vehicleCategory }}
            </span>
          </div>

          <!-- 7-Stage Progress Stepper -->
          <div class="tx-stepper">
            <div
              v-for="(step, idx) in lifecycleSteps"
              :key="step.key"
              class="tx-step"
              :class="{ 'is-done': currentStepIndex > idx, 'is-active': currentStepIndex === idx }"
            >
              <div class="tx-step-dot"></div>
              <div class="tx-step-label">{{ step.label }}</div>
            </div>
          </div>

          <div class="tx-surface-sub" style="padding: 14px; margin-top: 16px;">
            <div style="font-size: 13px;">
              <strong class="tx-muted">PICKUP:</strong> {{ booking.pickupAddress }}
            </div>
            <div style="font-size: 13px; margin-top: 6px;">
              <strong class="tx-muted">DESTINATION:</strong> {{ booking.destinationAddress }}
            </div>
            <div class="tx-mono" style="font-size: 12.5px; margin-top: 10px; color: var(--tx-accent);">
              {{ booking.distanceText }} · {{ booking.durationText }} · €{{ Number(booking.finalFare || booking.estimatedFare).toFixed(2) }} ({{ paymentLabel }})
            </div>
          </div>

          <!-- Live Cash Settlement Status Banner -->
          <div
            v-if="booking.status === 'COMPLETED' && booking.paymentMethod === 'cash'"
            class="tx-cash-status-callout"
            :class="booking.paymentStatus === 'paid' ? 'is-confirmed' : 'is-pending'"
          >
            <i class="material-icons" style="font-size: 20px; flex-shrink: 0;">
              {{ booking.paymentStatus === 'paid' ? 'verified' : 'payments' }}
            </i>
            <div>
              <div style="font-weight: 700; font-size: 13.5px;">
                {{
                  booking.paymentStatus === 'paid'
                    ? 'Cash Receipt Confirmed & Audited'
                    : 'Cash Payment Pending Driver Confirmation'
                }}
              </div>
              <div class="tx-muted" style="font-size: 12.5px; margin-top: 2px;">
                {{
                  booking.paymentStatus === 'paid'
                    ? `Driver confirmed receipt of €${Number(booking.finalFare || booking.estimatedFare).toFixed(2)} in cash and finalized your trip settlement.`
                    : `Pay €${Number(booking.finalFare || booking.estimatedFare).toFixed(2)} directly in cash. Your receipt updates automatically once the driver logs confirmation.`
                }}
              </div>
            </div>
          </div>

          <!-- Telemetry Source Notice (no fake GPS claims) -->
          <div class="tx-muted" style="font-size: 12px; margin-top: 12px;">
            {{ liveTelemetryReceived ? 'Live driver GPS stream active via Socket.IO.' : 'Showing driver’s last reported dispatch coordinates (demo coordinates until driver device streams GPS).' }}
          </div>

          <!-- Action Controls -->
          <div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap;">
            <button
              v-if="canCancel"
              type="button"
              class="tx-btn tx-btn-danger"
              :disabled="cancelling"
              @click="cancelCurrentRide"
            >
              {{ cancelling ? 'Cancelling...' : 'Cancel Ride' }}
            </button>
            <button
              v-if="booking.status === 'COMPLETED' && !booking.rating"
              type="button"
              class="tx-btn tx-btn-primary"
              @click="ratingModalOpen = true"
            >
              Rate Your Driver
            </button>
            <router-link to="/history" class="tx-btn tx-btn-secondary">
              View All Trips
            </router-link>
          </div>
        </div>

        <!-- Assigned Driver Card -->
        <div v-if="booking.driver" class="tx-card">
          <div class="tx-label">Assigned Chauffeur</div>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;">
            <div style="display: flex; align-items: center; gap: 14px;">
              <img
                :src="booking.driver.avatarUrl || '/images/driver_avatar_portrait_1797065439892.jpg'"
                alt="Driver portrait"
                style="width: 58px; height: 58px; border-radius: 14px; object-fit: cover; border: 1px solid var(--tx-border-strong);"
              />
              <div>
                <div style="font-weight: 700; font-size: 16px;">{{ booking.driver.fullName }}</div>
                <div class="tx-mono" style="font-size: 12.5px; color: var(--tx-accent);">
                  ★ {{ Number(booking.driver.averageRating || 4.8).toFixed(2) }} ({{ booking.driver.ratingCount || 0 }} ratings)
                </div>
                <div v-if="booking.vehicle" class="tx-muted" style="font-size: 13px; margin-top: 2px;">
                  {{ booking.vehicle.color }} {{ booking.vehicle.make }} {{ booking.vehicle.model }} ·
                  <strong class="tx-mono">{{ booking.vehicle.plateNumber }}</strong>
                </div>
              </div>
            </div>
            <a
              v-if="booking.driver.mobileNumber"
              :href="`tel:${booking.driver.mobileNumber}`"
              class="tx-btn tx-btn-secondary tx-btn-sm"
            >
              <i class="material-icons" style="font-size: 16px;">call</i>
              Call Driver
            </a>
          </div>
        </div>
      </div>

      <!-- Right Live Tracking Map -->
      <div class="tx-card" style="padding: 12px;">
        <interactive-route-map
          mode="tracking"
          :pickup="{ lat: booking.pickupLat, lng: booking.pickupLng }"
          :destination="{ lat: booking.destinationLat, lng: booking.destinationLng }"
          :driver-location="driverLocation"
          :driver-info="driverInfo"
          :encoded-polyline="routePolyline"
          :trip-status="booking.status"
          :estimated-duration-seconds="Number(booking.durationSeconds || 0)"
          :estimated-distance-meters="Number(booking.distanceMeters || 0)"
          :default-follow-driver="true"
          :live-telemetry="liveTelemetryReceived"
          height="520px"
        />
      </div>
    </div>

    <!-- Rating Modal -->
    <div v-if="ratingModalOpen" class="tx-modal-backdrop" @click.self="ratingModalOpen = false">
      <div class="tx-modal">
        <h2 style="margin: 0 0 6px;">Rate Your Trip</h2>
        <p class="tx-muted" style="font-size: 13.5px; margin: 0 0 16px;">
          Share feedback for {{ booking && booking.driver ? booking.driver.fullName : 'your driver' }}.
        </p>

        <div style="display: flex; gap: 8px; margin-bottom: 16px;">
          <button
            v-for="s in [1, 2, 3, 4, 5]"
            :key="s"
            type="button"
            class="tx-btn"
            :class="ratingScore >= s ? 'tx-btn-primary' : 'tx-btn-secondary'"
            @click="ratingScore = s"
          >
            {{ s }} ★
          </button>
        </div>

        <label class="tx-label">Review Comment</label>
        <textarea v-model="ratingComment" rows="3" class="tx-textarea" placeholder="Smooth ride, clean cabin..." />

        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px;">
          <button type="button" class="tx-btn tx-btn-ghost" @click="ratingModalOpen = false">Close</button>
          <button type="button" class="tx-btn tx-btn-primary" @click="submitRating">Submit Rating</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import InteractiveRouteMap from '../components/InteractiveRouteMap.vue';
import { joinBookingRoom, leaveBookingRoom } from '../services/realtime';

export default {
  name: 'LiveTrackingPage',
  components: { InteractiveRouteMap },
  data() {
    return {
      loading: true,
      cancelling: false,
      liveTelemetryReceived: false,
      routePolyline: '',
      lastRouteKey: '',
      ratingModalOpen: false,
      ratingScore: 5,
      ratingComment: '',
      lifecycleSteps: [
        { key: 'REQUESTED', label: 'Requested' },
        { key: 'MATCHING', label: 'Matching' },
        { key: 'ACCEPTED', label: 'Accepted' },
        { key: 'DRIVER_ARRIVING', label: 'Arriving' },
        { key: 'DRIVER_ARRIVED', label: 'Arrived' },
        { key: 'IN_PROGRESS', label: 'In Trip' },
        { key: 'COMPLETED', label: 'Done' },
      ],
    };
  },
  computed: {
    booking() {
      return this.$store.getters['booking/activeBooking'];
    },
    driverLiveCoords() {
      return this.$store.getters['booking/driverLiveCoords'];
    },
    driverLocation() {
      if (!this.booking || !this.booking.driver) return null;
      return {
        lat: Number(this.booking.driver.latitude),
        lng: Number(this.booking.driver.longitude),
        heading: this.booking.driver.heading,
        speed: this.booking.driver.speed,
        updatedAt: this.booking.driver.updatedAt || null,
      };
    },
    driverInfo() {
      if (!this.booking || !this.booking.driver) return null;
      return {
        ...this.booking.driver,
        vehicle: this.booking.vehicle || null,
      };
    },
    currentStepIndex() {
      if (!this.booking) return 0;
      return this.lifecycleSteps.findIndex((s) => s.key === this.booking.status);
    },
    canCancel() {
      return (
        this.booking &&
        ['REQUESTED', 'MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED'].includes(
          this.booking.status
        )
      );
    },
    statusTagClass() {
      if (!this.booking) return '';
      if (this.booking.status === 'COMPLETED') return 'tx-status-tag--success';
      if (['CANCELLED', 'REJECTED'].includes(this.booking.status)) return 'tx-status-tag--error';
      return 'tx-status-tag--warning';
    },
    paymentLabel() {
      if (!this.booking) return '';
      const method = (this.booking.paymentMethod || 'wallet').toUpperCase();
      if (this.booking.paymentStatus === 'paid') {
        return method === 'CASH' ? 'CASH CONFIRMED' : `${method} PAID`;
      }
      if (this.booking.status === 'COMPLETED' && method === 'CASH') {
        return 'CASH PENDING CONFIRMATION';
      }
      return `${method} · ${(this.booking.paymentStatus || 'pending').toUpperCase()}`;
    },
  },
  watch: {
    driverLiveCoords(val) {
      if (val && this.booking && this.booking.driver && val.driverId === this.booking.driver.id) {
        this.liveTelemetryReceived = true;
      }
    },
    booking: {
      deep: true,
      handler(val) {
        if (val) {
          this.ensureRoutePolyline(val);
        }
      },
    },
    '$route.params.id'(newId, oldId) {
      if (oldId) leaveBookingRoom(oldId);
      if (newId !== oldId) this.loadBooking();
    },
  },
  async mounted() {
    await this.loadBooking();
  },
  beforeDestroy() {
    if (this.booking && this.booking.id) {
      leaveBookingRoom(this.booking.id);
    }
  },
  methods: {
    async ensureRoutePolyline(booking) {
      if (!booking || !booking.pickupLat || !booking.destinationLat) return;
      const key = `${Number(booking.pickupLat).toFixed(5)},${Number(booking.pickupLng).toFixed(5)}->${Number(booking.destinationLat).toFixed(5)},${Number(booking.destinationLng).toFixed(5)}`;
      if (key === this.lastRouteKey && this.routePolyline) return;
      this.lastRouteKey = key;
      const res = await this.$store.dispatch('booking/fetchRoutePolyline', {
        pickupLat: booking.pickupLat,
        pickupLng: booking.pickupLng,
        destinationLat: booking.destinationLat,
        destinationLng: booking.destinationLng,
      });
      if (res && res.encodedPolyline) {
        this.routePolyline = res.encodedPolyline;
      }
    },
    async loadBooking() {
      this.loading = true;
      try {
        const paramId = this.$route.params.id;
        const b = paramId
          ? await this.$store.dispatch('booking/fetchBookingById', paramId)
          : await this.$store.dispatch('booking/fetchActiveBooking');
        if (b && b.id) {
          joinBookingRoom(b.id);
          await this.ensureRoutePolyline(b);
        }
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Tracking Notice',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.loading = false;
      }
    },
    async cancelCurrentRide() {
      if (!this.booking) return;
      this.cancelling = true;
      try {
        await this.$store.dispatch('booking/cancelRide', {
          id: this.booking.id,
          reason: 'Cancelled by customer in live tracking',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Cancel Failed',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.cancelling = false;
      }
    },
    async submitRating() {
      if (!this.booking || !this.booking.driver) return;
      try {
        await this.$store.dispatch('booking/rateDriver', {
          booking_id: this.booking.id,
          driver_id: this.booking.driver.id,
          customer_rating: this.ratingScore,
          comment: this.ratingComment,
        });
        this.ratingModalOpen = false;
        await this.loadBooking();
        this.$store.dispatch('notification/pushToast', {
          title: 'Thank You',
          message: 'Your driver review has been recorded.',
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Rating Error',
          message: err.message,
          variant: 'error',
        });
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
  color: var(--tx-accent);
  letter-spacing: 0.08em;
}
.tx-stepper {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  margin-top: 18px;
}
.tx-step {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  opacity: 0.4;
}
.tx-step.is-done,
.tx-step.is-active {
  opacity: 1;
}
.tx-step-dot {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: var(--tx-border-strong);
}
.tx-step.is-done .tx-step-dot {
  background: var(--tx-success);
}
.tx-step.is-active .tx-step-dot {
  background: var(--tx-accent);
  box-shadow: 0 0 0 3px rgba(198, 255, 0, 0.25);
}
.tx-step-label {
  font-size: 10.5px;
  font-weight: 700;
}
.tx-cash-status-callout {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
}
.tx-cash-status-callout.is-pending {
  border-color: rgba(245, 183, 73, 0.45);
  background: rgba(245, 183, 73, 0.08);
  color: var(--tx-warning);
}
.tx-cash-status-callout.is-confirmed {
  border-color: rgba(32, 201, 151, 0.45);
  background: rgba(32, 201, 151, 0.09);
  color: var(--tx-success);
}
</style>
