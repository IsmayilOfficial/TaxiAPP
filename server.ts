import 'dotenv/config';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { apiLimiter } from './src/server/middleware/auth.ts';
import chatRoutes from './src/server/routes/chat.ts';
import promotionsRoutes from './src/server/routes/promotions.ts';
import adminRoutes from './src/server/routes/admin.ts';
import authRoutes from './src/server/routes/auth.ts';
import bookingRoutes from './src/server/routes/bookings.ts';
import driverRoutes from './src/server/routes/drivers.ts';
import mapsRoutes from './src/server/routes/maps.ts';
import notificationRoutes from './src/server/routes/notifications.ts';
import paymentRoutes from './src/server/routes/payments.ts';
import userRoutes from './src/server/routes/users.ts';
import { initRealtime } from './src/server/services/realtime.ts';
import { ensureSeeded } from './src/server/services/seed.ts';
import { isAllowedOrigin } from './src/server/utils/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT']) || 3000;
const HOST = '0.0.0.0';

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS'));
      }
    },
    credentials: true,
  })
);

// Keep raw body support for payment webhook before json parser for standard routes
app.use((req, res, next) => {
  if (req.originalUrl === '/api/v1/payments/webhook') {
    next();
  } else {
    express.json({ limit: '1mb' })(req, res, next);
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'taxiapp-api' });
});

const apiRouter = express.Router();
apiRouter.use(apiLimiter);
apiRouter.use(async (_req, _res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (err) {
    next(err);
  }
});

apiRouter.use(authRoutes);
apiRouter.use(userRoutes);
apiRouter.use(driverRoutes);
apiRouter.use(bookingRoutes);
apiRouter.use(paymentRoutes);
apiRouter.use(notificationRoutes);
apiRouter.use(mapsRoutes);
apiRouter.use(adminRoutes);
apiRouter.use(chatRoutes);
apiRouter.use(promotionsRoutes);


app.use('/api/v1', apiRouter);

const distDir = path.join(__dirname, 'takso-web', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.status(503).send('Frontend build not found. Run `npm run build` first.');
  });
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const httpServer = http.createServer(app);
initRealtime(httpServer);

httpServer.listen(PORT, HOST, () => {
  console.log(`TAXIAPP Next-Gen server listening at http://${HOST}:${PORT}`);
});
