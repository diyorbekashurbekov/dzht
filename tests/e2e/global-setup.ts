import { mkdirSync, writeFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { E2E_DB } from "../../playwright.config";
import { autoNumberedDocx, blockDocx, testDocx } from "../fixtures";

/** Әр іске қосылғанда сынақ дерекқоры нөлден басталады. Негізгі дерекқорға тимейді. */
export default async function setup() {
  if (!E2E_DB.endsWith("/dzht_e2e")) throw new Error("Тек сынақ дерекқоры тазаланады");
  // Бір ғана тестті қайталағанда: E2E_KEEP=1 npx playwright test --no-deps …
  if (process.env.E2E_KEEP) return;
  const sql = postgres(E2E_DB, { max: 1, onnotice: () => {} });
  await sql.unsafe("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  await sql.end();

  mkdirSync(".local/fixtures", { recursive: true });
  mkdirSync(".local/shots", { recursive: true });
  writeFileSync(".local/fixtures/block.docx", await blockDocx());
  writeFileSync(".local/fixtures/block2.docx", await blockDocx("Ежелгі Египет (жаңартылған)"));
  writeFileSync(".local/fixtures/test.docx", await testDocx());
  writeFileSync(".local/fixtures/auto.docx", await autoNumberedDocx());
}
