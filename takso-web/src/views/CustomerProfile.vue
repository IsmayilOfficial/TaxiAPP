<template>
  <div class="tx-container tx-page">
    <div style="margin-bottom: 24px;">
      <div class="tx-kicker">ACCOUNT &amp; PREFERENCES</div>
      <h1 style="font-size: 30px; margin: 4px 0 0;">Customer Profile &amp; Wallet</h1>
    </div>

    <div class="tx-grid-2">
      <!-- Personal Info & Privacy -->
      <div class="tx-card">
        <h3 style="margin: 0 0 16px;">Personal Information</h3>
        <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 18px;">
          <img
            :src="avatarUrl || '/images/driver_avatar_portrait_1797065439892.jpg'"
            alt="Profile avatar"
            style="width: 64px; height: 64px; border-radius: 16px; object-fit: cover; border: 1px solid var(--tx-border-strong);"
          />
          <div>
            <div style="font-weight: 700; font-size: 17px;">{{ fullName }}</div>
            <div class="tx-muted" style="font-size: 13px;">{{ email }}</div>
          </div>
        </div>

        <form @submit.prevent="saveProfile" style="display: flex; flex-direction: column; gap: 12px;">
          <div>
            <label class="tx-label">Full Name</label>
            <input v-model.trim="fullName" type="text" required class="tx-input" />
          </div>
          <div>
            <label class="tx-label">Mobile Number</label>
            <input v-model.trim="mobileNumber" type="tel" class="tx-input" />
          </div>
          <div>
            <label class="tx-label">Avatar Image URL</label>
            <input v-model.trim="avatarUrl" type="text" class="tx-input" />
          </div>

          <label style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; cursor: pointer;">
            <input v-model="privacyShareLocation" type="checkbox" />
            Share pickup GPS coordinates with assigned drivers
          </label>
          <label style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; cursor: pointer;">
            <input v-model="notificationsEnabled" type="checkbox" />
            Receive dispatch and receipt notifications
          </label>

          <div class="tx-surface-sub" style="padding: 12px 14px; margin-top: 4px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
            <div>
              <div style="font-size: 13.5px; font-weight: 700;">Interface Theme</div>
              <div class="tx-muted" style="font-size: 12px;">Switch between dark and light appearance</div>
            </div>
            <div style="display: inline-flex; gap: 6px;">
              <button
                type="button"
                class="tx-btn tx-btn-sm"
                :class="!isLightTheme ? 'tx-btn-primary' : 'tx-btn-ghost'"
                @click="$store.dispatch('setTheme', 'dark')"
              >
                Dark
              </button>
              <button
                type="button"
                class="tx-btn tx-btn-sm"
                :class="isLightTheme ? 'tx-btn-primary' : 'tx-btn-ghost'"
                @click="$store.dispatch('setTheme', 'light')"
              >
                Light
              </button>
            </div>
          </div>

          <button type="submit" class="tx-btn tx-btn-primary" style="align-self: flex-start; margin-top: 6px;">
            Save Profile
          </button>
        </form>
      </div>

      <!-- Wallet & Payment Methods -->
      <div style="display: flex; flex-direction: column; gap: 20px;">
        <div class="tx-card">
          <h3 style="margin: 0 0 12px;">Wallet &amp; Payment Methods</h3>
          <div class="tx-surface-sub" style="padding: 16px; margin-bottom: 16px;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
              <div>
                <div class="tx-label">Current Balance</div>
                <div class="tx-num" style="font-size: 30px; font-weight: 700; color: var(--tx-accent-text);">
                  €{{ wallet }}
                </div>
              </div>
              <div style="display: flex; gap: 8px; align-items: center;">
                <input
                  v-model.number="topUpAmount"
                  type="number"
                  min="5"
                  max="500"
                  disabled
                  title="Wallet top-ups are temporarily disabled"
                  class="tx-input"
                  style="width: 100px; opacity: 0.55; cursor: not-allowed;"
                />
                <button
                  type="button"
                  disabled
                  title="Wallet top-ups are temporarily disabled"
                  class="tx-btn tx-btn-secondary"
                  style="opacity: 0.65; cursor: not-allowed;"
                >
                  Top-Up Disabled
                </button>
              </div>
            </div>
            <div class="tx-muted" style="font-size: 12px; margin-top: 10px;">
              Online wallet top-ups are temporarily disabled until verified payment-provider reconciliation is configured. Existing starter or prepaid wallet balances remain usable alongside Cash to Driver.
            </div>
          </div>

          <div v-for="m in paymentMethods" :key="m.id" style="padding: 10px 0; border-bottom: 1px solid var(--tx-border); display: flex; justify-content: space-between; gap: 10px;">
            <div>
              <div style="font-weight: 700; font-size: 14px;">{{ m.label }}</div>
              <div class="tx-muted" style="font-size: 12.5px;">{{ m.description }}</div>
            </div>
            <span class="tx-status-tag" :class="m.status === 'active' ? 'tx-status-tag--success' : 'tx-status-tag--warning'">
              {{ m.status === 'active' ? 'Active' : 'Disabled' }}
            </span>
          </div>
        </div>

        <!-- Password Management -->
        <div class="tx-card">
          <h3 style="margin: 0 0 14px;">Password Management</h3>
          <form @submit.prevent="changePassword" style="display: flex; flex-direction: column; gap: 12px;">
            <div>
              <label class="tx-label">Current Password</label>
              <input v-model="currentPassword" type="password" class="tx-input" placeholder="Leave blank if Google-only account" />
            </div>
            <div>
              <label class="tx-label">New Password</label>
              <input v-model="newPassword" type="password" required minlength="6" class="tx-input" placeholder="Minimum 6 characters" />
            </div>
            <button type="submit" class="tx-btn tx-btn-secondary" style="align-self: flex-start;">
              Update Password
            </button>
          </form>
        </div>
      </div>
    </div>

    <!-- Saved Addresses -->
    <div class="tx-card" style="margin-top: 20px;">
      <h3 style="margin: 0 0 14px;">Saved Addresses</h3>
      <div class="tx-grid-3" style="margin-bottom: 16px;">
        <input v-model.trim="newLocLabel" type="text" class="tx-input" placeholder="Label (e.g. Gym)" />
        <places-search-input v-model="newLocAddress" placeholder="Search address..." @select="onNewLocSelect" />
        <button type="button" class="tx-btn tx-btn-primary" @click="addSavedLocation">Add Location</button>
      </div>

      <div class="tx-grid-3">
        <div v-for="loc in savedLocations" :key="loc.id" class="tx-surface-sub" style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-weight: 700;">{{ loc.label }}</div>
            <div class="tx-muted" style="font-size: 12.5px;">{{ loc.address }}</div>
          </div>
          <button type="button" class="tx-btn tx-btn-danger tx-btn-sm" @click="removeSavedLocation(loc.id)">
            Remove
          </button>
        </div>
      </div>
    </div>

    <!-- Trusted Emergency Contacts (SOS) -->
    <div class="tx-card" style="margin-top: 20px;">
      <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
        <div>
          <h3 style="margin: 0;">Emergency Contacts (SOS)</h3>
          <div class="tx-muted" style="font-size: 13px; margin-top: 2px;">
            Trusted contacts notified with your live GPS coordinates when SOS is triggered on an active ride.
          </div>
        </div>
      </div>

      <div class="tx-grid-4" style="margin-bottom: 16px; align-items: end;">
        <div>
          <label class="tx-label">Full Name</label>
          <input v-model.trim="newContactName" type="text" class="tx-input" placeholder="e.g. Helena Tammsaar" />
        </div>
        <div>
          <label class="tx-label">Phone Number</label>
          <input v-model.trim="newContactPhone" type="tel" class="tx-input" placeholder="+372 555 1234" />
        </div>
        <div>
          <label class="tx-label">Relationship</label>
          <select v-model="newContactRel" class="tx-select">
            <option value="Family">Family</option>
            <option value="Spouse">Spouse</option>
            <option value="Friend">Friend</option>
            <option value="Colleague">Colleague</option>
          </select>
        </div>
        <button
          type="button"
          class="tx-btn tx-btn-primary"
          :disabled="!newContactName || !newContactPhone"
          @click="addEmergencyContact"
        >
          Add Contact
        </button>
      </div>

      <div v-if="emergencyContactsList.length === 0" class="tx-empty">
        No emergency contacts registered yet. Add at least one contact to receive live location alerts if SOS is triggered.
      </div>
      <div v-else class="tx-grid-3">
        <div v-for="c in emergencyContactsList" :key="c.id" class="tx-surface-sub" style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
          <div>
            <div style="font-weight: 700;">{{ c.name }} <span class="tx-muted" style="font-size: 12px;">({{ c.relationship }})</span></div>
            <div class="tx-mono tx-muted" style="font-size: 12.5px;">{{ c.phone }}</div>
          </div>
          <button type="button" class="tx-btn tx-btn-danger tx-btn-sm" @click="removeEmergencyContact(c.id)">
            Remove
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import PlacesSearchInput from '../components/PlacesSearchInput.vue';
import { apiRequest } from '../services/api';

