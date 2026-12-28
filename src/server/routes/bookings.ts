import crypto from 'crypto';
import express from 'express';
import { and, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  bookings,
  driverProfiles,
  emergencyContacts,
  notifications,
  payments,
  promotions,
  ratings,
  sosAlerts,
  transactions,
  users,
  vehicles,
} from '../../db/schema.ts';
import { recordAuditLog, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateServerFare,
  haversineMeters,
  VEHICLE_CATEGORIES,
} from '../utils/geo.ts';
import { computeServerRoute } from '../services/routing.ts';
import { emitBookingUpdate, emitDriverRequest, emitNotification, emitSosAlert } from '../services/realtime.ts';

const router = express.Router();

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ['MATCHING', 'ACCEPTED', 'CANCELLED', 'REJECTED'],
  MATCHING: ['ACCEPTED', 'DRIVER_ARRIVING', 'CANCELLED', 'REJECTED'],
  ACCEPTED: ['DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'CANCELLED'],
  DRIVER_ARRIVING: ['DRIVER_ARRIVED', 'IN_PROGRESS', 'CANCELLED'],
  DRIVER_ARRIVED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
};

export function parseRatingTags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function serializeRatingRow(row: typeof ratings.$inferSelect) {
  return {
    ...row,
    tags: parseRatingTags(row.tags),
    compliments: parseRatingTags(row.compliments),
    tipAmount: Number(row.tipAmount || 0),
  };
}

const VALID_COMPLIMENTS = new Set([
  'smooth_operator',
  'spotless_cabin',
  'great_conversation',
  'city_navigator',
  'above_and_beyond',
  'always_on_time',
]);

function sanitizeCompliments(rawCompliments: unknown): string[] {
  if (!Array.isArray(rawCompliments)) return [];
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of rawCompliments) {
    if (typeof item !== 'string') continue;
    const badge = item.trim().toLowerCase();
    if (!VALID_COMPLIMENTS.has(badge) || seen.has(badge)) continue;
    seen.add(badge);
    cleaned.push(badge);
    if (cleaned.length >= 6) break;
  }
  return cleaned;
}

function sanitizeFeedbackTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const tag = item.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 36);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    cleaned.push(tag);
    if (cleaned.length >= 6) break;
  }
  return cleaned;
}

export async function hydrateBookings(rows: Array<typeof bookings.$inferSelect>) {
  if (rows.length === 0) return [];
  const userIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.customerId, r.driverId])
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const bookingIds = rows.map((r) => r.id);

  const relatedUsers =
    userIds.length > 0 ? await db.select().from(users).where(inArray(users.id, userIds)) : [];
  const relatedProfiles =
    userIds.length > 0
      ? await db.select().from(driverProfiles).where(inArray(driverProfiles.userId, userIds))
      : [];
  const vehicleIds = Array.from(
    new Set(rows.map((r) => r.vehicleId).filter((id): id is number => typeof id === 'number'))
  );
  const relatedVehicles =
    vehicleIds.length > 0
      ? await db.select().from(vehicles).where(inArray(vehicles.id, vehicleIds))
      : [];
  const relatedRatings = await db
    .select()
    .from(ratings)
    .where(inArray(ratings.bookingId, bookingIds));

  const userMap = new Map(relatedUsers.map((u) => [u.id, u]));
  const profileMap = new Map(relatedProfiles.map((p) => [p.userId, p]));
  const vehicleMap = new Map(relatedVehicles.map((v) => [v.id, v]));
  const customerRatingMap = new Map<number, ReturnType<typeof serializeRatingRow>>();
  const driverRatingMap = new Map<number, ReturnType<typeof serializeRatingRow>>();
  for (const r of relatedRatings) {
    const serialized = serializeRatingRow(r);
    if (r.raterRole === 'driver') {
      driverRatingMap.set(r.bookingId, serialized);
    } else {
      customerRatingMap.set(r.bookingId, serialized);
    }
  }

  return rows.map((b) => {
    const cust = userMap.get(b.customerId);
    const drv = b.driverId ? userMap.get(b.driverId) : null;
    const drvProf = b.driverId ? profileMap.get(b.driverId) : null;
    const veh = b.vehicleId ? vehicleMap.get(b.vehicleId) : null;
    const rat = customerRatingMap.get(b.id) || null;
    const drvRat = driverRatingMap.get(b.id) || null;

    return {
      ...b,
      customerName: cust ? cust.fullName : 'Rider',
      customerPhone: cust ? cust.mobileNumber : '',
      customerAverageRating: cust ? cust.customerAverageRating : 5.0,
      customerRatingCount: cust ? cust.customerRatingCount : 0,
      driver: drv
        ? {
            id: drv.id,
            fullName: drv.fullName,
            mobileNumber: drv.mobileNumber,
            avatarUrl: drv.avatarUrl || '/images/driver_avatar_portrait_1797065439892.jpg',
            averageRating: drvProf ? drvProf.averageRating : 4.8,
            ratingCount: drvProf ? drvProf.ratingCount : 0,
            latitude: drvProf ? drvProf.latitude : 58.378,
            longitude: drvProf ? drvProf.longitude : 26.729,
            availabilityStatus: drvProf ? drvProf.availabilityStatus : 'Available',
          }
        : null,
      vehicle: veh || null,
      rating: rat,
      driverRating: drvRat,
    };
  });
}

router.post('/bookings/estimate', async (req, res) => {
  try {
    const { pickupLat, pickupLng, destinationLat, destinationLng, promoCode } = req.body || {};
    const pLat = Number(pickupLat);
    const pLng = Number(pickupLng);
    const dLat = Number(destinationLat);
    const dLng = Number(destinationLng);

    const validCoordinate = (value: number, min: number, max: number) =>
      Number.isFinite(value) && value >= min && value <= max;
    if (
      !validCoordinate(pLat, -90, 90) ||
      !validCoordinate(dLat, -90, 90) ||
      !validCoordinate(pLng, -180, 180) ||
      !validCoordinate(dLng, -180, 180) ||
      (pLat === dLat && pLng === dLng)
    ) {
      res.status(422).json({ error: 'Valid, distinct pickup and destination coordinates are required.' });
      return;
    }

    // Never trust client-submitted distance or duration for fare calculation.
    // Derive route distance/time via server-side Google Routes API with
    // deterministic Haversine fallback when unconfigured or unreachable.
    const route = await computeServerRoute(pLat, pLng, dLat, dLng);
    const meters = route.distanceMeters;
    const seconds = route.durationSeconds;

    let promo: typeof promotions.$inferSelect | null = null;
    if (promoCode) {
      const cleanCode = String(promoCode).trim().toUpperCase();
      const promoRows = await db
        .select()
        .from(promotions)
        .where(and(eq(promotions.code, cleanCode), eq(promotions.isActive, true)))
        .limit(1);
      const candidate = promoRows[0] || null;
      if (candidate && (!candidate.expiresAt || new Date(candidate.expiresAt) >= new Date())) {
        promo = candidate;
      }
    }

    const categories = VEHICLE_CATEGORIES.map((tier) => ({
      ...tier,
      estimatedFare: calculateServerFare(
        tier.id,
        meters,
        seconds,
        promo ? promo.discountPercent : 0,
        promo ? promo.maxDiscount : 0
      ),
      originalFare: calculateServerFare(tier.id, meters, seconds),
      estimatedArrivalMin: tier.etaOffsetMin,
    }));

    res.json({
      distanceMeters: meters,
      durationSeconds: seconds,
      distanceText: route.distanceText,
      durationText: route.durationText,
      encodedPolyline: route.encodedPolyline,
      routeMode: route.mode,
      categories,
      promoApplied: promo
        ? { code: promo.code, discountPercent: promo.discountPercent, maxDiscount: promo.maxDiscount }
        : null,
    });
  } catch (err) {
    console.error('Estimate error:', err);
    res.status(500).json({ error: 'Unable to calculate fare estimate' });
  }
});

