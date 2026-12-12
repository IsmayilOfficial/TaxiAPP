import { apiRequest } from '../services/api';

let nextToastId = 1;

export default {
  namespaced: true,
  state: {
    items: [],
    unreadCount: 0,
    toasts: [],
  },
  getters: {
    items: (state) => state.items,
    unreadCount: (state) => state.unreadCount,
    toasts: (state) => state.toasts,
  },
  mutations: {
    SET_NOTIFICATIONS(state, { data, unreadCount }) {
      state.items = Array.isArray(data) ? data : [];
      state.unreadCount = Number(unreadCount || 0);
    },
    PREPEND_NOTIFICATION(state, item) {
      if (!item) return;
      state.items = [item, ...state.items.filter((n) => n.id !== item.id)].slice(0, 50);
      if (!item.isRead) {
        state.unreadCount += 1;
      }
    },
    MARK_READ(state, id) {
      state.items = state.items.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      state.unreadCount = state.items.filter((n) => !n.isRead).length;
    },
    MARK_ALL_READ(state) {
      state.items = state.items.map((n) => ({ ...n, isRead: true }));
      state.unreadCount = 0;
    },
    RESET_NOTIFICATIONS(state) {
      state.items = [];
      state.unreadCount = 0;
    },
    ADD_TOAST(state, toast) {
      state.toasts = [...state.toasts, toast].slice(-4);
    },
    REMOVE_TOAST(state, id) {
      state.toasts = state.toasts.filter((t) => t.id !== id);
    },
  },
  actions: {
    async fetchNotifications({ commit }) {
      try {
        const res = await apiRequest('/notifications');
        commit('SET_NOTIFICATIONS', { data: res.data || [], unreadCount: res.unreadCount || 0 });
      } catch {
        // Ignore when unauthenticated
      }
    },
    async markRead({ commit }, id) {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      commit('MARK_READ', id);
    },
    async markAllRead({ commit }) {
      await apiRequest('/notifications/read-all', { method: 'PATCH' });
      commit('MARK_ALL_READ');
    },
    receiveRealtimeNotification({ commit, dispatch }, notif) {
      commit('PREPEND_NOTIFICATION', notif);
      dispatch('pushToast', {
        title: notif.title || 'Update',
        message: notif.message || '',
        variant: notif.type === 'payment' ? 'success' : 'accent',
      });
    },
    pushToast({ commit }, toast) {
      const id = nextToastId++;
      commit('ADD_TOAST', {
        id,
        title: toast.title || 'Notice',
        message: toast.message || '',
        variant: toast.variant || 'default',
      });
      setTimeout(() => {
        commit('REMOVE_TOAST', id);
      }, 4500);
    },
    dismissToast({ commit }, id) {
      commit('REMOVE_TOAST', id);
    },
  },
};