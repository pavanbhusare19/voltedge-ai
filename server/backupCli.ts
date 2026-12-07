import 'dotenv/config';
import { checkpointDatabase, initDatabase } from './db.ts';
import { createDatabaseBackup } from './backup.ts';

initDatabase();
const snapshot = createDatabaseBackup();
checkpointDatabase();

console.log(
  `VoltEdge SQLite backup created: ${snapshot.filename} (${snapshot.sizeBytes} bytes) at ${snapshot.createdAt}`
);
