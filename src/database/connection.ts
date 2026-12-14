import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

let singletonDb: DatabaseSync | null = null;

export function createDatabase(dbPath?: string): DatabaseSync {
  const target = dbPath ?? process.env.CANTINATECH_DB_PATH ?? path.resolve(process.cwd(), 'cantinatech.db');
  const db = new DatabaseSync(target);
  db.exec('PRAGMA foreign_keys = ON;');
  if (target !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  return db;
}

export function getDb(): DatabaseSync {
  if (!singletonDb) {
    singletonDb = createDatabase();
  }
  return singletonDb;
}

export function setDbForTesting(db: DatabaseSync | null): void {
  singletonDb = db;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if connection already rolled back
    }
    throw err;
  }
}
