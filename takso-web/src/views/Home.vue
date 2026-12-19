<template>
  <div class="tx-landing">
    <!-- Hero Section -->
    <section class="tx-hero">
      <div class="tx-container tx-hero-grid">
        <div>
          <div class="tx-kicker">TARTU MOBILITY NETWORK · 24/7 DISPATCH</div>
          <h1 class="tx-hero-title">
            Precision urban rides, engineered for every route.
          </h1>
          <p class="tx-hero-sub">
            Request verified electric and executive sedans in seconds, track your chauffeur live on Google Maps, and settle transparently from your rider wallet.
          </p>

          <!-- Interactive Ride Booking Widget -->
          <div class="tx-card tx-card-elevated tx-hero-widget">
            <div class="tx-widget-fields">
              <places-search-input
                v-model="pickupAddress"
                label="Pickup"
                placeholder="Enter pickup or detect GPS"
                icon="trip_origin"
                :show-locate="true"
                @select="onSelectPickup"
              />
              <places-search-input
                v-model="destinationAddress"
                label="Destination"
                placeholder="Where are you heading?"
                icon="flag"
                @select="onSelectDestination"
              />
            </div>

            <div class="tx-widget-footer">
              <div v-if="previewEstimate" class="tx-widget-quote">
                <span class="tx-muted">Est. Economy</span>
                <strong class="tx-num" style="font-size: 18px; color: var(--tx-accent);">
                  €{{ previewEstimate.categories[0].estimatedFare.toFixed(2) }}
                </strong>
                <span class="tx-muted tx-mono">
                  {{ previewEstimate.distanceText }} · {{ previewEstimate.durationText }}
                </span>
              </div>
              <div v-else class="tx-muted" style="font-size: 13px;">
                Instant server-verified fare quote across 5 vehicle tiers
              </div>

              <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                <button type="button" class="tx-btn tx-btn-secondary" @click="computePreview">
                  Calculate Fare
                </button>
                <button type="button" class="tx-btn tx-btn-primary" @click="proceedToBooking">
                  Book This Ride
                  <i class="material-icons" style="font-size: 17px;">arrow_forward</i>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="tx-hero-visual">
          <img
            src="/images/hero_mobility_sedan_1797065440139.jpg"
            alt="TAXIAPP electric executive fleet sedan at twilight"
            class="tx-hero-img"
          />
          <div class="tx-hero-caption">
            <div>
              <div class="tx-display" style="font-weight: 700; font-size: 15px;">Five Dedicated Fleet Tiers</div>
              <div class="tx-muted" style="font-size: 12.5px;">Economy · Comfort · Business · Premium · XL</div>
            </div>
            <div class="tx-mono" style="color: var(--tx-accent); font-weight: 700; font-size: 13px;">
              AVG ETA 3 MIN
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Service Categories -->
    <section class="tx-section">
      <div class="tx-container">
        <div class="tx-section-head">
          <div class="tx-kicker">FLEET ARCHITECTURE</div>
          <h2>Choose the cabin built for your trip</h2>
        </div>

        <div class="tx-categories-grid">
          <div v-for="cat in categories" :key="cat.id" class="tx-card tx-cat-card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <vehicle-icon :category="cat.id" :active="cat.id === 'Business'" />
              <span class="tx-mono tx-muted" style="font-size: 12px;">{{ cat.capacity }} SEATS</span>
            </div>
            <div class="tx-display" style="font-size: 18px; font-weight: 700; margin-top: 14px;">
              {{ cat.id }}
            </div>
            <p class="tx-muted" style="font-size: 13.5px; line-height: 1.55; margin: 8px 0 14px;">
              {{ cat.desc }}
            </p>
            <div class="tx-mono" style="font-size: 12.5px; color: var(--tx-accent);">
              From €{{ cat.base.toFixed(2) }} base · €{{ cat.km.toFixed(2) }}/km
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- How It Works -->
    <section class="tx-section tx-section-alt">
      <div class="tx-container">
        <div class="tx-section-head">
          <div class="tx-kicker">WORKFLOW</div>
          <h2>From tap to drop-off without friction</h2>
        </div>

        <div class="tx-grid-3">
          <div v-for="step in steps" :key="step.num" class="tx-card">
            <div class="tx-mono" style="color: var(--tx-accent); font-size: 13px; font-weight: 700;">
              {{ step.num }}
            </div>
            <h3 style="margin: 10px 0 8px; font-size: 19px;">{{ step.title }}</h3>
            <p class="tx-muted" style="font-size: 14px; line-height: 1.6; margin: 0;">
              {{ step.body }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Why Choose Us & Safety Features -->
    <section class="tx-section">
      <div class="tx-container tx-split-feature">
        <div>
          <img
            src="/images/urban_night_transit_1797065442263.jpg"
            alt="TAXIAPP night transit safety and route tracking"
            class="tx-feature-img"
          />
        </div>
        <div>
          <div class="tx-kicker">SAFETY &amp; TELEMETRY</div>
          <h2 style="font-size: 32px; margin: 8px 0 14px;">Verified drivers and auditable trips</h2>
          <p class="tx-muted" style="font-size: 15px; line-height: 1.65; margin-bottom: 24px;">
            Every dispatch is governed by server-side fare verification, explicit driver credential checks, and encrypted Socket.IO live room authorization.
          </p>
          <div class="tx-grid-2">
            <div class="tx-surface-sub" style="padding: 16px;">
              <div style="font-weight: 700; margin-bottom: 4px;">Verified Fleet Onboarding</div>
              <div class="tx-muted" style="font-size: 13px;">Operations approve every driver license and plate before automated matching.</div>
            </div>
            <div class="tx-surface-sub" style="padding: 16px;">
              <div style="font-weight: 700; margin-bottom: 4px;">Server-Calculated Fares</div>
              <div class="tx-muted" style="font-size: 13px;">Transparent distance and time quotes locked before you confirm pickup.</div>
            </div>
            <div class="tx-surface-sub" style="padding: 16px;">
              <div style="font-weight: 700; margin-bottom: 4px;">Live Route Telemetry</div>
              <div class="tx-muted" style="font-size: 13px;">Track vehicle approach, arrival, and trip progress stage by stage.</div>
            </div>
            <div class="tx-surface-sub" style="padding: 16px;">
              <div style="font-weight: 700; margin-bottom: 4px;">Instant Digital Receipts</div>
              <div class="tx-muted" style="font-size: 13px;">Downloadable trip summaries and wallet transaction ledgers on demand.</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Driver Recruitment Section -->
    <section class="tx-section tx-section-alt">
      <div class="tx-container tx-split-feature">
        <div>
          <div class="tx-kicker">FOR DRIVERS &amp; FLEET OWNERS</div>
          <h2 style="font-size: 32px; margin: 8px 0 14px;">Keep 85% of every completed fare</h2>
          <p class="tx-muted" style="font-size: 15px; line-height: 1.65; margin-bottom: 22px;">
            Switch between Available, Busy, Off-duty, and Invisible at will. Manage incoming dispatches, navigate pickups, and inspect daily, weekly, and monthly payouts in one dedicated console.
          </p>
          <div style="display: flex; gap: 12px; flex-wrap: wrap;">
            <router-link to="/registerdriver" class="tx-btn tx-btn-primary">
              Apply as a Driver
            </router-link>
            <router-link to="/login" class="tx-btn tx-btn-secondary">
              Driver Sign In
            </router-link>
          </div>
        </div>
        <div>
          <img
            src="/images/fleet_cockpit_partner_1797065443334.jpg"
            alt="TAXIAPP driver cockpit and digital dispatch interface"
            class="tx-feature-img"
          />
        </div>
      </div>
    </section>

    <!-- Testimonials -->
    <section class="tx-section">
      <div class="tx-container">
        <div class="tx-section-head">
          <div class="tx-kicker">RIDER &amp; PARTNER VOICES</div>
          <h2>Trusted across daily commutes and airport runs</h2>
        </div>

        <div class="tx-grid-3">
          <div v-for="quote in testimonials" :key="quote.author" class="tx-card">
            <p style="font-size: 14.5px; line-height: 1.65; margin: 0 0 16px;">
              “{{ quote.text }}”
            </p>
            <div style="font-weight: 700; font-size: 13.5px;">{{ quote.author }}</div>
            <div class="tx-muted" style="font-size: 12.5px;">{{ quote.role }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="tx-section tx-section-alt">
      <div class="tx-container" style="max-width: 860px;">
        <div class="tx-section-head">
          <div class="tx-kicker">QUESTIONS</div>
          <h2>Frequently asked</h2>
        </div>

        <div style="display: flex; flex-direction: column; gap: 12px;">
          <div v-for="(item, idx) in faqs" :key="item.q" class="tx-card" style="padding: 16px 20px;">
            <button type="button" class="tx-faq-trigger" @click="openFaq = openFaq === idx ? -1 : idx">
              <span>{{ item.q }}</span>
              <i class="material-icons">{{ openFaq === idx ? 'remove' : 'add' }}</i>
            </button>
            <div v-if="openFaq === idx" class="tx-muted" style="font-size: 14px; line-height: 1.6; margin-top: 10px;">
              {{ item.a }}
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script>
import PlacesSearchInput from '../components/PlacesSearchInput.vue';
import VehicleIcon from '../components/VehicleIcon.vue';
import { apiRequest } from '../services/api';

export default {
  name: 'HomePage',
  components: {
    PlacesSearchInput,
    VehicleIcon,
  },
  data() {
    return {
      pickupAddress: 'Raekoja plats 1, 51003 Tartu, Estonia',
      pickupLat: 58.3801,
      pickupLng: 26.7221,
      destinationAddress: 'Narva mnt 18, 51009 Tartu, Estonia',
      destinationLat: 58.3854,
      destinationLng: 26.7253,
      previewEstimate: null,
      openFaq: 0,
      categories: [
        { id: 'Economy', capacity: 4, base: 2.5, km: 0.78, desc: 'Compact EVs and hybrids for quick everyday city trips.' },
        { id: 'Comfort', capacity: 4, base: 3.4, km: 1.05, desc: 'Extra legroom, newer sedans, and top-rated chauffeurs.' },
        { id: 'Business', capacity: 4, base: 5.0, km: 1.45, desc: 'Executive black-car service tuned for quiet client transit.' },
        { id: 'Premium', capacity: 4, base: 6.8, km: 1.85, desc: 'Flagship luxury electric fleet with priority dispatch.' },
        { id: 'XL', capacity: 6, base: 4.5, km: 1.35, desc: 'Spacious 6-seat MPVs and SUVs for groups or luggage.' },
      ],
      steps: [
        { num: '01 / ROUTE', title: 'Set pickup & preview fare', body: 'Detect GPS or search any address, drag markers to refine curb pickup, and compare 5 fleet tiers instantly.' },
        { num: '02 / MATCH', title: 'Live chauffeur dispatch', body: 'Your request is locked atomically with the nearest verified driver in your tier with real-time Socket.IO status updates.' },
        { num: '03 / SETTLE', title: 'Seamless payment & receipt', body: 'Pay via wallet or cash at drop-off, inspect your itemized trip receipt, and rate your driver.' },
      ],
      testimonials: [
        {
          text: 'The Business tier arrives reliably within four minutes at Delta Centre, and having itemized receipts in my trip history makes expense reporting effortless.',
          author: 'Mari-Liis Väli',
          role: 'Product Lead · Tartu',
        },
        {
          text: 'Switching availability states and seeing net 85% earnings after each completed drop-off gives me complete clarity over my weekly shifts.',
          author: 'Marcus Tamm',
          role: 'Verified EV Partner Driver',
        },
        {
          text: 'Being able to schedule an XL van for 05:30 airport departures without wondering about surge surprises is a huge upgrade.',
          author: 'Henrik Kallas',
          role: 'Frequent Flyer · Ülenurme Route',
        },
      ],
      faqs: [
        {
          q: 'How are ride fares calculated?',
          a: 'Every quote is computed server-side using Google Routes API distance and traffic duration (with deterministic Haversine fallback), your selected vehicle tier, and any active promo code.',
        },
        {
          q: 'Can I book a ride without installing an app?',
          a: 'Yes. TAXIAPP runs in your desktop or mobile browser with geolocation detection, draggable Google Maps pins, and live ride tracking.',
        },
        {
          q: 'How do driver verification and payouts work?',
          a: 'Drivers upload license and vehicle details at registration. Operations verify credentials before enabling live dispatch. Drivers earn 85% of each settled fare, with audited cash confirmation for cash trips.',
        },
        {
          q: 'What payment methods are supported?',
          a: 'Existing TAXIAPP Wallet credit and Cash to Driver are active. Online wallet top-ups and card payments are temporarily disabled until verified payment-provider reconciliation is configured.',
        },
      ],
    };
  },
  mounted() {
    this.computePreview();
  },
  methods: {
    onSelectPickup(place) {
      this.pickupAddress = place.address;
      this.pickupLat = place.lat;
      this.pickupLng = place.lng;
      this.computePreview();
    },
    onSelectDestination(place) {
      this.destinationAddress = place.address;
      this.destinationLat = place.lat;
      this.destinationLng = place.lng;
      this.computePreview();
    },
    async computePreview() {
      try {
        const res = await apiRequest('/bookings/estimate', {
          method: 'POST',
          body: {
            pickupLat: this.pickupLat,
            pickupLng: this.pickupLng,
            destinationLat: this.destinationLat,
            destinationLng: this.destinationLng,
          },
        });
        this.previewEstimate = res;
      } catch {
        this.previewEstimate = null;
      }
    },
    proceedToBooking() {
      this.$store.commit('booking/SET_DRAFT_TRIP', {
        pickupAddress: this.pickupAddress,
        pickupLat: this.pickupLat,
        pickupLng: this.pickupLng,
        destinationAddress: this.destinationAddress,
        destinationLat: this.destinationLat,
        destinationLng: this.destinationLng,
      });
      this.$router.push('/booktaxi');
    },
  },
};
</script>

<style scoped>
.tx-hero {
  padding: 52px 0 64px;
}
.tx-hero-grid {
  display: grid;
  grid-template-columns: 1.12fr 0.88fr;
  gap: 36px;
  align-items: center;
}
.tx-kicker {
  font-family: var(--tx-font-mono);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--tx-accent);
  margin-bottom: 10px;
}
.theme-light .tx-kicker {
  color: #4A6400;
}
.tx-hero-title {
  font-size: clamp(34px, 4.4vw, 52px);
  line-height: 1.07;
  font-weight: 800;
  margin: 0 0 16px;
}
.tx-hero-sub {
  font-size: 16.5px;
  line-height: 1.6;
  color: var(--tx-muted);
  margin: 0 0 26px;
  max-width: 560px;
}
.tx-hero-widget {
  padding: 20px;
}
.tx-widget-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.tx-widget-footer {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--tx-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.tx-widget-quote {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}
.tx-hero-visual {
  border-radius: 20px;
  overflow: hidden;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface);
  box-shadow: var(--tx-shadow);
}
.tx-hero-img {
  display: block;
  width: 100%;
  height: 360px;
  object-fit: cover;
}
.tx-hero-caption {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--tx-border);
}
.tx-section {
  padding: 64px 0;
}
.tx-section-alt {
  background: var(--tx-surface);
  border-top: 1px solid var(--tx-border);
  border-bottom: 1px solid var(--tx-border);
}
.tx-section-head {
  margin-bottom: 28px;
}
.tx-section-head h2 {
  font-size: 30px;
  margin: 0;
}
.tx-categories-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
}
.tx-cat-card:hover {
  border-color: var(--tx-accent);
  transform: translateY(-2px);
}
.tx-split-feature {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 36px;
  align-items: center;
}
.tx-feature-img {
  width: 100%;
  height: 340px;
  object-fit: cover;
  border-radius: 18px;
  border: 1px solid var(--tx-border-strong);
}
.tx-faq-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: none;
  border: none;
  color: var(--tx-text);
  font-family: var(--tx-font-display);
  font-size: 15.5px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}
@media (max-width: 1080px) {
  .tx-categories-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tx-hero-grid,
  .tx-split-feature { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .tx-widget-fields,
  .tx-categories-grid { grid-template-columns: 1fr; }
}
</style>
