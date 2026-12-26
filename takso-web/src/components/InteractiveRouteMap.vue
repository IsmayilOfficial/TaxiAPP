<template>
  <div class="tx-map-shell" :style="{ height: height }">
    <div ref="mapCanvas" class="tx-map-canvas"></div>

    <!-- Top-left Live Telemetry / Fleet HUD -->
    <div v-if="!mapFailed" class="tx-map-hud">
      <div v-if="driverLocation" class="tx-hud-chip">
        <span class="tx-live-pulse" :class="{ 'is-live': liveTelemetry }"></span>
        <span>{{ liveTelemetry ? 'LIVE GPS' : 'LAST TELEMETRY' }}</span>
        <span v-if="driverUpdatedLabel" class="tx-mono tx-hud-muted">· {{ driverUpdatedLabel }}</span>
        <span v-if="driverSpeedKmh !== null" class="tx-mono tx-hud-muted">· {{ driverSpeedKmh }} km/h</span>
      </div>
      <div v-else-if="mode === 'fleet'" class="tx-hud-chip">
        <span class="tx-live-pulse is-live"></span>
        <span>FLEET RADAR</span>
        <span class="tx-mono tx-hud-muted">· {{ fleetCounts.available }} avail / {{ fleetCounts.busy }} busy</span>
      </div>
      <div v-if="hasRouteEndpoints" class="tx-hud-chip tx-hud-chip--subtle">
        <span>{{ encodedPolyline ? 'Google Routes' : 'Direct Estimate' }}</span>
      </div>
    </div>

    <!-- Top-right Interactive Map Controls -->
    <div v-if="showControls && !mapFailed" class="tx-map-controls">
      <div v-if="mode === 'fleet'" class="tx-ctrl-group">
        <button
          v-for="f in ['all', 'Available', 'Busy']"
          :key="f"
          type="button"
          class="tx-map-btn"
          :class="{ 'is-active': fleetFilter === f }"
          @click="setFleetFilter(f)"
        >
          {{ f === 'all' ? 'All' : f }}
        </button>
      </div>

      <button
        v-if="driverLocation"
        type="button"
        class="tx-map-btn"
        :class="{ 'is-active': followDriver }"
        title="Follow live driver position"
        @click="toggleFollowDriver"
      >
        <i class="material-icons" style="font-size: 14px;">gps_fixed</i>
        <span>{{ followDriver ? 'Following' : 'Follow' }}</span>
      </button>

      <button
        type="button"
        class="tx-map-btn"
        :class="{ 'is-active': showTraffic }"
        title="Toggle live Google Maps traffic layer"
        @click="toggleTraffic"
      >
        <i class="material-icons" style="font-size: 14px;">traffic</i>
        <span>Traffic</span>
      </button>

      <button
        type="button"
        class="tx-map-btn"
        title="Fit route or fleet markers in view"
        @click="fitAllMarkers"
      >
        <i class="material-icons" style="font-size: 14px;">center_focus_strong</i>
        <span>Fit</span>
      </button>
    </div>

    <!-- Fallback when Maps key/quota unavailable -->
    <div v-if="mapFailed" class="tx-map-fallback">
      <i class="material-icons" style="font-size: 32px; color: var(--tx-accent);">map</i>
      <div style="font-weight: 700; margin-top: 8px;">Interactive Map Unavailable</div>
      <div class="tx-muted" style="font-size: 13px; max-width: 360px;">
        Live dispatch, telemetry, and server route calculation remain active.
      </div>
      <div v-if="hasRouteEndpoints" class="tx-mono" style="font-size: 12px; margin-top: 10px;">
        Pickup: {{ Number(pickup.lat).toFixed(4) }}, {{ Number(pickup.lng).toFixed(4) }} · Dest:
        {{ Number(destination.lat).toFixed(4) }}, {{ Number(destination.lng).toFixed(4) }}
      </div>
      <div v-if="driverLocation" class="tx-mono" style="font-size: 12px; margin-top: 6px; color: var(--tx-accent);">
        Driver: {{ Number(driverLocation.lat).toFixed(4) }}, {{ Number(driverLocation.lng).toFixed(4) }}
      </div>
    </div>

    <!-- Bottom-left Legend -->
    <div v-if="showLegend && !mapFailed" class="tx-map-legend">
      <span v-if="hasRouteEndpoints" class="tx-legend-item">
        <span class="tx-dot tx-dot--pickup"></span> Pickup
      </span>
      <span v-if="hasRouteEndpoints" class="tx-legend-item">
        <span class="tx-dot tx-dot--dest"></span> Destination
      </span>
      <span v-if="driverLocation" class="tx-legend-item">
        <span class="tx-dot tx-dot--driver"></span> Assigned Driver
      </span>
      <span v-if="(fleetDrivers || []).length > 0" class="tx-legend-item">
        <span class="tx-dot tx-dot--fleet-avail"></span> Available
      </span>
      <span v-if="mode === 'fleet' && fleetCounts.busy > 0" class="tx-legend-item">
        <span class="tx-dot tx-dot--fleet-busy"></span> On Trip
      </span>
    </div>
  </div>