router.post('/book_a_car', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.currentUser!.role !== 'customer') {
      res.status(403).json({
        status: 'forbidden',
        message: 'You must register as a customer to book a ride',
      });
      return;
    }

    const bookingParams = (req.body && req.body.booking) || req.body || {};
    const pickupLat = Number(bookingParams.req_lat ?? bookingParams.pickupLat);
    const pickupLng = Number(bookingParams.req_long ?? bookingParams.pickupLng);
    const destinationLat = Number(bookingParams.dest_lat ?? bookingParams.destinationLat);
    const destinationLng = Number(bookingParams.dest_long ?? bookingParams.destinationLng);
    const validCoordinate = (value: number, min: number, max: number) =>
      Number.isFinite(value) && value >= min && value <= max;
    if (
      !validCoordinate(pickupLat, -90, 90) ||
      !validCoordinate(destinationLat, -90, 90) ||
      !validCoordinate(pickupLng, -180, 180) ||
      !validCoordinate(destinationLng, -180, 180) ||
      (pickupLat === destinationLat && pickupLng === destinationLng)
    ) {
      res.status(422).json({ error: 'Valid, distinct pickup and destination coordinates are required.' });
      return;
    }

    const pickupAddress = String(
      bookingParams.originAddresses || bookingParams.pickupAddress || 'Tartu Pickup'
    ).trim();
    const destinationAddress = String(
      bookingParams.destinationAddresses || bookingParams.destinationAddress || 'Tartu Destination'
    ).trim();

    const requestedCategory = VEHICLE_CATEGORIES.some((c) => c.id === bookingParams.vehicleCategory)
      ? String(bookingParams.vehicleCategory)
      : 'Economy';

    const paymentMethod = ['wallet', 'card', 'cash'].includes(bookingParams.paymentMethod)
      ? String(bookingParams.paymentMethod)
      : 'wallet';

    if (paymentMethod === 'card') {
      res.status(503).json({
        error: 'Card payments are temporarily unavailable until secure payment processing is configured.',
        code: 'CARD_PAYMENTS_NOT_CONFIGURED',
      });
      return;
    }

    // Client-provided distance and duration are never trusted for pricing.
    // Compute authoritative route distance/duration via Google Routes API with Haversine fallback.
    const serverRoute = await computeServerRoute(pickupLat, pickupLng, destinationLat, destinationLng);
    const distanceMeters = serverRoute.distanceMeters;
    const durationSeconds = serverRoute.durationSeconds;
    const distanceText = serverRoute.distanceText;
    const durationText = serverRoute.durationText;

    let discountPercent = 0;
    let maxDiscount = 0;
    if (bookingParams.promoCode) {
      const code = String(bookingParams.promoCode).trim().toUpperCase();
      const [promo] = await db
        .select()
        .from(promotions)
        .where(and(eq(promotions.code, code), eq(promotions.isActive, true)))
        .limit(1);
      if (promo && (!promo.expiresAt || new Date(promo.expiresAt) >= new Date())) {
        discountPercent = promo.discountPercent;
        maxDiscount = promo.maxDiscount;
      }
    }

    const serverFare = calculateServerFare(
      requestedCategory,
      distanceMeters,
      durationSeconds,
      discountPercent,
      maxDiscount
    );

    const scheduledFor = bookingParams.scheduledFor ? new Date(bookingParams.scheduledFor) : null;

    const result = await db.transaction(async (tx) => {
      // Check fresh customer wallet balance if wallet payment selected
      const [freshCustomer] = await tx
        .select()
        .from(users)
        .where(eq(users.id, req.currentUser!.id))
        .limit(1);

      if (!freshCustomer) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }

      if (paymentMethod === 'wallet' && freshCustomer.walletBalance < serverFare) {
        return { insufficientWallet: true, balance: freshCustomer.walletBalance, fare: serverFare };
      }

      // Find nearest verified Available driver, preferring requested vehicle category
      const availableProfiles = await tx
        .select()
        .from(driverProfiles)
        .where(
          and(
            eq(driverProfiles.availabilityStatus, 'Available'),
            eq(driverProfiles.verificationStatus, 'verified')
          )
        );

      const allVehicles =
        availableProfiles.length > 0
          ? await tx
              .select()
              .from(vehicles)
              .where(
                inArray(
                  vehicles.driverProfileId,
                  availableProfiles.map((p) => p.id)
                )
              )
          : [];
      const vehicleByProfile = new Map(allVehicles.map((v) => [v.driverProfileId, v]));

      const ranked = availableProfiles
        .map((p) => {
          const v = vehicleByProfile.get(p.id) || null;
          const dist = haversineMeters(pickupLat, pickupLng, p.latitude, p.longitude);
          const tierMatch = v && v.category === requestedCategory ? 0 : 1;
          return { profile: p, vehicle: v, dist, tierMatch };
        })
        .sort((a, b) => a.tierMatch - b.tierMatch || a.dist - b.dist);

      const candidate = ranked[0] || null;
      // Reserve a driver in the same transaction as booking creation. Without
      // this claim, concurrent requests can assign multiple rides to one driver.
      const claimedProfiles = candidate
        ? await tx
            .update(driverProfiles)
            .set({ availabilityStatus: 'Busy', updatedAt: new Date() })
            .where(
              and(
                eq(driverProfiles.id, candidate.profile.id),
                eq(driverProfiles.availabilityStatus, 'Available'),
                eq(driverProfiles.verificationStatus, 'verified')
              )
            )
            .returning()
        : [];
      const chosen = candidate && claimedProfiles[0]
        ? { ...candidate, profile: claimedProfiles[0] }
        : null;
      if (!chosen && !scheduledFor) {
        return { noDriver: true };
      }

      const bookingCode = `TX-${crypto.randomInt(10000, 99999)}`;
      const initialStatus = chosen ? 'MATCHING' : 'REQUESTED';

      const [newBooking] = await tx
        .insert(bookings)
        .values({
          bookingCode,
          customerId: freshCustomer.id,
          driverId: chosen ? chosen.profile.userId : null,
          vehicleId: chosen && chosen.vehicle ? chosen.vehicle.id : null,
          vehicleCategory: requestedCategory,
          pickupAddress,
          pickupLat,
          pickupLng,
          destinationAddress,
          destinationLat,
          destinationLng,
          distanceText,
          distanceMeters,
          durationText,
          durationSeconds,
          estimatedFare: serverFare,
          paymentMethod,
          paymentStatus: 'pending',
          status: initialStatus,
          rideInstructions: String(bookingParams.rideInstructions || '').slice(0, 300),
          scheduledFor: scheduledFor && !Number.isNaN(scheduledFor.getTime()) ? scheduledFor : null,
        })
        .returning();

      await tx.insert(payments).values({
        bookingId: newBooking.id,
        userId: freshCustomer.id,
        amount: serverFare,
        currency: 'EUR',
        method: paymentMethod,
        provider: paymentMethod === 'card' && !process.env['STRIPE_SECRET_KEY'] ? 'stripe_unconfigured' : 'internal',
        status: 'pending',
      });

      const [custNotif] = await tx
        .insert(notifications)
        .values({
          userId: freshCustomer.id,
          bookingId: newBooking.id,
          title: `Ride ${bookingCode} Created`,
          message: chosen
            ? `Matching you with ${requestedCategory} driver for €${serverFare.toFixed(2)}.`
            : `Scheduled ride ${bookingCode} saved for dispatch.`,
          type: 'booking',
        })
        .returning();

      let driverNotif: typeof notifications.$inferSelect | null = null;
      let driverUser: typeof users.$inferSelect | null = null;
      if (chosen) {
        const [du] = await tx
          .select()
          .from(users)
          .where(eq(users.id, chosen.profile.userId))
          .limit(1);
        driverUser = du || null;

        const [dn] = await tx
          .insert(notifications)
          .values({
            userId: chosen.profile.userId,
            bookingId: newBooking.id,
            title: `New Ride Request ${bookingCode}`,
            message: `${pickupAddress} → ${destinationAddress} (€${serverFare.toFixed(2)})`,
            type: 'driver',
          })
          .returning();
        driverNotif = dn;
      }

      return {
        booking: newBooking,
        chosen,
        driverUser,
        custNotif,
        driverNotif,
      };
    });

    if ('insufficientWallet' in result && result.insufficientWallet) {
      res.status(422).json({
        error: `Insufficient wallet balance (€${result.balance.toFixed(2)}). Top up wallet or pay by cash.`,
      });
      return;
    }

    if ('noDriver' in result && result.noDriver) {
      res.status(200).json({
        status: 'ok',
        message: 'No Driver available',
      });
      return;
    }

    const hydratedList = await hydrateBookings([result.booking!]);
    const hydrated = hydratedList[0];

    emitBookingUpdate(hydrated);
    if (result.custNotif) emitNotification(req.currentUser!.id, result.custNotif);
    if (result.chosen && result.driverNotif) {
      emitDriverRequest(result.chosen.profile.userId, hydrated);
      emitNotification(result.chosen.profile.userId, result.driverNotif);
    }

    // Preserve legacy fields + modern booking object
    res.status(201).json({
      booking: hydrated,
      id: hydrated.id,
      ride_cost: hydrated.estimatedFare,
      driver_id: hydrated.driverId,
      driver_name: result.driverUser ? result.driverUser.fullName : 'Driver',
      driver_mobile_num: result.driverUser ? result.driverUser.mobileNumber : '',
      average_rating: result.chosen ? result.chosen.profile.averageRating : 4.8,
      driver_lat_long: result.chosen
        ? { coordinates: [result.chosen.profile.longitude, result.chosen.profile.latitude] }
        : null,
    });
  } catch (err) {
    console.error('Book car error:', err);
    res.status(500).json({ error: 'Unable to create booking' });
  }
});

