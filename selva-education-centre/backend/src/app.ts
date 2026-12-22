import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { buildOpenApiDocument } from './config/openapi';
import { prisma } from './config/prisma';
import { apiRateLimiter } from './middleware/rateLimit';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { AppError, sendSuccess } from './utils/apiResponse';

import authRoutes from './modules/auth/auth.routes';
import usersRoutes from './modules/users/users.routes';
import academicsRoutes from './modules/academics/academics.routes';
import contentRoutes from './modules/content/content.routes';
import assignmentsRoutes from './modules/assignments/assignments.routes';
import examsRoutes from './modules/exams/exams.routes';
import assessmentsRoutes from './modules/assessments/assessments.routes';
import filesRoutes from './modules/storage/files.routes';
import reportsRoutes from './modules/reports/reports.routes';
import profileRoutes from './modules/profile/profile.routes';
import lessonsRoutes from './modules/lessons/lessons.routes';
import operationsRoutes from './modules/operations/operations.routes';

export function createApp() {
  const app = express();

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (env.NODE_ENV !== 'test') {
    app.use(morgan('short'));
  }

  app.use('/api', apiRateLimiter);

  app.get('/api/v1/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: 'Selva Education Centre API',
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  app.get('/api/v1/health/ready', async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      sendSuccess(res, {
        status: 'ready',
        service: 'Selva Education Centre API',
        db: 'connected',
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database is not reachable.',
          ...(req.requestId ? { requestId: req.requestId } : {}),
        },
      });
    }
  });

  const docsEnabled = env.ENABLE_API_DOCS ?? env.NODE_ENV !== 'production';
  if (docsEnabled) {
    const openApiDocument = buildOpenApiDocument();
    app.get('/api/v1/docs/openapi.json', (_req, res) => {
      res.json(openApiDocument);
    });
    app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', usersRoutes);
  app.use('/api/v1/academics', academicsRoutes);
  app.use('/api/v1/content', contentRoutes);
  app.use('/api/v1/assignments', assignmentsRoutes);
  app.use('/api/v1/exams', examsRoutes);
  app.use('/api/v1/assessments', assessmentsRoutes);
  app.use('/api/v1/files', filesRoutes);
  app.use('/api/v1/reports', reportsRoutes);
  app.use('/api/v1/profile', profileRoutes);
  app.use('/api/v1/lessons', lessonsRoutes);
  app.use('/api/v1', operationsRoutes);

  app.use((_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'API endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
