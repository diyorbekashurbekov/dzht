import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

type Db = PostgresJsDatabase<typeof schema>;

const g = globalThis as unknown as { __dzhtDb?: Db };

function connect(): Db {
  // prepare: false — Supabase-тің transaction pooler-і (6543 порты) үшін қажет.
  const client = postgres(env.databaseUrl, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  return drizzle(client, { schema });
}

/** Қосылу алғашқы сұраныста ғана ашылады, сондықтан build кезінде дерекқор керек емес. */
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    g.__dzhtDb ??= connect();
    const value = Reflect.get(g.__dzhtDb, prop);
    return typeof value === "function" ? value.bind(g.__dzhtDb) : value;
  },
});

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
