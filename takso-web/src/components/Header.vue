<template>
  <header class="tx-header">
    <div class="tx-container tx-header-inner">
      <!-- Zone 1: Brand Wordmark -->
      <router-link to="/" class="tx-brand">
        <span class="tx-brand-mark">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="2" y="2" width="20" height="20" rx="5" fill="#C6FF00" />
            <path d="M7 8H17M12 8V17" stroke="#101114" stroke-width="2.6" stroke-linecap="round" />
          </svg>
        </span>
        <span class="tx-brand-text">TAXIAPP</span>
      </router-link>

      <!-- Zone 2: Navigation Links (Desktop) -->
      <nav class="tx-nav">
        <router-link to="/" exact class="tx-nav-link">Home</router-link>
        <router-link v-if="role === 1 || !isAuthenticated" to="/booktaxi" class="tx-nav-link">Book Ride</router-link>
        <router-link v-if="role === 1" to="/dashboard" class="tx-nav-link">Dashboard</router-link>
        <router-link v-if="role === 1" to="/history" class="tx-nav-link">Trips</router-link>
        <router-link v-if="role === 2" to="/drivermonitor" class="tx-nav-link">Driver Console</router-link>
        <router-link v-if="role === 3 || role === 4" to="/admin" class="tx-nav-link">Operations</router-link>
        <router-link v-if="!isAuthenticated" to="/registerdriver" class="tx-nav-link">Drive</router-link>
        <router-link v-if="!isAuthenticated" to="/admin" class="tx-nav-link">Admin</router-link>
      </nav>

      <!-- Zone 3: Actions -->
      <div class="tx-header-actions">
        <button
          type="button"
          class="tx-icon-btn"
          :title="isLightTheme ? 'Switch to Dark Mode' : 'Switch to Light Mode'"
          @click="$store.dispatch('toggleTheme')"
        >
          <i class="material-icons" style="font-size: 19px;">{{ isLightTheme ? 'dark_mode' : 'light_mode' }}</i>
        </button>

        <div v-if="isAuthenticated" class="tx-notif-wrap">
          <button type="button" class="tx-icon-btn" title="Notifications" @click="toggleNotifs">
            <i class="material-icons" style="font-size: 19px;">notifications</i>
            <span v-if="unreadCount > 0" class="tx-notif-count tx-mono">{{ unreadCount }}</span>
          </button>

          <div v-if="notifOpen" class="tx-dropdown tx-notif-dropdown">
            <div class="tx-dropdown-head">
              <strong>Notifications</strong>
              <button type="button" class="tx-link-btn" @click="markAllRead">Mark all read</button>
            </div>
            <div v-if="notifications.length === 0" class="tx-muted" style="padding: 16px; font-size: 13px;">
              No notifications yet.
            </div>
            <div v-else class="tx-notif-list">
              <div
                v-for="n in notifications.slice(0, 8)"
                :key="n.id"
                class="tx-notif-item"
                :class="{ 'is-unread': !n.isRead }"
                @click="$store.dispatch('notification/markRead', n.id)"
              >
                <div style="font-weight: 600; font-size: 13px;">{{ n.title }}</div>
                <div class="tx-muted" style="font-size: 12px; margin-top: 2px;">{{ n.message }}</div>
              </div>
            </div>
          </div>
        </div>

        <div v-if="isAuthenticated" class="tx-account-wrap">
          <button type="button" class="tx-btn tx-btn-secondary tx-btn-sm" @click="menuOpen = !menuOpen">
            <span class="tx-mono" v-if="role === 1">€{{ wallet }}</span>
            <span>{{ user }}</span>
            <i class="material-icons" style="font-size: 17px;">expand_more</i>
          </button>
          <div v-if="menuOpen" class="tx-dropdown">
            <router-link v-if="role === 1" to="/dashboard" class="tx-dropdown-item" @click.native="menuOpen = false">
              Customer Dashboard
            </router-link>
            <router-link v-if="role === 1" to="/tracking" class="tx-dropdown-item" @click.native="menuOpen = false">
              Live Tracking
            </router-link>
            <router-link v-if="role === 1" to="/history" class="tx-dropdown-item" @click.native="menuOpen = false">
              Ride History
            </router-link>
            <router-link v-if="role === 1" to="/profile" class="tx-dropdown-item" @click.native="menuOpen = false">
              Profile &amp; Wallet
            </router-link>
            <router-link v-if="role === 2" to="/drivermonitor" class="tx-dropdown-item" @click.native="menuOpen = false">
              Driver Console
            </router-link>
            <router-link v-if="role === 3 || role === 4" to="/admin" class="tx-dropdown-item" @click.native="menuOpen = false">
              Admin Portal
            </router-link>
            <button type="button" class="tx-dropdown-item tx-error" @click="handleLogout">
              Sign Out
            </button>
          </div>
        </div>

        <router-link v-else to="/login" class="tx-btn tx-btn-primary tx-btn-sm">
          Sign In
        </router-link>

        <button type="button" class="tx-icon-btn tx-mobile-toggle" @click="mobileOpen = !mobileOpen">
          <i class="material-icons">{{ mobileOpen ? 'close' : 'menu' }}</i>
        </button>
      </div>
    </div>

    <!-- Mobile Navigation Drawer -->
    <div v-if="mobileOpen" class="tx-mobile-nav">
      <router-link to="/" class="tx-mobile-link" @click.native="mobileOpen = false">Home</router-link>
      <router-link v-if="role === 1 || !isAuthenticated" to="/booktaxi" class="tx-mobile-link" @click.native="mobileOpen = false">Book Ride</router-link>
      <router-link v-if="role === 1" to="/dashboard" class="tx-mobile-link" @click.native="mobileOpen = false">Dashboard</router-link>
      <router-link v-if="role === 1" to="/history" class="tx-mobile-link" @click.native="mobileOpen = false">Ride History</router-link>
      <router-link v-if="role === 1" to="/profile" class="tx-mobile-link" @click.native="mobileOpen = false">Profile &amp; Wallet</router-link>
      <router-link v-if="role === 2" to="/drivermonitor" class="tx-mobile-link" @click.native="mobileOpen = false">Driver Console</router-link>
      <router-link v-if="role === 3 || role === 4 || !isAuthenticated" to="/admin" class="tx-mobile-link" @click.native="mobileOpen = false">Admin Portal</router-link>
      <router-link v-if="!isAuthenticated" to="/registerdriver" class="tx-mobile-link" @click.native="mobileOpen = false">Drive With Us</router-link>
    </div>
  </header>
