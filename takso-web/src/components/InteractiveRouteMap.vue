<template>
  <div class="tx-map-shell" :style="{ height: height }">
    <div ref="mapCanvas" class="tx-map-canvas"></div>

    <div v-if="mapFailed" class="tx-map-fallback">
      <i class="material-icons" style="font-size: 32px; color: var(--tx-accent);">map</i>
      <div style="font-weight: 700; margin-top: 8px;">Interactive Map Unavailable</div>
      <div class="tx-muted" style="font-size: 13px; max-width: 340px;">
        Route estimation and live dispatch remain active using server coordinates.
      </div>
      <div class="tx-mono" style="font-size: 12px; margin-top: 10px;">
        Pickup: {{ pickup.lat.toFixed(4) }}, {{ pickup.lng.toFixed(4) }} · Dest: {{ destination.lat.toFixed(4) }}, {{ destination.lng.toFixed(4) }}
      </div>
    </div>

    <div v-if="showLegend" class="tx-map-legend">
      <span class="tx-legend-item"><span class="tx-dot tx-dot--pickup"></span> Pickup</span>
      <span class="tx-legend-item"><span class="tx-dot tx-dot--dest"></span> Destination</span>
      <span v-if="driverLocation" class="tx-legend-item"><span class="tx-dot tx-dot--driver"></span> Driver</span>
    </div>
  </div>
</template>

<script>
import { createPinElement, decodePolyline, loadGoogleMaps } from '../services/maps';

export default {
  name: 'InteractiveRouteMap',
  props: {
    pickup: {
      type: Object,
      default: () => ({ lat: 58.3801, lng: 26.7221 }),
    },
    destination: {
      type: Object,
      default: () => ({ lat: 58.3854, lng: 26.7253 }),
    },
    driverLocation: {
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
  },
  data() {
    return {
      map: null,
      mapsContext: null,
      pickupMarker: null,
      destMarker: null,
      driverMarker: null,
      fleetMarkers: [],
      polyline: null,
      mapFailed: false,
    };
  },
  watch: {
    pickup: {
      deep: true,
      handler() {
        this.syncMapObjects();
      },
    },
    destination: {
      deep: true,
      handler() {
        this.syncMapObjects();
      },
    },
    driverLocation: {
      deep: true,
      handler() {
        this.syncDriverMarker();
      },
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
    await this.initMap();
  },
  beforeDestroy() {
    this.clearMarkers();
  },
  methods: {
    async initMap() {
      try {
        const ctx = await loadGoogleMaps();
        this.mapsContext = ctx;
        const { Map } = ctx.mapsLib;
        this.map = new Map(this.$refs.mapCanvas, {
          center: { lat: this.pickup.lat, lng: this.pickup.lng },
          zoom: 13,
          mapId: 'DEMO_MAP_ID',
          disableDefaultUI: false,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: true,
        });
        this.syncMapObjects();
        this.syncDriverMarker();
        this.syncFleetMarkers();
        this.syncPolyline();
      } catch (err) {
        console.warn('Map initialization fallback:', err);
        this.mapFailed = true;
      }
    },
    clearMarkers() {
      if (this.pickupMarker) this.pickupMarker.map = null;
      if (this.destMarker) this.destMarker.map = null;
      if (this.driverMarker) this.driverMarker.map = null;
      for (const m of this.fleetMarkers) {
        m.map = null;
      }
      if (this.polyline) this.polyline.setMap(null);
    },
    syncMapObjects() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;
      const { google } = this.mapsContext;

      if (!this.pickupMarker) {
        this.pickupMarker = new AdvancedMarkerElement({
          map: this.map,
          position: { lat: this.pickup.lat, lng: this.pickup.lng },
          content: createPinElement('PICKUP', 'pickup'),
          gmpDraggable: this.draggable,
          title: 'Pickup Location',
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
        this.pickupMarker.position = { lat: this.pickup.lat, lng: this.pickup.lng };
      }

      if (!this.destMarker) {
        this.destMarker = new AdvancedMarkerElement({
          map: this.map,
          position: { lat: this.destination.lat, lng: this.destination.lng },
          content: createPinElement('DEST', 'destination'),
          gmpDraggable: this.draggable,
          title: 'Destination',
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
        this.destMarker.position = { lat: this.destination.lat, lng: this.destination.lng };
      }

      const bounds = new google.maps.LatLngBounds();
      bounds.extend({ lat: this.pickup.lat, lng: this.pickup.lng });
      bounds.extend({ lat: this.destination.lat, lng: this.destination.lng });
      if (this.driverLocation) {
        bounds.extend({ lat: this.driverLocation.lat, lng: this.driverLocation.lng });
      }
      this.map.fitBounds(bounds, 64);
      this.syncPolyline();
    },
    syncDriverMarker() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;
      if (!this.driverLocation) {
        if (this.driverMarker) {
          this.driverMarker.map = null;
          this.driverMarker = null;
        }
        return;
      }
      if (!this.driverMarker) {
        this.driverMarker = new AdvancedMarkerElement({
          map: this.map,
          position: { lat: this.driverLocation.lat, lng: this.driverLocation.lng },
          content: createPinElement('DRIVER', 'driver'),
          title: 'Assigned Driver',
        });
      } else {
        this.driverMarker.position = { lat: this.driverLocation.lat, lng: this.driverLocation.lng };
      }
    },
    syncFleetMarkers() {
      if (!this.map || !this.mapsContext) return;
      const { AdvancedMarkerElement } = this.mapsContext.markerLib;
      for (const m of this.fleetMarkers) {
        m.map = null;
      }
      this.fleetMarkers = (this.fleetDrivers || [])
        .filter((d) => d && d.latitude && d.longitude && d.status === 'Available')
        .slice(0, 8)
        .map((d) => {
          return new AdvancedMarkerElement({
            map: this.map,
            position: { lat: Number(d.latitude), lng: Number(d.longitude) },
            content: createPinElement(d.vehicle ? d.vehicle.category : 'CAB', 'driver'),
            title: d.driver_name || d.fullName || 'Available Driver',
          });
        });
    },
    syncPolyline() {
      if (!this.map || !this.mapsContext) return;
      const { google } = this.mapsContext;
      if (this.polyline) {
        this.polyline.setMap(null);
      }
      const path = this.encodedPolyline
        ? decodePolyline(this.encodedPolyline)
        : [
            { lat: this.pickup.lat, lng: this.pickup.lng },
            { lat: this.destination.lat, lng: this.destination.lng },
          ];
      this.polyline = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#C6FF00',
        strokeOpacity: this.encodedPolyline ? 0.95 : 0.55,
        strokeWeight: this.encodedPolyline ? 5 : 3,
      });
      this.polyline.setMap(this.map);
    },
  },
};
</script>

<style scoped>
.tx-map-shell {
  position: relative;
  width: 100%;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
}
.tx-map-canvas {
  width: 100%;
  height: 100%;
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
  background: rgba(16, 17, 20, 0.86);
  color: #F5F5F5;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 11.5px;
  font-weight: 600;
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
</style>
