import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  bookings,
  driverProfiles,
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
import { emitBookingUpdate, emitNotification, emitSosAlert } from '../services/realtime.ts';
import { parseRatingTags } from './bookings.ts';

const router = express.Router();

router.use(requireAuth, requireRole('admin', 'operator'));

router.get('/admin/overview', async (req, res) => {
  try {
    const fromParam = req.query['from'] ? new Date(String(req.query['from'])) : null;
    const toParam = req.query['to'] ? new Date(String(req.query['to'])) : null;

    const allUsers = await db.select().from(users);
    const allDrivers = await db.select().from(driverProfiles);
    const allBookings = await db.select().from(bookings).orderBy(desc(bookings.createdAt));
    const allTx = await db.select().from(transactions).orderBy(desc(transactions.createdAt));
    const allRatings = await db.select().from(ratings);

    const filteredBookings = allBookings.filter((b) => {
      const dt = new Date(b.createdAt);
      if (fromParam && !Number.isNaN(fromParam.getTime()) && dt < fromParam) return false;
      if (toParam && !Number.isNaN(toParam.getTime()) && dt > toParam) return false;
      return true;
    });

    const customers = allUsers.filter((u) => u.role === 'customer');
    const verifiedDrivers = allDrivers.filter((d) => d.verificationStatus === 'verified');
    const onlineDrivers = allDrivers.filter((d) => d.availabilityStatus === 'Available');
    const pendingVerification = allDrivers.filter((d) => d.verificationStatus === 'pending');

    const activeRideStatuses = [
      'REQUESTED',
      'MATCHING',
      'ACCEPTED',
      'DRIVER_ARRIVING',
      'DRIVER_ARRIVED',
      'IN_PROGRESS',
    ];
    const activeRides = filteredBookings.filter((b) => activeRideStatuses.includes(b.status));
    const completedRides = filteredBookings.filter((b) => b.status === 'COMPLETED');
    const cancelledRides = filteredBookings.filter((b) => b.status === 'CANCELLED');

    const grossRevenue = Number(
      completedRides
        .reduce((sum, b) => sum + Number(b.finalFare ?? b.estimatedFare ?? 0), 0)
        .toFixed(2)
    );
    const platformCommission = Number(
      allTx
        .filter((t) => t.type === 'ride_payment')
        .reduce((sum, t) => sum + Number(t.platformCommission || 0), 0)
        .toFixed(2)
    );

    const avgRating =
      allRatings.length > 0
        ? Number((allRatings.reduce((s, r) => s + r.score, 0) / allRatings.length).toFixed(2))
        : 4.9;

    // Build 7-day trend chart data
    const dayMap = new Map<string, { date: string; rides: number; revenue: number }>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      dayMap.set(key, { date: key, rides: 0, revenue: 0 });
    }
    for (const b of completedRides) {
      const key = new Date(b.createdAt).toISOString().slice(0, 10);
      const entry = dayMap.get(key);
      if (entry) {
        entry.rides += 1;
        entry.revenue = Number((entry.revenue + Number(b.finalFare ?? b.estimatedFare ?? 0)).toFixed(2));
      }
    }

    // Suspicious activity / operational alerts
    const alerts: Array<{ severity: string; title: string; detail: string }> = [];
    if (pendingVerification.length > 0) {
      alerts.push({
        severity: 'warning',
        title: `${pendingVerification.length} Driver Verification Pending`,
        detail: 'Unverified drivers are excluded from live automatic dispatch until approved.',
      });
    }
    if (cancelledRides.length >= 3 && cancelledRides.length > completedRides.length * 0.3) {
      alerts.push({
        severity: 'error',
        title: 'Elevated Cancellation Ratio',
        detail: `${cancelledRides.length} cancellations detected across filtered bookings.`,
      });
    }
    if (!process.env['STRIPE_SECRET_KEY']) {
      alerts.push({
        severity: 'info',
        title: 'External Card Gateway Unconfigured',
        detail: 'Card payments record pending authorization until STRIPE_SECRET_KEY is configured.',
      });
    }

    res.json({
      kpis: {
        totalUsers: allUsers.length,
        totalCustomers: customers.length,
        totalDrivers: allDrivers.length,
        verifiedDrivers: verifiedDrivers.length,
        onlineDrivers: onlineDrivers.length,
        activeRides: activeRides.length,
        completedRides: completedRides.length,
        cancelledRides: cancelledRides.length,
        grossRevenue,
        platformCommission,
        avgRating,
      },
      chartSeries: Array.from(dayMap.values()),
      alerts,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Unable to load admin overview' });
  }
});

router.get('/admin/customers', async (_req, res) => {
  try {
    const customers = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        mobileNumber: users.mobileNumber,
        walletBalance: users.walletBalance,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.role, 'customer'))
      .orderBy(desc(users.createdAt));

    const allBookings = await db.select().from(bookings);
    const enriched = customers.map((c) => {
      const rides = allBookings.filter((b) => b.customerId === c.id);
      const spent = Number(
        rides
          .filter((b) => b.status === 'COMPLETED')
          .reduce((s, b) => s + Number(b.finalFare ?? b.estimatedFare ?? 0), 0)
          .toFixed(2)
      );
      return { ...c, totalRides: rides.length, totalSpent: spent };
    });

    res.json({ data: enriched });
  } catch (err) {
    console.error('Admin customers error:', err);
    res.status(500).json({ error: 'Unable to load customers' });
  }
});

