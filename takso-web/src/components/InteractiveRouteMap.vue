<template>
  <div class="tx-map-shell" :style="{ height: height }">
    <div ref="mapCanvas" class="tx-map-canvas"></div>

    <!-- Top-left Live Telemetry / Fleet HUD -->
    <div v-if="!mapFailed" class="tx-map-hud">
      <div v-if="driverLocation" class="tx-hud-chip">
        <span class="tx-live-pulse" :class="{ 'is-live': liveTelemetry }"></span>
        <span>{{ liveTelemetry ? 'LIVE GPS' : 'ACTIVE DRIVER' }}</span>
        <span v-if="driverUpdatedLabel" class="tx-mono tx-hud-muted">· {{ driverUpdatedLabel }}</span>
        <span v-if="driverSpeedKmh !== null" class="tx-mono tx-hud-muted">· {{ driverSpeedKmh }} km/h</span>
      </div>
      <div v-else-if="mode === 'fleet'" class="tx-hud-chip">
        <span class="tx-live-pulse is-live"></span>
        <span>FLEET RADAR</span>
        <span class="tx-mono tx-hud-muted">· {{ fleetCounts.available }} avail / {{ fleetCounts.busy }} active</span>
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
          {{ f === 'all' ? 'All' : f === 'Busy' ? 'Active' : f }}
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

    <!-- Live ETA Countdown & Animated Route Progress Strip -->
    <div v-if="!mapFailed && showEtaBanner" class="tx-eta-bar">
      <div class="tx-eta-top">
        <div class="tx-eta-phase">
          <span class="tx-eta-dot" :class="{ 'is-pickup': isPickupApproach }"></span>
          <span>{{ etaStageLabel }}</span>
        </div>
        <div class="tx-eta-metrics">
          <span class="tx-eta-countdown tx-mono">{{ etaFormatted }}</span>
          <span class="tx-eta-sep">·</span>
          <span class="tx-mono tx-eta-dist">{{ remainingDistanceLabel }}</span>
          <span v-if="showProgressPercent" class="tx-mono tx-eta-pct">{{ progressPercent }}%</span>
        </div>
      </div>
      <div class="tx-progress-track">
        <div
          class="tx-progress-fill"
          :class="{ 'is-pickup': isPickupApproach }"
          :style="{ width: `${progressPercent}%` }"
        ></div>
      </div>
    </div>

    <!-- Fallback when Maps key/quota unavailable -->
    <div v-if="mapFailed" class="tx-map-fallback">
      <i class="material-icons" style="font-size: 32px; color: var(--tx-accent-text);">map</i>
      <div style="font-weight: 700; margin-top: 8px;">Interactive Map Unavailable</div>
      <div class="tx-muted" style="font-size: 13px; max-width: 360px;">
        Live dispatch, telemetry, and server route calculation remain active.
      </div>
      <div v-if="hasRouteEndpoints" class="tx-mono" style="font-size: 12px; margin-top: 10px;">
        Pickup: {{ Number(pickup.lat).toFixed(4) }}, {{ Number(pickup.lng).toFixed(4) }} · Dest:
        {{ Number(destination.lat).toFixed(4) }}, {{ Number(destination.lng).toFixed(4) }}
      </div>
      <div v-if="driverLocation" class="tx-mono" style="font-size: 12px; margin-top: 6px; color: var(--tx-accent-text);">
        Driver: {{ Number(driverLocation.lat).toFixed(4) }}, {{ Number(driverLocation.lng).toFixed(4) }}
        <span v-if="showEtaBanner"> · ETA {{ etaFormatted }}</span>
      </div>
    </div>

    <!-- Bottom-left Legend -->
    <div v-if="showLegend && !mapFailed" class="tx-map-legend" :class="{ 'has-eta': showEtaBanner }">
      <span v-if="hasRouteEndpoints" class="tx-legend-item">
        <span class="tx-dot tx-dot--pickup"></span> Pickup
      </span>
      <span v-if="hasRouteEndpoints" class="tx-legend-item">
        <span class="tx-dot tx-dot--dest"></span> Destination
      </span>
      <span v-if="driverLocation" class="tx-legend-item">
        <span class="tx-dot tx-dot--driver"></span> Active Driver
      </span>
      <span v-if="traveledActive" class="tx-legend-item">
        <span class="tx-dot tx-dot--traveled"></span> Completed
      </span>
      <span v-if="(fleetDrivers || []).length > 0" class="tx-legend-item">
        <span class="tx-dot tx-dot--fleet-avail"></span> Available
      </span>
      <span v-if="mode === 'fleet' && fleetCounts.busy > 0" class="tx-legend-item">
        <span class="tx-dot tx-dot--fleet-busy"></span> Active Trip
      </span>
    </div>
  </div>
