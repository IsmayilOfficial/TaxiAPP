<template>
  <div v-if="visible && booking" class="tx-modal-backdrop" @click.self="onCancel">
    <div class="tx-modal tx-sos-modal" role="dialog" aria-modal="true" aria-labelledby="sos-modal-title">
      <!-- Header -->
      <div class="tx-sos-header">
        <div style="display: flex; align-items: center; gap: 10px;">
          <div class="tx-sos-icon-badge" :class="{ 'is-active-sos': isSosActive }">
            <i class="material-icons" style="font-size: 26px;">emergency</i>
          </div>
          <div>
            <div class="tx-sos-eyebrow">
              {{ isSosActive ? 'EMERGENCY PROTOCOL ACTIVE' : 'EMERGENCY ASSISTANCE' }}
            </div>
            <h2 id="sos-modal-title" class="tx-sos-title">
              SOS Emergency Dispatch
            </h2>
          </div>
        </div>
        <button
          type="button"
          class="tx-btn tx-btn-ghost tx-btn-sm"
          :disabled="submitting"
          aria-label="Close emergency modal"
          @click="onCancel"
        >
          <i class="material-icons" style="font-size: 18px;">close</i>
        </button>
      </div>

      <!-- Active SOS Status Callout if already triggered -->
      <div v-if="isSosActive" class="tx-sos-active-callout">
        <i class="material-icons" style="font-size: 22px; color: var(--tx-error); flex-shrink: 0;">warning</i>
        <div style="flex: 1; min-width: 0;">
          <div style="font-weight: 700; font-size: 14px; color: var(--tx-error);">
            SOS Alert Broadcasted to Operations
          </div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 2px;">
            Triggered at <span class="tx-mono">{{ formatTime(activeAlert.createdAt) }}</span>. Live GPS coordinates and trip details are being monitored.
          </div>
        </div>
        <button
          type="button"
          class="tx-btn tx-btn-secondary tx-btn-sm"
          :disabled="submitting"
          @click="resolveEmergency"
        >
          I am Safe
        </button>
      </div>

      <!-- Primary Action: Direct Dial Local Authorities (112) -->
      <div class="tx-sos-authorities-box">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
          <div>
            <div class="tx-label" style="color: var(--tx-error); margin-bottom: 2px;">Local Authorities Direct Dial</div>
            <div style="font-size: 13px;" class="tx-muted">
              Connect immediately with police, ambulance, and rescue services.
            </div>
          </div>
          <a
            :href="`tel:${emergencyNumber}`"
            class="tx-btn tx-sos-dial-btn"
            @click="onDialAuthorities"
          >
            <i class="material-icons" style="font-size: 20px;">call</i>
            Call Emergency ({{ emergencyNumber }})
          </a>
        </div>
      </div>

      <!-- Live Coordinates & Trip Identification (Read to Authorities) -->
      <div class="tx-surface-sub" style="padding: 14px; margin-top: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span class="tx-label" style="margin-bottom: 0;">Live Trip &amp; Vehicle Identifiers</span>
          <button
            type="button"
            class="tx-btn tx-btn-ghost tx-btn-sm"
            style="font-size: 11.5px; padding: 4px 8px;"
            @click="copyTripDetails"
          >
            <i class="material-icons" style="font-size: 14px;">{{ copied ? 'check' : 'content_copy' }}</i>
            {{ copied ? 'Copied' : 'Copy Dispatch Summary' }}
          </button>
        </div>

        <div class="tx-sos-info-grid">
          <div>
            <span class="tx-muted" style="font-size: 11.5px; display: block;">Current Coordinates:</span>
            <strong class="tx-mono tx-num" style="font-size: 13.5px; color: var(--tx-accent-text);">
              {{ currentLat.toFixed(5) }}, {{ currentLng.toFixed(5) }}
            </strong>
          </div>
          <div>
            <span class="tx-muted" style="font-size: 11.5px; display: block;">Booking Code:</span>
            <strong class="tx-mono" style="font-size: 13.5px;">{{ booking.bookingCode }}</strong>
          </div>
          <div>
            <span class="tx-muted" style="font-size: 11.5px; display: block;">Vehicle Plate &amp; Model:</span>
            <strong style="font-size: 13px;">
              {{ vehicleSummary }}
            </strong>
          </div>
          <div>
            <span class="tx-muted" style="font-size: 11.5px; display: block;">Chauffeur:</span>
            <strong style="font-size: 13px;">
              {{ driverSummary }}
            </strong>
          </div>
        </div>

        <div class="tx-muted" style="font-size: 12px; margin-top: 8px; border-top: 1px solid var(--tx-border); padding-top: 8px;">
          <strong>Route:</strong> {{ booking.pickupAddress }} → {{ booking.destinationAddress }}
        </div>
      </div>

      <!-- Emergency Contacts & Live Share -->
      <div style="margin-top: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
          <div>
            <label class="tx-label" style="margin-bottom: 0;">Emergency Contacts &amp; SMS Broadcast</label>
            <span class="tx-muted" style="font-size: 12px;">Share live GPS coordinates and tracking URL with trusted contacts</span>
          </div>
          <button
            type="button"
            class="tx-btn tx-btn-ghost tx-btn-sm"
            style="font-size: 11px; padding: 4px 8px;"
            @click="showAddContact = !showAddContact"
          >
            {{ showAddContact ? 'Cancel' : '+ Add Contact' }}
          </button>
        </div>

        <!-- Inline Add Contact Form -->
        <div v-if="showAddContact" class="tx-surface-sub" style="padding: 12px; margin-bottom: 12px;">
          <div class="tx-grid-3" style="gap: 8px;">
            <input v-model.trim="newContact.name" type="text" class="tx-input" placeholder="Contact Name (e.g. Helena)" />
            <input v-model.trim="newContact.phone" type="tel" class="tx-input" placeholder="Phone (+372 555 1234)" />
            <select v-model="newContact.relationship" class="tx-select">
              <option value="Family">Family</option>
              <option value="Spouse">Spouse</option>
              <option value="Friend">Friend</option>
              <option value="Colleague">Colleague</option>
            </select>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
            <button
              type="button"
              class="tx-btn tx-btn-primary tx-btn-sm"
              :disabled="!newContact.name || !newContact.phone || addingContact"
              @click="saveNewContact"
            >
              {{ addingContact ? 'Saving...' : 'Save Emergency Contact' }}
            </button>
          </div>
        </div>

        <!-- Contacts List -->
        <div v-if="contacts.length === 0" class="tx-empty" style="padding: 16px;">
          No emergency contacts configured yet. Add a contact above to send 1-tap live GPS coordinates.
        </div>
        <div v-else style="display: flex; flex-direction: column; gap: 8px;">
          <div
            v-for="c in contacts"
            :key="c.id"
            class="tx-surface-sub"
            style="padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;"
          >
            <div>
              <div style="font-weight: 700; font-size: 13.5px;">{{ c.name }} ({{ c.relationship }})</div>
              <div class="tx-mono tx-muted" style="font-size: 12px;">{{ c.phone }}</div>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              <a
                :href="`sms:${c.phone}?body=${encodeURIComponent(emergencyShareText)}`"
                class="tx-btn tx-btn-secondary tx-btn-sm"
                title="Send pre-filled SMS with coordinates"
              >
                <i class="material-icons" style="font-size: 14px;">sms</i>
                Send SMS
              </a>
              <a
                :href="`https://api.whatsapp.com/send?phone=${cleanPhone(c.phone)}&text=${encodeURIComponent(emergencyShareText)}`"
                target="_blank"
                rel="noopener noreferrer"
                class="tx-btn tx-btn-ghost tx-btn-sm"
                title="Send via WhatsApp"
              >
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- General Instant Share Links -->
      <div style="margin-top: 14px; display: flex; gap: 8px; flex-wrap: wrap;">
        <button
          type="button"
          class="tx-btn tx-btn-secondary tx-btn-sm"
          @click="shareViaWebShare"
        >
          <i class="material-icons" style="font-size: 15px;">share</i>
          Share Live Location &amp; Ride Link
        </button>
        <a
          :href="`sms:?body=${encodeURIComponent(emergencyShareText)}`"
          class="tx-btn tx-btn-ghost tx-btn-sm"
        >
          <i class="material-icons" style="font-size: 15px;">textsms</i>
          Open SMS App
        </a>
      </div>

      <!-- Trigger Platform SOS Broadcast -->
      <div v-if="!isSosActive" style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--tx-border); display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
        <div class="tx-muted" style="font-size: 12.5px; max-width: 320px;">
          Notifies TAXIAPP Operations Room in real-time and archives coordinates in audit log.
        </div>
        <button
          type="button"
          class="tx-btn tx-btn-danger"
          :disabled="submitting"
          @click="triggerPlatformSos"
        >
          <i class="material-icons" style="font-size: 17px;">sos</i>
          {{ submitting ? 'Broadcasting...' : 'Broadcast SOS Alert' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'SosEmergencyModal',
  props: {
    visible: {
      type: Boolean,
      default: false,
    },
    booking: {
      type: Object,
      default: null,
    },
    liveCoords: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      emergencyNumber: '112',
      contacts: [],
      activeAlert: null,
      submitting: false,
      copied: false,
      showAddContact: false,
      addingContact: false,
      newContact: {
        name: '',
        phone: '',
        relationship: 'Family',
      },
    };
  },
  computed: {
    isSosActive() {
      return Boolean(this.activeAlert && this.activeAlert.status === 'ACTIVE');
    },
    currentLat() {
      if (this.liveCoords && Number.isFinite(Number(this.liveCoords.lat || this.liveCoords.latitude))) {
        return Number(this.liveCoords.lat || this.liveCoords.latitude);
      }
      if (this.booking && this.booking.driver && Number.isFinite(Number(this.booking.driver.latitude))) {
        return Number(this.booking.driver.latitude);
      }
      return this.booking ? Number(this.booking.pickupLat) : 58.3801;
    },
    currentLng() {
      if (this.liveCoords && Number.isFinite(Number(this.liveCoords.lng || this.liveCoords.longitude))) {
        return Number(this.liveCoords.lng || this.liveCoords.longitude);
      }
      if (this.booking && this.booking.driver && Number.isFinite(Number(this.booking.driver.longitude))) {
        return Number(this.booking.driver.longitude);
      }
      return this.booking ? Number(this.booking.pickupLng) : 26.7221;
    },
    vehicleSummary() {
      if (!this.booking) return 'Standard Fleet Cab';
      if (this.booking.vehicle) {
        return `${this.booking.vehicle.color} ${this.booking.vehicle.make} ${this.booking.vehicle.model} (${this.booking.vehicle.plateNumber})`;
      }
      return `${this.booking.vehicleCategory} Taxi`;
    },
    driverSummary() {
      if (!this.booking || !this.booking.driver) return 'Assigned Driver';
      return `${this.booking.driver.fullName} (${this.booking.driver.mobileNumber || 'No phone'})`;
    },
    trackingUrl() {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      return this.booking ? `${origin}/tracking/${this.booking.id}` : origin;
    },
    emergencyShareText() {
      if (!this.booking) return '';
      const riderName = this.booking.customerName || (this.$store.getters.userProfile && this.$store.getters.userProfile.fullName) || 'Passenger';
      return `EMERGENCY ALERT: ${riderName} triggered SOS during TAXIAPP ride ${this.booking.bookingCode}. Live GPS: ${this.currentLat.toFixed(5)}, ${this.currentLng.toFixed(5)}. Vehicle: ${this.vehicleSummary}. Driver: ${this.driverSummary}. Live tracking map: ${this.trackingUrl}`;
    },
  },
  watch: {
    visible(val) {
      if (val) {
        this.loadEmergencyData();
      }
    },
  },
  methods: {
    cleanPhone(p) {
      return String(p || '').replace(/[^0-9+]/g, '');
    },
    formatTime(iso) {
      if (!iso) return '';
      return new Date(iso).toLocaleTimeString();
    },
    async loadEmergencyData() {
      if (!this.booking) return;
      try {
        const [contactList, sosRes] = await Promise.all([
          this.$store.dispatch('booking/fetchEmergencyContacts'),
          this.$store.dispatch('booking/fetchBookingSos', this.booking.id),
        ]);
        this.contacts = contactList || [];
        this.activeAlert = (sosRes && sosRes.alert) || null;
      } catch {
        // Fallback gracefully
      }
    },
    onCancel() {
      this.$emit('close');
    },
    onDialAuthorities() {
      this.$store.dispatch('notification/pushToast', {
        title: 'Emergency Dial Initiated',
        message: 'Connecting to local emergency services (112).',
        variant: 'info',
      });
      // Also automatically trigger platform SOS alert so ops is aware
      if (!this.isSosActive) {
        this.triggerPlatformSos(false);
      }
    },
    async copyTripDetails() {
      try {
        await navigator.clipboard.writeText(this.emergencyShareText);
        this.copied = true;
        setTimeout(() => {
          this.copied = false;
        }, 2200);
        this.$store.dispatch('notification/pushToast', {
          title: 'Emergency Summary Copied',
          message: 'GPS coordinates, vehicle plate, and live link copied to clipboard.',
          variant: 'success',
        });
      } catch {
        this.$store.dispatch('notification/pushToast', {
          title: 'Copy Failed',
          message: 'Please manually copy the emergency text.',
          variant: 'error',
        });
      }
    },
    async shareViaWebShare() {
      if (navigator.share) {
        try {
          await navigator.share({
            title: `TAXIAPP SOS Emergency · ${this.booking.bookingCode}`,
            text: this.emergencyShareText,
            url: this.trackingUrl,
          });
        } catch {
          // User dismissed or share error
        }
      } else {
        this.copyTripDetails();
      }
    },
    async saveNewContact() {
      if (!this.newContact.name || !this.newContact.phone) return;
      this.addingContact = true;
      try {
        const created = await this.$store.dispatch('booking/addEmergencyContact', this.newContact);
        this.contacts.unshift(created);
        this.newContact = { name: '', phone: '', relationship: 'Family' };
        this.showAddContact = false;
        this.$store.dispatch('notification/pushToast', {
          title: 'Emergency Contact Saved',
          message: `${created.name} added to your trusted emergency contacts.`,
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Failed to Save Contact',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.addingContact = false;
      }
    },
    async triggerPlatformSos(showToast = true) {
      if (!this.booking || this.submitting) return;
      this.submitting = true;
      try {
        const res = await this.$store.dispatch('booking/triggerSos', {
          bookingId: this.booking.id,
          latitude: this.currentLat,
          longitude: this.currentLng,
          address: this.booking.destinationAddress,
          notes: 'SOS assistance requested from active ride screen',
        });
        this.activeAlert = res.alert;
        if (showToast) {
          this.$store.dispatch('notification/pushToast', {
            title: 'SOS Alert Dispatched',
            message: 'Emergency services protocol activated. Operations room and contacts alerted.',
            variant: 'error',
          });
        }
        this.$emit('sos-triggered', res);
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'SOS Dispatch Failed',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.submitting = false;
      }
    },
    async resolveEmergency() {
      if (!this.booking || this.submitting) return;
      this.submitting = true;
      try {
        await this.$store.dispatch('booking/resolveSos', this.booking.id);
        this.activeAlert = null;
        this.$store.dispatch('notification/pushToast', {
          title: 'Emergency Resolved',
          message: 'SOS alert has been cancelled and marked safe.',
          variant: 'success',
        });
        this.$emit('sos-resolved');
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Error Resolving SOS',
          message: err.message,
          variant: 'error',
        });
      } finally {
        this.submitting = false;
      }
    },
  },
};
</script>

