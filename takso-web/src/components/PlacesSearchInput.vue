<template>
  <div class="tx-places-wrap">
    <label v-if="label" class="tx-label">{{ label }}</label>
    <div class="tx-places-field">
      <i class="material-icons tx-places-icon">{{ icon }}</i>
      <input
        :value="value"
        :placeholder="placeholder"
        class="tx-input tx-places-input"
        type="text"
        autocomplete="off"
        @input="onInput($event.target.value)"
        @focus="onFocus"
        @blur="onBlur"
      />
      <button
        v-if="showLocate"
        type="button"
        class="tx-locate-btn"
        title="Use current location"
        @mousedown.prevent="detectLocation"
      >
        <i class="material-icons" style="font-size: 18px;">my_location</i>
      </button>
    </div>

    <div v-if="dropdownOpen && suggestions.length > 0" class="tx-places-dropdown">
      <button
        v-for="item in suggestions"
        :key="item.placeId"
        type="button"
        class="tx-places-option"
        @mousedown.prevent="selectSuggestion(item)"
      >
        <i class="material-icons" style="font-size: 17px; color: var(--tx-accent-text);">place</i>
        <div class="tx-places-option-text">
          <div class="tx-places-main">{{ item.mainText || item.address }}</div>
          <div v-if="item.secondaryText" class="tx-places-sub">{{ item.secondaryText }}</div>
        </div>
      </button>
    </div>
  </div>
</template>

<script>
import { apiRequest } from '../services/api';

export default {
  name: 'PlacesSearchInput',
  props: {
    value: { type: String, default: '' },
    label: { type: String, default: '' },
    placeholder: { type: String, default: 'Search address or landmark' },
    icon: { type: String, default: 'trip_origin' },
    showLocate: { type: Boolean, default: false },
  },
  data() {
    return {
      suggestions: [],
      dropdownOpen: false,
      timer: null,
    };
  },
  methods: {
    onFocus() {
      this.dropdownOpen = true;
      if (this.suggestions.length === 0) {
        this.fetchSuggestions(this.value || '');
      }
    },
    onBlur() {
      setTimeout(() => {
        this.dropdownOpen = false;
      }, 180);
    },
    onInput(val) {
      this.$emit('input', val);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.fetchSuggestions(val);
      }, 220);
    },
    async fetchSuggestions(query) {
      try {
        const res = await apiRequest('/maps/autocomplete', {
          method: 'POST',
          body: { input: query },
        });
        this.suggestions = res.predictions || [];
        this.dropdownOpen = true;
      } catch {
        this.suggestions = [];
      }
    },
    async selectSuggestion(item) {
      this.dropdownOpen = false;
      if (item.lat !== undefined && item.lng !== undefined) {
        this.$emit('input', item.address || item.mainText);
        this.$emit('select', {
          address: item.address || `${item.mainText}, ${item.secondaryText}`,
          lat: item.lat,
          lng: item.lng,
        });
        return;
      }
      try {
        const details = await apiRequest('/maps/place-details', {
          method: 'POST',
          body: { placeId: item.placeId },
        });
        this.$emit('input', details.address || item.address || item.mainText);
        this.$emit('select', {
          address: details.address || item.address || item.mainText,
          lat: details.lat,
          lng: details.lng,
        });
      } catch {
        this.$emit('input', item.address || item.mainText);
      }
    },
    detectLocation() {
      if (!navigator.geolocation) {
        this.$emit('error', 'Browser geolocation is not supported');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          try {
            const geo = await apiRequest('/maps/geocode', {
              method: 'POST',
              body: { lat, lng },
            });
            const addr = geo.address || `Current Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
            this.$emit('input', addr);
            this.$emit('select', { address: addr, lat, lng });
          } catch {
            const addr = `Current Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
            this.$emit('input', addr);
            this.$emit('select', { address: addr, lat, lng });
          }
        },
        () => {
          // Fallback to Tartu city center if permission denied
          const fallback = {
            address: 'Raekoja plats 1, Tartu (Default)',
            lat: 58.3801,
            lng: 26.7221,
          };
          this.$emit('input', fallback.address);
          this.$emit('select', fallback);
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    },
  },
};
</script>

<style scoped>
.tx-places-wrap {
  position: relative;
}
.tx-places-field {
  position: relative;
  display: flex;
  align-items: center;
}
.tx-places-icon {
  position: absolute;
  left: 12px;
  font-size: 18px;
  color: var(--tx-accent-text);
  pointer-events: none;
}
.tx-places-input {
  padding-left: 38px;
  padding-right: 40px;
}
.tx-locate-btn {
  position: absolute;
  right: 8px;
  background: transparent;
  border: none;
  color: var(--tx-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 6px;
  display: flex;
  align-items: center;
}
.tx-locate-btn:hover {
  color: var(--tx-accent-text);
}
.tx-places-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 60;
  background: var(--tx-surface);
  border: 1px solid var(--tx-border-strong);
  border-radius: 12px;
  box-shadow: var(--tx-shadow);
  max-height: 240px;
  overflow-y: auto;
}
.tx-places-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: none;
  border-bottom: 1px solid var(--tx-border);
  background: transparent;
  color: var(--tx-text);
  text-align: left;
  cursor: pointer;
}
.tx-places-option:last-child {
  border-bottom: none;
}
.tx-places-option:hover {
  background: var(--tx-surface-2);
}
.tx-places-main {
  font-size: 13.5px;
  font-weight: 600;
}
.tx-places-sub {
  font-size: 12px;
  color: var(--tx-muted);
}
</style>