</template>

<script>
import {
  computeBearing,
  computePolylineDistanceMeters,
  createDriverMarkerElement,
  createFleetMarkerElement,
  createInfoWindowNode,
  createPinElement,
  decodePolyline,
  distanceMeters,
  formatDistance,
  formatEtaCountdown,
  loadGoogleMaps,
  projectPointOnPolyline,
} from '../services/maps';

function isValidCoord(pt) {
  return (
    pt &&
    Number.isFinite(Number(pt.lat)) &&
    Number.isFinite(Number(pt.lng)) &&
    !(Number(pt.lat) === 0 && Number(pt.lng) === 0)
  );
}

const DEFAULT_URBAN_SPEED_MPS = 8.5; // ~30.6 km/h fallback when GPS speed unavailable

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
    activeBookings: {
      type: Array,
      default: () => [],
    },
    encodedPolyline: {
      type: String,
      default: '',
    },
    tripStatus: {
      type: String,
      default: '',
    },
    estimatedDurationSeconds: {
      type: Number,
      default: 0,
    },
    estimatedDistanceMeters: {
      type: Number,
      default: 0,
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
      traveledPolyline: null,
      approachPolyline: null,
      flowAnimTimer: null,
      flowOffsetPct: 0,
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
      etaBaseSeconds: 0,
      etaSyncedAtMs: Date.now(),
      remainingMeters: 0,
      progressRatio: 0,
    };
  },
  computed: {
    hasRouteEndpoints() {
      return isValidCoord(this.pickup) && isValidCoord(this.destination);
    },
    isPickupApproach() {
      return ['REQUESTED', 'MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING'].includes(this.tripStatus);
    },
    isDriverArrived() {
      return this.tripStatus === 'DRIVER_ARRIVED';
    },
    isCompleted() {
      return this.tripStatus === 'COMPLETED';
    },
    traveledActive() {
      return Boolean(
        this.hasRouteEndpoints &&
          isValidCoord(this.driverLocation) &&
          !this.isPickupApproach &&
          !this.isDriverArrived &&
          this.progressRatio > 0.01
      );
    },
    showEtaBanner() {
      if (!this.hasRouteEndpoints || !isValidCoord(this.driverLocation)) return false;
      return !this.isCompleted && !['CANCELLED', 'REJECTED'].includes(this.tripStatus);
    },
    etaRemainingSeconds() {
      if (this.isDriverArrived || this.isCompleted) return 0;
      const elapsed = Math.max(0, Math.floor((this.nowTick - this.etaSyncedAtMs) / 1000));
      return Math.max(0, Math.round(this.etaBaseSeconds - elapsed));
    },
    etaFormatted() {
      if (this.isDriverArrived) return 'ARRIVED';
      if (this.isCompleted) return 'DONE';
      return formatEtaCountdown(this.etaRemainingSeconds);
    },
    remainingDistanceLabel() {
      if (this.isDriverArrived) return 'At pickup';
      return `${formatDistance(this.remainingMeters)} left`;
    },
    progressPercent() {
      if (this.isCompleted) return 100;
      if (this.isDriverArrived) return 100;
      return Math.max(2, Math.min(100, Math.round(this.progressRatio * 100)));
    },
    showProgressPercent() {
      return !this.isPickupApproach || this.progressRatio > 0;
    },
    etaStageLabel() {
      if (this.isDriverArrived) return 'Chauffeur at Pickup';
      if (this.isPickupApproach) return 'Driver ETA to Pickup';
      return 'Trip Progress to Destination';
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
    isLightTheme() {
      return Boolean(this.$store && this.$store.getters && this.$store.getters.isLightTheme);
    },
  },
  watch: {
    isLightTheme() {
      this.applyMapColorScheme();
    },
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
    activeBookings: {
      deep: true,
      handler() {
        this.syncFleetMarkers();
      },
    },
    encodedPolyline() {
      this.syncRouteProgress();
    },
    tripStatus() {
      this.syncRouteProgress();
    },
    estimatedDurationSeconds() {
      this.recomputeEtaMetrics();
    },
  },
  async mounted() {
    this.clockTimer = setInterval(() => {
      this.nowTick = Date.now();
      this.refreshDriverBadge();
    }, 1000);
    await this.initMap();
  },
  beforeDestroy() {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.flowAnimTimer) {
      clearInterval(this.flowAnimTimer);
      this.flowAnimTimer = null;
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

        this.map.addListener('dragstart', () => {
          if (this.followDriver) {
            this.followDriver = false;
          }
        });

        this.syncRouteEndpoints();
        this.syncDriverMarker();
        this.syncFleetMarkers();
        this.syncRouteProgress();
        this.fitAllMarkers();
        this.startFlowAnimation();
      } catch (err) {
        console.warn('Map initialization fallback:', err);
        this.mapFailed = true;
      }
    },
    async applyMapColorScheme() {
      if (!this.$refs.mapCanvas || this.mapFailed || !this.mapsContext) return;
      const prevCenter = this.map && this.map.getCenter ? this.map.getCenter() : null;
      const prevZoom = this.map && this.map.getZoom ? this.map.getZoom() : null;
      const trafficWasOn = Boolean(this.trafficEnabled);

      this.clearMarkers();
      if (this.polyline) { this.polyline.setMap(null); this.polyline = null; }
      if (this.traveledPolyline) { this.traveledPolyline.setMap(null); this.traveledPolyline = null; }
      if (this.approachPolyline) { this.approachPolyline.setMap(null); this.approachPolyline = null; }
      if (this.trafficLayer) { this.trafficLayer.setMap(null); this.trafficLayer = null; }
      this.map = null;

      await this.initMap();
      if (this.map && prevCenter) {
        this.map.setCenter(prevCenter);
        if (typeof prevZoom === 'number') this.map.setZoom(prevZoom);
      }
      if (this.map && trafficWasOn && this.trafficLayer) {
        this.trafficLayer.setMap(this.map);
      }
    },
    startFlowAnimation() {
      if (this.flowAnimTimer) clearInterval(this.flowAnimTimer);
      this.flowAnimTimer = setInterval(() => {
        if (!this.map) return;
        const targetLine = this.isPickupApproach ? this.approachPolyline : this.polyline;
        if (!targetLine || this.isCompleted) return;
        this.flowOffsetPct = (this.flowOffsetPct + 2) % 100;
        const icons = targetLine.get('icons');
        if (icons && icons[0]) {
          icons[0].offset = `${this.flowOffsetPct}%`;
          targetLine.set('icons', icons);
        }
      }, 90);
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
    clearRouteLines() {
      if (this.polyline) {
        this.polyline.setMap(null);
        this.polyline = null;
      }
      if (this.traveledPolyline) {
        this.traveledPolyline.setMap(null);
        this.traveledPolyline = null;
      }
      if (this.approachPolyline) {
        this.approachPolyline.setMap(null);
        this.approachPolyline = null;
      }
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
      this.clearRouteLines();
    },
    openInfoWindow(marker, opts) {
      if (!this.map || !this.infoWindow) return;
      this.infoWindow.close();
      this.infoWindow.setContent(createInfoWindowNode(opts));
      this.infoWindow.open(this.map, marker);
    },
    getBaseRoutePath() {
      if (!this.hasRouteEndpoints) return [];
      const decoded = this.encodedPolyline ? decodePolyline(this.encodedPolyline) : [];
      if (decoded.length > 1) return decoded;
      return [
        { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) },
        { lat: Number(this.destination.lat), lng: Number(this.destination.lng) },
      ];
    },
    recomputeEtaMetrics(posOverride = null) {
      if (!this.hasRouteEndpoints) return;
      const fullPath = this.getBaseRoutePath();
      const totalPathMeters =
        Number(this.estimatedDistanceMeters) > 0
          ? Number(this.estimatedDistanceMeters)
          : computePolylineDistanceMeters(fullPath);

      const drv = posOverride || this.currentDriverPos || this.driverLocation;
      if (!isValidCoord(drv)) {
        this.remainingMeters = totalPathMeters;
        this.progressRatio = 0;
        this.etaBaseSeconds = Number(this.estimatedDurationSeconds) || Math.round(totalPathMeters / DEFAULT_URBAN_SPEED_MPS);
        this.etaSyncedAtMs = Date.now();
        return;
      }

      const driverPt = { lat: Number(drv.lat), lng: Number(drv.lng) };
      const gpsSpeed = Number(this.driverLocation && this.driverLocation.speed);
      const speedMps = Number.isFinite(gpsSpeed) && gpsSpeed > 2.2 ? gpsSpeed : DEFAULT_URBAN_SPEED_MPS;

      if (this.isDriverArrived) {
        this.remainingMeters = 0;
        this.progressRatio = 1;
        this.etaBaseSeconds = 0;
        this.etaSyncedAtMs = Date.now();
        return;
      }

      if (this.isCompleted) {
        this.remainingMeters = 0;
        this.progressRatio = 1;
        this.etaBaseSeconds = 0;
        this.etaSyncedAtMs = Date.now();
        return;
      }

      if (this.isPickupApproach) {
        const pickupPt = { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) };
        const distToPickup = distanceMeters(driverPt, pickupPt);
        this.remainingMeters = distToPickup;
        // Show approach progress across a 2.5km radius window
        this.progressRatio = Math.max(0.08, Math.min(0.98, 1 - distToPickup / Math.max(2500, distToPickup * 1.15)));
        this.etaBaseSeconds = Math.max(15, Math.round(distToPickup / speedMps));
        this.etaSyncedAtMs = Date.now();
        return;
      }

      const proj = projectPointOnPolyline(driverPt, fullPath);
      if (!proj) return;

      this.remainingMeters = proj.remainingMeters;
      this.progressRatio = proj.progressRatio;

      if (Number(this.estimatedDurationSeconds) > 0 && !(Number.isFinite(gpsSpeed) && gpsSpeed > 2.2)) {
        this.etaBaseSeconds = Math.max(15, Math.round(Number(this.estimatedDurationSeconds) * (1 - proj.progressRatio)));
      } else {
        this.etaBaseSeconds = Math.max(15, Math.round(proj.remainingMeters / speedMps));
      }
      this.etaSyncedAtMs = Date.now();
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
        this.clearRouteLines();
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
              {
                label: 'Driver ETA',
                value: this.isPickupApproach ? this.etaFormatted : '',
              },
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
              {
                label: 'Arrival ETA',
                value: !this.isPickupApproach && this.showEtaBanner ? this.etaFormatted : '',
              },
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
      this.syncRouteProgress();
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
      if (this.driverMarkerDom._etaEl) {
        if (this.showEtaBanner) {
          this.driverMarkerDom._etaEl.style.display = 'inline-block';
          this.driverMarkerDom._etaEl.textContent = this.etaFormatted;
        } else {
          this.driverMarkerDom._etaEl.style.display = 'none';
        }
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
        this.syncRouteProgress();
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
        this.currentDriverPos = { ...targetPos };
        this.recomputeEtaMetrics(targetPos);

        this.driverMarkerDom = createDriverMarkerElement({
          label,
          etaText: this.showEtaBanner ? this.etaFormatted : '',
          heading: this.currentDriverHeading,
          live: this.liveTelemetry,
        });
        this.driverMarker = new AdvancedMarkerElement({
          map: this.map,
          position: targetPos,
          content: this.driverMarkerDom,
          title: (this.driverInfo && this.driverInfo.fullName) || 'Active Driver',
          zIndex: 50,
        });
        this.driverMarker.addListener('click', () => {
          const info = this.driverInfo || {};
          const veh = info.vehicle || {};
          this.openInfoWindow(this.driverMarker, {
            title: info.fullName || 'Active Driver',
            subtitle: veh.make ? `${veh.color || ''} ${veh.make} ${veh.model || ''}`.trim() : 'Active Dispatch Vehicle',
            badge: this.showEtaBanner ? `ETA ${this.etaFormatted}` : info.availabilityStatus || 'ACTIVE',
            badgeColor: '#20C997',
            rows: [
              { label: 'Plate', value: veh.plateNumber || '' },
              { label: 'Remaining', value: this.showEtaBanner ? this.remainingDistanceLabel : '' },
              { label: 'Rating', value: info.averageRating ? `${Number(info.averageRating).toFixed(2)} ★` : '' },
              { label: 'Speed', value: this.driverSpeedKmh !== null ? `${this.driverSpeedKmh} km/h` : '' },
              { label: 'Updated', value: this.driverUpdatedLabel || 'Active' },
              { label: 'Coords', value: `${targetPos.lat.toFixed(5)}, ${targetPos.lng.toFixed(5)}` },
            ],
          });
        });
        this.syncRouteProgress(targetPos);
        if (this.followDriver) {
          this.map.panTo(targetPos);
        }
        return;
      }

      this.recomputeEtaMetrics(targetPos);
      this.refreshDriverBadge();

      const startPos = this.currentDriverPos ? { ...this.currentDriverPos } : { ...targetPos };
      const distSq = Math.pow(targetPos.lat - startPos.lat, 2) + Math.pow(targetPos.lng - startPos.lng, 2);
      if (distSq < 1e-12) {
        this.currentDriverPos = { ...targetPos };
        this.driverMarker.position = targetPos;
        this.syncRouteProgress(targetPos);
        return;
      }

      if (this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
      }
      const durationMs = 700;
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
        this.syncRouteProgress(pos, t < 1);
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

      const bookingByDriver = new Map();
      for (const b of this.activeBookings || []) {
        if (b && b.driverId) {
          bookingByDriver.set(Number(b.driverId), b);
        }
      }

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
        const drvId = Number(d.driverId || d.driver_id || d.id);
        const linkedBooking = bookingByDriver.get(drvId);

        let fleetEtaText = '';
        if (linkedBooking) {
          const targetPt =
            ['ACCEPTED', 'DRIVER_ARRIVING'].includes(linkedBooking.status)
              ? { lat: Number(linkedBooking.pickupLat), lng: Number(linkedBooking.pickupLng) }
              : { lat: Number(linkedBooking.destinationLat), lng: Number(linkedBooking.destinationLng) };
          const remM = distanceMeters(pos, targetPt);
          const etaSec = Math.max(20, Math.round(remM / DEFAULT_URBAN_SPEED_MPS));
          fleetEtaText = linkedBooking.status === 'DRIVER_ARRIVED' ? 'ARRIVED' : formatEtaCountdown(etaSec);
        }

        const marker = new AdvancedMarkerElement({
          map: this.map,
          position: pos,
          content: createFleetMarkerElement({
            category: veh.category || 'CAB',
            plateNumber: isFleetMode ? veh.plateNumber || '' : '',
            status: st,
            etaText: fleetEtaText,
          }),
          title: `${d.driver_name || d.fullName || 'Driver'} (${st})`,
          zIndex: st === 'Busy' ? 30 : 15,
        });

        marker.addListener('click', () => {
          this.$emit('select-driver', d);
          this.openInfoWindow(marker, {
            title: d.driver_name || d.fullName || 'Driver',
            subtitle: veh.make ? `${veh.color || ''} ${veh.make} ${veh.model || ''}`.trim() : 'Verified Fleet Unit',
            badge: fleetEtaText ? `${st} · ${fleetEtaText}` : st,
            badgeColor: st === 'Available' ? '#C6FF00' : st === 'Busy' ? '#F59E0B' : '#94A3B8',
            rows: [
              { label: 'Tier', value: veh.category || 'Economy' },
              { label: 'Plate', value: veh.plateNumber || '' },
              { label: 'Active Trip', value: linkedBooking ? `${linkedBooking.bookingCode} (${linkedBooking.status})` : '' },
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
    syncRouteProgress(posOverride = null, skipEtaRecalc = false) {
      if (!this.map || !this.mapsContext) return;
      const { google } = this.mapsContext;

      if (!this.hasRouteEndpoints) {
        this.clearRouteLines();
        return;
      }

      if (!skipEtaRecalc) {
        this.recomputeEtaMetrics(posOverride);
      }

      const fullPath = this.getBaseRoutePath();
      const drv = posOverride || this.currentDriverPos || this.driverLocation;
      const hasDrv = isValidCoord(drv);

      const arrowIcon = {
        icon: {
          path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 2.8,
          strokeColor: '#101114',
          strokeWeight: 1.5,
          fillColor: '#C6FF00',
          fillOpacity: 1,
        },
        offset: `${this.flowOffsetPct}%`,
        repeat: '110px',
      };

      const approachIcon = {
        icon: {
          path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 2.6,
          strokeColor: '#101114',
          strokeWeight: 1.5,
          fillColor: '#20C997',
          fillOpacity: 1,
        },
        offset: `${this.flowOffsetPct}%`,
        repeat: '90px',
      };

      let traveledPath = [];
      let remainingPath = fullPath;

      if (hasDrv && !this.isPickupApproach && !this.isDriverArrived && !this.isCompleted) {
        const proj = projectPointOnPolyline({ lat: Number(drv.lat), lng: Number(drv.lng) }, fullPath);
        if (proj && proj.traveledPath.length > 1 && proj.progressRatio > 0.01) {
          traveledPath = proj.traveledPath;
          remainingPath = proj.remainingPath;
        }
      } else if (this.isCompleted) {
        traveledPath = fullPath;
        remainingPath = [];
      }

      // 1. Traveled / completed segment
      if (traveledPath.length > 1) {
        if (!this.traveledPolyline) {
          this.traveledPolyline = new google.maps.Polyline({
            path: traveledPath,
            geodesic: true,
            strokeColor: '#64748B',
            strokeOpacity: 0.6,
            strokeWeight: 4,
            map: this.map,
          });
        } else {
          this.traveledPolyline.setPath(traveledPath);
        }
      } else if (this.traveledPolyline) {
        this.traveledPolyline.setMap(null);
        this.traveledPolyline = null;
      }

      // 2. Remaining active route polyline (with animated directional flow arrows)
      if (remainingPath.length > 1) {
        const showArrows = hasDrv && !this.isPickupApproach && !this.isCompleted;
        if (!this.polyline) {
          this.polyline = new google.maps.Polyline({
            path: remainingPath,
            geodesic: true,
            strokeColor: '#C6FF00',
            strokeOpacity: this.encodedPolyline ? 0.95 : 0.7,
            strokeWeight: this.encodedPolyline ? 5 : 4,
            icons: showArrows ? [arrowIcon] : [],
            map: this.map,
          });
        } else {
          this.polyline.setPath(remainingPath);
          this.polyline.setOptions({
            strokeOpacity: this.encodedPolyline ? 0.95 : 0.7,
            strokeWeight: this.encodedPolyline ? 5 : 4,
            icons: showArrows ? [arrowIcon] : [],
          });
        }
      } else if (this.polyline) {
        this.polyline.setMap(null);
        this.polyline = null;
      }

      // 3. Pickup approach animated line (driver -> pickup while en route to rider)
      if (hasDrv && this.isPickupApproach) {
        const approachPath = [
          { lat: Number(drv.lat), lng: Number(drv.lng) },
          { lat: Number(this.pickup.lat), lng: Number(this.pickup.lng) },
        ];
        if (!this.approachPolyline) {
          this.approachPolyline = new google.maps.Polyline({
            path: approachPath,
            geodesic: true,
            strokeColor: '#20C997',
            strokeOpacity: 0.92,
            strokeWeight: 4,
            icons: [approachIcon],
            map: this.map,
          });
        } else {
          this.approachPolyline.setPath(approachPath);
        }
      } else if (this.approachPolyline) {
        this.approachPolyline.setMap(null);
        this.approachPolyline = null;
      }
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
  background: var(--tx-overlay-bg);
  color: var(--tx-overlay-text);
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid var(--tx-overlay-border);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  backdrop-filter: blur(8px);
}
.tx-hud-chip--subtle {
  color: var(--tx-accent-text);
  border-color: var(--tx-accent-border);
}
.tx-hud-muted {
  color: var(--tx-overlay-muted);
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
  background: var(--tx-overlay-bg);
  border: 1px solid var(--tx-overlay-border);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
  backdrop-filter: blur(8px);
}
.tx-map-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--tx-overlay-bg);
  color: var(--tx-overlay-text);
  border: 1px solid var(--tx-overlay-border);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}
.tx-ctrl-group .tx-map-btn {
  border: none;
  border-radius: 6px;
  padding: 4px 8px;
  background: transparent;
  backdrop-filter: none;
}
.tx-map-btn:hover {
  border-color: var(--tx-accent-border);
  color: var(--tx-accent-text);
}
.tx-map-btn.is-active {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
}
.tx-eta-bar {
  position: absolute;
  left: 14px;
  right: 60px;
  bottom: 14px;
  background: var(--tx-overlay-bg-strong);
  color: var(--tx-overlay-text);
  border: 1px solid var(--tx-accent-border);
  border-radius: 10px;
  padding: 9px 13px;
  z-index: 5;
  backdrop-filter: blur(8px);
  box-shadow: var(--tx-shadow-sm);
}
.tx-eta-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.tx-eta-phase {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
}
.tx-eta-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #C6FF00;
}
.tx-eta-dot.is-pickup {
  background: #20C997;
}
.tx-eta-metrics {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
}
.tx-eta-countdown {
  color: var(--tx-accent-text);
  font-weight: 800;
}
.tx-eta-sep {
  color: var(--tx-overlay-muted);
}
.tx-eta-dist {
  color: var(--tx-overlay-text);
  font-weight: 600;
}
.tx-eta-pct {
  background: var(--tx-accent-soft);
  color: var(--tx-accent-text);
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
}
.tx-progress-track {
  margin-top: 7px;
  height: 5px;
  width: 100%;
  border-radius: 99px;
  background: var(--tx-overlay-track);
  overflow: hidden;
}
.tx-progress-fill {
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, #20C997 0%, #C6FF00 100%);
  transition: width 350ms ease;
}
.tx-progress-fill.is-pickup {
  background: #20C997;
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
  background: var(--tx-overlay-bg);
  color: var(--tx-overlay-text);
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--tx-overlay-border);
  font-size: 11.5px;
  font-weight: 600;
  backdrop-filter: blur(8px);
  z-index: 4;
}
.tx-map-legend.has-eta {
  bottom: 72px;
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
.tx-dot--traveled { background: #64748B; }
.tx-dot--fleet-avail { background: #C6FF00; border-radius: 50%; }
.tx-dot--fleet-busy { background: #F59E0B; border-radius: 50%; }
</style>
