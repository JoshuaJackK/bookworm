import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { annotations, bookChunks, books } from "@/db/schema";
import { fail, findBook, ownerFrom, publicBook } from "@/lib/server/owner";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  if (!owner) return null;
  return findBook(owner, (await ctx.params).id);
}

export async function GET(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book || !book.ready) return fail(404, "Книга не найдена");
  const db = await getDb();
  const notes = await db
    .select()
    .from(annotations)
    .where(eq(annotations.bookId, book.id))
    .orderBy(asc(annotations.page), asc(annotations.createdAt));
  return Response.json({ book: publicBook(book), annotations: notes });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const body = await req.json().catch(() => ({}));
  const patch: Partial<typeof books.$inferInsert> = {};

  if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 240);
  if (typeof body.author === "string") patch.author = body.author.trim().slice(0, 120);
  if (typeof body.shelf === "string") patch.shelf = body.shelf.trim().slice(0, 60);
  if (/^#[0-9a-f]{6}$/i.test(body.color)) patch.color = body.color;
  if (body.lastOpenedAt) patch.lastOpenedAt = new Date();
  if (Number.isInteger(body.lastPage)) {
    patch.lastPage = Math.min(Math.max(body.lastPage, 1), book.pageCount);
    patch.lastDevice = String(body.lastDevice ?? "").slice(0, 60);
    patch.lastOpenedAt = new Date();
  }
  const db = await getDb();
  if (body.ready === true) {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int`, size: sql<number>`coalesce(sum(length(${bookChunks.data})),0)::int` })
      .from(bookChunks)
      .where(eq(bookChunks.bookId, book.id));
    if (row.n !== book.chunkCount || row.size !== book.size) return fail(409, "Файл загружен не полностью");
    patch.ready = 1;
  }
  if (!Object.keys(patch).length) return fail(400, "Нечего менять");
  const [updated] = await db.update(books).set(patch).where(eq(books.id, book.id)).returning();
  return Response.json({ book: publicBook(updated) });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const db = await getDb();
  await db.delete(books).where(eq(books.id, book.id));
  return Response.json({ ok: true });
}