router.get('/admin/drivers', async (_req, res) => {
  try {
    const profiles = await db.select().from(driverProfiles).orderBy(desc(driverProfiles.createdAt));
    const driverUsers = await db.select().from(users).where(eq(users.role, 'driver'));
    const allVehicles = await db.select().from(vehicles);
    const uMap = new Map(driverUsers.map((u) => [u.id, u]));
    const vMap = new Map(allVehicles.map((v) => [v.driverProfileId, v]));

    const data = profiles.map((p) => {
      const u = uMap.get(p.userId);
      const v = vMap.get(p.id) || null;
      return {
        ...p,
        email: u?.email || '',
        fullName: u?.fullName || '',
        mobileNumber: u?.mobileNumber || '',
        walletBalance: u?.walletBalance || 0,
        vehicle: v,
      };
    });

    res.json({ data });
  } catch (err) {
    console.error('Admin drivers error:', err);
    res.status(500).json({ error: 'Unable to load drivers' });
  }
});

router.patch('/admin/drivers/:id/verify', async (req: AuthRequest, res) => {
  try {
    const profileId = Number(req.params['id']);
    const status = String((req.body && req.body.verificationStatus) || '').trim();
    if (!['verified', 'pending', 'suspended'].includes(status)) {
      res.status(422).json({ error: 'Invalid verification status' });
      return;
    }

    const [updated] = await db
      .update(driverProfiles)
      .set({ verificationStatus: status, updatedAt: new Date() })
      .where(eq(driverProfiles.id, profileId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Driver profile not found' });
      return;
    }

    await recordAuditLog(
      req.currentUser!.id,
      'DRIVER_VERIFICATION_UPDATED',
      'driver_profile',
      updated.id,
      `Verification status set to ${status} for driver user #${updated.userId}`,
      req.ip
    );

    const [notif] = await db
      .insert(notifications)
      .values({
        userId: updated.userId,
        title: `Driver Account ${status.toUpperCase()}`,
        message:
          status === 'verified'
            ? 'Your driver credentials are verified. You are live for customer dispatch.'
            : `Your driver verification status was updated to ${status}.`,
        type: 'driver',
      })
      .returning();

    emitNotification(updated.userId, notif);
    res.json({ driverProfile: updated });
  } catch (err) {
    console.error('Admin verify driver error:', err);
    res.status(500).json({ error: 'Unable to update driver verification' });
  }
});

router.get('/admin/bookings', async (_req, res) => {
  try {
    const rows = await db.select().from(bookings).orderBy(desc(bookings.createdAt));
    const allUsers = await db.select().from(users);
    const uMap = new Map(allUsers.map((u) => [u.id, u]));

    res.json({
      data: rows.map((b) => ({
        ...b,
        customerName: uMap.get(b.customerId)?.fullName || 'Rider',
        driverName: b.driverId ? uMap.get(b.driverId)?.fullName || 'Driver' : 'Unassigned',
      })),
    });
  } catch (err) {
    console.error('Admin bookings error:', err);
    res.status(500).json({ error: 'Unable to fetch bookings' });
  }
});

router.patch('/admin/bookings/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const [existing] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const [updated] = await db
      .update(bookings)
      .set({
        status: 'CANCELLED',
        cancellationReason: String((req.body && req.body.reason) || 'Cancelled by operations'),
        cancelledBy: 'admin',
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, id))
      .returning();

    if (existing.driverId) {
      await db
        .update(driverProfiles)
        .set({ availabilityStatus: 'Available', updatedAt: new Date() })
        .where(eq(driverProfiles.userId, existing.driverId));
    }

    await recordAuditLog(
      req.currentUser!.id,
      'ADMIN_CANCEL_BOOKING',
      'booking',
      updated.id,
      `Cancelled booking ${updated.bookingCode}`,
      req.ip
    );

    emitBookingUpdate(updated);
    res.json({ booking: updated });
  } catch (err) {
    console.error('Admin cancel booking error:', err);
    res.status(500).json({ error: 'Unable to cancel booking' });
  }
});

