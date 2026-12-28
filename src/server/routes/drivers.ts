import express from 'express';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { bookings, driverProfiles, driverPayouts, ratings, transactions, users, vehicles } from '../../db/schema.ts';
import { recordAuditLog, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { emitDriverLocation, getIO } from '../services/realtime.ts';
import { serializeRatingRow } from './bookings.ts';

const router = express.Router();

const VALID_AVAILABILITY = ['Available', 'Busy', 'Off-duty', 'Invisible'];

async function hydrateDriversList(viewer?: { id: number; role: string }) {
  const profiles = await db.select().from(driverProfiles);
  const allUsers = await db.select().from(users).where(eq(users.role, 'driver'));
  const allVehicles = await db.select().from(vehicles);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const vehicleMap = new Map<number, typeof vehicles.$inferSelect>();
  for (const v of allVehicles) {
    if (v.isActive || !vehicleMap.has(v.driverProfileId)) {
      vehicleMap.set(v.driverProfileId, v);
    }
  }

  return profiles.map((p) => {
    const u = userMap.get(p.userId);
    const v = vehicleMap.get(p.id);
    const canViewPrivate =
      viewer && (viewer.role === 'admin' || viewer.role === 'operator' || viewer.id === p.userId);

    return {
      id: p.id,
      driver_id: p.userId,
      driverId: p.userId,
      driver_name: u ? u.fullName : 'Driver',
      fullName: u ? u.fullName : 'Driver',
      email: canViewPrivate && u ? u.email : undefined,
      driver_mobile_num: canViewPrivate && u ? u.mobileNumber : undefined,
      mobileNumber: canViewPrivate && u ? u.mobileNumber : undefined,
      avatarUrl: u ? u.avatarUrl : '',
      licenseNumber: canViewPrivate ? p.licenseNumber : undefined,
      verificationStatus: p.verificationStatus,
      status: p.availabilityStatus,
      availabilityStatus: p.availabilityStatus,
      driver_lat_long: { coordinates: [p.longitude, p.latitude] },
      latitude: p.latitude,
      longitude: p.longitude,
      average_rating: p.averageRating,
      averageRating: p.averageRating,
      number_who_rated: p.ratingCount,
      ratingCount: p.ratingCount,
      acceptanceRate: p.acceptanceRate,
      totalRides: p.totalRides,
      updatedAt: p.updatedAt,
      vehicle: v || null,
    };
  });
}

router.get('/get_drivers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await hydrateDriversList(req.currentUser);
    res.json({ data });
  } catch (err) {
    console.error('Get drivers error:', err);
    res.status(500).json({ error: 'Unable to fetch drivers' });
  }
});

router.get('/fetch_driver', requireAuth, async (req: AuthRequest, res) => {
  try {
    const driverId = Number(req.query['driver_id'] || (req.body && req.body.driver_id));
    if (!driverId) {
      res.status(400).json({ error: 'driver_id is required' });
      return;
    }
    const list = await hydrateDriversList(req.currentUser);
    const match = list.find((d) => d.driverId === driverId);
    if (!match) {
      res.status(404).json({ error: 'Driver not found' });
      return;
    }
    res.json(match);
  } catch (err) {
    console.error('Fetch driver error:', err);
    res.status(500).json({ error: 'Unable to fetch driver' });
  }
});

router.patch('/update_driver_location', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const params = (req.body && req.body.location_data) || req.body || {};
    const lat = Number(params.latitude);
    const lng = Number(params.longitude);

    const heading =
      params.heading !== undefined && params.heading !== null && Number.isFinite(Number(params.heading))
        ? Number(params.heading)
        : undefined;
    const speed =
      params.speed !== undefined && params.speed !== null && Number.isFinite(Number(params.speed))
        ? Number(params.speed)
        : undefined;

    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(422).json({ error: 'Valid latitude and longitude are required' });
      return;
    }

    const [updated] = await db
      .update(driverProfiles)
      .set({ latitude: lat, longitude: lng, updatedAt: new Date() })
      .where(eq(driverProfiles.userId, req.currentUser!.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Driver profile not found' });
      return;
    }

    const activeBookings = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.driverId, req.currentUser!.id),
          inArray(bookings.status, ['MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS'])
        )
      );

    emitDriverLocation(
      req.currentUser!.id,
      {
        latitude: lat,
        longitude: lng,
        status: updated.availabilityStatus,
        heading,
        speed,
      },
      activeBookings.map((b) => b.id)
    );

    res.json({ status: 'ok', message: 'updated sucessfully', latitude: lat, longitude: lng });
  } catch (err) {
    console.error('Update driver location error:', err);
    res.status(500).json({ error: 'Unable to update driver location' });
  }
});

