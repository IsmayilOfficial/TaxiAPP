<template>
  <div class="tx-container tx-page">
    <div v-if="loading" class="tx-grid-3">
      <div class="tx-skeleton" style="height: 150px;"></div>
      <div class="tx-skeleton" style="height: 150px;"></div>
      <div class="tx-skeleton" style="height: 150px;"></div>
    </div>

    <template v-else-if="dash">
      <!-- Welcome Banner -->
      <div class="tx-dash-head">
        <div>
          <div class="tx-kicker">RIDER PORTAL</div>
          <h1 style="font-size: 30px; margin: 4px 0 4px;">Welcome back, {{ dash.user.fullName }}</h1>
          <div class="tx-muted" style="font-size: 14px;">
            {{ dash.user.email }} · {{ dash.user.mobileNumber || 'Add phone in profile' }}
          </div>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <router-link to="/profile" class="tx-btn tx-btn-secondary">
            Wallet €{{ Number(dash.spending.walletBalance).toFixed(2) }}
          </router-link>
          <router-link to="/booktaxi" class="tx-btn tx-btn-primary">
            <i class="material-icons" style="font-size: 18px;">local_taxi</i>
            Book a Ride
          </router-link>
        </div>
      </div>

      <!-- Current Active Ride -->
      <div v-if="dash.activeRide" class="tx-card tx-card-elevated" style="margin-bottom: 22px; border-color: var(--tx-accent);">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
          <div>
            <div class="tx-kicker">ACTIVE DISPATCH · {{ dash.activeRide.bookingCode }}</div>
            <div class="tx-display" style="font-size: 19px; font-weight: 700; margin-top: 4px;">
              {{ dash.activeRide.pickupAddress }} → {{ dash.activeRide.destinationAddress }}
            </div>
            <div class="tx-muted" style="font-size: 13.5px; margin-top: 4px;">
              Category: {{ dash.activeRide.vehicleCategory }} · Status: <strong>{{ dash.activeRide.status.replace(/_/g, ' ') }}</strong> · Est. €{{ Number(dash.activeRide.estimatedFare).toFixed(2) }}
            </div>
          </div>
          <router-link :to="`/tracking/${dash.activeRide.id}`" class="tx-btn tx-btn-primary">
            Open Live Tracking
          </router-link>
        </div>
      </div>

      <!-- KPI & Spending Overview -->
      <div class="tx-grid-4" style="margin-bottom: 22px;">
        <div class="tx-card">
          <div class="tx-label">Wallet Balance</div>
          <div class="tx-num" style="font-size: 28px; font-weight: 700; color: var(--tx-accent-text);">
            €{{ Number(dash.spending.walletBalance).toFixed(2) }}
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">Preloaded credit (top-ups disabled)</div>
        </div>
        <div class="tx-card">
          <div class="tx-label">This Month</div>
          <div class="tx-num" style="font-size: 28px; font-weight: 700;">
            €{{ Number(dash.spending.monthSpent).toFixed(2) }}
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">Monthly mobility spend</div>
        </div>
        <div class="tx-card">
          <div class="tx-label">Total Spent</div>
          <div class="tx-num" style="font-size: 28px; font-weight: 700;">
            €{{ Number(dash.spending.totalSpent).toFixed(2) }}
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">Across completed trips</div>
        </div>
        <div class="tx-card">
          <div class="tx-label">Completed Rides</div>
          <div class="tx-num" style="font-size: 28px; font-weight: 700;">
            {{ dash.spending.completedCount }}
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 4px;">Unread alerts: {{ dash.unreadNotifications }}</div>
        </div>
      </div>

      <div class="tx-grid-2" style="margin-bottom: 22px;">
        <!-- Saved Locations & Quick Booking -->
        <div class="tx-card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
            <h3 style="margin: 0; font-size: 18px;">Saved Locations</h3>
            <router-link to="/profile" class="tx-btn tx-btn-ghost tx-btn-sm">Manage</router-link>
          </div>
          <div v-if="dash.savedLocations.length === 0" class="tx-empty">
            No saved places yet. Add Home or Work in your profile.
          </div>
          <div v-else style="display: flex; flex-direction: column; gap: 10px;">
            <div v-for="loc in dash.savedLocations" :key="loc.id" class="tx-surface-sub" style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
              <div>
                <div style="font-weight: 700; font-size: 14px;">{{ loc.label }}</div>
                <div class="tx-muted" style="font-size: 12.5px;">{{ loc.address }}</div>
              </div>
              <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="quickBookTo(loc)">
                Go Here
              </button>
            </div>
          </div>

          <div v-if="dash.favoriteDestinations.length > 0" style="margin-top: 18px;">
            <div class="tx-label">Frequent Destinations</div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              <div v-for="fav in dash.favoriteDestinations" :key="fav.address" style="display: flex; justify-content: space-between; font-size: 13px; padding: 6px 0; border-bottom: 1px solid var(--tx-border);">
                <span>{{ fav.address }}</span>
                <span class="tx-mono tx-muted">{{ fav.count }}x</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Promotions & Account Shortcuts -->
        <div class="tx-card">
          <h3 style="margin: 0 0 14px; font-size: 18px;">Available Promotions</h3>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div v-for="promo in dash.promotions" :key="promo.id" class="tx-surface-sub" style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
              <div>
                <div class="tx-mono" style="color: var(--tx-accent-text); font-weight: 700; font-size: 13px;">
                  {{ promo.code }} · {{ promo.discountPercent }}% OFF
                </div>
                <div style="font-weight: 600; font-size: 14px;">{{ promo.title }}</div>
                <div class="tx-muted" style="font-size: 12.5px;">{{ promo.description }}</div>
              </div>
              <button type="button" class="tx-btn tx-btn-primary tx-btn-sm" @click="applyPromoToBooking(promo.code)">
                Use
              </button>
            </div>
          </div>

          <div class="tx-label" style="margin-top: 18px;">Quick Shortcuts</div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap;">
            <router-link to="/booktaxi" class="tx-btn tx-btn-secondary tx-btn-sm">New Ride</router-link>
            <router-link to="/history" class="tx-btn tx-btn-secondary tx-btn-sm">Receipts &amp; History</router-link>
            <router-link to="/profile" class="tx-btn tx-btn-secondary tx-btn-sm">Wallet &amp; Profile</router-link>
            <router-link to="/tracking" class="tx-btn tx-btn-secondary tx-btn-sm">Live Tracking</router-link>
          </div>
        </div>
      </div>

      <!-- Recent Trips -->
      <div class="tx-card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
          <h3 style="margin: 0; font-size: 18px;">Recent Trips</h3>
          <router-link to="/history" class="tx-btn tx-btn-ghost tx-btn-sm">View All</router-link>
        </div>

        <div v-if="dash.recentTrips.length === 0" class="tx-empty">
          You have not taken any trips yet. Book your first ride to get started.
        </div>
        <div v-else class="tx-table-wrap">
          <table class="tx-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Route</th>
                <th>Category</th>
                <th>Status</th>
                <th>Fare</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="t in dash.recentTrips" :key="t.id">
                <td class="tx-mono">{{ t.bookingCode }}</td>
                <td>{{ t.pickupAddress }} → {{ t.destinationAddress }}</td>
                <td>{{ t.vehicleCategory }}</td>
                <td>
                  <span class="tx-status-tag" :class="statusClass(t.status)">
                    {{ t.status.replace(/_/g, ' ') }}
                  </span>
                </td>
                <td class="tx-num">€{{ Number(t.finalFare || t.estimatedFare || 0).toFixed(2) }}</td>
                <td style="text-align: right; white-space: nowrap;">
                  <button
                    v-if="t.status === 'COMPLETED' && !t.rating && t.driver"
                    type="button"
                    class="tx-btn tx-btn-primary tx-btn-sm"
                    style="margin-right: 6px;"
                    @click="feedbackBooking = t"
                  >
                    Rate
                  </button>
                  <span v-else-if="t.rating" class="tx-mono" style="font-size: 12px; color: var(--tx-accent-text); margin-right: 8px;">
                    {{ t.rating.score }}/5 ★
                  </span>
                  <router-link :to="`/tracking/${t.id}`" class="tx-btn tx-btn-ghost tx-btn-sm">Inspect</router-link>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <post-ride-feedback-modal
      :visible="Boolean(feedbackBooking)"
      :booking="feedbackBooking"
      role="customer"
      @close="feedbackBooking = null"
      @submitted="onFeedbackSubmitted"
    />
  </div>