</template>

<script>
export default {
  name: 'AppHeader',
  data() {
    return {
      menuOpen: false,
      notifOpen: false,
      mobileOpen: false,
    };
  },
  computed: {
    user() {
      return this.$store.getters.user;
    },
    isAuthenticated() {
      return this.$store.getters.isAuthenticated;
    },
    wallet() {
      return this.$store.getters.wallet;
    },
    role() {
      return this.$store.getters.role;
    },
    isLightTheme() {
      return this.$store.getters.isLightTheme;
    },
    notifications() {
      return this.$store.getters['notification/items'];
    },
    unreadCount() {
      return this.$store.getters['notification/unreadCount'];
    },
  },
  methods: {
    toggleNotifs() {
      this.notifOpen = !this.notifOpen;
      this.menuOpen = false;
      if (this.notifOpen) {
        this.$store.dispatch('notification/fetchNotifications');
      }
    },
    markAllRead() {
      this.$store.dispatch('notification/markAllRead');
    },
    handleLogout() {
      this.menuOpen = false;
      this.$store.dispatch('logOut');
    },
  },
};
</script>

<style scoped>
.tx-header {
  position: sticky;
  top: 0;
  z-index: 1000;
  background: rgba(16, 17, 20, 0.88);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--tx-border);
}
.theme-light .tx-header {
  background: rgba(255, 255, 255, 0.92);
}
.tx-header-inner {
  height: 68px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.tx-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--tx-text);
  white-space: nowrap;
}
.tx-brand-text {
  font-family: var(--tx-font-display);
  font-weight: 800;
  font-size: 18px;
  letter-spacing: 0.04em;
}
.tx-nav {
  display: flex;
  align-items: center;
  gap: 22px;
}
.tx-nav-link {
  color: var(--tx-muted);
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  transition: color 150ms ease;
}
.tx-nav-link:hover,
.tx-nav-link.router-link-active {
  color: var(--tx-accent);
}
.theme-light .tx-nav-link.router-link-active {
  color: var(--tx-text);
  text-decoration: underline;
  text-decoration-color: var(--tx-accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 6px;
}
.tx-header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tx-icon-btn {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--tx-surface-2);
  border: 1px solid var(--tx-border);
  color: var(--tx-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.tx-notif-count {
  position: absolute;
  top: -5px;
  right: -5px;
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  font-size: 10px;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 6px;
}
.tx-notif-wrap,
.tx-account-wrap {
  position: relative;
}
.tx-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  min-width: 210px;
  background: var(--tx-surface);
  border: 1px solid var(--tx-border-strong);
  border-radius: 14px;
  box-shadow: var(--tx-shadow);
  overflow: hidden;
  z-index: 1100;
}
.tx-notif-dropdown {
  width: 320px;
}
.tx-dropdown-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--tx-border);
  font-size: 13px;
}
.tx-link-btn {
  background: none;
  border: none;
  color: var(--tx-accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.tx-notif-list {
  max-height: 290px;
  overflow-y: auto;
}
.tx-notif-item {
  padding: 11px 14px;
  border-bottom: 1px solid var(--tx-border);
  cursor: pointer;
}
.tx-notif-item.is-unread {
  background: rgba(198, 255, 0, 0.06);
}
.tx-dropdown-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 11px 16px;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--tx-border);
  color: var(--tx-text);
  text-decoration: none;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
}
.tx-dropdown-item:hover {
  background: var(--tx-surface-2);
}
.tx-mobile-toggle {
  display: none;
}
.tx-mobile-nav {
  display: none;
}
@media (max-width: 900px) {
  .tx-nav { display: none; }
  .tx-mobile-toggle { display: inline-flex; }
  .tx-mobile-nav {
    display: flex;
    flex-direction: column;
    padding: 12px 20px 20px;
    border-top: 1px solid var(--tx-border);
    background: var(--tx-surface);
    gap: 8px;
  }
  .tx-mobile-link {
    color: var(--tx-text);
    text-decoration: none;
    padding: 8px 4px;
    font-weight: 600;
  }
}
</style>