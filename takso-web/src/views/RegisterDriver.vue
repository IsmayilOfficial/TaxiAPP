<template>
  <div class="tx-container tx-page" style="display: flex; align-items: center; justify-content: center;">
    <div class="tx-card tx-card-elevated" style="width: 100%; max-width: 620px; padding: 28px;">
      <div class="tx-kicker">DRIVER &amp; FLEET APPLICATION</div>
      <h1 style="font-size: 28px; margin: 4px 0 6px;">Drive with TAXIAPP</h1>
      <p class="tx-muted" style="font-size: 14px; margin: 0 0 22px;">
        Register your personal credentials and vehicle details. Operations verify driver licenses before live automatic dispatch.
      </p>

      <div v-if="errorMsg" class="tx-alert-err">{{ errorMsg }}</div>

      <form @submit.prevent="submitDriver" style="display: flex; flex-direction: column; gap: 14px;">
        <div class="tx-grid-2">
          <div>
            <label class="tx-label">Full Name</label>
            <input v-model.trim="fullName" type="text" required class="tx-input" placeholder="Marcus Tamm" />
          </div>
          <div>
            <label class="tx-label">Mobile Number</label>
            <input v-model.trim="mobileNumber" type="tel" required class="tx-input" placeholder="+372 555 0210" />
          </div>
        </div>

        <div class="tx-grid-2">
          <div>
            <label class="tx-label">Email Address</label>
            <input v-model.trim="email" type="email" required class="tx-input" placeholder="driver@example.com" />
          </div>
          <div>
            <label class="tx-label">Driver License Number</label>
            <input v-model.trim="licenseNumber" type="text" required class="tx-input" placeholder="EST-DRV-2025" />
          </div>
        </div>

        <div class="tx-grid-3">
          <div>
            <label class="tx-label">Vehicle Make</label>
            <input v-model.trim="vehicleMake" type="text" required class="tx-input" placeholder="Polestar" />
          </div>
          <div>
            <label class="tx-label">Vehicle Model</label>
            <input v-model.trim="vehicleModel" type="text" required class="tx-input" placeholder="2 Long Range" />
          </div>
          <div>
            <label class="tx-label">Plate Number</label>
            <input v-model.trim="plateNumber" type="text" required class="tx-input" placeholder="482 EVX" />
          </div>
        </div>

        <div class="tx-grid-3">
          <div>
            <label class="tx-label">Category</label>
            <select v-model="vehicleCategory" class="tx-select">
              <option value="Economy">Economy</option>
              <option value="Comfort">Comfort</option>
              <option value="Business">Business</option>
              <option value="Premium">Premium</option>
              <option value="XL">XL (6 Seats)</option>
            </select>
          </div>
          <div>
            <label class="tx-label">Model Year</label>
            <input v-model.number="vehicleYear" type="number" min="2015" max="2026" class="tx-input" />
          </div>
          <div>
            <label class="tx-label">Color</label>
            <input v-model.trim="vehicleColor" type="text" class="tx-input" placeholder="Obsidian Black" />
          </div>
        </div>

        <div class="tx-grid-2">
          <div>
            <label class="tx-label">Password</label>
            <input v-model="password" type="password" required minlength="6" class="tx-input" placeholder="Min 6 chars" />
          </div>
          <div>
            <label class="tx-label">Confirm Password</label>
            <input v-model="passwordConfirmation" type="password" required minlength="6" class="tx-input" placeholder="Repeat" />
          </div>
        </div>

        <button type="submit" class="tx-btn tx-btn-primary" :disabled="loading" style="width: 100%; margin-top: 6px;">
          {{ loading ? 'Submitting Application...' : 'Register Driver & Vehicle' }}
        </button>
      </form>
    </div>
  </div>
</template>

<script>
export default {
  name: 'RegisterDriverPage',
  data() {
    return {
      fullName: '',
      mobileNumber: '',
      email: '',
      licenseNumber: '',
      vehicleMake: 'Škoda',
      vehicleModel: 'Enyaq iV',
      plateNumber: '',
      vehicleCategory: 'Economy',
      vehicleYear: 2024,
      vehicleColor: 'Obsidian Black',
      password: '',
      passwordConfirmation: '',
      loading: false,
      errorMsg: '',
    };
  },
  methods: {
    async submitDriver() {
      this.errorMsg = '';
      if (this.password !== this.passwordConfirmation) {
        this.errorMsg = 'Passwords do not match';
        return;
      }
      this.loading = true;
      try {
        await this.$store.dispatch('registerUser', {
          full_name: this.fullName,
          mobile_number: this.mobileNumber,
          email: this.email,
          license_number: this.licenseNumber,
          vehicle_make: this.vehicleMake,
          vehicle_model: this.vehicleModel,
          plate_number: this.plateNumber,
          vehicle_category: this.vehicleCategory,
          vehicle_year: this.vehicleYear,
          vehicle_color: this.vehicleColor,
          password: this.password,
          password_confirmation: this.passwordConfirmation,
          role_id: 2,
        });
      } catch (err) {
        this.errorMsg = err.message || 'Driver registration failed';
      } finally {
        this.loading = false;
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
.tx-alert-err {
  background: rgba(255, 92, 104, 0.14);
  border: 1px solid rgba(255, 92, 104, 0.4);
  color: var(--tx-error);
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13.5px;
  margin-bottom: 14px;
}
</style>