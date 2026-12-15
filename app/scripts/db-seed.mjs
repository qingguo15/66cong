#!/usr/bin/env node
/** 种子数据：infra/seeds/*.sql 可重复执行（全部使用 upsert）。 */
import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/server/package.json', import.meta.url));
const { Client } = require('pg');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'infra/seeds');
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const client = new Client({ connectionString: databaseUrl });
await client.connect();
for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
  await client.query(await readFile(join(dir, file), 'utf8'));
  console.log(`seed  ${file}`);
}
await client.end();
console.log('seeds done');
