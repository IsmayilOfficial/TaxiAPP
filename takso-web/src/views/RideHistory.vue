<template>
  <div class="tx-container tx-page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 22px;">
      <div>
        <div class="tx-kicker">TRIPS &amp; RECEIPTS</div>
        <h1 style="font-size: 30px; margin: 4px 0 0;">Ride History</h1>
      </div>
      <router-link to="/booktaxi" class="tx-btn tx-btn-primary">Book New Ride</router-link>
    </div>

    <!-- Search & Filters -->
    <div class="tx-card" style="margin-bottom: 20px;">
      <div class="tx-grid-3">
        <div>
          <label class="tx-label">Search Code or Address</label>
          <input v-model.trim="searchQuery" type="text" class="tx-input" placeholder="TX-2401 or Tartu..." @input="onSearchChange" />
        </div>
        <div>
          <label class="tx-label">Ride Status</label>
          <select v-model="statusFilter" class="tx-select" @change="fetchHistory(1)">
            <option value="ALL">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="MATCHING">Matching</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        <div style="display: flex; align-items: flex-end;">
          <button type="button" class="tx-btn tx-btn-secondary" @click="fetchHistory(1)">
            Refresh Results
          </button>
        </div>
      </div>
    </div>

    <!-- Rides Table -->
    <div class="tx-card">
      <div v-if="loading" class="tx-skeleton" style="height: 220px;"></div>
      <div v-else-if="rows.length === 0" class="tx-empty">
        No bookings match your search criteria.
      </div>
      <div v-else class="tx-table-wrap">
        <table class="tx-table">
          <thead>
            <tr>
              <th>Booking ID</th>
              <th>Date</th>
              <th>Pickup → Destination</th>
              <th>Driver &amp; Vehicle</th>
              <th>Fare</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Rating</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id">
              <td class="tx-mono">{{ r.bookingCode }}</td>
              <td class="tx-mono" style="font-size: 12px;">{{ formatDate(r.createdAt) }}</td>
              <td>
                <div style="font-weight: 600;">{{ r.pickupAddress }}</div>
                <div class="tx-muted" style="font-size: 12.5px;">→ {{ r.destinationAddress }}</div>
              </td>
              <td>
                <div v-if="r.driver">{{ r.driver.fullName }}</div>
                <div v-if="r.vehicle" class="tx-muted" style="font-size: 12px;">
                  {{ r.vehicle.make }} {{ r.vehicle.model }} · {{ r.vehicle.plateNumber }}
                </div>
                <span v-else class="tx-muted">{{ r.vehicleCategory }}</span>
              </td>
              <td class="tx-num" style="font-weight: 700;">
                €{{ Number(r.finalFare || r.estimatedFare || 0).toFixed(2) }}
              </td>
              <td>
                <div class="tx-mono" style="font-size: 12px;">{{ r.paymentMethod.toUpperCase() }}</div>
                <div class="tx-muted" style="font-size: 11.5px;">{{ formatPaymentStatus(r) }}</div>
              </td>
              <td>
                <span class="tx-status-tag" :class="statusClass(r.status)">
                  {{ r.status.replace(/_/g, ' ') }}
                </span>
              </td>
              <td class="tx-mono">
                <span v-if="r.rating" style="color: var(--tx-accent-text);">{{ r.rating.score }}/5 ★</span>
                <button
                  v-else-if="r.status === 'COMPLETED' && r.driver"
                  type="button"
                  class="tx-btn tx-btn-secondary tx-btn-sm"
                  @click="openFeedbackModal(r)"
                >
                  Rate
                </button>
                <span v-else class="tx-muted">—</span>
              </td>
              <td style="text-align: right;">
                <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="selectedReceipt = r">
                  Receipt
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Pagination -->
      <div v-if="pagination.totalPages > 1" style="display: flex; justify-content: space-between; align-items: center; margin-top: 16px;">
        <div class="tx-muted" style="font-size: 13px;">
          Page {{ pagination.page }} of {{ pagination.totalPages }} ({{ pagination.total }} rides)
        </div>
        <div style="display: flex; gap: 8px;">
          <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" :disabled="pagination.page <= 1" @click="fetchHistory(pagination.page - 1)">
            Previous
          </button>
          <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" :disabled="pagination.page >= pagination.totalPages" @click="fetchHistory(pagination.page + 1)">
            Next
          </button>
        </div>
      </div>
    </div>

    <!-- Receipt Modal -->
    <div v-if="selectedReceipt" class="tx-modal-backdrop" @click.self="selectedReceipt = null">
      <div class="tx-modal">
        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
          <div>
            <div class="tx-kicker">DIGITAL TRIP RECEIPT</div>
            <h2 style="margin: 4px 0 0;">{{ selectedReceipt.bookingCode }}</h2>
          </div>
          <span class="tx-status-tag" :class="statusClass(selectedReceipt.status)">
            {{ selectedReceipt.status }}
          </span>
        </div>

        <div class="tx-surface-sub" style="padding: 16px; margin-top: 16px; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px;">
          <div><strong>Date:</strong> {{ formatDate(selectedReceipt.createdAt) }}</div>
          <div><strong>Pickup:</strong> {{ selectedReceipt.pickupAddress }}</div>
          <div><strong>Destination:</strong> {{ selectedReceipt.destinationAddress }}</div>
          <div><strong>Distance &amp; Duration:</strong> {{ selectedReceipt.distanceText }} · {{ selectedReceipt.durationText }}</div>
          <div><strong>Vehicle Tier:</strong> {{ selectedReceipt.vehicleCategory }}</div>
          <div v-if="selectedReceipt.driver"><strong>Driver:</strong> {{ selectedReceipt.driver.fullName }}</div>
          <div><strong>Payment:</strong> {{ selectedReceipt.paymentMethod.toUpperCase() }} ({{ formatPaymentStatus(selectedReceipt) }})</div>
          <div style="border-top: 1px solid var(--tx-border); padding-top: 8px; display: flex; justify-content: space-between; font-size: 16px;">
            <strong>{{ selectedReceipt.paymentStatus === 'paid' ? 'Total Settled' : 'Total Fare' }}</strong>
            <strong class="tx-num" style="color: var(--tx-accent-text);">
              €{{ Number(selectedReceipt.finalFare || selectedReceipt.estimatedFare).toFixed(2) }}
            </strong>
          </div>
        </div>

        <div v-if="selectedReceipt.rating" class="tx-surface-sub" style="padding: 12px 14px; margin-top: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <strong style="font-size: 13px;">Your Feedback</strong>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span v-if="Number(selectedReceipt.rating.tipAmount || 0) > 0" class="tx-status-tag tx-status-tag--success tx-num">
                Tip €{{ Number(selectedReceipt.rating.tipAmount).toFixed(2) }}
              </span>
              <span class="tx-mono" style="color: var(--tx-accent-text); font-weight: 700;">{{ selectedReceipt.rating.score }}/5 ★</span>
            </div>
          </div>
          <div v-if="selectedReceipt.rating.compliments && selectedReceipt.rating.compliments.length" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
            <span
              v-for="badgeId in selectedReceipt.rating.compliments"
              :key="badgeId"
              class="tx-status-tag tx-status-tag--accent"
              style="gap: 4px;"
            >
              <i class="material-icons" style="font-size: 13px;">{{ getComplimentMeta(badgeId).icon }}</i>
              {{ getComplimentMeta(badgeId).label }}
            </span>
          </div>
          <div v-if="selectedReceipt.rating.tags && selectedReceipt.rating.tags.length" class="tx-muted" style="font-size: 12.5px; margin-top: 6px;">
            {{ selectedReceipt.rating.tags.join(' · ') }}
          </div>
          <div v-if="selectedReceipt.rating.comment" style="font-size: 13px; margin-top: 4px;">
            "{{ selectedReceipt.rating.comment }}"
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; flex-wrap: wrap;">
          <button
            v-if="selectedReceipt.status === 'COMPLETED' && !selectedReceipt.rating && selectedReceipt.driver"
            type="button"
            class="tx-btn tx-btn-primary"
            @click="openFeedbackModalFromReceipt"
          >
            Rate Your Driver
          </button>
          <router-link :to="`/tracking/${selectedReceipt.id}`" class="tx-btn tx-btn-secondary">
            Open Live View
          </router-link>
          <button type="button" class="tx-btn tx-btn-ghost" @click="selectedReceipt = null">Close</button>
        </div>
      </div>
    </div>

    <!-- Post-Ride Rating & Feedback Modal -->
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
import { getComplimentMeta } from '../constants/compliments';