router.get('/bookings/active', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    const activeStatuses = [
      'REQUESTED',
      'MATCHING',
      'ACCEPTED',
      'DRIVER_ARRIVING',
      'DRIVER_ARRIVED',
      'IN_PROGRESS',
    ];
    const condition =
      u.role === 'driver'
        ? and(eq(bookings.driverId, u.id), inArray(bookings.status, activeStatuses))
        : and(eq(bookings.customerId, u.id), inArray(bookings.status, activeStatuses));

    const rows = await db.select().from(bookings).where(condition).orderBy(desc(bookings.createdAt)).limit(1);
    const hydrated = await hydrateBookings(rows);
    res.json({ booking: hydrated[0] || null });
  } catch (err) {
    console.error('Active booking fetch error:', err);
    res.status(500).json({ error: 'Unable to fetch active booking' });
  }
});

router.get('/bookings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    const q = String(req.query['q'] || '').trim();
    const statusFilter = String(req.query['status'] || '').trim();
    const page = Math.max(1, Number(req.query['page']) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query['limit']) || 10));

    const conditions = [];
    if (u.role === 'customer') {
      conditions.push(eq(bookings.customerId, u.id));
    } else if (u.role === 'driver') {
      conditions.push(eq(bookings.driverId, u.id));
    }

    if (statusFilter && statusFilter !== 'ALL') {
      conditions.push(eq(bookings.status, statusFilter));
    }
    if (q) {
      conditions.push(
        or(
          ilike(bookings.bookingCode, `%${q}%`),
          ilike(bookings.pickupAddress, `%${q}%`),
          ilike(bookings.destinationAddress, `%${q}%`)
        )!
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const allRows = await db
      .select()
      .from(bookings)
      .where(whereClause)
      .orderBy(desc(bookings.createdAt));

    const total = allRows.length;
    const offset = (page - 1) * limit;
    const pageRows = allRows.slice(offset, offset + limit);
    const hydrated = await hydrateBookings(pageRows);

    res.json({
      data: hydrated,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('List bookings error:', err);
    res.status(500).json({ error: 'Unable to fetch ride history' });
  }
});

router.get('/bookings/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    const rows =
      u.role === 'admin' || u.role === 'operator'
        ? await db.select().from(bookings).orderBy(desc(bookings.createdAt))
        : await db
            .select()
            .from(bookings)
            .where(eq(bookings.customerId, u.id))
            .orderBy(desc(bookings.createdAt));
    res.json({ data: await hydrateBookings(rows) });
  } catch (err) {
    console.error('Booking summary error:', err);
    res.status(500).json({ error: 'Unable to fetch booking summary' });
  }
});

router.get('/bookings/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const [row] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!row) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const u = req.currentUser!;
    const allowed =
      row.customerId === u.id ||
      row.driverId === u.id ||
      u.role === 'admin' ||
      u.role === 'operator';
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const hydrated = await hydrateBookings([row]);
    res.json({ booking: hydrated[0] });
  } catch (err) {
    console.error('Get booking error:', err);
    res.status(500).json({ error: 'Unable to fetch booking' });
  }
});

