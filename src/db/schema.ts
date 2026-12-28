import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  mobileNumber: text('mobile_number').notNull().default(''),
  avatarUrl: text('avatar_url').default(''),
  roleId: integer('role_id').notNull().default(1), // 1=Customer, 2=Driver, 3=Admin, 4=Operator
  role: text('role').notNull().default('customer'),
  walletBalance: doublePrecision('wallet_balance').notNull().default(25.0),
  customerAverageRating: doublePrecision('customer_average_rating').notNull().default(5.0),
  customerRatingCount: integer('customer_rating_count').notNull().default(0),
  privacyShareLocation: boolean('privacy_share_location').notNull().default(true),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const driverProfiles = pgTable('driver_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  licenseNumber: text('license_number').notNull().default('EST-DRV-001'),
  verificationStatus: text('verification_status').notNull().default('pending'), // pending | verified | suspended
  availabilityStatus: text('availability_status').notNull().default('Invisible'), // Available | Busy | Off-duty | Invisible
  latitude: doublePrecision('latitude').notNull().default(58.378),
  longitude: doublePrecision('longitude').notNull().default(26.729),
  averageRating: doublePrecision('average_rating').notNull().default(4.8),
  ratingCount: integer('rating_count').notNull().default(0),
  acceptanceRate: doublePrecision('acceptance_rate').notNull().default(96.0),
  totalRides: integer('total_rides').notNull().default(0),
  rejectionTime: timestamp('rejection_time'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: serial('id').primaryKey(),
  driverProfileId: integer('driver_profile_id')
    .references(() => driverProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  make: text('make').notNull(),
  model: text('model').notNull(),
  year: integer('year').notNull().default(2024),
  color: text('color').notNull().default('Obsidian Black'),
  plateNumber: text('plate_number').notNull(),
  category: text('category').notNull().default('Economy'), // Economy | Comfort | Business | Premium | XL
  capacity: integer('capacity').notNull().default(4),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bookings = pgTable('bookings', {
  id: serial('id').primaryKey(),
  bookingCode: text('booking_code').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => users.id)
    .notNull(),
  driverId: integer('driver_id').references(() => users.id),
  vehicleId: integer('vehicle_id').references(() => vehicles.id),
  vehicleCategory: text('vehicle_category').notNull().default('Economy'),
  pickupAddress: text('pickup_address').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  destinationAddress: text('destination_address').notNull(),
  destinationLat: doublePrecision('destination_lat').notNull(),
  destinationLng: doublePrecision('destination_lng').notNull(),
  distanceText: text('distance_text').notNull().default('2.2 km'),
  distanceMeters: integer('distance_meters').notNull().default(2200),
  durationText: text('duration_text').notNull().default('6 mins'),
  durationSeconds: integer('duration_seconds').notNull().default(360),
  estimatedFare: doublePrecision('estimated_fare').notNull().default(5.0),
  finalFare: doublePrecision('final_fare'),
  paymentMethod: text('payment_method').notNull().default('wallet'), // cash | card | wallet
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | refunded
  status: text('status').notNull().default('REQUESTED'), // REQUESTED | MATCHING | ACCEPTED | DRIVER_ARRIVING | DRIVER_ARRIVED | IN_PROGRESS | COMPLETED | CANCELLED | REJECTED
  rideInstructions: text('ride_instructions').default(''),
  scheduledFor: timestamp('scheduled_for'),
  cancellationReason: text('cancellation_reason').default(''),
  cancelledBy: text('cancelled_by').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('EUR'),
  method: text('method').notNull().default('wallet'), // cash | card | wallet
  provider: text('provider').notNull().default('internal'), // internal | stripe_unconfigured
  status: text('status').notNull().default('pending'), // pending | authorized | captured | refunded | failed
  externalReference: text('external_reference').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  bookingId: integer('booking_id').references(() => bookings.id),
  type: text('type').notNull(), // ride_payment | driver_earning | commission | wallet_topup | refund | payout
  amount: doublePrecision('amount').notNull(),
  platformCommission: doublePrecision('platform_commission').notNull().default(0),
  driverPayout: doublePrecision('driver_payout').notNull().default(0),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ratings = pgTable(
  'ratings',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => users.id)
      .notNull(),
    driverId: integer('driver_id')
      .references(() => users.id)
      .notNull(),
    raterRole: text('rater_role').notNull().default('customer'), // customer | driver
    score: integer('score').notNull(),
    tags: text('tags').notNull().default('[]'),
    compliments: text('compliments').notNull().default('[]'),
    tipAmount: doublePrecision('tip_amount').notNull().default(0),
    comment: text('comment').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bookingRaterUnique: uniqueIndex('ratings_booking_rater_idx').on(table.bookingId, table.raterRole),
  })
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('system'), // booking | driver | payment | system
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedLocations = pgTable('saved_locations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  address: text('address').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  discountPercent: integer('discount_percent').notNull().default(15),
  maxDiscount: doublePrecision('max_discount').notNull().default(10.0),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emergencyContacts = pgTable('emergency_contacts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  relationship: text('relationship').notNull().default('Family'),
  notifyOnSos: boolean('notify_on_sos').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sosAlerts = pgTable('sos_alerts', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull().default('customer'), // customer | driver
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | RESOLVED | FALSE_ALARM
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  currentAddress: text('current_address').default(''),
  emergencyNumber: text('emergency_number').notNull().default('112'),
  contactsNotifiedCount: integer('contacts_notified_count').notNull().default(0),
  notes: text('notes').default(''),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default(''),
  details: text('details').default(''),
  ipAddress: text('ip_address').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const driverPayouts = pgTable('driver_payouts', {
  id: serial('id').primaryKey(),
  driverId: integer('driver_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('EUR'),
  status: text('status').notNull().default('pending'), // pending | processed | failed
  bankAccount: text('bank_account').notNull(),
  payoutRef: text('payout_ref').default(''),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});


export const usersRelations = relations(users, ({ one, many }) => ({
  driverProfile: one(driverProfiles, {
    fields: [users.id],
    references: [driverProfiles.userId],
  }),
  savedLocations: many(savedLocations),
  notifications: many(notifications),
  emergencyContacts: many(emergencyContacts),
}));

export const driverProfilesRelations = relations(driverProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [driverProfiles.userId],
    references: [users.id],
  }),
  vehicles: many(vehicles),
}));

export const emergencyContactsRelations = relations(emergencyContacts, ({ one }) => ({
  user: one(users, {
    fields: [emergencyContacts.userId],
    references: [users.id],
  }),
}));

export const sosAlertsRelations = relations(sosAlerts, ({ one }) => ({
  booking: one(bookings, {
    fields: [sosAlerts.bookingId],
    references: [bookings.id],
  }),
  user: one(users, {
    fields: [sosAlerts.userId],
    references: [users.id],
  }),
}));
