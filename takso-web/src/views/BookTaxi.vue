<template>
  <div class="tx-book-shell">
    <!-- Left Dispatch Workbench -->
    <div class="tx-book-panel">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
        <div>
          <div class="tx-kicker">BOOKING WORKBENCH</div>
          <h1 style="font-size: 24px; margin: 2px 0 0;">Request a Ride</h1>
        </div>
        <div v-if="isAuthenticated" class="tx-mono" style="font-size: 13px; color: var(--tx-accent-text);">
          Wallet €{{ wallet }}
        </div>
      </div>

      <!-- Saved Location Quick Chips -->
      <div v-if="savedLocations.length > 0" style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
        <button
          v-for="loc in savedLocations"
          :key="loc.id"
          type="button"
          class="tx-btn tx-btn-ghost tx-btn-sm"
          @click="applySavedAsDest(loc)"
        >
          To {{ loc.label }}
        </button>
      </div>

      <!-- Route Inputs -->
      <div style="display: flex; flex-direction: column; gap: 12px;">
        <places-search-input
          v-model="pickupAddress"
          label="Pickup Location"
          placeholder="Search pickup or click locate"
          icon="trip_origin"
          :show-locate="true"
          @select="onPickupSelect"
        />
        <places-search-input
          v-model="destinationAddress"
          label="Destination"
          placeholder="Where to?"
          icon="flag"
          @select="onDestSelect"
        />
      </div>

      <!-- Route Stats Bar -->
      <div class="tx-surface-sub" style="padding: 12px 14px; margin-top: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div>
          <span class="tx-mono" style="font-weight: 700;">{{ routeData.distanceText }}</span>
          <span class="tx-muted"> · </span>
          <span class="tx-mono">{{ routeData.durationText }}</span>
        </div>
        <div style="display: flex; gap: 8px; align-items: center;">
          <span class="tx-muted" style="font-size: 12px;">
            {{ routeData.mode === 'google_routes' ? 'Google Routes API' : 'Haversine Estimate' }}
          </span>
          <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="swapAddresses">
            Swap
          </button>
        </div>
      </div>

      <!-- 5 Vehicle Categories -->
      <div class="tx-label" style="margin-top: 18px;">Select Vehicle Tier</div>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="tx-tier-row"
          :class="{ 'is-selected': selectedCategory === cat.id }"
          @click="selectedCategory = cat.id"
        >
          <div style="display: flex; align-items: center; gap: 12px; text-align: left;">
            <vehicle-icon :category="cat.id" :active="selectedCategory === cat.id" />
            <div>
              <div style="font-weight: 700; font-size: 14.5px;">
                {{ cat.name }}
                <span class="tx-muted" style="font-weight: 500; font-size: 12px;">
                  · {{ cat.capacity }} seats · {{ cat.estimatedArrivalMin }} min ETA
                </span>
              </div>
              <div class="tx-muted" style="font-size: 12px;">{{ cat.description }}</div>
            </div>
          </div>
          <div style="text-align: right;">
            <div
              v-if="promoApplied && cat.originalFare && Number(cat.originalFare) > Number(cat.estimatedFare)"
              class="tx-num tx-muted"
              style="font-size: 12px; text-decoration: line-through;"
            >
              €{{ Number(cat.originalFare).toFixed(2) }}
            </div>
            <div class="tx-num" style="font-size: 17px; font-weight: 700; color: var(--tx-accent-text);">
              €{{ Number(cat.estimatedFare).toFixed(2) }}
            </div>
          </div>
        </button>
      </div>

      <!-- Ride Options -->
      <div class="tx-grid-2" style="margin-top: 16px;">
        <div>
          <label class="tx-label">Payment Method</label>
          <select v-model="paymentMethod" class="tx-select">
            <option value="wallet">TAXIAPP Wallet (€{{ wallet }})</option>
            <option value="cash">Cash to Driver</option>
            <option value="card" disabled>Card (Temporarily Disabled — Gateway Pending)</option>
          </select>
        </div>
        <div>
          <label class="tx-label">Promo Code</label>
          <div style="display: flex; gap: 6px;">
            <input
              v-model.trim="promoCode"
              type="text"
              class="tx-input"
              placeholder="WELCOME15"
              @keyup.enter="applyPromoCode"
            />
            <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="applyPromoCode">
              Apply
            </button>
            <button
              v-if="promoCode || promoApplied"
              type="button"
              class="tx-btn tx-btn-ghost tx-btn-sm"
              title="Clear promo code"
              @click="clearPromo"
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      <!-- Selectable Promo Voucher Chips & Feedback -->
      <div v-if="availablePromos.length > 0 || promoFeedback" style="margin-top: 10px;">
        <div v-if="availablePromos.length > 0" style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
          <span class="tx-muted" style="font-size: 11.5px; font-weight: 600;">Vouchers:</span>
          <button
            v-for="p in availablePromos"
            :key="p.code"
            type="button"
            class="tx-promo-chip tx-mono"
            :class="{ 'is-active': promoApplied && promoApplied.code === p.code }"
            :title="p.description"
            @click="selectPromoChip(p.code)"
          >
            {{ p.code }} (-{{ p.discountPercent }}%)
          </button>
        </div>
        <div
          v-if="promoFeedback"
          style="font-size: 12px; margin-top: 6px; font-weight: 600;"
          :style="{ color: promoFeedback.ok ? 'var(--tx-success)' : 'var(--tx-error)' }"
        >
          {{ promoFeedback.text }}
        </div>
      </div>

      <div class="tx-surface-sub" style="margin-top: 10px; padding: 10px 12px; font-size: 12px;">
        <span class="tx-muted">
          Card payments and online wallet top-ups are temporarily disabled until payment-provider verification is configured. Pay using existing wallet credit or choose <strong>Cash to Driver</strong>.
        </span>
        <div v-if="isAuthenticated && paymentMethod === 'wallet' && insufficientWallet" style="color: var(--tx-warning); margin-top: 4px; font-weight: 600;">
          Wallet balance (€{{ wallet }}) is below the €{{ selectedFare.toFixed(2) }} fare — switch to Cash to Driver to book.
        </div>
      </div>

      <div class="tx-grid-2" style="margin-top: 12px;">
        <div>
          <label class="tx-label">Pickup Schedule</label>
          <select v-model="scheduleMode" class="tx-select">
            <option value="now">Depart Now</option>
            <option value="later">Schedule Later</option>
          </select>
        </div>
        <div v-if="scheduleMode === 'later'">
          <label class="tx-label">Scheduled Time</label>
          <input v-model="scheduledFor" type="datetime-local" class="tx-input" />
        </div>
      </div>

      <div style="margin-top: 12px;">
        <label class="tx-label">Driver Instructions (Optional)</label>
        <input
          v-model="rideInstructions"
          type="text"
          class="tx-input"
          placeholder="Gate code, luggage note, or landmark..."
        />
      </div>

      <div v-if="errorMsg" class="tx-alert-err" style="margin-top: 12px;">{{ errorMsg }}</div>

      <!-- Live Fare Breakdown when Promo Discount is Active -->
      <div v-if="promoApplied && selectedDiscount > 0" class="tx-surface-sub" style="padding: 12px 14px; margin-top: 14px; border-color: var(--tx-success-border);">
        <div style="display: flex; justify-content: space-between; font-size: 12.5px;">
          <span class="tx-muted">Base {{ selectedCategory }} Fare</span>
          <span class="tx-mono">€{{ selectedOriginalFare.toFixed(2) }}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-top: 4px; color: var(--tx-success); font-weight: 600;">
          <span>Voucher {{ promoApplied.code }} ({{ promoApplied.discountPercent }}% off, max €{{ Number(promoApplied.maxDiscount).toFixed(2) }})</span>
          <span class="tx-mono">-€{{ selectedDiscount.toFixed(2) }}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 14px; font-weight: 700; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--tx-border);">
          <span>Discounted Total</span>
          <span class="tx-mono" style="color: var(--tx-accent-text);">€{{ selectedFare.toFixed(2) }}</span>
        </div>
      </div>

      <div style="display: flex; gap: 10px; margin-top: 16px;">
        <button
          type="button"
          class="tx-btn tx-btn-primary"
          :disabled="submitting"
          style="flex: 1; padding: 13px 18px;"
          @click="confirmBooking"
        >
          {{ submitting ? 'Dispatching Nearest Driver...' : `Confirm ${selectedCategory} · €${selectedFare.toFixed(2)}` }}
        </button>
      </div>

      <div class="tx-muted" style="font-size: 12px; margin-top: 10px;">
        Tip: Drag the PICKUP or DEST markers directly on the map to adjust curb coordinates.
      </div>
    </div>

    <!-- Right Interactive Google Map -->
    <div class="tx-book-map">
      <interactive-route-map
        mode="route"
        :pickup="{ lat: pickupLat, lng: pickupLng }"
        :destination="{ lat: destinationLat, lng: destinationLng }"
        :fleet-drivers="fleetDrivers"
        :encoded-polyline="routeData.encodedPolyline"
        :draggable="true"
        height="100%"
        @pickup-dragged="onPickupDragged"
        @destination-dragged="onDestDragged"
      />
    </div>
  </div>
