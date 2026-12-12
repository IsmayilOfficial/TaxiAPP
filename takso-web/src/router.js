import Vue from 'vue';
import Router from 'vue-router';
import store from './store';
import Home from './views/Home.vue';
import Login from './views/Login.vue';
import RegisterUser from './views/RegisterUser.vue';
import RegisterDriver from './views/RegisterDriver.vue';
import CustomerDashboard from './views/CustomerDashboard.vue';
import BookTaxi from './views/BookTaxi.vue';
import LiveTracking from './views/LiveTracking.vue';
import CustomerProfile from './views/CustomerProfile.vue';
import RideHistory from './views/RideHistory.vue';
import DriverMonitor from './views/DriverMonitor.vue';
import AdminDashboard from './views/AdminDashboard.vue';

Vue.use(Router);

const originalPush = Router.prototype.push;
Router.prototype.push = function push(location) {
  return originalPush.call(this, location).catch((err) => {
    if (err && err.name === 'NavigationDuplicated') return err;
    throw err;
  });
};

const router = new Router({
  mode: 'history',
  base: process.env.BASE_URL,
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) return savedPosition;
    return { x: 0, y: 0 };
  },
  routes: [
    { path: '/', name: 'home', component: Home },
    { path: '/login', name: 'login', component: Login },
    { path: '/register', name: 'register', component: RegisterUser },
    { path: '/registerdriver', name: 'registerDriver', component: RegisterDriver },
    { path: '/booktaxi', name: 'booktaxi', component: BookTaxi },
    {
      path: '/dashboard',
      alias: '/customer',
      name: 'dashboard',
      component: CustomerDashboard,
      meta: { requiresAuth: true, role: 1 },
    },
    {
      path: '/tracking/:id?',
      alias: '/track/:id?',
      name: 'tracking',
      component: LiveTracking,
      meta: { requiresAuth: true },
    },
    {
      path: '/profile',
      name: 'profile',
      component: CustomerProfile,
      meta: { requiresAuth: true },
    },
    {
      path: '/history',
      name: 'history',
      component: RideHistory,
      meta: { requiresAuth: true },
    },
    {
      path: '/drivermonitor',
      alias: '/driver',
      name: 'drivermonitor',
      component: DriverMonitor,
      meta: { requiresAuth: true, role: 2 },
    },
    {
      path: '/admin',
      name: 'admin',
      component: AdminDashboard,
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('./views/About.vue'),
    },
    { path: '*', redirect: '/' },
  ],
});

router.beforeEach(async (to, _from, next) => {
  if (!store.getters.authReady) {
    await store.dispatch('initUser');
  }
  const isAuthed = store.getters.isAuthenticated;
  const role = store.getters.role;

  if (to.meta && to.meta.requiresAuth && !isAuthed) {
    next({ path: '/login', query: { redirect: to.fullPath } });
    return;
  }
  if (to.meta && to.meta.role && role !== to.meta.role) {
    if (role === 2) next('/drivermonitor');
    else if (role === 3 || role === 4) next('/admin');
    else next('/dashboard');
    return;
  }
  next();
});

export default router;
