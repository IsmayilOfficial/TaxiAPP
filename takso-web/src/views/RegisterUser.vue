<template>
  <div class="tx-container tx-page" style="display: flex; align-items: center; justify-content: center;">
    <div class="tx-card tx-card-elevated" style="width: 100%; max-width: 480px; padding: 28px;">
      <div class="tx-kicker">RIDER ONBOARDING</div>
      <h1 style="font-size: 28px; margin: 4px 0 6px;">Create a Rider Account</h1>
      <p class="tx-muted" style="font-size: 14px; margin: 0 0 22px;">
        Start with €25.00 in starter wallet credit and instant access to all 5 fleet tiers.
      </p>

      <div v-if="errorMsg" class="tx-alert-err">{{ errorMsg }}</div>

      <form @submit.prevent="submitRegister" style="display: flex; flex-direction: column; gap: 14px;">
        <div>
          <label class="tx-label">Full Name</label>
          <input v-model.trim="fullName" type="text" required class="tx-input" placeholder="Elena Kask" />
        </div>
        <div>
          <label class="tx-label">Email Address</label>
          <input v-model.trim="email" type="email" required class="tx-input" placeholder="rider@example.com" />
        </div>
        <div>
          <label class="tx-label">Mobile Number</label>
          <input v-model.trim="mobileNumber" type="tel" required class="tx-input" placeholder="+372 555 0199" />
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
          {{ loading ? 'Creating Account...' : 'Create Rider Account' }}
        </button>
      </form>

      <div class="tx-muted" style="font-size: 13.5px; text-align: center; margin-top: 20px;">
        Already registered? <router-link to="/login" style="color: var(--tx-accent-text); font-weight: 600;">Sign in</router-link>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'RegisterUserPage',
  data() {
    return {
      fullName: '',
      email: '',
      mobileNumber: '',
      password: '',
      passwordConfirmation: '',
      loading: false,
      errorMsg: '',
    };
  },
  methods: {
    async submitRegister() {
      this.errorMsg = '';
      if (this.password !== this.passwordConfirmation) {
        this.errorMsg = 'Passwords do not match';
        return;
      }
      this.loading = true;
      try {
        await this.$store.dispatch('registerUser', {
          full_name: this.fullName,
          email: this.email,
          mobile_number: this.mobileNumber,
          password: this.password,
          password_confirmation: this.passwordConfirmation,
          role_id: 1,
        });
      } catch (err) {
        this.errorMsg = err.message || 'Registration failed';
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