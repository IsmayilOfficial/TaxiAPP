import router from '../router';
import { apiRequest, setApiToken } from '../services/api';
import {
  getFirebaseIdToken,
  onFirebaseUserChange,
  signInWithGooglePopup,
  signOutFirebase,
} from '../services/firebase';
import { connectRealtime, disconnectRealtime } from '../services/realtime';

function normalizeUser(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    email: raw.email || '',
    fullName: raw.fullName || raw.full_name || 'User',
    mobileNumber: raw.mobileNumber || raw.mobile_number || '',
    avatarUrl: raw.avatarUrl || raw.avatar_url || '/images/driver_avatar_portrait_1797065439892.jpg',
    roleId: Number(raw.roleId || raw.role_id || 1),
    role: raw.role || (Number(raw.role_id) === 2 ? 'driver' : Number(raw.role_id) === 3 ? 'admin' : 'customer'),
    walletBalance: Number(raw.walletBalance ?? raw.wallet ?? 0),
    privacyShareLocation: raw.privacyShareLocation !== false,
    notificationsEnabled: raw.notificationsEnabled !== false,
    status: raw.status || 'Available',
    verificationStatus: raw.verificationStatus || 'verified',
  };
}

function attachRealtime(token, dispatch, commit) {
  connectRealtime(token, {
    onBookingUpdated: (booking) => {
      dispatch('booking/handleRealtimeUpdate', booking, { root: true });
      dispatch('driver/handleRealtimeBooking', booking, { root: true });
    },
    onDriverRequest: (booking) => {
      dispatch('driver/handleIncomingRequest', booking, { root: true });
      dispatch(
        'notification/pushToast',
        {
          title: `New Dispatch ${booking.bookingCode || ''}`,
          message: `${booking.pickupAddress} → ${booking.destinationAddress}`,
          variant: 'accent',
        },
        { root: true }
      );
    },
    onDriverLocation: (payload) => {
      commit('booking/SET_DRIVER_LIVE_COORDS', payload, { root: true });
    },
    onDriverStatus: (payload) => {
      commit('booking/UPDATE_FLEET_DRIVER_STATUS', payload, { root: true });
    },
    onNotification: (notif) => {
      dispatch('notification/receiveRealtimeNotification', notif, { root: true });
    },
    onSosAlert: (alert) => {
      dispatch('booking/handleRealtimeSosAlert', alert, { root: true });
    },
  });
}