router.patch('/update_status', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const params = (req.body && req.body.location_data) || req.body || {};
    const status = String(params.status || '').trim();
    if (!VALID_AVAILABILITY.includes(status)) {
      res.status(422).json({ error: `Invalid status. Allowed: ${VALID_AVAILABILITY.join(', ')}` });
      return;
    }

    const [updated] = await db
      .update(driverProfiles)
      .set({ availabilityStatus: status, updatedAt: new Date() })
      .where(eq(driverProfiles.userId, req.currentUser!.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Driver profile not found' });
      return;
    }

    const activeBookings = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.driverId, req.currentUser!.id),
          inArray(bookings.status, ['MATCHING', 'ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS'])
        )
      );

    const io = getIO();
    if (io) {
      io.to('admin:ops').emit('driver:status', {
        driverId: req.currentUser!.id,
        status,
        latitude: updated.latitude,
        longitude: updated.longitude,
        updatedAt: updated.updatedAt,
      });
    }

    emitDriverLocation(
      req.currentUser!.id,
      {
        latitude: updated.latitude,
        longitude: updated.longitude,
        status,
      },
      activeBookings.map((b) => b.id)
    );

    res.json({ status: 'ok', message: 'updated sucessfully', availabilityStatus: status });
  } catch (err) {
    console.error('Update status error:', err);
    res.status(500).json({ error: 'Unable to update status' });
  }
});

