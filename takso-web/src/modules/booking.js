import { apiRequest } from '../services/api';

function makeRouteKey(pLat, pLng, dLat, dLng) {
  return `${Number(pLat).toFixed(5)},${Number(pLng).toFixed(5)}->${Number(dLat).toFixed(5)},${Number(dLng).toFixed(5)}`;
}

export default {
  namespaced: true,
  state: {
    activeBooking: null,
    driverList: [],
    driverLiveCoords: null,
    routeCache: {},
    routeFetchHalted: false,
    draftTrip: {
      pickupAddress: 'Raekoja plats 1, 51003 Tartu, Estonia',
      pickupLat: 58.3801,
      pickupLng: 26.7221,
      destinationAddress: 'Narva mnt 18, 51009 Tartu, Estonia',
      destinationLat: 58.3854,
      destinationLng: 26.7253,
      vehicleCategory: 'Economy',
    },
    estimate: null,
    activeSosAlert: null,
  },
  getters: {
    activeBooking: (state) => state.activeBooking,
    driverList: (state) => state.driverList,
    driverLiveCoords: (state) => state.driverLiveCoords,
    routeCache: (state) => state.routeCache,
    draftTrip: (state) => state.draftTrip,
    estimate: (state) => state.estimate,
    activeSosAlert: (state) => state.activeSosAlert,
  },
  mutations: {
    SET_ACTIVE_BOOKING(state, booking) {
      state.activeBooking = booking;
    },
    SET_ACTIVE_SOS_ALERT(state, alert) {
      state.activeSosAlert = alert;
    },
    SET_DRIVER_LIST(state, list) {
      state.driverList = Array.isArray(list) ? list : [];
    },
    SET_DRIVER_LIVE_COORDS(state, coords) {
      if (!coords) return;
      state.driverLiveCoords = coords;
      if (state.activeBooking && state.activeBooking.driver && state.activeBooking.driver.id === coords.driverId) {
        state.activeBooking = {
          ...state.activeBooking,
          driver: {
            ...state.activeBooking.driver,
            latitude: Number(coords.latitude),
            longitude: Number(coords.longitude),
            heading: coords.heading !== undefined ? Number(coords.heading) : state.activeBooking.driver.heading,
            speed: coords.speed !== undefined ? Number(coords.speed) : state.activeBooking.driver.speed,
            availabilityStatus: coords.status || state.activeBooking.driver.availabilityStatus,
            updatedAt: coords.updatedAt || new Date().toISOString(),
          },
        };
      }
      if (Array.isArray(state.driverList) && state.driverList.length > 0) {
        state.driverList = state.driverList.map((d) => {
          const matchId = Number(d.driverId || d.driver_id);
          if (matchId !== Number(coords.driverId)) return d;
          return {
            ...d,
            latitude: Number(coords.latitude),
            longitude: Number(coords.longitude),
            status: coords.status || d.status,
            availabilityStatus: coords.status || d.availabilityStatus,
            heading: coords.heading !== undefined ? Number(coords.heading) : d.heading,
            speed: coords.speed !== undefined ? Number(coords.speed) : d.speed,
            updatedAt: coords.updatedAt || new Date().toISOString(),
          };
        });
      }
    },
    UPDATE_FLEET_DRIVER_STATUS(state, payload) {
      if (!payload) return;
      if (Array.isArray(state.driverList) && state.driverList.length > 0) {
        state.driverList = state.driverList.map((d) => {
          const matchId = Number(d.driverId || d.driver_id);
          if (matchId !== Number(payload.driverId)) return d;
          return {
            ...d,
            status: payload.status || d.status,
            availabilityStatus: payload.status || d.availabilityStatus,
            latitude: payload.latitude !== undefined ? Number(payload.latitude) : d.latitude,
            longitude: payload.longitude !== undefined ? Number(payload.longitude) : d.longitude,
            updatedAt: payload.updatedAt || new Date().toISOString(),
          };
        });
      }
    },
    CACHE_ROUTE(state, { key, data }) {
      state.routeCache = { ...state.routeCache, [key]: data };
    },
    SET_ROUTE_FETCH_HALTED(state, halted) {
      state.routeFetchHalted = Boolean(halted);
    },
    SET_DRAFT_TRIP(state, partial) {
      state.draftTrip = { ...state.draftTrip, ...partial };
    },
    SET_ESTIMATE(state, estimate) {
      state.estimate = estimate;
    },
  },
  actions: {
    async fetchDrivers({ commit }) {
      const res = await apiRequest('/get_drivers');
      commit('SET_DRIVER_LIST', res.data || []);
      return res.data || [];
    },
    async fetchActiveBooking({ commit }) {
      const res = await apiRequest('/bookings/active');
      commit('SET_ACTIVE_BOOKING', res.booking || null);
      return res.booking || null;
    },
    async fetchBookingById({ commit }, id) {
      const res = await apiRequest(`/bookings/${id}`);
      commit('SET_ACTIVE_BOOKING', res.booking || null);
      return res.booking;
    },
    async fetchRoutePolyline({ state, commit }, { pickupLat, pickupLng, destinationLat, destinationLng }) {
      const pLat = Number(pickupLat);
      const pLng = Number(pickupLng);
      const dLat = Number(destinationLat);
      const dLng = Number(destinationLng);
      if (
        !Number.isFinite(pLat) ||
        !Number.isFinite(pLng) ||
        !Number.isFinite(dLat) ||
        !Number.isFinite(dLng) ||
        (pLat === dLat && pLng === dLng)
      ) {
        return null;
      }

      const key = makeRouteKey(pLat, pLng, dLat, dLng);
      if (state.routeCache[key]) {
        return state.routeCache[key];
      }
      if (state.routeFetchHalted) {
        return null;
      }

      try {
        const res = await apiRequest('/maps/route', {
          method: 'POST',
          body: { pickupLat: pLat, pickupLng: pLng, destinationLat: dLat, destinationLng: dLng },
        });
        const cached = {
          encodedPolyline: res.encodedPolyline || '',
          mode: res.mode || 'haversine_fallback',
          distanceText: res.distanceText || '',
          durationText: res.durationText || '',
        };
        commit('CACHE_ROUTE', { key, data: cached });
        return cached;
      } catch (err) {
        if (err && [400, 403, 429].includes(Number(err.status))) {
          commit('SET_ROUTE_FETCH_HALTED', true);
          const fallback = err.data && err.data.fallback;
          if (fallback) {
            return {
              encodedPolyline: fallback.encodedPolyline || '',
              mode: fallback.mode || 'haversine_fallback',
              distanceText: fallback.distanceText || '',
              durationText: fallback.durationText || '',
            };
          }
        }
        return null;
      }
    },
    async estimateRide({ commit }, payload) {
      const res = await apiRequest('/bookings/estimate', {
        method: 'POST',
        body: payload,
      });
      commit('SET_ESTIMATE', res);
      if (
        res &&
        res.encodedPolyline &&
        payload &&
        Number.isFinite(Number(payload.pickupLat)) &&
        Number.isFinite(Number(payload.destinationLat))
      ) {
        const key = makeRouteKey(
          payload.pickupLat,
          payload.pickupLng,
          payload.destinationLat,
          payload.destinationLng
        );
        commit('CACHE_ROUTE', {
          key,
          data: {
            encodedPolyline: res.encodedPolyline,
            mode: res.routeMode || 'google_routes',
            distanceText: res.distanceText,
            durationText: res.durationText,
          },
        });
      }
      return res;
    },
    async bookRide({ commit, dispatch }, payload) {
      const res = await apiRequest('/book_a_car', {
        method: 'POST',
        body: { booking: payload },
      });
      if (res.booking) {
        commit('SET_ACTIVE_BOOKING', res.booking);
        dispatch('refreshProfile', null, { root: true });
      }
      return res;
    },
    async cancelRide({ commit, dispatch }, { id, reason }) {
      const res = await apiRequest(`/bookings/${id}/status`, {
        method: 'PATCH',
        body: { status: 'CANCELLED', reason },
      });
      commit('SET_ACTIVE_BOOKING', res.booking);
      dispatch('refreshProfile', null, { root: true });
      return res.booking;
    },
    async rateDriver(_ctx, payload) {
      return apiRequest('/rate_driver', {
        method: 'PATCH',
        body: { rate: payload },
      });
    },
    async submitRideFeedback({ state, commit, dispatch }, { bookingId, score, tags, compliments, tipAmount, comment }) {
      const res = await apiRequest(`/bookings/${bookingId}/rate`, {
        method: 'POST',
        body: {
          score,
          tags: Array.isArray(tags) ? tags : [],
          compliments: Array.isArray(compliments) ? compliments : [],
          tipAmount: Number(tipAmount || 0),
          comment: comment || '',
        },
      });
      if (res && res.booking && state.activeBooking && state.activeBooking.id === res.booking.id) {
        commit('SET_ACTIVE_BOOKING', res.booking);
      }
      if (res && res.walletBalance !== undefined) {
        commit('SET_WALLET', res.walletBalance, { root: true });
      }
      dispatch('refreshProfile', null, { root: true });
      return res;
    },
    async triggerSos(_ctx, { bookingId, latitude, longitude, address, notes }) {
      return apiRequest(`/bookings/${bookingId}/sos`, {
        method: 'POST',
        body: { latitude, longitude, address, notes },
      });
    },
    async fetchBookingSos(_ctx, bookingId) {
      return apiRequest(`/bookings/${bookingId}/sos`);
    },
    async resolveSos(_ctx, bookingId) {
      return apiRequest(`/bookings/${bookingId}/sos/resolve`, {
        method: 'POST',
      });
    },
    async fetchEmergencyContacts() {
      const res = await apiRequest('/users/emergency-contacts');
      return res.data || [];
    },
    async addEmergencyContact(_ctx, contact) {
      const res = await apiRequest('/users/emergency-contacts', {
        method: 'POST',
        body: contact,
      });
      return res.data;
    },
    async deleteEmergencyContact(_ctx, id) {
      return apiRequest(`/users/emergency-contacts/${id}`, {
        method: 'DELETE',
      });
    },
    handleRealtimeUpdate({ state, commit, dispatch }, booking) {
      if (!booking) return;
      if (state.activeBooking && state.activeBooking.id === booking.id) {
        commit('SET_ACTIVE_BOOKING', booking);
      }
      if (booking.status === 'COMPLETED') {
        dispatch('refreshProfile', null, { root: true });
      }
    },
    handleRealtimeSosAlert({ state, commit, dispatch, rootGetters }, alert) {
      if (!alert) return;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('taxiapp:sos-alert', { detail: alert }));
      }
      const role = rootGetters.role;
      if ((role === 3 || role === 4) && alert.status === 'ACTIVE') {
        dispatch(
          'notification/pushToast',
          {
            title: `SOS INCIDENT · ${alert.bookingCode || ''}`,
            message: `${alert.role === 'driver' ? 'Driver' : 'Rider'} triggered SOS at [${Number(alert.latitude).toFixed(4)}, ${Number(alert.longitude).toFixed(4)}].`,
            variant: 'error',
          },
          { root: true }
        );
      }
      if (state.activeBooking && state.activeBooking.id === alert.bookingId) {
        if (alert.status === 'ACTIVE') {
          commit('SET_ACTIVE_SOS_ALERT', alert);
          dispatch(
            'notification/pushToast',
            {
              title: `URGENT SOS · Ride ${alert.bookingCode || ''}`,
              message: `Emergency protocol active at [${Number(alert.latitude).toFixed(4)}, ${Number(alert.longitude).toFixed(4)}].`,
              variant: 'error',
            },
            { root: true }
          );
        } else {
          commit('SET_ACTIVE_SOS_ALERT', null);
        }
      }
    },
  },
};