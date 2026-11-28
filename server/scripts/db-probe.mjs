import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { logger } from '../src/utils/logger.js';

/**
 * Connects to the configured MongoDB deployment, reports server + database
 * names (never credentials) and disconnects.
 * Usage: node scripts/db-probe.mjs
 */
const uri = env.mongoUri;
const safeTarget = (() => {
  try {
    const url = new URL(uri);
    const hosts = url.hostname;
    return `${url.protocol}//${hosts}${url.pathname || ''}`;
  } catch {
    return 'unparseable-uri';
  }
})();

const probe = async () => {
  console.log(`Probing ${safeTarget}`);
  await mongoose.connect(uri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  const ping = await mongoose.connection.db.admin().ping();
  const collections = await mongoose.connection.db.listCollections().toArray();
  console.log(`Ping: ${ping.ok === 1 ? 'ok' : 'failed'}`);
  console.log(`Database: ${mongoose.connection.name}`);
  console.log(`Collections: ${collections.map((c) => c.name).join(', ') || '(none yet)'}`);
  await mongoose.disconnect();
  logger.info('Database probe finished');
};

probe().catch(async (error) => {
  console.error('Database probe failed:', error.message.split('\n')[0]);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