router.get('/get_order_for_drivers', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(bookings)
      .where(eq(bookings.driverId, req.currentUser!.id))
      .orderBy(desc(bookings.createdAt));

    const customerIds = Array.from(new Set(rows.map((r) => r.customerId)));
    const customers =
      customerIds.length > 0
        ? await db.select().from(users).where(inArray(users.id, customerIds))
        : [];
    const custMap = new Map(customers.map((c) => [c.id, c]));

    const enriched = rows.map((b) => {
      const c = custMap.get(b.customerId);
      return {
        ...b,
        customer_name: c ? c.fullName : 'Rider',
        customer_mobile_number: c ? c.mobileNumber : '',
        originAddresses: b.pickupAddress,
        destinationAddresses: b.destinationAddress,
        distance: b.distanceText,
        duration: b.durationText,
        req_lat: b.pickupLat,
        req_long: b.pickupLng,
        dest_lat: b.destinationLat,
        dest_long: b.destinationLng,
        transaction_status: b.status,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Get order for drivers error:', err);
    res.status(500).json({ error: 'Unable to fetch driver orders' });
  }
});

router.get('/driver/dashboard', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const userId = req.currentUser!.id;
    const [profile] = await db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, userId))
      .limit(1);

    if (!profile) {
      res.status(404).json({ error: 'Driver profile not found' });
      return;
    }

    const driverVehicles = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.driverProfileId, profile.id));
    const activeVehicle = driverVehicles.find((v) => v.isActive) || driverVehicles[0] || null;

    const driverBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.driverId, userId))
      .orderBy(desc(bookings.createdAt));

    const customerIds = Array.from(new Set(driverBookings.map((b) => b.customerId)));
    const customers =
      customerIds.length > 0
        ? await db.select().from(users).where(inArray(users.id, customerIds))
        : [];
    const custMap = new Map(customers.map((c) => [c.id, c]));

    const driverBookingIds = driverBookings.map((b) => b.id);
    const bookingRatings =
      driverBookingIds.length > 0
        ? await db.select().from(ratings).where(inArray(ratings.bookingId, driverBookingIds))
        : [];
    const custRatingMap = new Map<number, ReturnType<typeof serializeRatingRow>>();
    const drvRatingMap = new Map<number, ReturnType<typeof serializeRatingRow>>();
    for (const r of bookingRatings) {
      const serialized = serializeRatingRow(r);
      if (r.raterRole === 'driver') {
        drvRatingMap.set(r.bookingId, serialized);
      } else {
        custRatingMap.set(r.bookingId, serialized);
      }
    }

    const enrichedBookings = driverBookings.map((b) => {
      const c = custMap.get(b.customerId);
      return {
        ...b,
        customerName: c ? c.fullName : 'Rider',
        customerPhone: c ? c.mobileNumber : '',
        customerAverageRating: c ? c.customerAverageRating : 5.0,
        customerRatingCount: c ? c.customerRatingCount : 0,
        rating: custRatingMap.get(b.id) || null,
        driverRating: drvRatingMap.get(b.id) || null,
      };
    });

    const incomingRequests = enrichedBookings.filter((b) =>
      ['REQUESTED', 'MATCHING'].includes(b.status)
    );
    const activeRide =
      enrichedBookings.find((b) =>
        ['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(b.status)
      ) || null;

    const pendingCashConfirmations = enrichedBookings.filter(
      (b) => b.status === 'COMPLETED' && b.paymentMethod === 'cash' && b.paymentStatus === 'pending'
    );
    const pendingPassengerRatings = enrichedBookings
      .filter((b) => b.status === 'COMPLETED' && !b.driverRating)
      .slice(0, 6);

    const earningTx = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.type, ['driver_earning', 'driver_cash_collected', 'driver_tip'])
        )
      )
      .orderBy(desc(transactions.createdAt));

    const complimentCounts: Record<string, number> = {};
    for (const r of bookingRatings) {
      if (r.raterRole !== 'customer') continue;
      const serialized = serializeRatingRow(r);
      for (const badge of serialized.compliments) {
        complimentCounts[badge] = (complimentCounts[badge] || 0) + 1;
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const todayEarnings = Number(
      earningTx
        .filter((t) => new Date(t.createdAt) >= todayStart)
        .reduce((s, t) => s + Number(t.driverPayout || t.amount || 0), 0)
        .toFixed(2)
    );
    const weeklyEarnings = Number(
      earningTx
        .filter((t) => new Date(t.createdAt) >= weekStart)
        .reduce((s, t) => s + Number(t.driverPayout || t.amount || 0), 0)
        .toFixed(2)
    );
    const totalEarnings = Number(
      earningTx.reduce((s, t) => s + Number(t.driverPayout || t.amount || 0), 0).toFixed(2)
    );

    res.json({
      profile,
      vehicle: activeVehicle,
      walletBalance: req.currentUser!.walletBalance,
      stats: {
        todayEarnings,
        weeklyEarnings,
        totalEarnings,
        completedRides: profile.totalRides,
        averageRating: profile.averageRating,
        ratingCount: profile.ratingCount,
        acceptanceRate: profile.acceptanceRate,
        complimentCounts,
      },
      incomingRequests,
      activeRide,
      pendingCashConfirmations,
      pendingPassengerRatings,
      recentRides: enrichedBookings.slice(0, 12),
    });
  } catch (err) {
    console.error('Driver dashboard error:', err);
    res.status(500).json({ error: 'Unable to load driver dashboard' });
  }
});

