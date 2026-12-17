import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { connect } from './connect';

const file = resolve('data/memex.db');
mkdirSync(dirname(file), { recursive: true });

const client = new DatabaseSync(file);
client.exec('PRAGMA journal_mode = WAL');

export const db = connect(client);