router.patch('/accept_order', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const params = (req.body && req.body.booking) || req.body || {};
    const bookingId = Number(params.id);
    if (!bookingId) {
      res.status(400).json({ error: 'Booking ID is required' });
      return;
    }

    const accepted = await db.transaction(async (tx) => {
      // Atomic conditional update prevents concurrent duplicate acceptance
      const updated = await tx
        .update(bookings)
        .set({ status: 'ACCEPTED', updatedAt: new Date() })
        .where(
          and(
            eq(bookings.id, bookingId),
            eq(bookings.driverId, req.currentUser!.id),
            inArray(bookings.status, ['REQUESTED', 'MATCHING'])
          )
        )
        .returning();

      if (!updated[0]) {
        return null;
      }

      await tx
        .update(driverProfiles)
        .set({ availabilityStatus: 'Busy', updatedAt: new Date() })
        .where(eq(driverProfiles.userId, req.currentUser!.id));

      const [notif] = await tx
        .insert(notifications)
        .values({
          userId: updated[0].customerId,
          bookingId: updated[0].id,
          title: 'Driver Accepted Your Ride',
          message: `${req.currentUser!.fullName} accepted ride ${updated[0].bookingCode} and is preparing to depart.`,
          type: 'booking',
        })
        .returning();

      return { booking: updated[0], notif };
    });

    if (!accepted) {
      res.status(409).json({ error: 'Ride request is no longer available or already accepted' });
      return;
    }

    const hydrated = await hydrateBookings([accepted.booking]);
    emitBookingUpdate(hydrated[0]);
    emitNotification(accepted.booking.customerId, accepted.notif);

    res.json({ status: 'ok', message: 'Your car is on its way', booking: hydrated[0] });
  } catch (err) {
    console.error('Accept order error:', err);
    res.status(500).json({ error: 'Unable to accept booking' });
  }
});

router.patch('/reject_order', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const params = (req.body && req.body.booking) || req.body || {};
    const bookingId = Number(params.id);

    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.driverId, req.currentUser!.id)))
        .limit(1)
        .for('update');

      if (!existing) {
        return { notFound: true };
      }
      if (!['REQUESTED', 'MATCHING'].includes(existing.status)) {
        return { conflict: true };
      }

      // Release the declining driver before searching for a replacement.
      await tx
        .update(driverProfiles)
        .set({
          rejectionTime: new Date(),
          availabilityStatus: 'Available',
          updatedAt: new Date(),
        })
        .where(eq(driverProfiles.userId, req.currentUser!.id));

      const candidates = await tx
        .select()
        .from(driverProfiles)
        .where(
          and(
            eq(driverProfiles.availabilityStatus, 'Available'),
            eq(driverProfiles.verificationStatus, 'verified')
          )
        );

      const alt = candidates.find((c) => c.userId !== req.currentUser!.id);
      const claimedAlt = alt
        ? (await tx
            .update(driverProfiles)
            .set({ availabilityStatus: 'Busy', updatedAt: new Date() })
            .where(
              and(
                eq(driverProfiles.id, alt.id),
                eq(driverProfiles.availabilityStatus, 'Available'),
                eq(driverProfiles.verificationStatus, 'verified')
              )
            )
            .returning())[0]
        : null;
      if (!alt || !claimedAlt) {
        const [rejected] = await tx
          .update(bookings)
          .set({ status: 'REJECTED', driverId: null, updatedAt: new Date() })
          .where(eq(bookings.id, bookingId))
          .returning();
        return { reassigned: false, booking: rejected };
      }

      const [veh] = await tx
        .select()
        .from(vehicles)
        .where(eq(vehicles.driverProfileId, alt.id))
        .limit(1);

      const [reassigned] = await tx
        .update(bookings)
        .set({
          driverId: alt.userId,
          vehicleId: veh ? veh.id : null,
          status: 'MATCHING',
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return { reassigned: true, booking: reassigned, altProfile: claimedAlt };
    });

    if ('notFound' in outcome && outcome.notFound) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    if ('conflict' in outcome && outcome.conflict) {
      res.status(409).json({ error: 'Only an unaccepted ride request can be declined' });
      return;
    }

    const hydrated = await hydrateBookings([outcome.booking!]);
    emitBookingUpdate(hydrated[0]);
    if (outcome.reassigned && outcome.altProfile) {
      emitDriverRequest(outcome.altProfile.userId, hydrated[0]);
      res.json({ status: 'reassigned', booking: hydrated[0] });
      return;
    }

    res.json({ status: 'ok', message: 'No Driver available', booking: hydrated[0] });
  } catch (err) {
    console.error('Reject order error:', err);
    res.status(500).json({ error: 'Unable to decline booking' });
  }
});

async function completeRideTransaction(bookingId: number, actorUserId: number, actorRole: string) {
  return db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!booking) return { status: 404 as const, error: 'Booking not found' };

    // A customer must never be able to complete a ride or trigger financial settlement.
    if (actorRole !== 'driver' && actorRole !== 'admin') {
      return { status: 403 as const, error: 'Only the assigned driver or an admin may complete a ride' };
    }
    if (actorRole === 'driver' && booking.driverId !== actorUserId) {
      return { status: 403 as const, error: 'Forbidden' };
    }
    if (booking.status !== 'IN_PROGRESS') {
      return { status: 409 as const, error: `Cannot complete ride from status ${booking.status}; ride must be IN_PROGRESS` };
    }

    const finalFare = Number(booking.estimatedFare.toFixed(2));
    const commission = Number((finalFare * 0.15).toFixed(2));
    const calculatedPayout = Number((finalFare - commission).toFixed(2));

    // Claim completion atomically. Concurrent/replayed requests cannot pay twice.
    const [updatedBooking] = await tx
      .update(bookings)
      .set({ status: 'COMPLETED', finalFare, updatedAt: new Date() })
      .where(and(eq(bookings.id, booking.id), eq(bookings.status, 'IN_PROGRESS')))
      .returning();
    if (!updatedBooking) {
      return { status: 409 as const, error: 'Ride has already been completed or its status changed' };
    }

    // A wallet charge is captured only if the balance can be debited atomically.
    // Cash is not considered settled by the server: the driver collects it offline.
    let paymentStatus = 'pending';
    let settled = false;
    if (booking.paymentMethod === 'wallet') {
      const [debitedCustomer] = await tx
        .update(users)
        .set({
          walletBalance: sql`${users.walletBalance} - ${finalFare}`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, booking.customerId), gte(users.walletBalance, finalFare)))
        .returning({ id: users.id });
      settled = Boolean(debitedCustomer);
      if (settled) paymentStatus = 'paid';
    }

    const driverPayout = settled ? calculatedPayout : 0;
    if (booking.driverId) {
      if (settled) {
        await tx
          .update(users)
          .set({
            walletBalance: sql`${users.walletBalance} + ${driverPayout}`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, booking.driverId));
      }

      await tx
        .update(driverProfiles)
        .set({
          totalRides: sql`${driverProfiles.totalRides} + 1`,
          availabilityStatus: 'Available',
          updatedAt: new Date(),
        })
        .where(eq(driverProfiles.userId, booking.driverId));
    }

    await tx
      .update(bookings)
      .set({ paymentStatus, updatedAt: new Date() })
      .where(eq(bookings.id, booking.id));

    await tx
      .update(payments)
      .set({
        amount: finalFare,
        status: settled ? 'captured' : 'pending',
      })
      .where(eq(payments.bookingId, booking.id));

    // Never create a paid ledger entry for cash that has not been verified,
    // or for a wallet payment whose atomic debit failed.
    if (settled) {
      await tx.insert(transactions).values([
        {
          userId: booking.customerId,
          bookingId: booking.id,
          type: 'ride_payment',
          amount: finalFare,
          platformCommission: commission,
          driverPayout: calculatedPayout,
          description: `Trip ${booking.bookingCode}: ${booking.pickupAddress} → ${booking.destinationAddress}`,
        },
        ...(booking.driverId
          ? [{
              userId: booking.driverId,
              bookingId: booking.id,
              type: 'driver_earning',
              amount: calculatedPayout,
              platformCommission: commission,
              driverPayout: calculatedPayout,
              description: `85% driver payout for ${booking.bookingCode}`,
            }]
          : []),
      ]);
    }

    const [custNotif] = await tx
      .insert(notifications)
      .values({
        userId: booking.customerId,
        bookingId: booking.id,
        title: `Trip ${booking.bookingCode} Completed`,
        message: settled
          ? `Total fare €${finalFare.toFixed(2)} was paid from your wallet. Please rate your driver!`
          : `Trip completed. Payment of €${finalFare.toFixed(2)} is still pending confirmation. Please contact support if needed.`,
        type: 'payment',
      })
      .returning();

    return {
      status: 200 as const,
      booking: { ...updatedBooking, paymentStatus },
      driverPayout,
      commission: settled ? commission : 0,
      custNotif,
    };
  });
}

