<template>
  <div class="tx-container tx-page" style="display: flex; align-items: center; justify-content: center;">
    <div class="tx-card tx-card-elevated" style="width: 100%; max-width: 460px; padding: 28px;">
      <div class="tx-kicker">AUTHENTICATION</div>
      <h1 style="font-size: 28px; margin: 4px 0 6px;">Sign in to TAXIAPP</h1>
      <p class="tx-muted" style="font-size: 14px; margin: 0 0 22px;">
        Access your rider wallet, driver dispatch console, or operations portal.
      </p>

      <div v-if="errorMsg" class="tx-alert-err">{{ errorMsg }}</div>

      <form @submit.prevent="submitLogin" style="display: flex; flex-direction: column; gap: 14px;">
        <div>
          <label class="tx-label">Email Address</label>
          <input v-model.trim="email" type="email" required class="tx-input" placeholder="you@example.com" />
        </div>
        <div>
          <label class="tx-label">Password</label>
          <input v-model="password" type="password" required class="tx-input" placeholder="Enter your password" />
        </div>

        <button type="submit" class="tx-btn tx-btn-primary" :disabled="loading" style="width: 100%; margin-top: 4px;">
          {{ loading ? 'Signing in...' : 'Sign In' }}
        </button>
      </form>

      <div class="tx-divider"><span>or</span></div>

      <button type="button" class="tx-btn tx-btn-secondary" :disabled="loading" style="width: 100%;" @click="loginGoogle">
        <i class="material-icons" style="font-size: 18px;">account_circle</i>
        Continue with Google
      </button>

      <!-- Quick Demo Account Shortcuts -->
      <div class="tx-surface-sub" style="padding: 14px; margin-top: 20px;">
        <div class="tx-label" style="margin-bottom: 8px;">Demo Accounts</div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="fillDemo('customer@bar.com')">
            Demo Customer
          </button>
          <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="fillDemo('driver1@bar.com')">
            Demo Driver (EV)
          </button>
        </div>
      </div>

      <div class="tx-muted" style="font-size: 13.5px; text-align: center; margin-top: 20px;">
        New rider? <router-link to="/register" style="color: var(--tx-accent-text); font-weight: 600;">Create account</router-link>
        · <router-link to="/registerdriver" style="color: var(--tx-accent-text); font-weight: 600;">Become a driver</router-link>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'LoginPage',
  data() {
    return {
      email: '',
      password: '',
      loading: false,
      errorMsg: '',
    };
  },
  methods: {
    fillDemo(demoEmail) {
      this.email = demoEmail;
      this.password = 'somePassword';
    },
    async submitLogin() {
      this.errorMsg = '';
      this.loading = true;
      try {
        await this.$store.dispatch('signIn', {
          email: this.email,
          password: this.password,
        });
      } catch (err) {
        this.errorMsg = err.message || 'Invalid credentials';
      } finally {
        this.loading = false;
      }
    },
    async loginGoogle() {
      this.errorMsg = '';
      this.loading = true;
      try {
        await this.$store.dispatch('signInWithGoogle');
      } catch (err) {
        this.errorMsg = err.message || 'Google sign-in could not be completed';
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
.tx-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 18px 0;
  color: var(--tx-muted);
  font-size: 12px;
}
.tx-divider::before,
.tx-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--tx-border);
}
</style>