router.get('/admin/vehicles', async (_req, res) => {
  try {
    const allVehicles = await db.select().from(vehicles).orderBy(desc(vehicles.createdAt));
    const allProfiles = await db.select().from(driverProfiles);
    const driverUsers = await db.select().from(users).where(eq(users.role, 'driver'));

    const pMap = new Map(allProfiles.map((p) => [p.id, p]));
    const uMap = new Map(driverUsers.map((u) => [u.id, u]));

    res.json({
      data: allVehicles.map((v) => {
        const p = pMap.get(v.driverProfileId);
        const u = p ? uMap.get(p.userId) : null;
        return {
          ...v,
          driverName: u ? u.fullName : 'Driver',
          verificationStatus: p ? p.verificationStatus : 'pending',
        };
      }),
    });
  } catch (err) {
    console.error('Admin vehicles error:', err);
    res.status(500).json({ error: 'Unable to load vehicles' });
  }
});

router.get('/admin/payments', async (_req, res) => {
  try {
    const rows = await db.select().from(payments).orderBy(desc(payments.createdAt));
    res.json({ data: rows });
  } catch (err) {
    console.error('Admin payments error:', err);
    res.status(500).json({ error: 'Unable to load payments' });
  }
});

router.get('/admin/transactions', async (_req, res) => {
  try {
    const rows = await db.select().from(transactions).orderBy(desc(transactions.createdAt));
    res.json({ data: rows });
  } catch (err) {
    console.error('Admin transactions error:', err);
    res.status(500).json({ error: 'Unable to load transactions' });
  }
});

router.get('/admin/promotions', async (_req, res) => {
  try {
    const rows = await db.select().from(promotions).orderBy(desc(promotions.createdAt));
    res.json({ data: rows });
  } catch (err) {
    console.error('Admin promotions error:', err);
    res.status(500).json({ error: 'Unable to load promotions' });
  }
});

router.post('/admin/promotions', async (req: AuthRequest, res) => {
  try {
    const { code, title, description, discountPercent, maxDiscount } = req.body || {};
    if (!code || !title) {
      res.status(422).json({ error: 'Promo code and title are required' });
      return;
    }

    const [created] = await db
      .insert(promotions)
      .values({
        code: String(code).trim().toUpperCase(),
        title: String(title).trim(),
        description: String(description || '').trim(),
        discountPercent: Math.min(75, Math.max(1, Number(discountPercent) || 10)),
        maxDiscount: Math.max(1, Number(maxDiscount) || 10),
        isActive: true,
      })
      .returning();

    await recordAuditLog(
      req.currentUser!.id,
      'PROMOTION_CREATED',
      'promotion',
      created.id,
      `Created promo ${created.code} (${created.discountPercent}%)`,
      req.ip
    );

    res.status(201).json({ data: created });
  } catch (err) {
    console.error('Create promotion error:', err);
    res.status(500).json({ error: 'Unable to create promotion' });
  }
});

router.patch('/admin/promotions/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const [updated] = await db
      .update(promotions)
      .set({ isActive: Boolean(req.body && req.body.isActive) })
      .where(eq(promotions.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Promotion not found' });
      return;
    }
    res.json({ data: updated });
  } catch (err) {
    console.error('Toggle promotion error:', err);
    res.status(500).json({ error: 'Unable to update promotion' });
  }
});

