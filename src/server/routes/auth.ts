import express from 'express';
import bcrypt from 'bcryptjs';
import { count, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { driverProfiles, notifications, users, vehicles } from '../../db/schema.ts';
import {
  authLimiter,
  getJwtSecret,
  recordAuditLog,
  requireAuth,
  signAppToken,
  verifyBearerToken,
  type AuthRequest,
} from '../middleware/auth.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';

const router = express.Router();

function serializeUser(u: typeof users.$inferSelect, driverProfile?: typeof driverProfiles.$inferSelect | null) {
  return {
    id: u.id,
    uid: u.uid,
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
    privacyShareLocation: u.privacyShareLocation,
    notificationsEnabled: u.notificationsEnabled,
    status: driverProfile ? driverProfile.availabilityStatus : undefined,
    verificationStatus: driverProfile ? driverProfile.verificationStatus : undefined,
  };
}

router.post('/sign_up', authLimiter, async (req, res) => {
  try {
    const userParams = req.body && req.body.user ? req.body.user : req.body || {};
    const email = String(userParams.email || '').trim().toLowerCase();
    const password = String(userParams.password || '');
    const passwordConfirmation = userParams.password_confirmation;

    if (!email || !password || password.length < 6) {
      res.status(422).json({ error: 'Valid email and password (minimum 6 characters) are required' });
      return;
    }

    if (passwordConfirmation !== undefined && password !== passwordConfirmation) {
      res.status(422).json({ error: 'Passwords do not match' });
      return;
    }

    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      res.status(422).json({ error: 'Email is already registered' });
      return;
    }

    // Public sign-up may only create customer (1) or driver (2)
    const requestedRoleId = Number(userParams.role_id) === 2 ? 2 : 1;
    const roleName = requestedRoleId === 2 ? 'driver' : 'customer';
    const initialWallet = requestedRoleId === 1 ? 25.0 : 0.0;
    const passwordHash = bcrypt.hashSync(password, 10);

    const created = await db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({
          email,
          passwordHash,
          fullName: String(userParams.full_name || userParams.fullName || 'User').trim(),
          mobileNumber: String(userParams.mobile_number || userParams.mobileNumber || '').trim(),
          roleId: requestedRoleId,
          role: roleName,
          walletBalance: initialWallet,
          avatarUrl: '/images/driver_avatar_portrait_1797065439892.jpg',
        })
        .returning();

      let profile: typeof driverProfiles.$inferSelect | null = null;
      if (requestedRoleId === 2) {
        const [dp] = await tx
          .insert(driverProfiles)
          .values({
            userId: newUser.id,
            licenseNumber: String(userParams.license_number || `EST-${1000 + newUser.id}`),
            verificationStatus: 'pending',
            availabilityStatus: 'Available',
            latitude: 58.378,
            longitude: 26.729,
          })
          .returning();
        profile = dp;

        await tx.insert(vehicles).values({
          driverProfileId: dp.id,
          make: String(userParams.vehicle_make || 'Škoda'),
          model: String(userParams.vehicle_model || 'Enyaq iV'),
          year: Number(userParams.vehicle_year) || 2024,
          color: String(userParams.vehicle_color || 'Obsidian Black'),
          plateNumber: String(userParams.plate_number || `TXT ${100 + newUser.id}`).toUpperCase(),
          category: ['Economy', 'Comfort', 'Business', 'Premium', 'XL'].includes(userParams.vehicle_category)
            ? userParams.vehicle_category
            : 'Economy',
          capacity: userParams.vehicle_category === 'XL' ? 6 : 4,
          isActive: true,
        });
      }

      await tx.insert(notifications).values({
        userId: newUser.id,
        title: requestedRoleId === 2 ? 'Driver Application Received' : 'Welcome to TAXIAPP',
        message:
          requestedRoleId === 2
            ? 'Your driver profile is active in queue and awaiting verification review.'
            : 'Your rider wallet is ready with €25.00 starter credit.',
        type: 'system',
      });

      return { newUser, profile };
    });

    const token = signAppToken(created.newUser);
    res.status(200).json({
      jwt: token,
      user: serializeUser(created.newUser, created.profile),
    });
  } catch (err) {
    console.error('Sign-up failed:', err);
    res.status(500).json({ error: 'Unable to complete registration' });
  }
});

router.post('/users', (req, res, next) => {
  req.url = '/sign_up';
  next();
});

