import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { annotations, bookChunks, books } from "@/db/schema";
import { fail, findBook, isUuid, ownerFrom } from "@/lib/server/owner";
import { isHash, syncMark } from "@/lib/client/reading";
import type { Annotation } from "@/lib/types";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function load(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  const { id } = await ctx.params;
  return owner && (isHash(id) || (req.method === "GET" && isUuid(id))) ? findBook(owner, id) : null;
}

export async function GET(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const db = await getDb();
  const notes = await db.select().from(annotations).where(eq(annotations.bookId, book.id))
    .orderBy(asc(annotations.page), asc(annotations.createdAt));
  return Response.json({
    progress: { lastPage: book.lastPage, lastOpenedAt: book.lastOpenedAt },
    annotations: notes.map(row => syncMark(JSON.parse(JSON.stringify(row)) as Annotation)),
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const body = await req.json().catch(() => null);
  if (!Number.isInteger(body?.lastPage) || body.lastPage < 1 || body.lastPage > 2147483647 ||
      typeof body.lastOpenedAt !== "string" || !Number.isFinite(Date.parse(body.lastOpenedAt)) ||
      Object.keys(body).some(k => !["lastPage", "lastOpenedAt"].includes(k))) return fail(400, "Нечего менять");
  const db = await getDb();
  const updated = await db.update(books).set({ lastPage: body.lastPage, lastOpenedAt: new Date(body.lastOpenedAt) })
    .where(and(eq(books.id, book.id), eq(books.owner, book.owner))).returning();
  if (!updated.length) return fail(404, "Книга не найдена");
  return Response.json({ ok: true });
}

// Remove just the verified legacy file and its descriptive metadata, retaining annotation references.
export async function DELETE(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  const { id } = await ctx.params;
  const book = owner && isUuid(id) ? await findBook(owner, id) : null;
  if (!book?.ready || !book.chunkCount) return fail(404, "Книга не найдена");
  const body = await req.json().catch(() => null);
  if (!isHash(body?.sha256) || (book.sha256 && book.sha256 !== body.sha256)) return fail(400, "Некорректные данные книги");
  const db = await getDb();
  return db.transaction(async tx => {
    const [current] = await tx.select().from(books)
      .where(and(eq(books.id, book.id), eq(books.owner, book.owner))).for("update");
    if (!current?.chunkCount) return fail(404, "Книга не найдена");
    // If a hash-only row already exists (e.g. a legacy book had no hash), keep it canonical.
    const [target] = await tx.select({id: books.id}).from(books)
      .where(and(eq(books.owner, book.owner), eq(books.sha256, body.sha256), eq(books.ready, 1)))
      .orderBy(books.chunkCount, books.createdAt).limit(1);
    await tx.delete(bookChunks).where(eq(bookChunks.bookId, book.id));
    await tx.update(books).set({ title: "", author: "", color: "", shelf: "", lastDevice: "",
      size: 0, chunkCount: 0, pageCount: 0, sha256: target && target.id !== book.id ? null : body.sha256 }).where(eq(books.id, book.id));
    return Response.json({ ok: true });
  });
}
