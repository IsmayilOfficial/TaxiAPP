import crypto from 'crypto';
import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { notifications, payments, transactions, users } from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { emitNotification } from '../services/realtime.ts';

const router = express.Router();

router.patch('/add_to_customer_wallet', requireAuth, (_req: AuthRequest, res) => {
  res.status(501).json({
    error: 'Wallet top-ups are temporarily disabled until a verified payment-provider flow is configured.',
    code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
  });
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
  if (!timestamp || !signature || !/^\\d+$/.test(timestamp)) {
    res.status(400).json({ error: 'Malformed webhook signature header' });
    return;
  }
  const webhookAgeSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(webhookAgeSeconds) || webhookAgeSeconds > 300) {
    res.status(400).json({ error: 'Webhook signature timestamp is outside the allowed tolerance' });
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

  // Signature verification alone is not settlement. Do not acknowledge an event
  // as processed until its type, amount, currency, ownership and idempotency
  // have been reconciled against a persisted payment record.
  res.status(501).json({
    error: 'Webhook signature verified, but payment-event reconciliation is not configured.',
    code: 'PAYMENT_RECONCILIATION_NOT_CONFIGURED',
  });
});

export default router;