<style scoped>
.tx-sos-modal {
  max-width: 580px;
  border-color: rgba(255, 92, 104, 0.45);
}
.tx-sos-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
.tx-sos-icon-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 92, 104, 0.15);
  border: 1px solid rgba(255, 92, 104, 0.4);
  color: var(--tx-error);
  display: flex;
  align-items: center;
  justify-content: center;
}
.tx-sos-icon-badge.is-active-sos {
  background: var(--tx-error);
  color: #FFFFFF;
  box-shadow: 0 0 16px rgba(255, 92, 104, 0.5);
  animation: txPulseGlow 1.6s infinite;
}
@keyframes txPulseGlow {
  0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255, 92, 104, 0.6); }
  70% { transform: scale(1.05); box-shadow: 0 0 0 12px rgba(255, 92, 104, 0); }
  100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255, 92, 104, 0); }
}
.tx-sos-eyebrow {
  font-family: var(--tx-font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--tx-error);
  letter-spacing: 0.08em;
}
.tx-sos-title {
  margin: 3px 0 0;
  font-size: 22px;
  line-height: 1.25;
}
.tx-sos-active-callout {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(255, 92, 104, 0.12);
  border: 1px solid rgba(255, 92, 104, 0.45);
}
.tx-sos-authorities-box {
  margin-top: 16px;
  padding: 14px;
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(255, 92, 104, 0.12), rgba(255, 92, 104, 0.04));
  border: 1px solid rgba(255, 92, 104, 0.4);
}
.tx-sos-dial-btn {
  background: var(--tx-error);
  color: #FFFFFF;
  font-weight: 700;
  padding: 11px 18px;
  border-radius: 10px;
  text-decoration: none;
}
.tx-sos-dial-btn:hover {
  background: #E84451;
  transform: translateY(-1px);
}
.tx-sos-info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 4px;
}
@media (max-width: 540px) {
  .tx-sos-info-grid {
    grid-template-columns: 1fr;
  }
}
</style>
