import express from 'express';
import { eq, and } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { promotions } from '../../db/schema.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = express.Router();

router.get('/promotions', requireAuth, async (_req, res) => {
  try {
    const list = await db.select().from(promotions).where(eq(promotions.isActive, true));
    res.json({ data: list });
  } catch (err) {
    console.error('Fetch promotions error:', err);
    res.status(500).json({ error: 'Unable to fetch promotions' });
  }
});

router.post('/promotions/validate', requireAuth, async (req, res) => {
  try {
    const { code, fare } = req.body || {};
    const promoCode = String(code || '').trim().toUpperCase();
    const baseFare = Number(fare) || 5.0;

    if (!promoCode) {
      res.status(400).json({ error: 'Promo code is required' });
      return;
    }

    const rows = await db.select().from(promotions).where(and(eq(promotions.code, promoCode), eq(promotions.isActive, true))).limit(1);
    const promo = rows[0];

    if (!promo) {
      res.status(404).json({ error: 'Invalid or expired promotion code' });
      return;
    }

    const rawDiscount = (baseFare * promo.discountPercent) / 100;
    const discountAmount = Math.min(rawDiscount, promo.maxDiscount);
    const finalFare = Math.max(0.5, Number((baseFare - discountAmount).toFixed(2)));

    res.json({
      valid: true,
      promo: {
        code: promo.code,
        title: promo.title,
        discountPercent: promo.discountPercent,
        maxDiscount: promo.maxDiscount,
      },
      discountAmount: Number(discountAmount.toFixed(2)),
      finalFare,
    });
  } catch (err) {
    console.error('Validate promo error:', err);
    res.status(500).json({ error: 'Unable to validate promotion' });
  }
});

export default router;