router.post('/sign_in', authLimiter, async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const password = String((req.body && req.body.password) || '');

    if (!email || !password) {
      res.status(401).json({ error: 'Email and password are required' });
      return;
    }

    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = rows[0];
    if (!user || !user.passwordHash || !bcrypt.compareSync(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    let profile: typeof driverProfiles.$inferSelect | null = null;
    if (user.role === 'driver') {
      const pRows = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);
      profile = pRows[0] || null;
    }

    const token = signAppToken(user);
    const serialized = serializeUser(user, profile);
    res.status(200).json({
      loggedin_user: {
        jwt: token,
        ...serialized,
      },
      user: serialized,
    });
  } catch (err) {
    console.error('Sign-in failed:', err);
    res.status(500).json({ error: 'Sign-in service unavailable' });
  }
});

router.post('/auth/firebase-sync', authLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Firebase ID token required' });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    const user = await verifyBearerToken(match[1].trim());
    if (!user) {
      res.status(401).json({ error: 'Unable to verify Firebase account' });
      return;
    }

    let profile: typeof driverProfiles.$inferSelect | null = null;
    if (user.role === 'driver') {
      const pRows = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);
      profile = pRows[0] || null;
    }

    const serialized = serializeUser(user as typeof users.$inferSelect, profile);
    res.json({
      uid: decoded.uid,
      user: serialized,
      jwt: match[1].trim(),
    });
  } catch (err) {
    console.error('Firebase sync failed:', err);
    res.status(401).json({ error: 'Firebase verification failed' });
  }
});

router.get('/auth/admin-status', async (_req, res) => {
  try {
    const [{ total }] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    res.json({
      adminExists: Number(total) > 0,
      passcodeConfigured: Boolean(process.env['ADMIN_PASSCODE']),
    });
  } catch (err) {
    console.error('Admin status check error:', err);
    res.status(500).json({ error: 'Unable to check admin status' });
  }
});

router.post('/auth/claim-admin', authLimiter, async (req: AuthRequest, res) => {
  try {
    const { email, password, fullName, passcode } = req.body || {};
    const [{ total }] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    const adminExists = Number(total) > 0;
    const configuredPasscode = process.env['ADMIN_PASSCODE'] || '';

    if (adminExists) {
      if (!configuredPasscode || passcode !== configuredPasscode) {
        res.status(403).json({
          error: 'An administrator account already exists. Sign in with your admin credentials.',
        });
        return;
      }
    } else if (configuredPasscode && passcode !== configuredPasscode) {
      res.status(403).json({ error: 'Invalid administrator setup passcode' });
      return;
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    if (!normalizedEmail || rawPassword.length < 8) {
      res.status(422).json({ error: 'Admin email and a strong password (min 8 chars) are required' });
      return;
    }

    const passwordHash = bcrypt.hashSync(rawPassword, 10);
    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

    let adminUser: typeof users.$inferSelect;
    if (existing[0]) {
      const [updated] = await db
        .update(users)
        .set({
          roleId: 3,
          role: 'admin',
          passwordHash,
          fullName: String(fullName || existing[0].fullName),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      adminUser = updated;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash,
          fullName: String(fullName || 'Fleet Administrator').trim(),
          mobileNumber: '+372 555 0001',
          roleId: 3,
          role: 'admin',
          walletBalance: 0,
        })
        .returning();
      adminUser = inserted;
    }

    await recordAuditLog(
      adminUser.id,
      'ADMIN_CLAIMED',
      'user',
      adminUser.id,
      `Administrator access initialized for ${adminUser.email}`,
      req.ip
    );

    const token = signAppToken(adminUser);
    res.json({
      jwt: token,
      user: serializeUser(adminUser),
    });
  } catch (err) {
    console.error('Claim admin failed:', err);
    res.status(500).json({ error: 'Unable to initialize administrator account' });
  }
});

router.delete('/logout', (_req, res) => {
  res.status(200).json({ log_out: 'You are logout successfully' });
});

router.get('/auth/session', requireAuth, async (req: AuthRequest, res) => {
  const user = req.currentUser!;
  let profile: typeof driverProfiles.$inferSelect | null = null;
  if (user.role === 'driver') {
    const pRows = await db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, user.id))
      .limit(1);
    profile = pRows[0] || null;
  }
  res.json({ user: serializeUser(user as typeof users.$inferSelect, profile), secretReady: Boolean(getJwtSecret()) });
});

export default router;
