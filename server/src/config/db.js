import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

mongoose.set('strictQuery', true);

export const connectDatabase = async () => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  await mongoose.connect(env.mongoUri, {
    dbName: env.mongoDbName,
    serverSelectionTimeoutMS: 15000,
    maxPoolSize: 10,
  });
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') {
    await mongoose.disconnect();
    throw new Error('MongoDB must support transactions (replica set or sharded cluster).');
  }

  logger.info('MongoDB connected', { database: mongoose.connection.name });
  return mongoose.connection;
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

/**
 * Creates the compound/unique indexes explicitly so that a failure (for
 * example a pre-existing duplicate blocking a unique index) surfaces at
 * startup instead of silently at request time.
 */
export const ensureIndexes = async () => {
  const models = Object.values(mongoose.models);
  for (const model of models) {
    await model.createCollection().catch(() => {});
    await model.createIndexes();
  }
};

export const databaseState = () => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
};
