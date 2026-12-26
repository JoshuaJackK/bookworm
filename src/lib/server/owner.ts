import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { books } from "@/db/schema";

/** Код библиотеки играет роль пароля: в базе хранится только его хеш. */
export function ownerFrom(req: Request): string | null {
  const key = req.headers.get("x-library-key");
  if (!key || !/^[A-Z0-9]{16}$/.test(key)) return null;
  return createHash("sha256").update(key).digest("hex");
}

export const isUuid = (v: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function findBook(owner: string, id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [book] = await db
    .select()
    .from(books)
    .where(and(eq(books.id, id), eq(books.owner, owner)));
  return book ?? null;
}

export function publicBook(b: typeof books.$inferSelect) {
  const { owner: _owner, ready: _ready, ...rest } = b;
  void _owner;
  void _ready;
  return rest;
}

export const fail = (status: number, error: string) => Response.json({ error }, { status });
