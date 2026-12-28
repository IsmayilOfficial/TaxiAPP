import { apiRequest } from '../services/api';

export default {
  namespaced: true,
  state: {
    dashboard: null,
    earnings: null,
    loading: false,
  },
  getters: {
    dashboard: (state) => state.dashboard,
    earnings: (state) => state.earnings,
    availabilityStatus: (state) =>
      state.dashboard && state.dashboard.profile ? state.dashboard.profile.availabilityStatus : 'Available',
  },
  mutations: {
    SET_DASHBOARD(state, data) {
      state.dashboard = data;
    },
    SET_EARNINGS(state, data) {
      state.earnings = data;
    },
    SET_LOADING(state, val) {
      state.loading = Boolean(val);
    },
  },
  actions: {
    async fetchDashboard({ commit }) {
      commit('SET_LOADING', true);
      try {
        const res = await apiRequest('/driver/dashboard');
        commit('SET_DASHBOARD', res);
        return res;
      } finally {
        commit('SET_LOADING', false);
      }
    },
    async fetchEarnings({ commit }) {
      const res = await apiRequest('/driver/earnings');
      commit('SET_EARNINGS', res);
      return res;
    },
    async updateStatus({ dispatch }, status) {
      const res = await apiRequest('/update_status', {
        method: 'PATCH',
        body: { location_data: { status } },
      });
      await dispatch('fetchDashboard');
      return res;
    },
    async updateLocation(_ctx, { latitude, longitude, heading, speed }) {
      return apiRequest('/update_driver_location', {
        method: 'PATCH',
        body: { location_data: { latitude, longitude, heading, speed } },
      });
    },
    async acceptOrder({ dispatch }, bookingId) {
      const res = await apiRequest('/accept_order', {
        method: 'PATCH',
        body: { booking: { id: bookingId } },
      });
      await dispatch('fetchDashboard');
      return res;
    },
    async rejectOrder({ dispatch }, bookingId) {
      const res = await apiRequest('/reject_order', {
        method: 'PATCH',
        body: { booking: { id: bookingId } },
      });
      await dispatch('fetchDashboard');
      return res;
    },
    async updateRideStatus({ dispatch }, { id, status, reason }) {
      const res = await apiRequest(`/bookings/${id}/status`, {
        method: 'PATCH',
        body: { status, reason },
      });
      await dispatch('fetchDashboard');
      return res;
    },
    async completeRide({ dispatch }, bookingId) {
      const res = await apiRequest('/ride_complete', {
        method: 'PATCH',
        body: { booking: { id: bookingId } },
      });
      await dispatch('fetchDashboard');
      await dispatch('fetchEarnings');
      await dispatch('refreshProfile', null, { root: true });
      return res;
    },
    async confirmCash({ dispatch }, { id, note }) {
      const res = await apiRequest(`/bookings/${id}/confirm-cash`, {
        method: 'POST',
        body: { note: note || '' },
      });
      await dispatch('fetchDashboard');
      await dispatch('fetchEarnings');
      return res;
    },
    async requestPayout({ commit, dispatch }, { amount, bankAccount }) {
      const res = await apiRequest('/driver/payouts', {
        method: 'POST',
        body: { amount, bankAccount },
      });
      if (res && res.walletBalance !== undefined) {
        commit('SET_WALLET', res.walletBalance, { root: true });
      }
      await Promise.all([
        dispatch('fetchEarnings'),
        dispatch('refreshProfile', null, { root: true }),
      ]);
      return res;
    },

    async updateVehicle({ dispatch }, vehicleData) {
      const res = await apiRequest('/driver/vehicle', {
        method: 'PATCH',
        body: vehicleData,
      });
      await dispatch('fetchDashboard');
      return res;
    },

    async updateDriverProfile({ dispatch }, profileData) {
      const res = await apiRequest('/driver/profile', {
        method: 'PATCH',
        body: profileData,
      });
      await dispatch('fetchDashboard');
      await dispatch('refreshProfile', null, { root: true });
      return res;
    },
    handleIncomingRequest({ dispatch, rootGetters }) {
      if (rootGetters.role === 2) {
        dispatch('fetchDashboard');
      }
    },
    handleRealtimeBooking({ dispatch, rootGetters }) {
      if (rootGetters.role === 2) {
        dispatch('fetchDashboard');
      }
    },
  },
};