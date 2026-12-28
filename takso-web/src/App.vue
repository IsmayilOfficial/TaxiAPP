<template>
  <v-app :dark="!isLightTheme" :light="isLightTheme" :class="isLightTheme ? 'theme-light' : 'theme-dark'">
    <!-- Sticky Google Maps Quota Exceeded Banner (Two-Tier Quota Handling) -->
    <div v-if="quotaExceeded" class="tx-quota-banner" role="alert">
      <div>
        <strong>Google Maps Demo Quota Reached:</strong>
        <span>
          Maps autocomplete, routing, or tiles hit the shared demo tier limit. Upgrade to a billing-enabled Google Cloud project key in AI Studio settings for full unrestricted service.
        </span>
      </div>
      <div style="display: flex; align-items: center; gap: 12px;">
        <a href="https://console.cloud.google.com/billing" target="_blank" rel="noopener noreferrer">
          Enable Billing
        </a>
        <button type="button" class="tx-btn tx-btn-ghost tx-btn-sm" @click="quotaExceeded = false">
          Dismiss
        </button>
      </div>
    </div>

    <app-header />

    <v-content>
      <router-view />
    </v-content>

    <app-footer v-if="showFooter" />

    <!-- Global Toast Stack -->
    <div v-if="toasts.length > 0" class="tx-toast-stack">
      <div v-for="t in toasts" :key="t.id" class="tx-toast">
        <div>
          <div style="font-weight: 700; font-size: 13px;">{{ t.title }}</div>
          <div class="tx-muted" style="font-size: 12.5px; margin-top: 2px;">{{ t.message }}</div>
        </div>
        <button
          type="button"
          style="background:none;border:none;color:var(--tx-muted);cursor:pointer;"
          @click="$store.dispatch('notification/dismissToast', t.id)"
        >
          <i class="material-icons" style="font-size: 16px;">close</i>
        </button>
      </div>
    </div>
  </v-app>
</template>

<script>
import Header from './components/Header.vue';
import Footer from './components/Footer.vue';

export default {
  name: 'App',
  components: {
    appHeader: Header,
    appFooter: Footer,
  },
  data() {
    return {
      quotaExceeded: false,
    };
  },
  computed: {
    isLightTheme() {
      return this.$store.getters.isLightTheme;
    },
    toasts() {
      return this.$store.getters['notification/toasts'];
    },
    showFooter() {
      return !['/booktaxi', '/admin'].includes(this.$route.path);
    },
  },
  mounted() {
    this.$store.dispatch('initTheme');
    this.$store.dispatch('initUser');
    window.addEventListener('gmp-quota-exceeded', this.handleQuotaExceeded);
  },
  beforeDestroy() {
    window.removeEventListener('gmp-quota-exceeded', this.handleQuotaExceeded);
  },
  methods: {
    handleQuotaExceeded() {
      this.quotaExceeded = true;
    },
  },
};
</script>