</template>

<script>
import { apiRequest } from '../services/api';
import PostRideFeedbackModal from '../components/PostRideFeedbackModal.vue';

export default {
  name: 'CustomerDashboardPage',
  components: { PostRideFeedbackModal },
  data() {
    return {
      dash: null,
      loading: true,
      feedbackBooking: null,
    };
  },
  mounted() {
    this.loadDashboard();
  },
  methods: {
    async loadDashboard() {
      this.loading = true;
      try {
        this.dash = await apiRequest('/users/dashboard');
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Dashboard Notice',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.loading = false;
      }
    },
    quickBookTo(loc) {
      this.$store.commit('booking/SET_DRAFT_TRIP', {
        destinationAddress: loc.address,
        destinationLat: loc.lat,
        destinationLng: loc.lng,
      });
      this.$router.push('/booktaxi');
    },
    applyPromoToBooking(code) {
      this.$store.commit('booking/SET_DRAFT_TRIP', { promoCode: code });
      this.$router.push('/booktaxi');
    },
    statusClass(status) {
      if (status === 'COMPLETED') return 'tx-status-tag--success';
      if (status === 'CANCELLED' || status === 'REJECTED') return 'tx-status-tag--error';
      return 'tx-status-tag--warning';
    },
    async onFeedbackSubmitted() {
      this.feedbackBooking = null;
      await this.loadDashboard();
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
.tx-dash-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 24px;
}
</style>