router.get('/driver/earnings', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const userId = req.currentUser!.id;
    const [txRows, completedRides, payouts, customerRatings] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            inArray(transactions.type, ['driver_earning', 'driver_cash_collected', 'driver_tip', 'payout'])
          )
        )
        .orderBy(desc(transactions.createdAt)),
      db
        .select()
        .from(bookings)
        .where(and(eq(bookings.driverId, userId), eq(bookings.status, 'COMPLETED')))
        .orderBy(desc(bookings.createdAt)),
      db
        .select()
        .from(driverPayouts)
        .where(eq(driverPayouts.driverId, userId))
        .orderBy(desc(driverPayouts.createdAt)),
      db
        .select()
        .from(ratings)
        .where(and(eq(ratings.driverId, userId), eq(ratings.raterRole, 'customer'))),
    ]);

    const earningTxs = txRows.filter((t) => t.type !== 'payout');
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const sumRange = (since: Date) => {
      const subset = earningTxs.filter((t) => new Date(t.createdAt) >= since);
      const payout = subset.reduce((s, t) => s + Number(t.driverPayout || t.amount || 0), 0);
      const commission = subset.reduce((s, t) => s + Number(t.platformCommission || 0), 0);
      return {
        rides: subset.filter((t) => t.type !== 'driver_tip').length,
        gross: Number((payout + commission).toFixed(2)),
        commission: Number(commission.toFixed(2)),
        netPayout: Number(payout.toFixed(2)),
      };
    };

    let totalGross = 0;
    let cashCollected = 0;
    let walletFares = 0;

    const shiftRides = completedRides.map((b) => {
      const fare = Number(b.finalFare || b.estimatedFare);
      totalGross += fare;
      if (b.paymentMethod === 'cash') {
        cashCollected += fare;
      } else {
        walletFares += fare;
      }
      return {
        id: b.id,
        bookingCode: b.bookingCode,
        pickupAddress: b.pickupAddress,
        destinationAddress: b.destinationAddress,
        fare,
        paymentMethod: b.paymentMethod,
        completedAt: b.updatedAt,
      };
    });

    const commission = Number((totalGross * 0.15).toFixed(2));
    const netPayout = Number((totalGross - commission).toFixed(2));
    const totalTips = Number(
      txRows
        .filter((t) => t.type === 'driver_tip')
        .reduce((s, t) => s + Number(t.driverPayout || t.amount || 0), 0)
        .toFixed(2)
    );
    const totalWithdrawn = payouts.reduce((s, p) => s + Number(p.amount || 0), 0);

    const complimentCounts: Record<string, number> = {};
    for (const r of customerRatings) {
      const serialized = serializeRatingRow(r);
      for (const badge of serialized.compliments) {
        complimentCounts[badge] = (complimentCounts[badge] || 0) + 1;
      }
    }

    res.json({
      walletBalance: req.currentUser!.walletBalance,
      daily: sumRange(todayStart),
      weekly: sumRange(weekStart),
      monthly: sumRange(monthStart),
      summary: {
        totalRides: completedRides.length,
        totalGross: Number(totalGross.toFixed(2)),
        platformCommission: commission,
        netPayout,
        cashCollected: Number(cashCollected.toFixed(2)),
        walletFares: Number(walletFares.toFixed(2)),
        totalTips,
        totalWithdrawn: Number(totalWithdrawn.toFixed(2)),
      },
      complimentCounts,
      rides: shiftRides,
      transactions: txRows,
      payouts,
    });
  } catch (err) {
    console.error('Driver earnings error:', err);
    res.status(500).json({ error: 'Unable to fetch earnings' });
  }
});

router.patch('/driver/profile', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const { licenseNumber, fullName, mobileNumber } = req.body || {};
    const userId = req.currentUser!.id;

    if (fullName || mobileNumber) {
      await db
        .update(users)
        .set({
          fullName: fullName ? String(fullName).trim() : req.currentUser!.fullName,
          mobileNumber: mobileNumber ? String(mobileNumber).trim() : req.currentUser!.mobileNumber,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    }

    if (licenseNumber) {
      await db
        .update(driverProfiles)
        .set({ licenseNumber: String(licenseNumber).trim(), updatedAt: new Date() })
        .where(eq(driverProfiles.userId, userId));
    }

    res.json({ status: 'ok', message: 'Driver profile updated' });
  } catch (err) {
    console.error('Driver profile update error:', err);
    res.status(500).json({ error: 'Unable to update driver profile' });
  }
});