</template>

<script>
import InteractiveRouteMap from '../components/InteractiveRouteMap.vue';
import PlacesSearchInput from '../components/PlacesSearchInput.vue';
import VehicleIcon from '../components/VehicleIcon.vue';
import { apiRequest } from '../services/api';

export default {
  name: 'BookTaxiPage',
  components: {
    InteractiveRouteMap,
    PlacesSearchInput,
    VehicleIcon,
  },
  data() {
    const draft = this.$store.getters['booking/draftTrip'] || {};
    return {
      pickupAddress: draft.pickupAddress || 'Raekoja plats 1, 51003 Tartu, Estonia',
      pickupLat: Number(draft.pickupLat) || 58.3801,
      pickupLng: Number(draft.pickupLng) || 26.7221,
      destinationAddress: draft.destinationAddress || 'Narva mnt 18, 51009 Tartu, Estonia',
      destinationLat: Number(draft.destinationLat) || 58.3854,
      destinationLng: Number(draft.destinationLng) || 26.7253,
      selectedCategory: draft.vehicleCategory || 'Economy',
      paymentMethod: 'wallet',
      promoCode: draft.promoCode || '',
      availablePromos: [],
      promoApplied: null,
      promoFeedback: null,
      scheduleMode: 'now',
      scheduledFor: '',
      rideInstructions: '',
      savedLocations: [],
      routeData: {
        distanceMeters: 2200,
        durationSeconds: 360,
        distanceText: '2.2 km',
        durationText: '6 mins',
        encodedPolyline: '',
        mode: 'haversine_fallback',
      },
      categories: [
        { id: 'Economy', name: 'Economy', capacity: 4, estimatedArrivalMin: 2, estimatedFare: 5.1, originalFare: 5.1, description: 'Affordable everyday electric and hybrid sedans.' },
        { id: 'Comfort', name: 'Comfort', capacity: 4, estimatedArrivalMin: 3, estimatedFare: 6.9, originalFare: 6.9, description: 'Extra legroom and newer climate-controlled cabins.' },
        { id: 'Business', name: 'Business', capacity: 4, estimatedArrivalMin: 4, estimatedFare: 9.8, originalFare: 9.8, description: 'Executive black-car service with quiet cabin preference.' },
        { id: 'Premium', name: 'Premium', capacity: 4, estimatedArrivalMin: 5, estimatedFare: 12.9, originalFare: 12.9, description: 'Flagship luxury sedans with white-glove hospitality.' },
        { id: 'XL', name: 'XL', capacity: 6, estimatedArrivalMin: 5, estimatedFare: 9.0, originalFare: 9.0, description: 'Spacious SUVs and vans for up to 6 passengers.' },
      ],
      submitting: false,
      errorMsg: '',
    };
  },
  computed: {
    isAuthenticated() {
      return this.$store.getters.isAuthenticated;
    },
    wallet() {
      return this.$store.getters.wallet;
    },
    fleetDrivers() {
      return this.isAuthenticated ? this.$store.getters['booking/driverList'] || [] : [];
    },
    insufficientWallet() {
      return Number(this.wallet || 0) < this.selectedFare;
    },
    selectedCatObj() {
      return this.categories.find((c) => c.id === this.selectedCategory) || this.categories[0];
    },
    selectedFare() {
      return Number(this.selectedCatObj ? this.selectedCatObj.estimatedFare : 5.0);
    },
    selectedOriginalFare() {
      return Number(this.selectedCatObj ? (this.selectedCatObj.originalFare || this.selectedCatObj.estimatedFare) : 5.0);
    },
    selectedDiscount() {
      return Math.max(0, Number((this.selectedOriginalFare - this.selectedFare).toFixed(2)));
    },
  },
  mounted() {
    this.loadPromotions();
    this.calculateRoute();
    if (this.isAuthenticated) {
      this.loadUserExtras();
    }
  },
  methods: {
    async loadUserExtras() {
      try {
        const [locs] = await Promise.all([
          apiRequest('/users/saved-locations'),
          this.$store.dispatch('booking/fetchDrivers'),
        ]);
        this.savedLocations = locs.data || [];
      } catch {
        // Ignore when guest
      }
    },
    onPickupSelect(place) {
      this.pickupAddress = place.address;
      this.pickupLat = place.lat;
      this.pickupLng = place.lng;
      this.calculateRoute();
    },
    onDestSelect(place) {
      this.destinationAddress = place.address;
      this.destinationLat = place.lat;
      this.destinationLng = place.lng;
      this.calculateRoute();
    },
    async onPickupDragged(coords) {
      this.pickupLat = coords.lat;
      this.pickupLng = coords.lng;
      try {
        const geo = await apiRequest('/maps/geocode', { method: 'POST', body: coords });
        if (geo.address) this.pickupAddress = geo.address;
      } catch {
        // Keep coordinates
      }
      this.calculateRoute();
    },
    async onDestDragged(coords) {
      this.destinationLat = coords.lat;
      this.destinationLng = coords.lng;
      try {
        const geo = await apiRequest('/maps/geocode', { method: 'POST', body: coords });
        if (geo.address) this.destinationAddress = geo.address;
      } catch {
        // Keep coordinates
      }
      this.calculateRoute();
    },
    applySavedAsDest(loc) {
      this.destinationAddress = loc.address;
      this.destinationLat = loc.lat;
      this.destinationLng = loc.lng;
      this.calculateRoute();
    },
    swapAddresses() {
      const pAddr = this.pickupAddress;
      const pLat = this.pickupLat;
      const pLng = this.pickupLng;
      this.pickupAddress = this.destinationAddress;
      this.pickupLat = this.destinationLat;
      this.pickupLng = this.destinationLng;
      this.destinationAddress = pAddr;
      this.destinationLat = pLat;
      this.destinationLng = pLng;
      this.calculateRoute();
    },
    async loadPromotions() {
      try {
        const res = await apiRequest('/promotions');
        this.availablePromos = (res && res.data) || [];
      } catch {
        this.availablePromos = [];
      }
    },
    selectPromoChip(code) {
      this.promoCode = code;
      this.applyPromoCode();
    },
    clearPromo() {
      this.promoCode = '';
      this.promoApplied = null;
      this.promoFeedback = null;
      this.calculateRoute();
    },
    async applyPromoCode() {
      await this.calculateRoute(true);
    },
    async calculateRoute(fromPromoTrigger = false) {
      try {
        const requestedCode = String(this.promoCode || '').trim().toUpperCase();
        const est = await this.$store.dispatch('booking/estimateRide', {
          pickupLat: this.pickupLat,
          pickupLng: this.pickupLng,
          destinationLat: this.destinationLat,
          destinationLng: this.destinationLng,
          promoCode: requestedCode,
        });
        if (est) {
          this.routeData = {
            distanceMeters: est.distanceMeters,
            durationSeconds: est.durationSeconds,
            distanceText: est.distanceText,
            durationText: est.durationText,
            encodedPolyline: est.encodedPolyline || '',
            mode: est.routeMode || 'haversine_fallback',
          };
          if (Array.isArray(est.categories)) {
            this.categories = est.categories;
          }
          this.promoApplied = est.promoApplied || null;
          if (requestedCode) {
            if (est.promoApplied) {
              this.promoFeedback = {
                ok: true,
                text: `Voucher ${est.promoApplied.code} applied (${est.promoApplied.discountPercent}% off, up to €${Number(est.promoApplied.maxDiscount).toFixed(2)}).`,
              };
            } else if (fromPromoTrigger) {
              this.promoFeedback = {
                ok: false,
                text: `Promo code "${requestedCode}" is invalid or expired.`,
              };
            }
          } else {
            this.promoFeedback = null;
          }
        }
      } catch (err) {
        this.errorMsg = err.message || 'Unable to compute route estimate';
      }
    },
    async confirmBooking() {
      this.errorMsg = '';
      if (!this.isAuthenticated) {
        this.$store.commit('booking/SET_DRAFT_TRIP', {
          pickupAddress: this.pickupAddress,
          pickupLat: this.pickupLat,
          pickupLng: this.pickupLng,
          destinationAddress: this.destinationAddress,
          destinationLat: this.destinationLat,
          destinationLng: this.destinationLng,
          vehicleCategory: this.selectedCategory,
          promoCode: this.promoCode,
        });
        this.$router.push('/login');
        return;
      }

      this.submitting = true;
      try {
        const res = await this.$store.dispatch('booking/bookRide', {
          originAddresses: this.pickupAddress,
          destinationAddresses: this.destinationAddress,
          req_lat: this.pickupLat,
          req_long: this.pickupLng,
          dest_lat: this.destinationLat,
          dest_long: this.destinationLng,
          distanceMeters: this.routeData.distanceMeters,
          durationSeconds: this.routeData.durationSeconds,
          distance: this.routeData.distanceText,
          duration: this.routeData.durationText,
          vehicleCategory: this.selectedCategory,
          paymentMethod: this.paymentMethod,
          promoCode: this.promoCode,
          rideInstructions: this.rideInstructions,
          scheduledFor: this.scheduleMode === 'later' && this.scheduledFor ? this.scheduledFor : null,
        });

        if (res.message === 'No Driver available') {
          this.errorMsg = 'No verified drivers are currently available. Try scheduling your ride for later.';
          return;
        }

        if (res.booking && res.booking.id) {
          this.$router.push(`/tracking/${res.booking.id}`);
        }
      } catch (err) {
        this.errorMsg = err.message || 'Unable to confirm booking';
      } finally {
        this.submitting = false;
      }
    },
  },
};
</script>

