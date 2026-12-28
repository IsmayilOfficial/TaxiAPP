<template>
  <div class="tx-container tx-page">
    <div v-if="loading" class="tx-skeleton" style="height: 360px;"></div>

    <div v-else-if="!booking" class="tx-empty">
      <i class="material-icons" style="font-size: 38px; color: var(--tx-accent-text);">near_me</i>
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
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
            <div>
              <div class="tx-kicker">DISPATCH {{ booking.bookingCode }}</div>
              <h1 style="font-size: 24px; margin: 4px 0 0;">
                {{ booking.status.replace(/_/g, ' ') }}
              </h1>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <button
                v-if="isActiveRide"
                type="button"
                class="tx-btn tx-btn-primary tx-btn-sm"
                title="In-App Trip Chat"
                @click="chatModalOpen = true"
              >
                <i class="material-icons" style="font-size: 16px;">chat</i>
                Chat
              </button>
              <button
                v-if="isActiveRide"
                type="button"
                class="tx-btn tx-btn-danger tx-btn-sm tx-sos-btn"
                :class="{ 'is-pulsing': Boolean(activeSosAlert) }"
                title="SOS Emergency Assistance"
                @click="sosModalOpen = true"
              >
                <i class="material-icons" style="font-size: 16px;">emergency</i>
                {{ activeSosAlert ? 'SOS ACTIVE' : 'SOS' }}
              </button>
              <span class="tx-status-tag" :class="statusTagClass">
                {{ booking.vehicleCategory }}
              </span>
            </div>
          </div>

          <!-- Active SOS Emergency Banner -->
          <div v-if="activeSosAlert" class="tx-sos-banner" role="alert" @click="sosModalOpen = true">
            <div style="display: flex; align-items: center; gap: 10px;">
              <i class="material-icons" style="font-size: 22px; color: #FFFFFF;">emergency</i>
              <div>
                <strong style="color: #FFFFFF;">EMERGENCY SOS ACTIVE:</strong>
                <span style="color: #FFE5E7; margin-left: 4px; font-size: 12.5px;">
                  Direct emergency dial (112) ready &amp; live GPS coordinates broadcasting.
                </span>
              </div>
            </div>
            <span class="tx-btn tx-btn-sm" style="background: rgba(0, 0, 0, 0.35); color: #FFFFFF; font-size: 11.5px;">
              Manage SOS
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
            <div class="tx-mono" style="font-size: 12.5px; margin-top: 10px; color: var(--tx-accent-text);">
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

          <!-- Submitted Feedback Summary -->
          <div v-if="booking.status === 'COMPLETED' && booking.rating" class="tx-surface-sub" style="padding: 12px 14px; margin-top: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-size: 13px; font-weight: 700;">Your Ride Feedback</span>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span v-if="Number(booking.rating.tipAmount || 0) > 0" class="tx-status-tag tx-status-tag--success tx-num">
                  Tip €{{ Number(booking.rating.tipAmount).toFixed(2) }}
                </span>
                <span class="tx-mono" style="color: var(--tx-accent-text); font-weight: 700;">
                  {{ booking.rating.score }}/5 ★
                </span>
              </div>
            </div>
            <div v-if="booking.rating.compliments && booking.rating.compliments.length > 0" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
              <span
                v-for="badgeId in booking.rating.compliments"
                :key="badgeId"
                class="tx-status-tag tx-status-tag--accent"
                style="gap: 4px;"
              >
                <i class="material-icons" style="font-size: 13px;">{{ getComplimentMeta(badgeId).icon }}</i>
                {{ getComplimentMeta(badgeId).label }}
              </span>
            </div>
            <div v-if="booking.rating.tags && booking.rating.tags.length > 0" class="tx-muted" style="font-size: 12.5px; margin-top: 6px;">
              {{ booking.rating.tags.join(' · ') }}
            </div>
            <div v-if="booking.rating.comment" style="font-size: 13px; margin-top: 4px;">
              "{{ booking.rating.comment }}"
            </div>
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
              v-if="isActiveRide"
              type="button"
              class="tx-btn tx-btn-danger"
              :class="{ 'is-pulsing': Boolean(activeSosAlert) }"
              @click="sosModalOpen = true"
            >
              <i class="material-icons" style="font-size: 18px;">emergency</i>
              {{ activeSosAlert ? 'SOS Alert Active (112)' : 'SOS Emergency' }}
            </button>
            <button
              v-if="canRateDriver"
              type="button"
              class="tx-btn tx-btn-primary"
              @click="ratingModalOpen = true"
            >
              <i class="material-icons" style="font-size: 17px;">star</i>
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
                <div class="tx-mono" style="font-size: 12.5px; color: var(--tx-accent-text);">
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

    <!-- Post-Ride Rating & Feedback Modal -->
    <post-ride-feedback-modal
      :visible="ratingModalOpen"
      :booking="booking"
      role="customer"
      @close="dismissRatingModal"
      @submitted="onFeedbackSubmitted"
    />

    <!-- SOS Emergency Dispatch Modal -->
    <sos-emergency-modal
      :visible="sosModalOpen"
      :booking="booking"
      :live-coords="driverLocation"
      @close="sosModalOpen = false"
      @sos-triggered="onSosTriggered"
      @sos-resolved="activeSosAlert = null"
    />

    <!-- In-App Trip Chat Modal -->
    <chat-modal
      v-if="booking"
      v-model="chatModalOpen"
      :booking-id="booking.id"
      :peer-name="booking.driver ? booking.driver.fullName : 'Driver'"
      :current-user="$store.getters.userProfile || { id: booking.customerId }"
    />
  </div>
