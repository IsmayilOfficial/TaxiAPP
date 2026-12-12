const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const JWT_SECRET = process.env.JWT_SECRET || 'strs-dev-jwt-secret-key';

app.use(cors());
app.use(express.json());

// --- In-memory datastore (converted from Elixir/Phoenix + Postgres/PostGIS) ---
let nextUserId = 1;
let nextRoleId = 1;
let nextDriverLocId = 1;
let nextBookingId = 1;
let nextSettlementId = 1;

const roles = [];
const users = [];
const driverLocations = [];
const bookings = [];
const settlements = [];

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseDistanceMeters(distanceStr) {
  if (!distanceStr || typeof distanceStr !== 'string') return 2200;
  const parts = distanceStr.trim().split(/\s+/);
  const value = parseFloat(parts[0].replace(',', '.'));
  if (Number.isNaN(value)) return 2200;
  const unit = (parts[1] || 'km').toLowerCase();
  if (unit === 'm') return value;
  return value * 1000;
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role_id: user.role_id },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

function seedData() {
  const initialRoles = [
    { name: 'Customer', admin: false },
    { name: 'Driver', admin: false },
    { name: 'Admin', admin: true },
    { name: 'Operator', admin: false }
  ];
  for (const r of initialRoles) {
    roles.push({ id: nextRoleId++, ...r });
  }

  const passwordHash = bcrypt.hashSync('somePassword', 8);

  // Seed customer
  users.push({
    id: nextUserId++,
    full_name: 'Demo Customer',
    email: 'customer@bar.com',
    mobile_number: '5550100',
    password_hash: passwordHash,
    role_id: 1,
    device_id: 'web-customer-1',
    wallet: 50.0
  });

  // Seed drivers around Tartu, Estonia (matches frontend default map center)
  const seededDrivers = [
    { full_name: 'driver1', email: 'driver1@bar.com', mobile: '09023456789', lng: 26.7290, lat: 58.3780, status: 'Available' },
    { full_name: 'driver2', email: 'driver2@bar.com', mobile: '09023456790', lng: 26.7350, lat: 58.3810, status: 'Available' },
    { full_name: 'driver3', email: 'driver3@bar.com', mobile: '09023456791', lng: 26.7210, lat: 58.3740, status: 'Available' },
    { full_name: 'driver4', email: 'driver4@bar.com', mobile: '09023456792', lng: 26.7420, lat: 58.3850, status: 'Invisible' }
  ];

  for (const d of seededDrivers) {
    const userId = nextUserId++;
    users.push({
      id: userId,
      full_name: d.full_name,
      email: d.email,
      mobile_number: d.mobile,
      password_hash: passwordHash,
      role_id: 2,
      device_id: `web-driver-${userId}`,
      wallet: 0.0
    });
    driverLocations.push({
      id: nextDriverLocId++,
      driver_id: userId,
      driver_name: d.full_name,
      driver_mobile_num: d.mobile,
      watch_id: 0,
      driver_lat_long: { coordinates: [d.lng, d.lat] },
      status: d.status,
      average_rating: 4.5,
      number_who_rated: 2,
      rejection_time: null
    });
  }
}

seedData();

// --- Auth Middleware ---
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(match[1], JWT_SECRET);
    const user = users.find((u) => u.id === payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    req.currentUser = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// --- Public API v1 Routes ---
const api = express.Router();

api.post('/sign_up', (req, res) => {
  const userParams = req.body && req.body.user ? req.body.user : req.body;
  if (!userParams || !userParams.email || !userParams.password) {
    return res.status(422).json({ error: 'Email and password are required' });
  }
  if (
    userParams.password_confirmation !== undefined &&
    userParams.password !== userParams.password_confirmation
  ) {
    return res.status(422).json({ error: 'Passwords do not match' });
  }
  const existing = users.find(
    (u) => u.email.toLowerCase() === String(userParams.email).toLowerCase()
  );
  if (existing) {
    return res.status(422).json({ error: 'Email is already registered' });
  }

  const roleId = Number(userParams.role_id) || 1;
  const wallet =
    userParams.wallet !== undefined ? Number(userParams.wallet) : roleId === 1 ? 20.0 : 0.0;

  const newUser = {
    id: nextUserId++,
    email: String(userParams.email).trim(),
    full_name: userParams.full_name || 'User',
    mobile_number: userParams.mobile_number || '',
    password_hash: bcrypt.hashSync(userParams.password, 8),
    role_id: roleId,
    device_id: userParams.device_id || 'web-device',
    wallet
  };
  users.push(newUser);

  if (roleId === 2) {
    driverLocations.push({
      id: nextDriverLocId++,
      driver_id: newUser.id,
      driver_name: newUser.full_name,
      driver_mobile_num: newUser.mobile_number,
      watch_id: 0,
      driver_lat_long: { coordinates: [26.7290, 58.3780] },
      status: 'Invisible',
      average_rating: 0.0,
      number_who_rated: 0,
      rejection_time: null
    });
  }

  const token = signToken(newUser);
  return res.status(200).json({ jwt: token });
});

api.post('/sign_in', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(401).json({ error: 'Email and password are required' });
  }
  const user = users.find(
    (u) => u.email.toLowerCase() === String(email).toLowerCase()
  );
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken(user);
  const loggedinUser = {
    jwt: token,
    full_name: user.full_name,
    mobile_number: user.mobile_number,
    role_id: user.role_id,
    wallet: user.wallet,
    device_id: user.device_id
  };

  if (user.role_id === 2) {
    const driver = driverLocations.find((d) => d.driver_id === user.id);
    loggedinUser.status = driver ? driver.status : 'Invisible';
  }

  return res.status(200).json({ loggedin_user: loggedinUser });
});

