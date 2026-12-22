import { createApp } from './app';
import { env } from './config/env';
import { initFirebase } from './config/firebase';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { ensureUploadRoot } from './config/storage';

async function bootstrap() {
  ensureUploadRoot();
  initFirebase();

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info(`Selva Education Centre API listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async () => {
    logger.info('Shutting down server gracefully...');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', { err });
  process.exit(1);
});
