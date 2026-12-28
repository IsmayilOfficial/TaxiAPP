<template>
  <footer class="tx-footer">
    <div class="tx-container tx-footer-grid">
      <div>
        <div class="tx-display" style="font-size: 18px; font-weight: 800; letter-spacing: 0.04em;">
          TAXIAPP
        </div>
        <p class="tx-muted" style="font-size: 13.5px; margin-top: 10px; max-width: 280px; line-height: 1.6;">
          Next-generation urban mobility platform operating electric and executive taxi dispatch across Tartu and beyond.
        </p>
      </div>

      <div>
        <div class="tx-label">Riders</div>
        <div class="tx-footer-links">
          <router-link to="/booktaxi">Book a Ride</router-link>
          <router-link to="/dashboard">Customer Dashboard</router-link>
          <router-link to="/history">Ride History &amp; Receipts</router-link>
          <router-link to="/profile">Wallet &amp; Preferences</router-link>
        </div>
      </div>

      <div>
        <div class="tx-label">Fleet &amp; Partners</div>
        <div class="tx-footer-links">
          <router-link to="/registerdriver">Drive With TAXIAPP</router-link>
          <router-link to="/drivermonitor">Driver Dispatch Console</router-link>
          <router-link to="/admin">Operations Portal</router-link>
        </div>
      </div>

      <div>
        <div class="tx-label">Coverage &amp; Support</div>
        <div class="tx-muted" style="font-size: 13px; line-height: 1.7;">
          24/7 Dispatch Desk · Tartu, Estonia<br />
          dispatch@taxiapp-mobility.example<br />
          Emergency Safety Line · +372 555 0911
        </div>
      </div>
    </div>

    <div class="tx-container tx-footer-bottom">
      <span>© {{ new Date().getFullYear() }} TAXIAPP Mobility Platform</span>
      <span class="tx-muted">Economy · Comfort · Business · Premium · XL</span>
    </div>
  </footer>
</template>

<script>
export default {
  name: 'AppFooter',
};
</script>

<style scoped>
.tx-footer {
  border-top: 1px solid var(--tx-border);
  background: var(--tx-surface);
  padding: 48px 0 28px;
  transition: background-color var(--tx-theme-duration) var(--tx-theme-ease),
              border-color var(--tx-theme-duration) var(--tx-theme-ease);
}
.tx-footer-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr 1fr;
  gap: 32px;
}
.tx-footer-links {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tx-footer-links a {
  color: var(--tx-muted);
  text-decoration: none;
  font-size: 13.5px;
  transition: color 150ms ease;
}
.tx-footer-links a:hover {
  color: var(--tx-accent-text);
}
.tx-footer-bottom {
  margin-top: 36px;
  padding-top: 20px;
  border-top: 1px solid var(--tx-border);
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12.5px;
}
@media (max-width: 840px) {
  .tx-footer-grid { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 540px) {
  .tx-footer-grid { grid-template-columns: 1fr; }
}
</style>