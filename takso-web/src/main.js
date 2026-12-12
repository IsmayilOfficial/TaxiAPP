import Vue from 'vue'
import firebase from "@firebase/app"
import "@firebase/messaging"
import VueResource from 'vue-resource'
import * as VueGoogleMaps from "vue2-google-maps"
import './plugins/vuetify'
import App from './App.vue'
import router from './router'
import store from './store'

Vue.config.productionTip = false
Vue.use(VueResource)
Vue.http.options.root = '/api/v1/'

const firebaseConfig = {
  apiKey: process.env.VUE_APP_FIREBASE_API_KEY || '',
  authDomain: process.env.VUE_APP_FIREBASE_AUTH_DOMAIN || '',
  databaseURL: process.env.VUE_APP_FIREBASE_DATABASE_URL || '',
  projectId: process.env.VUE_APP_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.VUE_APP_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.VUE_APP_FIREBASE_MESSAGING_SENDER_ID || ''
};

let messagingStub = {
  requestPermission: () => Promise.resolve(),
  getToken: () => Promise.resolve(null),
  onMessage: () => {}
};

if (firebaseConfig.apiKey && firebaseConfig.projectId) {
  try {
    firebase.initializeApp(firebaseConfig);
    if (typeof firebase.messaging === 'function') {
      messagingStub = firebase.messaging();
    }
  } catch (err) {
    console.warn('Firebase messaging unavailable:', err);
  }
}

Vue.prototype.$messaging = messagingStub;

Vue.use(VueGoogleMaps, {
  load: {
    key: process.env.VUE_APP_GOOGLE_MAPS_API_KEY || '',
    libraries: "places"
  }
});

new Vue({
  router,
  store,
  render: h => h(App)
}).$mount('#app')
