// Дерекқор кестелерін жасайды немесе жаңартады.
// Vercel-де тек production deploy кезінде жұмыс істейді: preview deploy негізгі дерекқорға тимейді.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

if (existsSync(".env.local") && !process.env.VERCEL) process.loadEnvFile(".env.local");

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") {
  console.log("Preview deploy: миграция өткізілмейді.");
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL орнатылмаған.");
  process.exit(1);
}

const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  console.log("Дерекқор дайын.");
} finally {
  await client.end();
}
