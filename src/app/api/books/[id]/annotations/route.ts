import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { annotations } from "@/db/schema";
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
  await db
    .insert(annotations)
    .values({ id: a.id, bookId: book.id, page: a.page, type: a.type, color: a.color, data: a.data })
    .onConflictDoUpdate({
      target: annotations.id,
      set: { color: a.color, data: a.data, updatedAt: new Date() },
      setWhere: sql`${annotations.bookId} = ${book.id}`,
    });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const aid = new URL(req.url).searchParams.get("aid") ?? "";
  if (!isUuid(aid)) return fail(400, "Неверный идентификатор");
  const db = await getDb();
  await db.delete(annotations).where(and(eq(annotations.id, aid), eq(annotations.bookId, book.id)));
  return Response.json({ ok: true });
}
