import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { MongoClient } from 'mongodb';

try {
  process.loadEnvFile();
} catch {
  // .env is optional when variables are supplied by the host.
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, '..');
export const uploadsDir = process.env.SHALIMAR_UPLOADS_DIR
  ? path.resolve(process.env.SHALIMAR_UPLOADS_DIR)
  : path.join(rootDir, 'uploads');

fs.mkdirSync(uploadsDir, { recursive: true });

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required. Add it to the local .env file.');
}

const mongoClient = new MongoClient(process.env.MONGODB_URI);
let guestsCollection;

export async function getGuestsCollection() {
  if (guestsCollection) return guestsCollection;

  await mongoClient.connect();
  const database = mongoClient.db(process.env.MONGODB_DB_NAME || 'shalimar');
  guestsCollection = database.collection('guests');
  await guestsCollection.createIndex({ id: 1 }, { unique: true });
  await guestsCollection.createIndex({ room_no: 1, status: 1 });

  if ((await guestsCollection.countDocuments()) === 0) {
    await migrateSQLiteGuests();
  }

  return guestsCollection;
}

async function migrateSQLiteGuests() {
  const sqlitePath = process.env.SHALIMAR_SQLITE_MIGRATION_FILE
    ? path.resolve(process.env.SHALIMAR_SQLITE_MIGRATION_FILE)
    : path.join(rootDir, 'data', 'shalimar.db');
  if (!fs.existsSync(sqlitePath)) return;

  const sqlite = new Database(sqlitePath, { readonly: true });
  const rows = sqlite.prepare('SELECT * FROM guests').all();
  sqlite.close();
  if (!rows.length) return;

  await guestsCollection.insertMany(
    rows.map(row => ({
      ...row,
      gst_included: Boolean(row.gst_included),
    })),
  );
  console.log(`Migrated ${rows.length} SQLite guests to MongoDB`);
}

export async function closeDatabase() {
  await mongoClient.close();
}