</template>

<script>
import {
  computeBearing,
  createDriverMarkerElement,
  createFleetMarkerElement,
  createInfoWindowNode,
  createPinElement,
  decodePolyline,
  loadGoogleMaps,
} from '../services/maps';

function isValidCoord(pt) {
  return (
    pt &&
    Number.isFinite(Number(pt.lat)) &&
    Number.isFinite(Number(pt.lng)) &&
    !(Number(pt.lat) === 0 && Number(pt.lng) === 0)
  );
}

export default {
  name: 'InteractiveRouteMap',
  props: {
    mode: {
      type: String,
      default: 'route', // 'route' | 'tracking' | 'fleet'
    },
    pickup: {
      type: Object,
      default: null,
    },
    destination: {
      type: Object,
      default: null,
    },
    driverLocation: {
      type: Object,
      default: null,
    },
    driverInfo: {
      type: Object,
      default: null,
    },
    fleetDrivers: {
      type: Array,
      default: () => [],
    },
    encodedPolyline: {
      type: String,
      default: '',
    },
    draggable: {
      type: Boolean,
      default: false,
    },
    height: {
      type: String,
      default: '420px',
    },
    showLegend: {
      type: Boolean,
      default: true,
    },
    showControls: {
      type: Boolean,
      default: true,
    },
    defaultFollowDriver: {
      type: Boolean,
      default: false,
    },
    liveTelemetry: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      map: null,
      mapsContext: null,
      infoWindow: null,
      trafficLayer: null,
      pickupMarker: null,
      destMarker: null,
      driverMarker: null,
      driverMarkerDom: null,
      fleetMarkers: [],
      polyline: null,
      mapFailed: false,
      followDriver: this.defaultFollowDriver,
      showTraffic: false,
      fleetFilter: 'all',
      hasAutoFittedFleet: false,
      lastRouteKey: '',
      currentDriverPos: null,
      currentDriverHeading: 0,
      animFrameId: null,
      nowTick: Date.now(),
      clockTimer: null,
    };
  },
  computed: {
    hasRouteEndpoints() {
      return isValidCoord(this.pickup) && isValidCoord(this.destination);
    },
    fleetCounts() {
      const list = (this.fleetDrivers || []).filter((d) => d && d.latitude && d.longitude);
      return {
        total: list.length,
        available: list.filter((d) => d.status === 'Available' || d.availabilityStatus === 'Available').length,
        busy: list.filter((d) => d.status === 'Busy' || d.availabilityStatus === 'Busy').length,
      };
    },
    driverSpeedKmh() {
      if (!this.driverLocation) return null;
      const spd = Number(this.driverLocation.speed);
      if (!Number.isFinite(spd) || spd < 0) return null;
      return Math.round(spd * 3.6);
    },
    driverUpdatedLabel() {
      const ts =
        (this.driverLocation && this.driverLocation.updatedAt) ||
        (this.driverInfo && this.driverInfo.updatedAt);
      if (!ts) return '';
      const diffSec = Math.max(0, Math.round((this.nowTick - new Date(ts).getTime()) / 1000));
      if (Number.isNaN(diffSec)) return '';
      if (diffSec < 5) return 'just now';
      if (diffSec < 60) return `${diffSec}s ago`;
      const mins = Math.round(diffSec / 60);
      return `${mins}m ago`;
    },
  },
  watch: {
    pickup: {
      deep: true,
      handler() {
        this.syncRouteEndpoints();
      },
    },
    destination: {
      deep: true,
      handler() {
        this.syncRouteEndpoints();
      },
    },
    driverLocation: {
      deep: true,
      handler() {
        this.syncDriverMarker();
      },
    },
    driverInfo: {
      deep: true,
      handler() {
        this.refreshDriverBadge();
      },
    },
    liveTelemetry() {
      this.refreshDriverBadge();
    },
    fleetDrivers: {
      deep: true,
      handler() {
        this.syncFleetMarkers();
      },
    },
    encodedPolyline() {
      this.syncPolyline();
    },
  },
  async mounted() {
    this.clockTimer = setInterval(() => {
      this.nowTick = Date.now();
    }, 5000);
    await this.initMap();
  },
  beforeDestroy() {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.clearMarkers();
  },
  methods: {
    async initMap() {
      try {
        const ctx = await loadGoogleMaps();
        this.mapsContext = ctx;
        const { Map, InfoWindow, TrafficLayer } = ctx.mapsLib;
        const { ColorScheme } = ctx.coreLib;

        const isLight = Boolean(this.$store && this.$store.getters && this.$store.getters.isLightTheme);
        const initialCenter = this.getInitialCenter();

        this.map = new Map(this.$refs.mapCanvas, {
          center: initialCenter,
          zoom: this.mode === 'fleet' ? 12 : 13,
          mapId: 'DEMO_MAP_ID',
          colorScheme: isLight ? ColorScheme.LIGHT : ColorScheme.DARK,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          disableDefaultUI: false,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: true,
          gestureHandling: 'greedy',
        });

        this.infoWindow = new InfoWindow();
        this.trafficLayer = new TrafficLayer();

        // Pause auto-follow if the user manually pans the map
        this.map.addListener('dragstart', () => {
          if (this.followDriver) {
            this.followDriver = false;
          }
        });

        this.syncRouteEndpoints();
        this.syncDriverMarker();
        this.syncFleetMarkers();
        this.syncPolyline();
        this.fitAllMarkers();
      } catch (err) {
        console.warn('Map initialization fallback:', err);
        this.mapFailed = true;
      }
    },
    getInitialCenter() {
      if (isValidCoord(this.pickup)) {
        return { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) };
      }
      if (isValidCoord(this.driverLocation)) {
        return { lat: Number(this.driverLocation.lat), lng: Number(this.driverLocation.lng) };
      }
      const firstFleet = (this.fleetDrivers || []).find((d) => d && d.latitude && d.longitude);
      if (firstFleet) {
        return { lat: Number(firstFleet.latitude), lng: Number(firstFleet.longitude) };
      }
      return { lat: 58.3801, lng: 26.7221 };
    },
    clearMarkers() {
      if (this.infoWindow) this.infoWindow.close();
      if (this.trafficLayer) this.trafficLayer.setMap(null);
      if (this.pickupMarker) this.pickupMarker.map = null;
      if (this.destMarker) this.destMarker.map = null;
      if (this.driverMarker) this.driverMarker.map = null;
      for (const m of this.fleetMarkers) {
        m.map = null;
      }
      this.fleetMarkers = [];
      if (this.polyline) {
        this.polyline.setMap(null);
        this.polyline = null;
      }
    },
    openInfoWindow(marker, opts) {
      if (!this.map || !this.infoWindow) return;
      this.infoWindow.close();
      this.infoWindow.setContent(createInfoWindowNode(opts));
      this.infoWindow.open(this.map, marker);
    },
    syncRouteEndpoints() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;

      if (!this.hasRouteEndpoints) {
        if (this.pickupMarker) {
          this.pickupMarker.map = null;
          this.pickupMarker = null;
        }
        if (this.destMarker) {
          this.destMarker.map = null;
          this.destMarker = null;
        }
        if (this.polyline) {
          this.polyline.setMap(null);
          this.polyline = null;
        }
        this.lastRouteKey = '';
        return;
      }

      const pPos = { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) };
      const dPos = { lat: Number(this.destination.lat), lng: Number(this.destination.lng) };

      if (!this.pickupMarker) {
        this.pickupMarker = new AdvancedMarkerElement({
          map: this.map,
          position: pPos,
          content: createPinElement('PICKUP', 'pickup'),
          gmpDraggable: this.draggable,
          title: 'Pickup Location',
        });
        this.pickupMarker.addListener('click', () => {
          this.openInfoWindow(this.pickupMarker, {
            title: 'Pickup Point',
            badge: this.draggable ? 'Draggable' : 'Origin',
            badgeColor: '#C6FF00',
            rows: [
              { label: 'Coordinates', value: `${pPos.lat.toFixed(5)}, ${pPos.lng.toFixed(5)}` },
            ],
          });
        });
        if (this.draggable) {
          this.pickupMarker.addListener('dragend', (ev) => {
            if (ev && ev.latLng) {
              this.$emit('pickup-dragged', {
                lat: ev.latLng.lat(),
                lng: ev.latLng.lng(),
              });
            }
          });
        }
      } else {
        this.pickupMarker.position = pPos;
      }

      if (!this.destMarker) {
        this.destMarker = new AdvancedMarkerElement({
          map: this.map,
          position: dPos,
          content: createPinElement('DEST', 'destination'),
          gmpDraggable: this.draggable,
          title: 'Destination',
        });
        this.destMarker.addListener('click', () => {
          this.openInfoWindow(this.destMarker, {
            title: 'Destination',
            badge: this.draggable ? 'Draggable' : 'Drop-off',
            badgeColor: '#E2E8F0',
            rows: [
              { label: 'Coordinates', value: `${dPos.lat.toFixed(5)}, ${dPos.lng.toFixed(5)}` },
            ],
          });
        });
        if (this.draggable) {
          this.destMarker.addListener('dragend', (ev) => {
            if (ev && ev.latLng) {
              this.$emit('destination-dragged', {
                lat: ev.latLng.lat(),
                lng: ev.latLng.lng(),
              });
            }
          });
        }
      } else {
        this.destMarker.position = dPos;
      }

      const routeKey = `${pPos.lat.toFixed(5)},${pPos.lng.toFixed(5)}->${dPos.lat.toFixed(5)},${dPos.lng.toFixed(5)}`;
      if (routeKey !== this.lastRouteKey) {
        this.lastRouteKey = routeKey;
        if (!this.followDriver) {
          this.fitAllMarkers();
        }
      }
      this.syncPolyline();
    },
    refreshDriverBadge() {
      if (!this.driverMarkerDom) return;
      const label =
        (this.driverInfo && this.driverInfo.vehicle && this.driverInfo.vehicle.plateNumber) ||
        (this.driverInfo && this.driverInfo.fullName && this.driverInfo.fullName.split(' ')[0]) ||
        'DRIVER';
      if (this.driverMarkerDom._tagEl) {
        this.driverMarkerDom._tagEl.textContent = this.liveTelemetry ? `● ${label}` : label;
      }
      if (this.driverMarkerDom._puckEl) {
        this.driverMarkerDom._puckEl.style.transform = `rotate(${Math.round(this.currentDriverHeading)}deg)`;
      }
    },
    syncDriverMarker() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;

      if (!isValidCoord(this.driverLocation)) {
        if (this.animFrameId) {
          cancelAnimationFrame(this.animFrameId);
          this.animFrameId = null;
        }
        if (this.driverMarker) {
          this.driverMarker.map = null;
          this.driverMarker = null;
          this.driverMarkerDom = null;
        }
        this.currentDriverPos = null;
        return;
      }

      const targetPos = {
        lat: Number(this.driverLocation.lat),
        lng: Number(this.driverLocation.lng),
      };

      const explicitHeading = Number(this.driverLocation.heading);
      if (Number.isFinite(explicitHeading) && explicitHeading >= 0) {
        this.currentDriverHeading = explicitHeading;
      } else if (this.currentDriverPos) {
        const dLat = Math.abs(targetPos.lat - this.currentDriverPos.lat);
        const dLng = Math.abs(targetPos.lng - this.currentDriverPos.lng);
        if (dLat > 0.00002 || dLng > 0.00002) {
          this.currentDriverHeading = computeBearing(this.currentDriverPos, targetPos);
        }
      }

      if (!this.driverMarker) {
        const label =
          (this.driverInfo && this.driverInfo.vehicle && this.driverInfo.vehicle.plateNumber) ||
          (this.driverInfo && this.driverInfo.fullName && this.driverInfo.fullName.split(' ')[0]) ||
          'DRIVER';
        this.driverMarkerDom = createDriverMarkerElement({
          label,
          heading: this.currentDriverHeading,
          live: this.liveTelemetry,
        });
        this.currentDriverPos = { ...targetPos };
        this.driverMarker = new AdvancedMarkerElement({
          map: this.map,
          position: targetPos,
          content: this.driverMarkerDom,
          title: (this.driverInfo && this.driverInfo.fullName) || 'Assigned Driver',
          zIndex: 40,
        });
        this.driverMarker.addListener('click', () => {
          const info = this.driverInfo || {};
          const veh = info.vehicle || {};
          this.openInfoWindow(this.driverMarker, {
            title: info.fullName || 'Assigned Driver',
            subtitle: veh.make ? `${veh.color || ''} ${veh.make} ${veh.model || ''}`.trim() : 'Active Dispatch Vehicle',
            badge: this.liveTelemetry ? 'LIVE GPS' : info.availabilityStatus || 'ACTIVE',
            badgeColor: '#20C997',
            rows: [
              { label: 'Plate', value: veh.plateNumber || '' },
              { label: 'Rating', value: info.averageRating ? `${Number(info.averageRating).toFixed(2)} ★` : '' },
              { label: 'Speed', value: this.driverSpeedKmh !== null ? `${this.driverSpeedKmh} km/h` : '' },
              { label: 'Updated', value: this.driverUpdatedLabel || 'Active' },
              { label: 'Coords', value: `${targetPos.lat.toFixed(5)}, ${targetPos.lng.toFixed(5)}` },
            ],
          });
        });
        if (this.followDriver) {
          this.map.panTo(targetPos);
        }
        return;
      }

      this.refreshDriverBadge();

      // Smoothly interpolate driver position over 650ms
      const startPos = this.currentDriverPos ? { ...this.currentDriverPos } : { ...targetPos };
      const distSq = Math.pow(targetPos.lat - startPos.lat, 2) + Math.pow(targetPos.lng - startPos.lng, 2);
      if (distSq < 1e-12) {
        this.currentDriverPos = { ...targetPos };
        this.driverMarker.position = targetPos;
        return;
      }

      if (this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
      }
      const durationMs = 650;
      const startTime = performance.now();

      const step = (now) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const pos = {
          lat: startPos.lat + (targetPos.lat - startPos.lat) * eased,
          lng: startPos.lng + (targetPos.lng - startPos.lng) * eased,
        };
        this.currentDriverPos = pos;
        if (this.driverMarker) {
          this.driverMarker.position = pos;
        }
        if (t < 1) {
          this.animFrameId = requestAnimationFrame(step);
        } else {
          this.animFrameId = null;
          if (this.followDriver && this.map) {
            this.map.panTo(targetPos);
          }
        }
      };

      this.animFrameId = requestAnimationFrame(step);
      if (this.followDriver) {
        this.map.panTo(targetPos);
      }
    },
    syncFleetMarkers() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;
      for (const m of this.fleetMarkers) {
        m.map = null;
      }
      const isFleetMode = this.mode === 'fleet';
      const maxPins = isFleetMode ? 40 : 12;

      const filtered = (this.fleetDrivers || [])
        .filter((d) => {
          if (!d || !Number.isFinite(Number(d.latitude)) || !Number.isFinite(Number(d.longitude))) {
            return false;
          }
          const st = d.status || d.availabilityStatus || 'Available';
          if (!isFleetMode) {
            return st === 'Available';
          }
          if (this.fleetFilter !== 'all') {
            return st === this.fleetFilter;
          }
          return st !== 'Invisible';
        })
        .slice(0, maxPins);

      this.fleetMarkers = filtered.map((d) => {
        const st = d.status || d.availabilityStatus || 'Available';
        const pos = { lat: Number(d.latitude), lng: Number(d.longitude) };
        const veh = d.vehicle || {};
        const marker = new AdvancedMarkerElement({
          map: this.map,
          position: pos,
          content: createFleetMarkerElement({
            category: veh.category || 'CAB',
            plateNumber: isFleetMode ? veh.plateNumber || '' : '',
            status: st,
          }),
          title: `${d.driver_name || d.fullName || 'Driver'} (${st})`,
        });

        marker.addListener('click', () => {
          this.$emit('select-driver', d);
          this.openInfoWindow(marker, {
            title: d.driver_name || d.fullName || 'Driver',
            subtitle: veh.make ? `${veh.color || ''} ${veh.make} ${veh.model || ''}`.trim() : 'Verified Fleet Unit',
            badge: st,
            badgeColor: st === 'Available' ? '#C6FF00' : st === 'Busy' ? '#F59E0B' : '#94A3B8',
            rows: [
              { label: 'Tier', value: veh.category || 'Economy' },
              { label: 'Plate', value: veh.plateNumber || '' },
              { label: 'Rating', value: d.averageRating || d.average_rating ? `${Number(d.averageRating || d.average_rating).toFixed(2)} ★` : '' },
              { label: 'Rides', value: d.totalRides !== undefined ? String(d.totalRides) : '' },
              { label: 'Coords', value: `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}` },
            ],
          });
        });

        return marker;
      });

      if (isFleetMode && !this.hasAutoFittedFleet && this.fleetMarkers.length > 0 && !this.hasRouteEndpoints) {
        this.hasAutoFittedFleet = true;
        this.fitAllMarkers();
      }
    },
    syncPolyline() {
      if (!this.map || !this.mapsContext) return;
      const { google } = this.mapsContext;
      if (this.polyline) {
        this.polyline.setMap(null);
        this.polyline = null;
      }
      if (!this.hasRouteEndpoints) return;

      const decoded = this.encodedPolyline ? decodePolyline(this.encodedPolyline) : [];
      const path =
        decoded.length > 1
          ? decoded
          : [
              { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) },
              { lat: Number(this.destination.lat), lng: Number(this.destination.lng) },
            ];

      this.polyline = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#C6FF00',
        strokeOpacity: decoded.length > 1 ? 0.95 : 0.65,
        strokeWeight: decoded.length > 1 ? 5 : 3,
      });
      this.polyline.setMap(this.map);
    },
    setFleetFilter(filter) {
      this.fleetFilter = filter;
      this.syncFleetMarkers();
    },
    toggleTraffic() {
      if (!this.map || !this.trafficLayer) return;
      this.showTraffic = !this.showTraffic;
      this.trafficLayer.setMap(this.showTraffic ? this.map : null);
    },
    toggleFollowDriver() {
      this.followDriver = !this.followDriver;
      if (this.followDriver && this.map && isValidCoord(this.driverLocation)) {
        this.map.panTo({
          lat: Number(this.driverLocation.lat),
          lng: Number(this.driverLocation.lng),
        });
        if ((this.map.getZoom() || 13) < 15) {
          this.map.setZoom(15);
        }
      }
    },
    fitAllMarkers() {
      if (!this.map || !this.mapsContext) return;
      const { google } = this.mapsContext;
      const bounds = new google.maps.LatLngBounds();
      let count = 0;

      if (this.hasRouteEndpoints) {
        bounds.extend({ lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) });
        bounds.extend({ lat: Number(this.destination.lat), lng: Number(this.destination.lng) });
        count += 2;
      }
      if (isValidCoord(this.driverLocation)) {
        bounds.extend({ lat: Number(this.driverLocation.lat), lng: Number(this.driverLocation.lng) });
        count += 1;
      }
      if (this.mode === 'fleet' || !this.hasRouteEndpoints) {
        for (const m of this.fleetMarkers) {
          if (m && m.position) {
            bounds.extend(m.position);
            count += 1;
          }
        }
      }

      if (count > 1) {
        this.map.fitBounds(bounds, 64);
      } else if (count === 1) {
        this.map.setCenter(bounds.getCenter());
        this.map.setZoom(14);
      }
    },
  },
};
</script>

