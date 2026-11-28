import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { databaseState } from './config/db.js';
import { aiProviderMode } from './config/env.js';
import { sendSuccess } from './utils/apiResponse.js';

export const createApp = () => {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  const allowedOrigins = new Set([env.clientUrl, ...env.extraOrigins]);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalised = origin.replace(/\/$/, '');
        if (allowedOrigins.has(normalised)) return callback(null, true);
        if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(normalised) && !env.isProduction) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'If-Match'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  if (!env.isTest) {
    app.use(morgan(env.isProduction ? 'combined' : 'dev', { skip: (req) => req.path === '/api/health' }));
  }

  app.get('/api/health', (_req, res) =>
    sendSuccess(res, {
      data: {
        status: 'ok',
        database: databaseState(),
        aiProvider: aiProviderMode(),
        environment: env.nodeEnv,
        uptime: Math.round(process.uptime()),
      },
    })
  );

  app.use('/api', apiLimiter, routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
};