<style scoped>
.tx-book-shell {
  display: grid;
  grid-template-columns: 480px 1fr;
  min-height: calc(100vh - 68px);
}
.tx-book-panel {
  padding: 24px;
  border-right: 1px solid var(--tx-border);
  background: var(--tx-surface);
  overflow-y: auto;
  max-height: calc(100vh - 68px);
}
.tx-book-map {
  height: calc(100vh - 68px);
  padding: 16px;
}
.tx-kicker {
  font-family: var(--tx-font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--tx-accent-text);
  letter-spacing: 0.08em;
}
.tx-tier-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  background: var(--tx-surface-2);
  border: 1px solid var(--tx-border);
  border-radius: 12px;
  color: var(--tx-text);
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}
.tx-tier-row.is-selected {
  border-color: var(--tx-accent);
  background: rgba(198, 255, 0, 0.08);
}
.tx-alert-err {
  background: var(--tx-error-soft);
  border: 1px solid var(--tx-error-border);
  color: var(--tx-error);
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13.5px;
}
.tx-promo-chip {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
  color: var(--tx-text);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.tx-promo-chip:hover {
  border-color: var(--tx-accent-border);
  color: var(--tx-accent-text);
}
.tx-promo-chip.is-active {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
}
@media (max-width: 980px) {
  .tx-book-shell { grid-template-columns: 1fr; }
  .tx-book-panel { max-height: none; border-right: none; }
  .tx-book-map { height: 420px; }
}
</style>