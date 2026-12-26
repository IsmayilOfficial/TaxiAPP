import express from 'express';
import bcrypt from 'bcryptjs';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  bookings,
  driverProfiles,
  emergencyContacts,
  notifications,
  promotions,
  savedLocations,
  transactions,
  users,
} from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { sanitizeImageUrl } from '../utils/security.ts';
import { hydrateBookings } from './bookings.ts';

const router = express.Router();

router.get('/my_users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    let profile: typeof driverProfiles.$inferSelect | null = null;
    if (u.role === 'driver') {
      const pRows = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, u.id))
        .limit(1);
      profile = pRows[0] || null;
    }

    res.json({
      id: u.id,
      email: u.email,
      full_name: u.fullName,
      fullName: u.fullName,
      mobile_number: u.mobileNumber,
      mobileNumber: u.mobileNumber,
      avatar_url: u.avatarUrl || '',
      avatarUrl: u.avatarUrl || '',
      role_id: u.roleId,
      roleId: u.roleId,
      role: u.role,
      wallet: u.walletBalance,
      walletBalance: u.walletBalance,
      customerAverageRating: u.customerAverageRating,
      customerRatingCount: u.customerRatingCount,
      privacyShareLocation: u.privacyShareLocation,
      notificationsEnabled: u.notificationsEnabled,
      driverProfile: profile,
    });
  } catch (err) {
    console.error('Fetch current user error:', err);
    res.status(500).json({ error: 'Unable to fetch user profile' });
  }
});

router.get('/users/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    const userBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.customerId, u.id))
      .orderBy(desc(bookings.createdAt))
      .limit(20);

    const activeStatuses = [
      'REQUESTED',
      'MATCHING',
      'ACCEPTED',
      'DRIVER_ARRIVING',
      'DRIVER_ARRIVED',
      'IN_PROGRESS',
    ];
    const activeRideRaw = userBookings.find((b) => activeStatuses.includes(b.status)) || null;
    const recentRaw = userBookings.slice(0, 5);
    const hydratedSlice = await hydrateBookings(
      activeRideRaw && !recentRaw.some((b) => b.id === activeRideRaw.id)
        ? [activeRideRaw, ...recentRaw]
        : recentRaw
    );
    const hydratedMap = new Map(hydratedSlice.map((b) => [b.id, b]));
    const activeRide = activeRideRaw ? hydratedMap.get(activeRideRaw.id) || activeRideRaw : null;
    const recentTrips = recentRaw.map((b) => hydratedMap.get(b.id) || b);

    const locations = await db
      .select()
      .from(savedLocations)
      .where(eq(savedLocations.userId, u.id))
      .orderBy(desc(savedLocations.createdAt));

    const activePromos = await db
      .select()
      .from(promotions)
      .where(eq(promotions.isActive, true))
      .orderBy(desc(promotions.discountPercent));

    const unreadList = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, u.id), eq(notifications.isRead, false)));

    const completedTrips = userBookings.filter((b) => b.status === 'COMPLETED');
    const totalSpent = Number(
      completedTrips.reduce((sum, b) => sum + Number(b.finalFare ?? b.estimatedFare ?? 0), 0).toFixed(2)
    );
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthSpent = Number(
      completedTrips
        .filter((b) => new Date(b.createdAt) >= monthStart)
        .reduce((sum, b) => sum + Number(b.finalFare ?? b.estimatedFare ?? 0), 0)
        .toFixed(2)
    );

    // Derive favorite destinations by frequency
    const destFreq = new Map<string, { address: string; lat: number; lng: number; count: number }>();
    for (const b of userBookings) {
      const key = b.destinationAddress;
      const existing = destFreq.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        destFreq.set(key, {
          address: b.destinationAddress,
          lat: b.destinationLat,
          lng: b.destinationLng,
          count: 1,
        });
      }
    }
    const favoriteDestinations = Array.from(destFreq.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const userTx = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, u.id), ne(transactions.type, 'driver_earning')))
      .orderBy(desc(transactions.createdAt))
      .limit(8);

    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        mobileNumber: u.mobileNumber,
        avatarUrl: u.avatarUrl,
        walletBalance: u.walletBalance,
        customerAverageRating: u.customerAverageRating,
        customerRatingCount: u.customerRatingCount,
        role: u.role,
      },
      activeRide,
      recentTrips,
      savedLocations: locations,
      favoriteDestinations,
      promotions: activePromos,
      unreadNotifications: unreadList.length,
      spending: {
        totalSpent,
        monthSpent,
        completedCount: completedTrips.length,
        walletBalance: u.walletBalance,
        recentTransactions: userTx,
      },
    });
  } catch (err) {
    console.error('Customer dashboard error:', err);
    res.status(500).json({ error: 'Unable to load dashboard' });
  }
});