export default {
  name: 'RideHistoryPage',
  components: { PostRideFeedbackModal },
  data() {
    return {
      rows: [],
      searchQuery: '',
      statusFilter: 'ALL',
      loading: true,
      selectedReceipt: null,
      feedbackBooking: null,
      pagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
      timer: null,
    };
  },
  mounted() {
    this.fetchHistory(1);
  },
  methods: {
    onSearchChange() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.fetchHistory(1);
      }, 250);
    },
    async fetchHistory(page = 1) {
      this.loading = true;
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(this.pagination.limit),
          status: this.statusFilter,
          q: this.searchQuery,
        });
        const res = await apiRequest(`/bookings?${params.toString()}`);
        this.rows = res.data || [];
        this.pagination = res.pagination || this.pagination;
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'History Error', message: err.message, variant: 'error' });
      } finally {
        this.loading = false;
      }
    },
    formatDate(iso) {
      if (!iso) return '—';
      return new Date(iso).toLocaleString();
    },
    formatPaymentStatus(row) {
      if (!row) return '';
      if (row.paymentStatus === 'paid') {
        return row.paymentMethod === 'cash' ? 'Cash confirmed' : 'Paid';
      }
      if (row.paymentMethod === 'cash' && row.status === 'COMPLETED') {
        return 'Awaiting cash confirmation';
      }
      return row.paymentStatus || 'pending';
    },
    statusClass(status) {
      if (status === 'COMPLETED') return 'tx-status-tag--success';
      if (status === 'CANCELLED' || status === 'REJECTED') return 'tx-status-tag--error';
      return 'tx-status-tag--warning';
    },
    openFeedbackModal(row) {
      this.feedbackBooking = row;
    },
    openFeedbackModalFromReceipt() {
      const target = this.selectedReceipt;
      this.selectedReceipt = null;
      this.feedbackBooking = target;
    },
    async onFeedbackSubmitted() {
      this.feedbackBooking = null;
      await this.fetchHistory(this.pagination.page || 1);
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
</style>
