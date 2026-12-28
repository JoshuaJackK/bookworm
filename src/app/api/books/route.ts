import { and, eq, gt } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb } from "@/db";
import { books } from "@/db/schema";
import { fail, findBook, ownerFrom, publicBook } from "@/lib/server/owner";
import { isHash } from "@/lib/client/reading";

export const dynamic = "force-dynamic";

// Only pre-migration files are listed, for recovery to the user's device.
export async function GET(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const db = await getDb();
  const rows = await db.select().from(books)
    .where(and(eq(books.owner, owner), eq(books.ready, 1), gt(books.chunkCount, 0)));
  return Response.json({ books: rows.map(publicBook) });
}

export async function POST(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const body = await req.json().catch(() => null);
  if (!isHash(body?.sha256) || Object.keys(body).length !== 1) return fail(400, "Некорректные данные книги");
  const { sha256 } = body;
  if (!await findBook(owner, sha256)) {
    // Deterministic internal UUID for concurrent imports. Old NOT NULL columns contain constants only.
    const id = createHash("sha256").update(owner + "/" + sha256).digest("hex").slice(0, 32);
    const db = await getDb();
    await db.insert(books).values({
      id, owner, sha256, ready: 1, title: "", color: "", size: 0, chunkCount: 0, pageCount: 0,
    }).onConflictDoNothing();
  }
  return Response.json({ ok: true });
}