router.get('/admin/reviews', async (_req, res) => {
  try {
    const rows = await db.select().from(ratings).orderBy(desc(ratings.createdAt));
    const allUsers = await db.select().from(users);
    const allBookings = await db.select().from(bookings);
    const uMap = new Map(allUsers.map((u) => [u.id, u]));
    const bMap = new Map(allBookings.map((b) => [b.id, b]));
    res.json({
      data: rows.map((r) => ({
        ...r,
        tags: parseRatingTags(r.tags),
        bookingCode: bMap.get(r.bookingId)?.bookingCode || `#${r.bookingId}`,
        customerName: uMap.get(r.customerId)?.fullName || 'Rider',
        driverName: uMap.get(r.driverId)?.fullName || 'Driver',
      })),
    });
  } catch (err) {
    console.error('Admin reviews error:', err);
    res.status(500).json({ error: 'Unable to load reviews' });
  }
});

router.get('/admin/notifications', async (_req, res) => {
  try {
    const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(60);
    res.json({ data: rows });
  } catch (err) {
    console.error('Admin notifications error:', err);
    res.status(500).json({ error: 'Unable to load notifications' });
  }
});

router.post('/admin/notifications/broadcast', async (req: AuthRequest, res) => {
  try {
    const { title, message, targetRole } = req.body || {};
    if (!title || !message) {
      res.status(422).json({ error: 'Title and message are required' });
      return;
    }

    const recipients =
      targetRole && ['customer', 'driver'].includes(targetRole)
        ? await db.select().from(users).where(eq(users.role, targetRole))
        : await db.select().from(users);

    const inserted = await db
      .insert(notifications)
      .values(
        recipients.map((u) => ({
          userId: u.id,
          title: String(title).trim(),
          message: String(message).trim(),
          type: 'system',
        }))
      )
      .returning();

    for (const n of inserted) {
      emitNotification(n.userId, n);
    }

    await recordAuditLog(
      req.currentUser!.id,
      'NOTIFICATION_BROADCAST',
      'notification',
      inserted.length,
      `Broadcasted "${title}" to ${inserted.length} users`,
      req.ip
    );

    res.status(201).json({ count: inserted.length });
  } catch (err) {
    console.error('Broadcast notification error:', err);
    res.status(500).json({ error: 'Unable to send broadcast' });
  }
});

router.get('/admin/reports/export', async (req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(bookings).orderBy(desc(bookings.createdAt));
    const header = 'Code,Status,Category,Pickup,Destination,Distance,FareEUR,PaymentMethod,PaymentStatus,CreatedAt';
    const lines = rows.map((b) =>
      [
        b.bookingCode,
        b.status,
        b.vehicleCategory,
        `"${b.pickupAddress.replace(/"/g, '""')}"`,
        `"${b.destinationAddress.replace(/"/g, '""')}"`,
        `"${b.distanceText}"`,
        Number(b.finalFare ?? b.estimatedFare ?? 0).toFixed(2),
        b.paymentMethod,
        b.paymentStatus,
        new Date(b.createdAt).toISOString(),
      ].join(',')
    );

    await recordAuditLog(
      req.currentUser!.id,
      'REPORT_EXPORTED',
      'report',
      'bookings_csv',
      `Exported ${rows.length} booking records`,
      req.ip
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="taxiapp-bookings-report.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    console.error('Export report error:', err);
    res.status(500).json({ error: 'Unable to export CSV report' });
  }
});

router.get('/admin/sos-alerts', async (_req, res) => {
  try {
    const alerts = await db.select().from(sosAlerts).orderBy(desc(sosAlerts.createdAt)).limit(50);
    const allUsers = await db.select().from(users);
    const allBookings = await db.select().from(bookings);
    const allVehicles = await db.select().from(vehicles);
    const uMap = new Map(allUsers.map((u) => [u.id, u]));
    const bMap = new Map(allBookings.map((b) => [b.id, b]));
    const vMap = new Map(allVehicles.map((v) => [v.id, v]));

    res.json({
      data: alerts.map((a) => {
        const u = uMap.get(a.userId);
        const b = bMap.get(a.bookingId);
        const rider = b ? uMap.get(b.customerId) : null;
        const driver = b && b.driverId ? uMap.get(b.driverId) : null;
        const vehicle = b && b.vehicleId ? vMap.get(b.vehicleId) : null;
        return {
          ...a,
          userName: u ? u.fullName : 'User',
          userPhone: u ? u.mobileNumber : '',
          bookingCode: b ? b.bookingCode : `#${a.bookingId}`,
          bookingStatus: b ? b.status : 'UNKNOWN',
          pickupAddress: b ? b.pickupAddress : '',
          pickupLat: b ? b.pickupLat : a.latitude,
          pickupLng: b ? b.pickupLng : a.longitude,
          destinationAddress: b ? b.destinationAddress : '',
          destinationLat: b ? b.destinationLat : a.latitude,
          destinationLng: b ? b.destinationLng : a.longitude,
          riderName: rider ? rider.fullName : 'Rider',
          riderPhone: rider ? rider.mobileNumber : '',
          driverName: driver ? driver.fullName : 'Unassigned',
          driverPhone: driver ? driver.mobileNumber : '',
          vehicleInfo: vehicle
            ? `${vehicle.color} ${vehicle.make} ${vehicle.model} (${vehicle.plateNumber})`
            : 'Fleet Vehicle',
        };
      }),
    });
  } catch (err) {
    console.error('Admin SOS alerts error:', err);
    res.status(500).json({ error: 'Unable to load SOS alerts' });
  }
});