router.patch('/bookings/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const nextStatus = String((req.body && req.body.status) || '').trim();
    const reason = String((req.body && req.body.reason) || '').trim();

    if (nextStatus === 'COMPLETED') {
      const outcome = await completeRideTransaction(id, req.currentUser!.id, req.currentUser!.role);
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      const hydrated = await hydrateBookings([outcome.booking!]);
      emitBookingUpdate(hydrated[0]);
      if (outcome.custNotif) emitNotification(outcome.booking!.customerId, outcome.custNotif);
      res.json({ booking: hydrated[0], driver_amount: outcome.driverPayout });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(bookings).where(eq(bookings.id, id)).limit(1);
      if (!existing) return { status: 404 as const, error: 'Booking not found' };

      const u = req.currentUser!;
      const isParticipant =
        existing.customerId === u.id ||
        existing.driverId === u.id ||
        u.role === 'admin' ||
        u.role === 'operator';
      if (!isParticipant) return { status: 403 as const, error: 'Forbidden' };

      const allowedNext = ALLOWED_TRANSITIONS[existing.status] || [];
      if (!allowedNext.includes(nextStatus)) {
        return {
          status: 409 as const,
          error: `Transition ${existing.status} → ${nextStatus} is not permitted`,
        };
      }

      if (u.role === 'customer' && nextStatus !== 'CANCELLED') {
        return { status: 403 as const, error: 'Customers may only cancel eligible rides' };
      }

      const [saved] = await tx
        .update(bookings)
        .set({
          status: nextStatus,
          cancellationReason: nextStatus === 'CANCELLED' ? reason || 'Cancelled by user' : existing.cancellationReason,
          cancelledBy: nextStatus === 'CANCELLED' ? u.role : existing.cancelledBy,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, id))
        .returning();

      if (nextStatus === 'CANCELLED' && existing.driverId) {
        await tx
          .update(driverProfiles)
          .set({ availabilityStatus: 'Available', updatedAt: new Date() })
          .where(eq(driverProfiles.userId, existing.driverId));
      }

      const targetUserId = u.id === existing.customerId ? existing.driverId : existing.customerId;
      let notif: typeof notifications.$inferSelect | null = null;
      if (targetUserId) {
        const [n] = await tx
          .insert(notifications)
          .values({
            userId: targetUserId,
            bookingId: saved.id,
            title: `Ride ${saved.bookingCode}: ${nextStatus.replace(/_/g, ' ')}`,
            message:
              nextStatus === 'CANCELLED'
                ? `Booking ${saved.bookingCode} was cancelled.`
                : `Trip status updated to ${nextStatus.replace(/_/g, ' ')}.`,
            type: 'booking',
          })
          .returning();
        notif = n;
      }

      return { status: 200 as const, booking: saved, notif, targetUserId };
    });

    if (updated.status !== 200) {
      res.status(updated.status).json({ error: updated.error });
      return;
    }

    const hydrated = await hydrateBookings([updated.booking!]);
    emitBookingUpdate(hydrated[0]);
    if (updated.notif && updated.targetUserId) {
      emitNotification(updated.targetUserId, updated.notif);
    }

    res.json({ booking: hydrated[0] });
  } catch (err) {
    console.error('Update booking status error:', err);
    res.status(500).json({ error: 'Unable to update booking status' });
  }
});

router.patch('/ride_complete', requireAuth, requireRole('driver', 'admin'), async (req: AuthRequest, res) => {
  try {
    const rideParam = (req.body && req.body.booking) || req.body || {};
    const bookingId = Number(rideParam.id);
    if (!bookingId) {
      res.status(400).json({ error: 'Booking ID is required' });
      return;
    }

    const outcome = await completeRideTransaction(bookingId, req.currentUser!.id, req.currentUser!.role);
    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const hydrated = await hydrateBookings([outcome.booking!]);
    emitBookingUpdate(hydrated[0]);
    if (outcome.custNotif) emitNotification(outcome.booking!.customerId, outcome.custNotif);

    res.json({ driver_amount: outcome.driverPayout, booking: hydrated[0] });
  } catch (err) {
    console.error('Ride complete error:', err);
    res.status(500).json({ error: 'Unable to complete ride' });
  }
});