<style scoped>
.tx-map-shell {
  position: relative;
  width: 100%;
  min-height: 280px;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
}
.tx-map-canvas {
  width: 100%;
  height: 100%;
}
.tx-map-hud {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  z-index: 4;
  pointer-events: none;
}
.tx-hud-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: rgba(16, 17, 20, 0.88);
  color: #F5F5F5;
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  backdrop-filter: blur(8px);
}
.tx-hud-chip--subtle {
  color: #C6FF00;
  border-color: rgba(198, 255, 0, 0.3);
}
.tx-hud-muted {
  color: #9CA3AF;
  font-weight: 600;
}
.tx-live-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #64748B;
  display: inline-block;
}
.tx-live-pulse.is-live {
  background: #20C997;
  box-shadow: 0 0 0 3px rgba(32, 201, 151, 0.28);
}
.tx-map-controls {
  position: absolute;
  top: 12px;
  right: 54px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  z-index: 4;
}
.tx-ctrl-group {
  display: inline-flex;
  background: rgba(16, 17, 20, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}
.tx-map-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgba(16, 17, 20, 0.88);
  color: #F5F5F5;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}
.tx-ctrl-group .tx-map-btn {
  border: none;
  border-radius: 6px;
  padding: 4px 8px;
  background: transparent;
}
.tx-map-btn:hover {
  border-color: rgba(198, 255, 0, 0.55);
  color: #C6FF00;
}
.tx-map-btn.is-active {
  background: #C6FF00;
  color: #101114;
  border-color: #C6FF00;
}
.tx-map-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px;
  background: var(--tx-surface);
}
.tx-map-legend {
  position: absolute;
  bottom: 14px;
  left: 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  background: rgba(16, 17, 20, 0.88);
  color: #F5F5F5;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 11.5px;
  font-weight: 600;
  z-index: 4;
}
.tx-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tx-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  display: inline-block;
}
.tx-dot--pickup { background: #C6FF00; }
.tx-dot--dest { background: #F5F5F5; border: 1px solid #C6FF00; }
.tx-dot--driver { background: #20C997; }
.tx-dot--fleet-avail { background: #C6FF00; border-radius: 50%; }
.tx-dot--fleet-busy { background: #F59E0B; border-radius: 50%; }
</style>