router.patch('/users/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.currentUser!;
    const {
      fullName,
      full_name,
      mobileNumber,
      mobile_number,
      avatarUrl,
      avatar_url,
      privacyShareLocation,
      notificationsEnabled,
    } = req.body || {};

    const rawAvatar = avatarUrl !== undefined ? avatarUrl : avatar_url;
    let nextAvatarUrl = u.avatarUrl;
    if (rawAvatar !== undefined) {
      const check = sanitizeImageUrl(rawAvatar);
      if (!check.valid) {
        res.status(422).json({ error: 'Avatar URL must be a valid http(s) URL or local /images path' });
        return;
      }
      nextAvatarUrl = check.value;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName:
          fullName !== undefined
            ? String(fullName).trim()
            : full_name !== undefined
              ? String(full_name).trim()
              : u.fullName,
        mobileNumber:
          mobileNumber !== undefined
            ? String(mobileNumber).trim()
            : mobile_number !== undefined
              ? String(mobile_number).trim()
              : u.mobileNumber,
        avatarUrl: nextAvatarUrl,
        privacyShareLocation:
          privacyShareLocation !== undefined ? Boolean(privacyShareLocation) : u.privacyShareLocation,
        notificationsEnabled:
          notificationsEnabled !== undefined ? Boolean(notificationsEnabled) : u.notificationsEnabled,
        updatedAt: new Date(),
      })
      .where(eq(users.id, u.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        full_name: updated.fullName,
        mobileNumber: updated.mobileNumber,
        mobile_number: updated.mobileNumber,
        avatarUrl: updated.avatarUrl,
        role: updated.role,
        roleId: updated.roleId,
        role_id: updated.roleId,
        walletBalance: updated.walletBalance,
        wallet: updated.walletBalance,
        privacyShareLocation: updated.privacyShareLocation,
        notificationsEnabled: updated.notificationsEnabled,
      },
    });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Unable to update profile' });
  }
});

router.patch('/users/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 6) {
      res.status(422).json({ error: 'New password must be at least 6 characters' });
      return;
    }

    const rows = await db.select().from(users).where(eq(users.id, req.currentUser!.id)).limit(1);
    const dbUser = rows[0];
    if (!dbUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (dbUser.passwordHash) {
      if (!currentPassword || !bcrypt.compareSync(String(currentPassword), dbUser.passwordHash)) {
        res.status(403).json({ error: 'Current password is incorrect' });
        return;
      }
    }

    const passwordHash = bcrypt.hashSync(String(newPassword), 10);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, dbUser.id));

    res.json({ status: 'ok', message: 'Password updated successfully' });
  } catch (err) {
    console.error('Password update failed:', err);
    res.status(500).json({ error: 'Unable to update password' });
  }
});

router.get('/users/saved-locations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const locations = await db
      .select()
      .from(savedLocations)
      .where(eq(savedLocations.userId, req.currentUser!.id))
      .orderBy(desc(savedLocations.createdAt));
    res.json({ data: locations });
  } catch (err) {
    console.error('Get saved locations failed:', err);
    res.status(500).json({ error: 'Unable to fetch saved locations' });
  }
});

router.post('/users/saved-locations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { label, address, lat, lng } = req.body || {};
    if (!label || !address) {
      res.status(422).json({ error: 'Label and address are required' });
      return;
    }
    const [inserted] = await db
      .insert(savedLocations)
      .values({
        userId: req.currentUser!.id,
        label: String(label).trim(),
        address: String(address).trim(),
        lat: Number(lat) || 58.378,
        lng: Number(lng) || 26.729,
      })
      .returning();
    res.status(201).json({ data: inserted });
  } catch (err) {
    console.error('Create saved location failed:', err);
    res.status(500).json({ error: 'Unable to save location' });
  }
});

router.delete('/users/saved-locations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    await db
      .delete(savedLocations)
      .where(and(eq(savedLocations.id, id), eq(savedLocations.userId, req.currentUser!.id)));
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('Delete saved location failed:', err);
    res.status(500).json({ error: 'Unable to delete saved location' });
  }
});

router.get('/users/emergency-contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const contacts = await db
      .select()
      .from(emergencyContacts)
      .where(eq(emergencyContacts.userId, req.currentUser!.id))
      .orderBy(desc(emergencyContacts.createdAt));
    res.json({ data: contacts });
  } catch (err) {
    console.error('Get emergency contacts error:', err);
    res.status(500).json({ error: 'Unable to fetch emergency contacts' });
  }
});

router.post('/users/emergency-contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { name, phone, relationship, notifyOnSos } = req.body || {};
    const trimmedName = String(name || '').trim().slice(0, 80);
    const trimmedPhone = String(phone || '').trim().slice(0, 30);
    const trimmedRel = String(relationship || 'Family').trim().slice(0, 50);

    if (!trimmedName || !trimmedPhone) {
      res.status(422).json({ error: 'Contact name and valid phone number are required' });
      return;
    }

    const [inserted] = await db
      .insert(emergencyContacts)
      .values({
        userId: req.currentUser!.id,
        name: trimmedName,
        phone: trimmedPhone,
        relationship: trimmedRel || 'Family',
        notifyOnSos: notifyOnSos !== false,
      })
      .returning();

    res.status(201).json({ data: inserted });
  } catch (err) {
    console.error('Add emergency contact error:', err);
    res.status(500).json({ error: 'Unable to save emergency contact' });
  }
});

router.delete('/users/emergency-contacts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid contact ID' });
      return;
    }

    const [deleted] = await db
      .delete(emergencyContacts)
      .where(and(eq(emergencyContacts.id, id), eq(emergencyContacts.userId, req.currentUser!.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Emergency contact not found' });
      return;
    }

    res.json({ status: 'ok', message: 'Emergency contact removed' });
  } catch (err) {
    console.error('Delete emergency contact error:', err);
    res.status(500).json({ error: 'Unable to remove emergency contact' });
  }
});

router.get('/promotions', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(promotions)
      .where(eq(promotions.isActive, true))
      .orderBy(desc(promotions.discountPercent));
    res.json({ data: rows });
  } catch (err) {
    console.error('Fetch promotions error:', err);
    res.status(500).json({ error: 'Unable to fetch promotions' });
  }
});

export default router;
