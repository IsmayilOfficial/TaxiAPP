import crypto from 'crypto';
import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { notifications, payments, transactions, users } from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { emitNotification } from '../services/realtime.ts';

const router = express.Router();

router.patch('/add_to_customer_wallet', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.currentUser!.role !== 'customer') {
      res.status(403).json({
        status: 'forbidden',
        message: 'You must register as a customer to top up your rider wallet',
      });
      return;
    }

    const moneyParams = (req.body && req.body.wallet) || req.body || {};
    const amount = Number(moneyParams.amount || 0);
    if (Number.isNaN(amount) || amount <= 0 || amount > 500) {
      res.status(422).json({ error: 'Top-up amount must be between €1.00 and €500.00' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [u] = await tx
        .select()
        .from(users)
        .where(eq(users.id, req.currentUser!.id))
        .limit(1);
      if (!u) throw new Error('User not found');

      const newBalance = Number((u.walletBalance + amount).toFixed(2));
      const [saved] = await tx
        .update(users)
        .set({ walletBalance: newBalance, updatedAt: new Date() })
        .where(eq(users.id, u.id))
        .returning();

      await tx.insert(transactions).values({
        userId: u.id,
        type: 'wallet_topup',
        amount,
        platformCommission: 0,
        driverPayout: 0,
        description: `Wallet credit top-up (€${amount.toFixed(2)})`,
      });

      const [notif] = await tx
        .insert(notifications)
        .values({
          userId: u.id,
          title: 'Wallet Credited',
          message: `€${amount.toFixed(2)} added to your wallet. New balance: €${newBalance.toFixed(2)}.`,
          type: 'payment',
        })
        .returning();

      return { walletBalance: newBalance, saved, notif };
    });

    emitNotification(req.currentUser!.id, updated.notif);

    res.json({
      message: `You have: ${updated.walletBalance}`,
      walletBalance: updated.walletBalance,
    });
  } catch (err) {
    console.error('Wallet top-up error:', err);
    res.status(500).json({ error: 'Unable to process wallet top-up' });
  }
});

router.get('/payments/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.currentUser!.id;
    const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const userPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.userId, userId))
      .orderBy(desc(payments.createdAt))
      .limit(20);
    const userTransactions = await db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.createdAt))
      .limit(20);

    res.json({
      walletBalance: u ? u.walletBalance : req.currentUser!.walletBalance,
      methods: [
        {
          id: 'wallet',
          label: 'TAXIAPP Wallet',
          status: 'active',
          description: 'Instant settlement from your prepaid account balance.',
        },
        {
          id: 'cash',
          label: 'Cash to Driver',
          status: 'active',
          description: 'Pay directly to your driver at trip completion.',
        },
        {
          id: 'card',
          label: 'Credit / Debit Card',
          status: process.env['STRIPE_SECRET_KEY'] ? 'active' : 'unconfigured',
          description: process.env['STRIPE_SECRET_KEY']
            ? 'Live card processing enabled.'
            : 'External Stripe gateway is not configured in this environment; card rides record pending ledger authorization.',
        },
      ],
      payments: userPayments,
      transactions: userTransactions,
    });
  } catch (err) {
    console.error('Payment summary error:', err);
    res.status(500).json({ error: 'Unable to load payment summary' });
  }
});

router.post('/payments/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const secret = process.env['STRIPE_WEBHOOK_SECRET'];
  if (!secret) {
    res.status(501).json({
      error: 'External payment webhook secret (STRIPE_WEBHOOK_SECRET) is not configured.',
    });
    return;
  }

  const sig = String(req.headers['stripe-signature'] || '');
  if (!sig) {
    res.status(400).json({ error: 'Missing webhook signature header' });
    return;
  }

  const parts = sig.split(',').reduce<Record<string, string>>((acc, item) => {
    const [k, v] = item.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});

  const timestamp = parts['t'];
  const signature = parts['v1'];
  if (!timestamp || !signature) {
    res.status(400).json({ error: 'Malformed webhook signature header' });
    return;
  }

  const rawPayload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawPayload}`)
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  res.json({ received: true });
});

export default router;
