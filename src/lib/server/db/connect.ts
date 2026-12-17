import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { searchKey } from '../tokenize';

export function connect(client: DatabaseSync) {
	client.function('casefold', { deterministic: true }, (text) => searchKey(text as string));
	const db = drizzle({ client });
	migrate(db, { migrationsFolder: resolve('drizzle') });
	return db;
}