router.patch('/rate_driver', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rateParams = (req.body && req.body.rate) || req.body || {};
    const bookingId = Number(rateParams.booking_id || rateParams.bookingId);
    const driverId = Number(rateParams.driver_id || rateParams.driverId);
    const score = Math.round(Number(rateParams.customer_rating ?? rateParams.score));
    const comment = String(rateParams.comment || '').trim().slice(0, 500);
    const cleanTags = sanitizeFeedbackTags(rateParams.tags);

    if (Number.isNaN(score) || score < 1 || score > 5) {
      res.status(422).json({ error: 'Rating must be between 1 and 5' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      let targetDriverId = driverId;
      let targetBookingId = bookingId;
      let targetBooking: typeof bookings.$inferSelect | null = null;

      if (targetBookingId) {
        const [b] = await tx.select().from(bookings).where(eq(bookings.id, targetBookingId)).limit(1);
        if (!b || b.customerId !== req.currentUser!.id) {
          return { status: 403 as const, error: 'You may only rate your own completed rides' };
        }
        if (b.status !== 'COMPLETED') {
          return { status: 422 as const, error: 'Only completed rides can be rated' };
        }
        targetBooking = b;
        if (b.driverId) targetDriverId = b.driverId;
      } else {
        const [latest] = await tx
          .select()
          .from(bookings)
          .where(
            and(
              eq(bookings.customerId, req.currentUser!.id),
              eq(bookings.driverId, targetDriverId),
              eq(bookings.status, 'COMPLETED')
            )
          )
          .orderBy(desc(bookings.createdAt))
          .limit(1);
        if (!latest) {
          return { status: 404 as const, error: 'Completed booking not found for this driver' };
        }
        targetBooking = latest;
        targetBookingId = latest.id;
      }

      if (!targetDriverId) {
        return { status: 422 as const, error: 'No driver assigned to this booking' };
      }

      const [existingRating] = await tx
        .select()
        .from(ratings)
        .where(and(eq(ratings.bookingId, targetBookingId), eq(ratings.raterRole, 'customer')))
        .limit(1);
      if (existingRating) {
        return { status: 409 as const, error: 'This ride has already been rated' };
      }

      const [insertedRating] = await tx
        .insert(ratings)
        .values({
          bookingId: targetBookingId,
          customerId: req.currentUser!.id,
          driverId: targetDriverId,
          raterRole: 'customer',
          score,
          tags: JSON.stringify(cleanTags),
          comment,
        })
        .returning();

      const [drvProfile] = await tx
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, targetDriverId))
        .limit(1);
      if (!drvProfile) {
        return { status: 404 as const, error: 'Driver not found' };
      }

      const newCount = drvProfile.ratingCount + 1;
      const newAvg = Number(
        ((drvProfile.ratingCount * drvProfile.averageRating + score) / newCount).toFixed(2)
      );

      await tx
        .update(driverProfiles)
        .set({ averageRating: newAvg, ratingCount: newCount, updatedAt: new Date() })
        .where(eq(driverProfiles.id, drvProfile.id));

      const [drvNotif] = await tx
        .insert(notifications)
        .values({
          userId: targetDriverId,
          bookingId: targetBookingId,
          title: `New ${score}★ Passenger Review`,
          message: `Rider left ${score}/5 feedback for trip ${targetBooking.bookingCode}${cleanTags.length ? `: ${cleanTags.join(', ')}` : '.'}`,
          type: 'driver',
        })
        .returning();

      return {
        status: 200 as const,
        averageRating: newAvg,
        booking: targetBooking,
        rating: insertedRating,
        drvNotif,
        targetDriverId,
      };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const hydrated = await hydrateBookings([result.booking]);
    emitBookingUpdate(hydrated[0]);
    if (result.drvNotif) {
      emitNotification(result.targetDriverId, result.drvNotif);
    }

    res.json({
      averageRating: result.averageRating,
      score,
      rating: serializeRatingRow(result.rating),
      booking: hydrated[0],
    });
  } catch (err) {
    console.error('Rate driver error:', err);
    res.status(500).json({ error: 'Unable to submit rating' });
  }
});

router.post('/bookings/:id/rate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Valid booking ID is required' });
      return;
    }

    const body = req.body || {};
    const score = Math.round(Number(body.score));
    const comment = String(body.comment || '').trim().slice(0, 500);
    const cleanTags = sanitizeFeedbackTags(body.tags);
    const cleanCompliments = sanitizeCompliments(body.compliments);
    const rawTip = body.tipAmount !== undefined ? Number(body.tipAmount) : 0;
    const tipAmount = Number.isFinite(rawTip) ? Number(rawTip.toFixed(2)) : NaN;

    if (Number.isNaN(score) || score < 1 || score > 5) {
      res.status(422).json({ error: 'Score must be an integer between 1 and 5' });
      return;
    }

    if (Number.isNaN(tipAmount) || tipAmount < 0 || tipAmount > 100) {
      res.status(422).json({ error: 'Tip amount must be between €0.00 and €100.00' });
      return;
    }

    const actorId = req.currentUser!.id;

    const result = await db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, bookingId))
        .limit(1);

      if (!booking) {
        return { status: 404 as const, error: 'Booking not found' };
      }
      if (booking.status !== 'COMPLETED') {
        return { status: 422 as const, error: 'Feedback can only be submitted for COMPLETED trips' };
      }

      let raterRole: 'customer' | 'driver';
      if (actorId === booking.customerId) {
        raterRole = 'customer';
      } else if (booking.driverId && actorId === booking.driverId) {
        raterRole = 'driver';
      } else {
        return { status: 403 as const, error: 'Forbidden: you may only rate trips you participated in' };
      }

      if (!booking.driverId) {
        return { status: 422 as const, error: 'Booking has no assigned driver to review' };
      }

      if (raterRole === 'driver' && tipAmount > 0) {
        return { status: 400 as const, error: 'Only passengers can send a tip to their driver' };
      }

      const [existing] = await tx
        .select()
        .from(ratings)
        .where(and(eq(ratings.bookingId, booking.id), eq(ratings.raterRole, raterRole)))
        .limit(1);
      if (existing) {
        return { status: 409 as const, error: 'Feedback has already been submitted for this trip' };
      }

      const appliedTip = raterRole === 'customer' ? tipAmount : 0;
      const appliedCompliments = raterRole === 'customer' ? cleanCompliments : [];
      let updatedActorWallet = req.currentUser!.walletBalance;

      if (appliedTip > 0) {
        const [debitedCustomer] = await tx
          .update(users)
          .set({
            walletBalance: sql`ROUND((${users.walletBalance} - ${appliedTip})::numeric, 2)::double precision`,
            updatedAt: new Date(),
          })
          .where(and(eq(users.id, booking.customerId), gte(users.walletBalance, appliedTip)))
          .returning();

        if (!debitedCustomer) {
          return {
            status: 409 as const,
            error: `Insufficient wallet balance for a €${appliedTip.toFixed(2)} tip. Top up your wallet or select No tip.`,
          };
        }
        updatedActorWallet = debitedCustomer.walletBalance;

        await tx
          .update(users)
          .set({
            walletBalance: sql`ROUND((${users.walletBalance} + ${appliedTip})::numeric, 2)::double precision`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, booking.driverId));

        await tx.insert(transactions).values([
          {
            userId: booking.customerId,
            bookingId: booking.id,
            type: 'ride_tip',
            amount: -appliedTip,
            platformCommission: 0,
            driverPayout: 0,
            description: `Driver tip for trip ${booking.bookingCode}`,
          },
          {
            userId: booking.driverId,
            bookingId: booking.id,
            type: 'driver_tip',
            amount: appliedTip,
            platformCommission: 0,
            driverPayout: appliedTip,
            description: `100% passenger tip for trip ${booking.bookingCode}`,
          },
        ]);
      }

      const [inserted] = await tx
        .insert(ratings)
        .values({
          bookingId: booking.id,
          customerId: booking.customerId,
          driverId: booking.driverId,
          raterRole,
          score,
          tags: JSON.stringify(cleanTags),
          compliments: JSON.stringify(appliedCompliments),
          tipAmount: appliedTip,
          comment,
        })
        .returning();

      let updatedAverage = score;
      const recipientUserId = raterRole === 'customer' ? booking.driverId : booking.customerId;

      if (raterRole === 'customer') {
        const [drvProfile] = await tx
          .select()
          .from(driverProfiles)
          .where(eq(driverProfiles.userId, booking.driverId))
          .limit(1);
        if (drvProfile) {
          const newCount = drvProfile.ratingCount + 1;
          updatedAverage = Number(
            ((drvProfile.ratingCount * drvProfile.averageRating + score) / newCount).toFixed(2)
          );
          await tx
            .update(driverProfiles)
            .set({ averageRating: updatedAverage, ratingCount: newCount, updatedAt: new Date() })
            .where(eq(driverProfiles.id, drvProfile.id));
        }
      } else {
        const [custUser] = await tx
          .select()
          .from(users)
          .where(eq(users.id, booking.customerId))
          .limit(1);
        if (custUser) {
          const prevCount = custUser.customerRatingCount || 0;
          const prevAvg = prevCount > 0 ? custUser.customerAverageRating : score;
          const newCount = prevCount + 1;
          updatedAverage = Number(((prevCount * prevAvg + score) / newCount).toFixed(2));
          await tx
            .update(users)
            .set({
              customerAverageRating: updatedAverage,
              customerRatingCount: newCount,
              updatedAt: new Date(),
            })
            .where(eq(users.id, custUser.id));
        }
      }

      const tipNote = appliedTip > 0 ? ` + €${appliedTip.toFixed(2)} tip` : '';
      const badgeNote = appliedCompliments.length > 0 ? ` · ${appliedCompliments.length} compliment badge(s)` : '';
      const [notif] = await tx
        .insert(notifications)
        .values({
          userId: recipientUserId,
          bookingId: booking.id,
          title:
            raterRole === 'customer'
              ? `New ${score}★ Review${tipNote}`
              : `Driver Rated Your Trip ${score}★`,
          message:
            raterRole === 'customer'
              ? `Rider left ${score}/5 feedback for trip ${booking.bookingCode}${tipNote}${badgeNote}${cleanTags.length ? ` (${cleanTags.join(', ')})` : ''}.`
              : `Your driver left ${score}/5 feedback for trip ${booking.bookingCode}${cleanTags.length ? ` (${cleanTags.join(', ')})` : ''}.`,
          type: raterRole === 'customer' ? 'driver' : 'booking',
        })
        .returning();

      return {
        status: 200 as const,
        booking,
        rating: inserted,
        raterRole,
        updatedAverage,
        recipientUserId,
        notif,
        appliedTip,
        appliedCompliments,
        updatedActorWallet,
      };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await recordAuditLog(
      actorId,
      'RIDE_FEEDBACK_SUBMITTED',
      'booking',
      result.booking.id,
      `${result.raterRole} rated ${result.booking.bookingCode} ${score}/5${result.appliedTip > 0 ? ` tip €${result.appliedTip.toFixed(2)}` : ''}${result.appliedCompliments.length ? ` badges [${result.appliedCompliments.join(', ')}]` : ''}${cleanTags.length ? ` tags [${cleanTags.join(', ')}]` : ''}`,
      req.ip
    );

    const hydrated = await hydrateBookings([result.booking]);
    emitBookingUpdate(hydrated[0]);
    if (result.notif) {
      emitNotification(result.recipientUserId, result.notif);
    }

    res.status(201).json({
      rating: serializeRatingRow(result.rating),
      averageRating: result.updatedAverage,
      walletBalance: result.updatedActorWallet,
      booking: hydrated[0],
    });
  } catch (err) {
    console.error('Submit ride feedback error:', err);
    res.status(500).json({ error: 'Unable to submit ride feedback' });
  }
});