export default {
  name: 'CustomerProfilePage',
  components: { PlacesSearchInput },
  data() {
    const p = this.$store.getters.userProfile || {};
    return {
      fullName: p.fullName || '',
      email: p.email || '',
      mobileNumber: p.mobileNumber || '',
      avatarUrl: p.avatarUrl || '',
      privacyShareLocation: p.privacyShareLocation !== false,
      notificationsEnabled: p.notificationsEnabled !== false,
      topUpAmount: 25,
      currentPassword: '',
      newPassword: '',
      paymentMethods: [],
      savedLocations: [],
      newLocLabel: '',
      newLocAddress: '',
      newLocLat: 58.378,
      newLocLng: 26.729,
      emergencyContactsList: [],
      newContactName: '',
      newContactPhone: '',
      newContactRel: 'Family',
    };
  },
  computed: {
    wallet() {
      return this.$store.getters.wallet;
    },
    isLightTheme() {
      return this.$store.getters.isLightTheme;
    },
  },
  mounted() {
    this.loadProfileData();
  },
  methods: {
    async loadProfileData() {
      try {
        const [me, pay, locs, contacts] = await Promise.all([
          apiRequest('/my_users'),
          apiRequest('/payments/summary'),
          apiRequest('/users/saved-locations'),
          this.$store.dispatch('booking/fetchEmergencyContacts'),
        ]);
        this.fullName = me.fullName;
        this.email = me.email;
        this.mobileNumber = me.mobileNumber;
        this.avatarUrl = me.avatarUrl;
        this.privacyShareLocation = me.privacyShareLocation;
        this.notificationsEnabled = me.notificationsEnabled;
        this.paymentMethods = pay.methods || [];
        this.savedLocations = locs.data || [];
        this.emergencyContactsList = contacts || [];
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Error', message: err.message, variant: 'error' });
      }
    },
    async saveProfile() {
      try {
        const res = await apiRequest('/users/profile', {
          method: 'PATCH',
          body: {
            fullName: this.fullName,
            mobileNumber: this.mobileNumber,
            avatarUrl: this.avatarUrl,
            privacyShareLocation: this.privacyShareLocation,
            notificationsEnabled: this.notificationsEnabled,
          },
        });
        this.$store.commit('UPDATE_USER_FIELDS', res.user);
        this.$store.dispatch('notification/pushToast', {
          title: 'Profile Saved',
          message: 'Your personal and privacy settings have been updated.',
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Error', message: err.message, variant: 'error' });
      }
    },
    async handleTopUp() {
      this.$store.dispatch('notification/pushToast', {
        title: 'Top-Ups Disabled',
        message: 'Wallet top-ups are disabled until verified payment-provider reconciliation is configured.',
        variant: 'info',
      });
    },
    async changePassword() {
      try {
        await apiRequest('/users/password', {
          method: 'PATCH',
          body: { currentPassword: this.currentPassword, newPassword: this.newPassword },
        });
        this.currentPassword = '';
        this.newPassword = '';
        this.$store.dispatch('notification/pushToast', {
          title: 'Password Updated',
          message: 'Your account password has been changed.',
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Error', message: err.message, variant: 'error' });
      }
    },
    onNewLocSelect(place) {
      this.newLocAddress = place.address;
      this.newLocLat = place.lat;
      this.newLocLng = place.lng;
    },
    async addSavedLocation() {
      if (!this.newLocLabel || !this.newLocAddress) return;
      try {
        await apiRequest('/users/saved-locations', {
          method: 'POST',
          body: {
            label: this.newLocLabel,
            address: this.newLocAddress,
            lat: this.newLocLat,
            lng: this.newLocLng,
          },
        });
        this.newLocLabel = '';
        this.newLocAddress = '';
        await this.loadProfileData();
      } catch (err) {
        this.$store.dispatch('notification/pushToast', { title: 'Error', message: err.message, variant: 'error' });
      }
    },
    async removeSavedLocation(id) {
      await apiRequest(`/users/saved-locations/${id}`, { method: 'DELETE' });
      await this.loadProfileData();
    },
    async addEmergencyContact() {
      if (!this.newContactName || !this.newContactPhone) return;
      try {
        await this.$store.dispatch('booking/addEmergencyContact', {
          name: this.newContactName,
          phone: this.newContactPhone,
          relationship: this.newContactRel,
        });
        this.newContactName = '';
        this.newContactPhone = '';
        this.newContactRel = 'Family';
        await this.loadProfileData();
        this.$store.dispatch('notification/pushToast', {
          title: 'Contact Saved',
          message: 'Emergency contact added to your profile.',
          variant: 'success',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Error',
          message: err.message,
          variant: 'error',
        });
      }
    },
    async removeEmergencyContact(id) {
      try {
        await this.$store.dispatch('booking/deleteEmergencyContact', id);
        await this.loadProfileData();
        this.$store.dispatch('notification/pushToast', {
          title: 'Contact Removed',
          message: 'Emergency contact has been deleted.',
          variant: 'info',
        });
      } catch (err) {
        this.$store.dispatch('notification/pushToast', {
          title: 'Error',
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
  color: var(--tx-accent-text);
  letter-spacing: 0.08em;
}
</style>
