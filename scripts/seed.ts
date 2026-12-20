import { openDb, seedDb } from '../src/db.ts';
import { reconcile } from '../src/recon/reconcile.ts';
import { SOURCE_ROWS, TARGET_ROWS } from '../fixtures/seedData.ts';

const source = openDb('source.db');
const target = openDb('target.db');
seedDb(source, SOURCE_ROWS);
seedDb(target, TARGET_ROWS);
console.log(JSON.stringify(reconcile(source, target), null, 2));