router.post(
  '/bookings/:id/confirm-cash',
  requireAuth,
  requireRole('driver', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const bookingId = Number(req.params['id']);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        res.status(400).json({ error: 'Valid booking ID is required' });
        return;
      }

      const confirmationNote = String((req.body && req.body.note) || '')
        .trim()
        .slice(0, 240);
      const actorId = req.currentUser!.id;
      const actorRole = req.currentUser!.role;

      const outcome = await db.transaction(async (tx) => {
        const [booking] = await tx
          .select()
          .from(bookings)
          .where(eq(bookings.id, bookingId))
          .limit(1);

        if (!booking) {
          return { status: 404 as const, error: 'Booking not found' };
        }
        if (actorRole === 'driver' && booking.driverId !== actorId) {
          return { status: 403 as const, error: 'Forbidden: booking is assigned to another driver' };
        }
        if (booking.status !== 'COMPLETED') {
          return {
            status: 409 as const,
            error: `Cash collection can only be confirmed on COMPLETED trips (current status: ${booking.status})`,
          };
        }
        if (booking.paymentMethod !== 'cash') {
          return {
            status: 422 as const,
            error: `Cash confirmation only applies to cash bookings (method is ${booking.paymentMethod})`,
          };
        }
        if (booking.paymentStatus !== 'pending') {
          return { status: 409 as const, error: 'Cash collection has already been confirmed for this booking' };
        }

        const [updatedBooking] = await tx
          .update(bookings)
          .set({ paymentStatus: 'paid', updatedAt: new Date() })
          .where(
            and(
              eq(bookings.id, booking.id),
              eq(bookings.status, 'COMPLETED'),
              eq(bookings.paymentMethod, 'cash'),
              eq(bookings.paymentStatus, 'pending')
            )
          )
          .returning();

        if (!updatedBooking) {
          return { status: 409 as const, error: 'Cash collection was already confirmed concurrently' };
        }

        const finalFare = Number((booking.finalFare ?? booking.estimatedFare).toFixed(2));
        const commission = Number((finalFare * 0.15).toFixed(2));
        const driverShare = Number((finalFare - commission).toFixed(2));

        await tx
          .update(payments)
          .set({
            amount: finalFare,
            provider: 'cash_confirmed',
            status: 'captured',
          })
          .where(eq(payments.bookingId, booking.id));

        const noteSuffix = confirmationNote ? ` (${confirmationNote})` : '';
        await tx.insert(transactions).values([
          {
            userId: booking.customerId,
            bookingId: booking.id,
            type: 'ride_payment',
            amount: finalFare,
            platformCommission: commission,
            driverPayout: driverShare,
            description: `Cash payment confirmed for ${booking.bookingCode}${noteSuffix}`,
          },
          ...(booking.driverId
            ? [
                {
                  userId: booking.driverId,
                  bookingId: booking.id,
                  type: 'driver_cash_collected',
                  amount: finalFare,
                  platformCommission: commission,
                  driverPayout: driverShare,
                  description: `Driver confirmed €${finalFare.toFixed(2)} cash collected for ${booking.bookingCode}${noteSuffix}`,
                },
              ]
            : []),
        ]);

        const [custNotif] = await tx
          .insert(notifications)
          .values({
            userId: booking.customerId,
            bookingId: booking.id,
            title: `Cash Receipt Confirmed · ${booking.bookingCode}`,
            message: `Driver confirmed receipt of €${finalFare.toFixed(2)} in cash for your trip.`,
            type: 'payment',
          })
          .returning();

        return {
          status: 200 as const,
          booking: updatedBooking,
          finalFare,
          commission,
          driverShare,
          custNotif,
          noteSuffix,
        };
      });

      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      await recordAuditLog(
        actorId,
        'CASH_COLLECTION_CONFIRMED',
        'booking',
        outcome.booking.id,
        `Confirmed €${outcome.finalFare.toFixed(2)} cash collection for ${outcome.booking.bookingCode}${outcome.noteSuffix}`,
        req.ip
      );

      const hydrated = await hydrateBookings([outcome.booking]);
      emitBookingUpdate(hydrated[0]);
      if (outcome.custNotif) {
        emitNotification(outcome.booking.customerId, outcome.custNotif);
      }

      res.json({
        booking: hydrated[0],
        confirmedAmount: outcome.finalFare,
        commission: outcome.commission,
        driverShare: outcome.driverShare,
      });
    } catch (err) {
      console.error('Cash confirmation error:', err);
      res.status(500).json({ error: 'Unable to confirm cash collection' });
    }
  }
);

