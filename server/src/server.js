import { createApp } from './app.js';
import { connectDatabase, ensureIndexes, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { logger, setLogLevel } from './utils/logger.js';
import { ensureStorage } from './utils/fileStorage.js';
import { startDocumentDeletionWorker } from './services/documents/documentDeletion.js';

setLogLevel(env.logLevel);

const start = async () => {
  try {
    await connectDatabase();
    await ensureIndexes();
    await ensureStorage();

    const app = createApp();
    const host = process.env.HOST || (env.isProduction ? '0.0.0.0' : '127.0.0.1');
    const server = app.listen(env.port, host, () => {
      logger.info('API server listening', { url: `http://${host}:${env.port}` });
    });
    const stopDocumentDeletionWorker = startDocumentDeletionWorker();

    const shutdown = async (signal) => {
      logger.info('Shutting down', { signal });
      stopDocumentDeletionWorker();
      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
};

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason?.message || String(reason) });
});

start();