api.delete('/logout', (req, res) => {
  return res.status(200).json({ log_out: 'You are logout successfully' });
});

api.post('/users', (req, res) => {
  req.url = '/sign_up';
  api.handle(req, res);
});

api.get('/users/:id', (req, res) => {
  const user = users.find((u) => u.id === Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({
    data: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      mobile_number: user.mobile_number,
      role_id: user.role_id,
      wallet: user.wallet
    }
  });
});

// --- Authenticated API v1 Routes ---
api.get('/my_users', requireAuth, (req, res) => {
  const u = req.currentUser;
  res.json({
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    mobile_number: u.mobile_number,
    role_id: u.role_id,
    wallet: u.wallet
  });
});

api.get('/get_roles', requireAuth, (req, res) => {
  res.json({ data: roles });
});

api.post('/create_role', requireAuth, (req, res) => {
  if (req.currentUser.role_id !== 3) {
    return res.status(401).json({ error: 'Admin role required' });
  }
  const roleParams = (req.body && req.body.role) || {};
  if (!roleParams.name) {
    return res.status(422).json({ error: 'Role name is required' });
  }
  const existing = roles.find(
    (r) => r.name.toLowerCase() === String(roleParams.name).toLowerCase()
  );
  if (existing) {
    return res.status(404).json({ error: 'Role already exists' });
  }
  const role = { id: nextRoleId++, name: roleParams.name, admin: Boolean(roleParams.admin) };
  roles.push(role);
  return res.status(201).json({ status: 'ok', role });
});

api.get('/get_drivers', requireAuth, (req, res) => {
  res.json({ data: driverLocations });
});

api.get('/fetch_driver', requireAuth, (req, res) => {
  const driverId = Number(req.query.driver_id || (req.body && req.body.driver_id));
  const driver = driverLocations.find((d) => d.driver_id === driverId);
  if (!driver) return res.status(404).json({ error: 'Driver not found' });
  res.json(driver);
});

api.patch('/update_driver_location', requireAuth, (req, res) => {
  const params = (req.body && req.body.location_data) || {};
  const driver = driverLocations.find((d) => d.driver_id === req.currentUser.id);
  if (!driver) {
    return res.status(404).json({ error: 'Driver profile not found' });
  }
  const lng = Number(params.longitude);
  const lat = Number(params.latitude);
  if (!Number.isNaN(lng) && !Number.isNaN(lat)) {
    driver.driver_lat_long = { coordinates: [lng, lat] };
  }
  res.json({ status: 'ok', message: 'updated sucessfully' });
});

api.patch('/update_status', requireAuth, (req, res) => {
  const params = (req.body && req.body.location_data) || {};
  const driver = driverLocations.find((d) => d.driver_id === req.currentUser.id);
  if (!driver) {
    return res.status(404).json({ error: 'Driver profile not found' });
  }
  if (params.status) {
    driver.status = params.status;
  }
  res.json({ status: 'ok', message: 'updated sucessfully' });
});

api.get('/get_order_for_drivers', requireAuth, (req, res) => {
  const orders = bookings.filter((b) => b.driver_id === req.currentUser.id);
  res.json(orders);
});

api.post('/book_a_car', requireAuth, (req, res) => {
  if (req.currentUser.role_id !== 1) {
    return res.status(401).json({
      status: 'forbidden',
      message: 'You must register as a customer to use this feature'
    });
  }

  const bookingParams = (req.body && req.body.booking) || {};
  const reqLat = Number(bookingParams.req_lat);
  const reqLng = Number(bookingParams.req_long);

  const availableDrivers = driverLocations
    .filter((d) => d.status === 'Available')
    .map((d) => {
      const [dlng, dlat] = d.driver_lat_long.coordinates;
      const dist =
        !Number.isNaN(reqLat) && !Number.isNaN(reqLng)
          ? haversineMeters(reqLat, reqLng, dlat, dlng)
          : 0;
      return { driver: d, dist };
    })
    .sort((a, b) => a.dist - b.dist);

  const nearby = availableDrivers.filter((entry) => entry.dist <= 5000);
  const selected = (nearby.length > 0 ? nearby : availableDrivers)[0];

  if (!selected) {
    return res.status(200).json({
      status: 'ok',
      message: 'No Driver available'
    });
  }

  const driver = selected.driver;
  const distanceMeters = parseDistanceMeters(bookingParams.distance);
  const rideCost = Number(((distanceMeters * 0.98) / 1000).toFixed(2));

  const newBooking = {
    id: nextBookingId++,
    customer_id: req.currentUser.id,
    customer_name: bookingParams.customer_name || req.currentUser.full_name,
    customer_mobile_number:
      bookingParams.customer_mobile_number || req.currentUser.mobile_number,
    driver_id: driver.driver_id,
    req_lat: reqLat || 58.378,
    req_long: reqLng || 26.729,
    dest_lat: Number(bookingParams.dest_lat) || 58.3852,
    dest_long: Number(bookingParams.dest_long) || 26.735,
    distance: bookingParams.distance || '2.2 km',
    duration: bookingParams.duration || '5 mins',
    originAddresses: bookingParams.originAddresses || 'Tartu Pickup',
    destinationAddresses: bookingParams.destinationAddresses || 'Tartu Destination',
    transaction_status: 'requesting'
  };
  bookings.push(newBooking);

  return res.status(201).json({
    ...driver,
    ride_cost: rideCost
  });
});

