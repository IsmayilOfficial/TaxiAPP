import Vue from 'vue';
import Vuex from 'vuex';

import account from './modules/account';
import booking from './modules/booking';
import driver from './modules/driver';
import notification from './modules/notification';

Vue.use(Vuex);

const STORAGE_KEY = 'tx_theme';
let transitionTimer = null;
let listenersBound = false;

function readSavedTheme() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : null;
  } catch {
    return null;
  }
}

function getSystemTheme() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // Ignore matchMedia errors
  }
  return 'dark';
}

function applyThemeToDocument(mode, animate = false) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const normalized = mode === 'light' ? 'light' : 'dark';

  if (animate) {
    root.classList.add('tx-theme-transitioning');
    if (transitionTimer) clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
      root.classList.remove('tx-theme-transitioning');
      transitionTimer = null;
    }, 340);
  }

  root.setAttribute('data-theme', normalized);
  root.classList.remove('theme-light', 'theme-dark');
  root.classList.add(normalized === 'light' ? 'theme-light' : 'theme-dark');

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', normalized === 'light' ? '#F4F6F9' : '#101114');
  }
}

const initialTheme = readSavedTheme() || getSystemTheme();
applyThemeToDocument(initialTheme, false);

export default new Vuex.Store({
  state: {
    theme: initialTheme,
  },
  getters: {
    theme: (state) => state.theme,
    isLightTheme: (state) => state.theme === 'light',
  },
  mutations: {
    SET_THEME(state, payload) {
      const mode = typeof payload === 'object' && payload !== null ? payload.mode : payload;
      const persist = typeof payload === 'object' && payload !== null ? payload.persist !== false : true;
      const animate = typeof payload === 'object' && payload !== null ? Boolean(payload.animate) : true;
      const normalized = mode === 'light' ? 'light' : 'dark';

      state.theme = normalized;
      applyThemeToDocument(normalized, animate);

      if (persist) {
        try {
          window.localStorage.setItem(STORAGE_KEY, normalized);
        } catch {
          // Ignore storage restrictions
        }
      }
    },
  },
  actions: {
    initTheme({ commit }) {
      const resolved = readSavedTheme() || getSystemTheme();
      commit('SET_THEME', { mode: resolved, persist: false, animate: false });

      if (listenersBound || typeof window === 'undefined') return;
      listenersBound = true;

      if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: light)');
        const onSchemeChange = (e) => {
          if (!readSavedTheme()) {
            commit('SET_THEME', { mode: e.matches ? 'light' : 'dark', persist: false, animate: true });
          }
        };
        if (mq.addEventListener) {
          mq.addEventListener('change', onSchemeChange);
        } else if (mq.addListener) {
          mq.addListener(onSchemeChange);
        }
      }

      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
          commit('SET_THEME', { mode: e.newValue, persist: false, animate: true });
        }
      });
    },
    setTheme({ commit }, mode) {
      commit('SET_THEME', { mode: mode === 'light' ? 'light' : 'dark', persist: true, animate: true });
    },
    toggleTheme({ state, commit }) {
      commit('SET_THEME', {
        mode: state.theme === 'dark' ? 'light' : 'dark',
        persist: true,
        animate: true,
      });
    },
  },
  modules: {
    driver,
    booking,
    account,
    notification,
  },
});
