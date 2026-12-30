import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const sqlFiles = [
  "schema.sql",
  "migration_phase1_enterprise_security.sql",
  "migration_phase2_clinic_experience.sql",
  "migration_phase3_growth_and_compliance.sql",
  "migration_phase4_final_upgrades.sql",
  "migration_phase5_sync_and_hardening.sql",
  "migration_phase6_clinical_safety_and_import.sql",
  "migration_phase7_storage_and_indexes.sql",
  "migration_phase8_security_lockdown.sql",
  "migration_phase9_pdpa_dsr.sql",
];

const combinedSql = sqlFiles
  .map((f) => fs.readFileSync(path.join(rootDir, "supabase", f), "utf8"))
  .join("\n");

// Extract declared SQL table names
const sqlTables = new Set();
for (const m of combinedSql.matchAll(
  /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)/gi
)) {
  sqlTables.add(m[1].toLowerCase());
}

// Extract top-level keys in createInitialDemoDb() return block
const demoSeedText = fs.readFileSync(
  path.join(rootDir, "src", "lib", "demo-seed.ts"),
  "utf8"
);
const demoTables = [];
for (const m of demoSeedText.matchAll(/^ {4}([a-z_]+)\s*:\s*\[/gm)) {
  demoTables.push(m[1].toLowerCase());
}

const missingInSql = demoTables.filter((t) => !sqlTables.has(t));
console.log(
  `Checked ${demoTables.length} demo tables against ${sqlTables.size} SQL tables.`
);

if (missingInSql.length > 0) {
  console.error("DRIFT DETECTED: Demo tables missing in SQL schema:", missingInSql);
  process.exit(1);
}

console.log("OK: All demo-seed tables exist in Supabase SQL migrations.");