api.patch('/accept_order', requireAuth, (req, res) => {
  const params = (req.body && req.body.booking) || {};
  const booking = bookings.find((b) => b.id === Number(params.id));
  if (!booking) return res.status(404).json({ error: 'Booking not found' });
  booking.transaction_status = 'accepted';
  return res.json({ status: 'ok', message: 'Your car is on its way' });
});

api.patch('/reject_order', requireAuth, (req, res) => {
  const params = (req.body && req.body.booking) || {};
  const booking = bookings.find((b) => b.id === Number(params.id));
  if (!booking) return res.status(404).json({ error: 'Booking not found' });
  booking.transaction_status = 'Declined';

  const alternatives = driverLocations.filter(
    (d) => d.status === 'Available' && d.driver_id !== req.currentUser.id
  );
  if (alternatives.length === 0) {
    return res.json({ status: 'ok', message: 'No Driver available' });
  }
  const nextDriver = alternatives[0];
  booking.driver_id = nextDriver.driver_id;
  booking.transaction_status = 'requesting';
  return res.json([nextDriver]);
});

api.patch('/ride_complete', requireAuth, (req, res) => {
  const rideParam = (req.body && req.body.booking) || {};
  const booking = bookings.find((b) => b.id === Number(rideParam.id));
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  const distance = parseDistanceMeters(rideParam.distance || booking.distance);
  const rideCost = (distance * 0.98) / 1000;
  const driverAmount = Number((0.97 * rideCost).toFixed(2));
  const strAmount = Number((0.03 * rideCost).toFixed(2));

  const customer = users.find((u) => u.id === Number(rideParam.customer_id || booking.customer_id));
  if (customer && customer.wallet >= rideCost) {
    customer.wallet = Number((customer.wallet - rideCost).toFixed(2));
  }

  const driverUser = users.find((u) => u.id === req.currentUser.id);
  if (driverUser) {
    driverUser.wallet = Number(((driverUser.wallet || 0) + driverAmount).toFixed(2));
  }

  settlements.push({
    id: nextSettlementId++,
    driver_id: req.currentUser.id,
    customer_id: booking.customer_id,
    distance: rideParam.distance || booking.distance,
    ride_amt: rideCost,
    driver_amount: driverAmount,
    str_amt: strAmount
  });

  booking.transaction_status = 'completed';
  return res.json({ driver_amount: driverAmount });
});

api.patch('/rate_driver', requireAuth, (req, res) => {
  const rateParams = (req.body && req.body.rate) || {};
  const driver = driverLocations.find((d) => d.driver_id === Number(rateParams.driver_id));
  if (!driver) return res.status(404).json({ error: 'Driver not found' });

  const rating = Number(rateParams.customer_rating);
  if (Number.isNaN(rating)) {
    return res.status(422).json({ error: 'Invalid rating' });
  }

  const newTotal = driver.number_who_rated + 1;
  const newAvg = (driver.number_who_rated * driver.average_rating + rating) / newTotal;
  driver.number_who_rated = newTotal;
  driver.average_rating = Number(newAvg.toFixed(2));

  return res.json(driver.average_rating);
});

api.patch('/add_to_customer_wallet', requireAuth, (req, res) => {
  if (req.currentUser.role_id !== 1) {
    return res.status(401).json({
      status: 'forbidden',
      message: 'You must register as a customer to use this feature'
    });
  }
  const moneyParams = (req.body && req.body.wallet) || {};
  const amount = Number(moneyParams.amount || 0);
  req.currentUser.wallet = Number((req.currentUser.wallet + amount).toFixed(2));
  return res.json(`You have: ${req.currentUser.wallet}`);
});

api.get('/bookings/summary', requireAuth, (req, res) => {
  res.json({ data: bookings, settlements });
});

app.use('/api/v1', api);

// --- Static Frontend & SPA Fallback ---
const distDir = path.join(__dirname, 'takso-web', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('*', (req, res) => {
    res.status(503).send('Frontend build not found. Run `npm run build` first.');
  });
}

app.listen(PORT, HOST, () => {
  console.log(`STRS Taxi server running at http://${HOST}:${PORT}`);
});
