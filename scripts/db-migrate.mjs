#!/usr/bin/env node
/**
 * 数据库迁移：按文件名顺序执行 infra/migrations/*.sql，记录在 schema_migrations。
 * 用法：DATABASE_URL=postgres://... pnpm db:migrate
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/server/package.json', import.meta.url));
const { Client } = require('pg');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'infra/migrations');
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('缺少 DATABASE_URL。示例：DATABASE_URL=postgres://postgres:postgres@localhost:5432/liuchong pnpm db:migrate');
  process.exit(1);
}

const client = new Client({ connectionString: databaseUrl });
await client.connect();
await client.query(`create table if not exists schema_migrations (
  name varchar(128) primary key,
  applied_at timestamptz not null default now()
)`);

const applied = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

for (const file of files) {
  if (applied.has(file)) {
    console.log(`skip  ${file}`);
    continue;
  }
  const sql = await readFile(join(dir, file), 'utf8');
  try {
    await client.query('begin');
    await client.query(sql);
    await client.query('insert into schema_migrations (name) values ($1)', [file]);
    await client.query('commit');
    console.log(`apply ${file}`);
  } catch (error) {
    await client.query('rollback');
    console.error(`fail  ${file}: ${error.message}`);
    await client.end();
    process.exit(1);
  }
}
await client.end();
console.log('migrations done');