router.post('/bookings/:id/sos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Valid booking ID is required' });
      return;
    }

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const actor = req.currentUser!;
    const isCustomer = booking.customerId === actor.id;
    const isDriver = booking.driverId === actor.id;
    const isAdmin = actor.role === 'admin' || actor.role === 'operator';

    if (!isCustomer && !isDriver && !isAdmin) {
      res.status(403).json({ error: 'Forbidden: you are not a participant in this booking' });
      return;
    }

    const body = req.body || {};
    let lat = Number(body.latitude);
    let lng = Number(body.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      if (booking.driverId) {
        const [drvProf] = await db
          .select()
          .from(driverProfiles)
          .where(eq(driverProfiles.userId, booking.driverId))
          .limit(1);
        if (drvProf) {
          lat = drvProf.latitude;
          lng = drvProf.longitude;
        }
      }
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      lat = booking.pickupLat;
      lng = booking.pickupLng;
    }

    const address = String(body.address || booking.destinationAddress || booking.pickupAddress).trim();
    const notes = String(body.notes || '').trim().slice(0, 300);
    const actorRole = isDriver ? 'driver' : 'customer';

    const contacts = await db
      .select()
      .from(emergencyContacts)
      .where(and(eq(emergencyContacts.userId, actor.id), eq(emergencyContacts.notifyOnSos, true)))
      .orderBy(desc(emergencyContacts.createdAt));

    const [alert] = await db
      .insert(sosAlerts)
      .values({
        bookingId: booking.id,
        userId: actor.id,
        role: actorRole,
        status: 'ACTIVE',
        latitude: lat,
        longitude: lng,
        currentAddress: address,
        emergencyNumber: '112',
        contactsNotifiedCount: contacts.length,
        notes: notes || `SOS Emergency Triggered by ${actor.fullName}`,
      })
      .returning();

    const [hydrated] = await hydrateBookings([booking]);
    const vehicleInfo = hydrated.vehicle
      ? `${hydrated.vehicle.color} ${hydrated.vehicle.make} ${hydrated.vehicle.model} (${hydrated.vehicle.plateNumber})`
      : 'Standard Fleet Vehicle';
    const driverName = hydrated.driver ? hydrated.driver.fullName : 'Assigned Driver';
    const riderName = hydrated.customerName || 'Rider';

    const origin = req.get('origin') || `https://${req.get('host')}`;
    const liveTrackingUrl = `${origin}/tracking/${booking.id}`;

    const shareText = `EMERGENCY ALERT: ${actor.fullName} triggered an SOS emergency during ride ${booking.bookingCode}. Live GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)} near ${address}. Vehicle: ${vehicleInfo}. Driver: ${driverName}. Live tracking map: ${liveTrackingUrl}`;

    await db.insert(notifications).values([
      {
        userId: actor.id,
        bookingId: booking.id,
        title: 'SOS Emergency Protocol Active',
        message: 'Emergency services (112) opened and live coordinates broadcasted to operations.',
        type: 'system',
      },
      ...(booking.driverId && isCustomer
        ? [
            {
              userId: booking.driverId,
              bookingId: booking.id,
              title: 'URGENT: Passenger SOS Triggered',
              message: `Passenger initiated an emergency SOS for ride ${booking.bookingCode}. Operations is monitoring.`,
              type: 'driver' as const,
            },
          ]
        : []),
      ...(isDriver
        ? [
            {
              userId: booking.customerId,
              bookingId: booking.id,
              title: 'URGENT: Driver SOS Triggered',
              message: `Driver initiated an emergency SOS for ride ${booking.bookingCode}. Operations is monitoring.`,
              type: 'booking' as const,
            },
          ]
        : []),
    ]);

    await recordAuditLog(
      actor.id,
      'SOS_EMERGENCY_TRIGGERED',
      'booking',
      booking.id,
      `SOS triggered for ${booking.bookingCode} at [${lat.toFixed(5)}, ${lng.toFixed(5)}] (${address}). ${contacts.length} emergency contacts notified.`,
      req.ip
    );

    emitSosAlert({
      bookingId: booking.id,
      alertId: alert.id,
      userId: actor.id,
      role: actorRole,
      bookingCode: booking.bookingCode,
      latitude: lat,
      longitude: lng,
      address,
      status: 'ACTIVE',
      triggeredAt: alert.createdAt.toISOString(),
      vehicleInfo,
      driverName,
      riderName,
    });

    res.status(201).json({
      alert,
      emergencyNumber: '112',
      coordinates: { lat, lng },
      address,
      vehicleInfo,
      driverName,
      riderName,
      liveTrackingUrl,
      shareText,
      contacts: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        relationship: c.relationship,
        smsUrl: `sms:${encodeURIComponent(c.phone)}?body=${encodeURIComponent(shareText)}`,
      })),
    });
  } catch (err) {
    console.error('SOS emergency trigger error:', err);
    res.status(500).json({ error: 'Unable to process emergency SOS' });
  }
});

router.get('/bookings/:id/sos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    const [latest] = await db
      .select()
      .from(sosAlerts)
      .where(eq(sosAlerts.bookingId, bookingId))
      .orderBy(desc(sosAlerts.createdAt))
      .limit(1);
    res.json({ alert: latest || null });
  } catch (err) {
    console.error('Get booking SOS error:', err);
    res.status(500).json({ error: 'Unable to check SOS status' });
  }
});

router.post('/bookings/:id/sos/resolve', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    const [active] = await db
      .select()
      .from(sosAlerts)
      .where(and(eq(sosAlerts.bookingId, bookingId), eq(sosAlerts.status, 'ACTIVE')))
      .limit(1);

    if (!active) {
      res.status(404).json({ error: 'No active SOS alert found for this booking' });
      return;
    }

    const [updated] = await db
      .update(sosAlerts)
      .set({ status: 'RESOLVED', resolvedAt: new Date() })
      .where(eq(sosAlerts.id, active.id))
      .returning();

    await recordAuditLog(
      req.currentUser!.id,
      'SOS_EMERGENCY_RESOLVED',
      'booking',
      bookingId,
      `SOS alert #${active.id} marked as resolved by ${req.currentUser!.fullName}`,
      req.ip
    );

    res.json({ status: 'ok', alert: updated });
  } catch (err) {
    console.error('Resolve SOS error:', err);
    res.status(500).json({ error: 'Unable to resolve SOS alert' });
  }
});

export default router;
