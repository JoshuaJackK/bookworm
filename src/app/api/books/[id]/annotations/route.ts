import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { resolveWrite } from "@/lib/client/conflicts";
import type { Annotation } from "@/lib/types";
import { annotations, books } from "@/db/schema";
import { fail, findBook, isUuid, ownerFrom } from "@/lib/server/owner";
import { ANNOTATION_TYPES } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  if (!owner) return null;
  return findBook(owner, (await ctx.params).id);
}

export async function PUT(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const a = await req.json().catch(() => null);
  if (
    !a ||
    !isUuid(String(a.id)) ||
    !ANNOTATION_TYPES.includes(a.type) ||
    !Number.isInteger(a.page) ||
    a.page < 1 ||
    a.page > book.pageCount ||
    !/^#[0-9a-f]{6}$/i.test(a.color) ||
    typeof a.data !== "object" ||
    a.data === null ||
    JSON.stringify(a.data).length > 200_000
  )
    return fail(400, "Некорректная заметка");

  const db = await getDb();
  const updatedAt = new Date(a.updatedAt ?? Date.now());
  const createdAt = new Date(a.createdAt ?? updatedAt);
  const deletedAt = a.deletedAt ? new Date(a.deletedAt) : null;
  if (![updatedAt, createdAt, deletedAt ?? updatedAt].every(d => Number.isFinite(d.getTime())))
    return fail(400, "Некорректная заметка");
  await db.transaction(async tx => {
    // Lock the parent as well, so two first writes to the same mark cannot race.
    await tx.select({ id: books.id }).from(books).where(eq(books.id, book.id)).for("update");
    const where = and(eq(annotations.id, a.id), eq(annotations.bookId, book.id));
    const [row] = await tx.select().from(annotations).where(where);
    const old: Annotation | undefined = row && JSON.parse(JSON.stringify(row));
    const action = resolveWrite(old, a, Array.isArray(a.bases) ? a.bases : []);
    if (action === "skip") return;
    if (row && action === "write") {
      await tx.update(annotations).set({ color: a.color, data: a.data, updatedAt, deletedAt }).where(where);
    } else {
      await tx.insert(annotations).values({ createdAt, updatedAt, deletedAt,
        id: row ? crypto.randomUUID() : a.id, bookId: book.id,
        page: a.page, type: a.type, color: a.color, data: a.data });
    }
  });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const aid = new URL(req.url).searchParams.get("aid") ?? "";
  if (!isUuid(aid)) return fail(400, "Неверный идентификатор");
  const db = await getDb();
  await db.update(annotations).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(annotations.id, aid), eq(annotations.bookId, book.id)));
  return Response.json({ ok: true });
}