router.patch('/driver/vehicle', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const userId = req.currentUser!.id;
    const [profile] = await db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, userId))
      .limit(1);
    if (!profile) {
      res.status(404).json({ error: 'Driver profile not found' });
      return;
    }

    const { make, model, year, color, plateNumber, category, capacity } = req.body || {};
    const existing = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.driverProfileId, profile.id))
      .limit(1);

    const validCategory = ['Economy', 'Comfort', 'Business', 'Premium', 'XL'].includes(category)
      ? category
      : existing[0]?.category || 'Economy';

    if (existing[0]) {
      const [updated] = await db
        .update(vehicles)
        .set({
          make: make ? String(make).trim() : existing[0].make,
          model: model ? String(model).trim() : existing[0].model,
          year: Number(year) || existing[0].year,
          color: color ? String(color).trim() : existing[0].color,
          plateNumber: plateNumber ? String(plateNumber).trim().toUpperCase() : existing[0].plateNumber,
          category: validCategory,
          capacity: Number(capacity) || (validCategory === 'XL' ? 6 : 4),
        })
        .where(eq(vehicles.id, existing[0].id))
        .returning();
      res.json({ vehicle: updated });
      return;
    }

    const [created] = await db
      .insert(vehicles)
      .values({
        driverProfileId: profile.id,
        make: String(make || 'Škoda'),
        model: String(model || 'Enyaq iV'),
        year: Number(year) || 2024,
        color: String(color || 'Obsidian Black'),
        plateNumber: String(plateNumber || 'EV 2025').toUpperCase(),
        category: validCategory,
        capacity: Number(capacity) || (validCategory === 'XL' ? 6 : 4),
        isActive: true,
      })
      .returning();

    res.json({ vehicle: created });
  } catch (err) {
    console.error('Driver vehicle update error:', err);
    res.status(500).json({ error: 'Unable to update vehicle information' });
  }
});

router.post('/driver/payouts', requireAuth, requireRole('driver'), async (req: AuthRequest, res) => {
  try {
    const driverId = req.currentUser!.id;
    const { amount, bankAccount } = req.body || {};
    const payoutAmount = Number(Number(amount).toFixed(2));
    const bank = String(bankAccount || '')
      .replace(/\s+/g, '')
      .toUpperCase();

    if (!Number.isFinite(payoutAmount) || payoutAmount < 1) {
      res.status(400).json({ error: 'Minimum payout amount is €1.00' });
      return;
    }

    if (!/^[A-Z]{2}[0-9A-Z]{12,30}$/.test(bank)) {
      res.status(400).json({ error: 'Valid IBAN bank account number is required (e.g. EE382200221020145685)' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [debitedUser] = await tx
        .update(users)
        .set({
          walletBalance: sql`ROUND((${users.walletBalance} - ${payoutAmount})::numeric, 2)::double precision`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, driverId), gte(users.walletBalance, payoutAmount)))
        .returning();

      if (!debitedUser) {
        return null;
      }

      const payoutRef = `PAYOUT-${Date.now().toString().slice(-6)}`;
      const maskedIban = `${bank.slice(0, 4)} •••• ${bank.slice(-4)}`;

      const [payout] = await tx
        .insert(driverPayouts)
        .values({
          driverId,
          amount: payoutAmount,
          currency: 'EUR',
          status: 'processed',
          bankAccount: bank,
          payoutRef,
          processedAt: new Date(),
        })
        .returning();

      await tx.insert(transactions).values({
        userId: driverId,
        type: 'payout',
        amount: -payoutAmount,
        platformCommission: 0,
        driverPayout: -payoutAmount,
        description: `IBAN payout ${payoutRef} to ${maskedIban}`,
      });

      return { payout, walletBalance: debitedUser.walletBalance };
    });

    if (!result) {
      res.status(409).json({ error: 'Insufficient wallet balance for this payout amount' });
      return;
    }

    await recordAuditLog(
      driverId,
      'DRIVER_PAYOUT_PROCESSED',
      'driver_payout',
      result.payout.id,
      `Processed €${payoutAmount.toFixed(2)} IBAN payout (${result.payout.payoutRef})`,
      req.ip
    );

    res.status(201).json({ data: result.payout, walletBalance: result.walletBalance });
  } catch (err) {
    console.error('Request payout error:', err);
    res.status(500).json({ error: 'Unable to process payout request' });
  }
});

export default router;

