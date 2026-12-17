import { DatabaseSync } from 'node:sqlite';
import { connect } from '#lib/server/db/connect.js';

export const sqlite = new DatabaseSync(':memory:');
export const db = connect(sqlite);