export default {
  state: {
    user: null,
    token: null,
    authReady: false,
    authError: null,
  },
  getters: {
    user: (state) => (state.user ? state.user.fullName : null),
    userProfile: (state) => state.user,
    isAuthenticated: (state) => Boolean(state.user),
    role: (state) => (state.user ? state.user.roleId : 0),
    roleName: (state) => (state.user ? state.user.role : 'guest'),
    wallet: (state) => (state.user ? Number(state.user.walletBalance || 0).toFixed(2) : '0.00'),
    token: (state) => state.token,
    authReady: (state) => state.authReady,
    authError: (state) => state.authError,
  },
  mutations: {
    SET_AUTH(state, { user, token }) {
      state.user = normalizeUser(user);
      state.token = token || null;
      state.authError = null;
      state.authReady = true;
      setApiToken(state.token);
    },
    UPDATE_USER_FIELDS(state, fields) {
      if (!state.user) return;
      state.user = normalizeUser({ ...state.user, ...fields });
    },
    SET_WALLET(state, balance) {
      if (state.user) {
        state.user = { ...state.user, walletBalance: Number(balance) };
      }
    },
    SET_AUTH_ERROR(state, msg) {
      state.authError = msg || null;
    },
    SET_AUTH_READY(state, ready) {
      state.authReady = Boolean(ready);
    },
    CLEAR_AUTH(state) {
      state.user = null;
      state.token = null;
      state.authError = null;
      state.authReady = true;
      setApiToken(null);
    },
  },
  actions: {
    initUser({ commit, dispatch }) {
      return new Promise((resolve) => {
        let settled = false;
        const unsub = onFirebaseUserChange(async (fbUser) => {
          if (settled) return;
          settled = true;
          unsub();
          if (fbUser) {
            try {
              const idToken = await fbUser.getIdToken();
              setApiToken(idToken);
              const res = await apiRequest('/auth/firebase-sync', {
                method: 'POST',
                headers: { Authorization: `Bearer ${idToken}` },
              });
              commit('SET_AUTH', { user: res.user, token: idToken });
              attachRealtime(idToken, dispatch, commit);
              dispatch('notification/fetchNotifications', null, { root: true });
              resolve(res.user);
              return;
            } catch {
              // Fall through
            }
          }
          commit('SET_AUTH_READY', true);
          resolve(null);
        });
        setTimeout(() => {
          if (!settled) {
            settled = true;
            commit('SET_AUTH_READY', true);
            resolve(null);
          }
        }, 1200);
      });
    },

    async signIn({ commit, dispatch }, credentials) {
      commit('SET_AUTH_ERROR', null);
      const data = await apiRequest('/sign_in', {
        method: 'POST',
        body: credentials,
      });
      const loggedIn = data.loggedin_user || data.user;
      const jwt = loggedIn.jwt || data.jwt;
      commit('SET_AUTH', { user: loggedIn, token: jwt });
      attachRealtime(jwt, dispatch, commit);
      dispatch('notification/fetchNotifications', null, { root: true });

      const redirect = router.currentRoute && router.currentRoute.query && router.currentRoute.query.redirect;
      if (redirect && typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
        router.push(redirect);
        return loggedIn;
      }
      const roleId = Number(loggedIn.role_id || loggedIn.roleId || 1);
      if (roleId === 3 || roleId === 4) {
        router.push('/admin');
      } else if (roleId === 2) {
        router.push('/drivermonitor');
      } else {
        router.push('/dashboard');
      }
      return loggedIn;
    },

    async signInWithGoogle({ commit, dispatch }) {
      commit('SET_AUTH_ERROR', null);
      const { idToken } = await signInWithGooglePopup();
      setApiToken(idToken);
      const res = await apiRequest('/auth/firebase-sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      commit('SET_AUTH', { user: res.user, token: idToken });
      attachRealtime(idToken, dispatch, commit);
      dispatch('notification/fetchNotifications', null, { root: true });
      const redirect = router.currentRoute && router.currentRoute.query && router.currentRoute.query.redirect;
      if (redirect && typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
        router.push(redirect);
        return res.user;
      }
      const roleId = Number(res.user.role_id || res.user.roleId || 1);
      if (roleId === 3 || roleId === 4) {
        router.push('/admin');
      } else if (roleId === 2) {
        router.push('/drivermonitor');
      } else {
        router.push('/dashboard');
      }
      return res.user;
    },

    async registerUser({ commit, dispatch }, payload) {
      commit('SET_AUTH_ERROR', null);
      const data = await apiRequest('/sign_up', {
        method: 'POST',
        body: { user: payload },
      });
      commit('SET_AUTH', { user: data.user, token: data.jwt });
      attachRealtime(data.jwt, dispatch, commit);
      dispatch('notification/fetchNotifications', null, { root: true });
      if (Number(payload.role_id) === 2) {
        router.push('/drivermonitor');
      } else {
        router.push('/dashboard');
      }
      return data.user;
    },

    async claimAdmin({ commit, dispatch }, payload) {
      const data = await apiRequest('/auth/claim-admin', {
        method: 'POST',
        body: payload,
      });
      commit('SET_AUTH', { user: data.user, token: data.jwt });
      attachRealtime(data.jwt, dispatch, commit);
      dispatch('notification/fetchNotifications', null, { root: true });
      router.push('/admin');
      return data.user;
    },

    async refreshProfile({ commit, state }) {
      if (!state.token) {
        const fbToken = await getFirebaseIdToken();
        if (!fbToken) return null;
      }
      const profile = await apiRequest('/my_users');
      commit('UPDATE_USER_FIELDS', profile);
      return profile;
    },

    async topUpWallet({ commit, dispatch }, amount) {
      const res = await apiRequest('/add_to_customer_wallet', {
        method: 'PATCH',
        body: { wallet: { amount: Number(amount) } },
      });
      commit('SET_WALLET', res.walletBalance);
      dispatch(
        'notification/pushToast',
        { title: 'Wallet Topped Up', message: `Balance updated to €${Number(res.walletBalance).toFixed(2)}`, variant: 'success' },
        { root: true }
      );
      return res;
    },

    async logOut({ commit }) {
      try {
        await apiRequest('/logout', { method: 'DELETE' });
      } catch {
        // Ignore network errors during logout
      }
      await signOutFirebase();
      disconnectRealtime();
      commit('CLEAR_AUTH');
      commit('notification/RESET_NOTIFICATIONS', null, { root: true });
      if (router.currentRoute.path !== '/') {
        router.push('/');
      }
    },
  },
};