</template>

<script>
import InteractiveRouteMap from '../components/InteractiveRouteMap.vue';
import PostRideFeedbackModal from '../components/PostRideFeedbackModal.vue';
import SosEmergencyModal from '../components/SosEmergencyModal.vue';
import ChatModal from '../components/ChatModal.vue';
import { joinBookingRoom, leaveBookingRoom } from '../services/realtime';
import { getComplimentMeta } from '../constants/compliments';

export default {
  name: 'LiveTrackingPage',
  components: { InteractiveRouteMap, PostRideFeedbackModal, SosEmergencyModal, ChatModal },
  data() {
    return {
      loading: true,
      cancelling: false,
      liveTelemetryReceived: false,
      routePolyline: '',
      lastRouteKey: '',
      ratingModalOpen: false,
      sosModalOpen: false,
      chatModalOpen: false,
      activeSosAlert: null,
      dismissedBookingId: null,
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
    isActiveRide() {
      return Boolean(
        this.booking &&
          ['REQUESTED', 'MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(
            this.booking.status
          )
      );
    },
    canCancel() {
      return (
        this.booking &&
        ['REQUESTED', 'MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED'].includes(
          this.booking.status
        )
      );
    },
    canRateDriver() {
      const me = this.$store.getters.userProfile;
      return Boolean(
        this.booking &&
          this.booking.status === 'COMPLETED' &&
          !this.booking.rating &&
          this.booking.driver &&
          (!me || me.id === this.booking.customerId)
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
      handler(val, oldVal) {
        if (val) {
          this.ensureRoutePolyline(val);
          if (
            oldVal &&
            oldVal.id === val.id &&
            oldVal.status !== 'COMPLETED' &&
            val.status === 'COMPLETED' &&
            !val.rating &&
            this.canRateDriver &&
            this.dismissedBookingId !== val.id
          ) {
            this.ratingModalOpen = true;
          }
        }
      },
    },
    '$route.params.id'(newId, oldId) {
      if (oldId) leaveBookingRoom(oldId);
      if (newId !== oldId) this.loadBooking();
    },
    '$store.state.booking.activeSosAlert'(newAlert) {
      if (newAlert && this.booking && newAlert.bookingId === this.booking.id) {
        this.activeSosAlert = newAlert;
      } else if (!newAlert) {
        this.activeSosAlert = null;
      }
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
          try {
            const sosRes = await this.$store.dispatch('booking/fetchBookingSos', b.id);
            if (sosRes && sosRes.alert && sosRes.alert.status === 'ACTIVE') {
              this.activeSosAlert = sosRes.alert;
            } else {
              this.activeSosAlert = null;
            }
          } catch {
            // Ignore if no alert
          }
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
    dismissRatingModal() {
      if (this.booking) {
        this.dismissedBookingId = this.booking.id;
      }
      this.ratingModalOpen = false;
    },
    async onFeedbackSubmitted() {
      this.ratingModalOpen = false;
      await this.loadBooking();
    },
    onSosTriggered(res) {
      this.activeSosAlert = (res && res.alert) || null;
    },
    getComplimentMeta(id) {
      return getComplimentMeta(id);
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
.tx-sos-btn {
  font-weight: 700;
  letter-spacing: 0.04em;
  background: rgba(255, 92, 104, 0.18);
  border-color: rgba(255, 92, 104, 0.5);
}
.tx-sos-btn:hover {
  background: var(--tx-error);
  color: #FFFFFF;
}
.tx-sos-btn.is-pulsing,
.tx-btn-danger.is-pulsing {
  background: var(--tx-error);
  color: #FFFFFF;
  box-shadow: 0 0 14px rgba(255, 92, 104, 0.6);
  animation: txSosPulse 1.4s infinite;
}
@keyframes txSosPulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.04); }
  100% { transform: scale(1); }
}
.tx-sos-banner {
  margin-top: 14px;
  padding: 11px 14px;
  border-radius: 12px;
  background: #B91C1C;
  color: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  box-shadow: 0 4px 18px rgba(185, 28, 28, 0.35);
  transition: transform 160ms ease, opacity 160ms ease;
}
.tx-sos-banner:hover {
  opacity: 0.95;
  transform: translateY(-1px);
}
</style>
