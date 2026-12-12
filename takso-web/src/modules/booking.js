import { apiRequest } from '../services/api';

export default {
  namespaced: true,
  state: {
    activeBooking: null,
    driverList: [],
    driverLiveCoords: null,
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
  },
  getters: {
    activeBooking: (state) => state.activeBooking,
    driverList: (state) => state.driverList,
    driverLiveCoords: (state) => state.driverLiveCoords,
    draftTrip: (state) => state.draftTrip,
    estimate: (state) => state.estimate,
  },
  mutations: {
    SET_ACTIVE_BOOKING(state, booking) {
      state.activeBooking = booking;
    },
    SET_DRIVER_LIST(state, list) {
      state.driverList = Array.isArray(list) ? list : [];
    },
    SET_DRIVER_LIVE_COORDS(state, coords) {
      state.driverLiveCoords = coords;
      if (state.activeBooking && state.activeBooking.driver && coords && state.activeBooking.driver.id === coords.driverId) {
        state.activeBooking = {
          ...state.activeBooking,
          driver: {
            ...state.activeBooking.driver,
            latitude: coords.latitude,
            longitude: coords.longitude,
          },
        };
      }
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
    async estimateRide({ commit }, payload) {
      const res = await apiRequest('/bookings/estimate', {
        method: 'POST',
        body: payload,
      });
      commit('SET_ESTIMATE', res);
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
    handleRealtimeUpdate({ state, commit, dispatch }, booking) {
      if (!booking) return;
      if (state.activeBooking && state.activeBooking.id === booking.id) {
        commit('SET_ACTIVE_BOOKING', booking);
      }
      if (booking.status === 'COMPLETED') {
        dispatch('refreshProfile', null, { root: true });
      }
    },
  },
};