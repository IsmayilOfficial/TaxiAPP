import Vue from 'vue';
import Vuex from 'vuex';

import account from './modules/account';
import booking from './modules/booking';
import driver from './modules/driver';
import notification from './modules/notification';

Vue.use(Vuex);

let savedTheme = 'dark';
try {
  savedTheme = window.localStorage.getItem('tx_theme') || 'dark';
} catch {
  savedTheme = 'dark';
}

export default new Vuex.Store({
  state: {
    theme: savedTheme,
  },
  getters: {
    theme: (state) => state.theme,
    isLightTheme: (state) => state.theme === 'light',
  },
  mutations: {
    SET_THEME(state, mode) {
      state.theme = mode === 'light' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('tx_theme', state.theme);
      } catch {
        // Ignore storage restrictions
      }
    },
  },
  actions: {
    toggleTheme({ state, commit }) {
      commit('SET_THEME', state.theme === 'dark' ? 'light' : 'dark');
    },
  },
  modules: {
    driver,
    booking,
    account,
    notification,
  },
});
