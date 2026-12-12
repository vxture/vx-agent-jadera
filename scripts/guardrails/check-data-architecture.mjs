#!/usr/bin/env node
/**
 * check-data-architecture.mjs - DDL <-> Prisma lockstep guardrail.
 *
 * The DDL under deploy/database/ddl/ is the single structure authority
 * (product_240 section 2.4 E); the Prisma schema is only a client-generation
 * source and MUST stay in lockstep. The authoritative table set is the UNION of
 * the create-once baseline and the numbered incr/ increments (the baseline is
 * frozen, so every table added after it exists only as an increment). This
 * checks explicit ownership: legacy Prisma models (physical schema/map names)
 * plus individually declared raw-pg domain tables. Mandatory PostgreSQL tests
 * inspect final types/defaults/constraints/RLS/grants; this static inventory is
 * deliberately not described as a substitute for that executed catalog check.
 *
 * Pure node, zero dependencies.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readModel, readDdlPlan } from "../../agent-server/scripts/data-model.mjs";

const PRISMA = "portals/app/prisma/schema.prisma";
const STRICT = process.argv.includes("--strict");

export function ddlTables(sql) {
  const set = new Set();
  const re = /CREATE TABLE IF NOT EXISTS\s+(\w+)\.(\w+)/gi;
  let m;
  while ((m = re.exec(sql))) set.add(`${m[1]}.${m[2]}`);
  return set;
}

export function prismaTables(text) {
  const set = new Set();
  const re = /model\s+\w+\s*\{([\s\S]*?)\n\}/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[1];
    const schema = /@@schema\("([^"]+)"\)/.exec(body);
    const map = /@@map\("([^"]+)"\)/.exec(body);
    if (schema && map) set.add(`${schema[1]}.${map[1]}`);
  }
  return set;
}

function diff(a, b) {
  return [...a].filter((x) => !b.has(x)).sort();
}

/** Baseline + every numbered increment, in one set. */
export function allDdlSql() {
  return readDdlPlan(process.cwd()).map(file => file.sql).join("\n");
}

// Run only when invoked directly (not when imported by a test).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let ddl, prisma;
  try {
    ddl = ddlTables(allDdlSql());
    prisma = prismaTables(readFileSync(PRISMA, "utf8"));
  } catch (e) {
    console.error(`[data-architecture] required input failed: ${e.message}`);
    process.exit(1);
  }

  const model = readModel();
  const raw = new Set(model.tables.map(table => `${table.schema}.${table.name}`));
  const missingRaw = diff(raw, ddl);
  const duplicateOwners = [...raw].filter(name => prisma.has(name));
  const onlyDdl = diff(ddl, new Set([...prisma, ...raw]));
  const onlyPrisma = diff(prisma, ddl);

  if (onlyDdl.length === 0 && onlyPrisma.length === 0 && !missingRaw.length && !duplicateOwners.length) {
    console.log(`[data-architecture] static inventory OK - ${prisma.size} ORM + ${raw.size} individually declared raw-pg tables. Actual column/constraint/RLS/grant semantics require the mandatory isolated PostgreSQL suite.`);
    process.exit(0);
  }

  console.log("[data-architecture] DDL/prisma drift:");
  for (const t of onlyDdl) console.log(`  in DDL, missing from prisma: ${t}`);
  for (const t of onlyPrisma) console.log(`  in prisma, missing from DDL: ${t}`);
  for (const t of missingRaw) console.log(`  in raw-pg model, missing from DDL: ${t}`);
  for (const t of duplicateOwners) console.log(`  ambiguous ORM/raw-pg ownership: ${t}`);
  if (STRICT) {
    console.error("[data-architecture] STRICT: DDL and prisma must be in lockstep.");
    process.exit(1);
  }
  process.exit(0);
}