router.post('/admin/sos-alerts/:id/resolve', async (req: AuthRequest, res) => {
  try {
    const alertId = Number(req.params['id']);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      res.status(400).json({ error: 'Valid SOS alert ID is required' });
      return;
    }

    const [existing] = await db.select().from(sosAlerts).where(eq(sosAlerts.id, alertId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'SOS alert not found' });
      return;
    }

    const requestedStatus = String((req.body && req.body.status) || 'RESOLVED').toUpperCase();
    const nextStatus = requestedStatus === 'FALSE_ALARM' ? 'FALSE_ALARM' : 'RESOLVED';
    const resolutionNotes = String((req.body && req.body.notes) || '').trim();

    const [updated] = await db
      .update(sosAlerts)
      .set({
        status: nextStatus,
        notes: resolutionNotes
          ? `${existing.notes ? `${existing.notes} | ` : ''}[Ops] ${resolutionNotes}`
          : existing.notes,
        resolvedAt: new Date(),
      })
      .where(eq(sosAlerts.id, alertId))
      .returning();

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, existing.bookingId)).limit(1);

    const [notif] = await db
      .insert(notifications)
      .values({
        userId: existing.userId,
        bookingId: existing.bookingId,
        title: `SOS Incident ${nextStatus === 'FALSE_ALARM' ? 'Closed (False Alarm)' : 'Resolved'}`,
        message: resolutionNotes
          ? `Operations closed SOS alert for ${booking ? booking.bookingCode : `#${existing.bookingId}`}: ${resolutionNotes}`
          : `Operations safety team confirmed SOS alert for ${booking ? booking.bookingCode : `#${existing.bookingId}`} is resolved.`,
        type: 'system',
      })
      .returning();
    if (notif) {
      emitNotification(existing.userId, notif);
    }

    await recordAuditLog(
      req.currentUser!.id,
      'ADMIN_SOS_RESOLVED',
      'sos_alert',
      alertId,
      `SOS alert #${alertId} marked ${nextStatus} by ${req.currentUser!.fullName}${resolutionNotes ? ` (${resolutionNotes})` : ''}`,
      req.ip
    );

    emitSosAlert({
      bookingId: existing.bookingId,
      alertId: updated.id,
      userId: existing.userId,
      role: existing.role,
      bookingCode: booking ? booking.bookingCode : `#${existing.bookingId}`,
      latitude: existing.latitude,
      longitude: existing.longitude,
      address: existing.currentAddress || '',
      status: nextStatus,
      triggeredAt: existing.createdAt.toISOString(),
    });

    res.json({ status: 'ok', data: updated });
  } catch (err) {
    console.error('Admin resolve SOS error:', err);
    res.status(500).json({ error: 'Unable to resolve SOS alert' });
  }
});

router.get('/admin/audit-logs', async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80);
    res.json({ data: rows });
  } catch (err) {
    console.error('Admin audit logs error:', err);
    res.status(500).json({ error: 'Unable to load audit logs' });
  }
});

router.get('/admin/settings', (_req, res) => {
  res.json({
    platformCommissionPercent: 15,
    driverPayoutPercent: 85,
    integrations: {
      cloudSql: 'connected',
      firebaseAuth: 'configured',
      googleMaps: Boolean(process.env['VITE_GOOGLE_MAPS_API_KEY']),
      stripePayments: Boolean(process.env['STRIPE_SECRET_KEY']),
      fcmPush: Boolean(process.env['FCM_SERVER_KEY']),
    },
  });
});

export default router;
