// Компьютерде тексеруге қажет екі қызметті қосады: Postgres дерекқоры және жалған Google.
// Деректер OneDrive-тан тыс тұрады, әйтпесе синхрондау дерекқор файлдарын бұғаттайды.
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { startMockGoogle } from "./mock-google.mjs";

const base = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), ".local"), "dzht-platforma");
mkdirSync(base, { recursive: true });
const databaseDir = path.join(base, "pg");
const port = Number(process.env.LOCAL_PG_PORT ?? 54329);

const pg = new EmbeddedPostgres({
  databaseDir,
  user: "postgres",
  password: "postgres",
  port,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
  onError: (e) => e && console.error(String(e)),
});

if (!existsSync(path.join(databaseDir, "PG_VERSION"))) await pg.initialise();
await pg.start();
for (const name of ["dzht", "dzht_e2e"]) {
  try {
    await pg.createDatabase(name);
  } catch {
    // бұрыннан бар
  }
}
const mock = await startMockGoogle(4100);

console.log(`Postgres: postgres://postgres:postgres@localhost:${port}/dzht`);
console.log(`Жалған Google: ${mock.issuer}`);
console.log(`Файлдар: ${path.join(base, "media")}`);
console.log("Тоқтату үшін Ctrl+C");

async function stop() {
  mock.close();
  await pg.stop();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
