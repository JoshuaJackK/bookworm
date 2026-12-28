import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { resolveWrite } from "@/lib/client/conflicts";
import { isHash, syncMark } from "@/lib/client/reading";
import { valid } from "@/lib/client/backup";
import type { Annotation } from "@/lib/types";
import { annotationHistory, annotations, books } from "@/db/schema";
import { fail, findBook, isUuid, ownerFrom } from "@/lib/server/owner";
import { ANNOTATION_TYPES } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  if (!owner) return null;
  const { id } = await ctx.params;
  return isHash(id) || (req.method === "GET" && isUuid(id)) ? findBook(owner, id) : null;
}

export async function GET(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const aid = new URL(req.url).searchParams.get("aid") ?? "";
  if (!isUuid(aid)) return fail(400, "Неверный идентификатор");
  const db = await getDb();
  const rows = await db.select({ snapshot: annotationHistory.snapshot }).from(annotationHistory)
    .where(and(eq(annotationHistory.bookId, book.id), eq(annotationHistory.annotationId, aid)));
  return Response.json(rows.map(row => row.snapshot));
}

// Append a saved revision without overwriting the current annotation.
export async function POST(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book?.ready) return fail(404, "Книга не найдена");
  const { key, snapshot } = await req.json().catch(() => null) ?? {};
  if (typeof key !== "string" || !isUuid(key) || !valid(snapshot, 2147483647) ||
      JSON.stringify(snapshot).length > 220000) return fail(400, "Некорректная заметка");
  if (snapshot.revision != null && !isUuid(snapshot.revision)) return fail(400, "Некорректная заметка");
  const db = await getDb();
  const [parent] = await db.select({ type: annotations.type }).from(annotations)
    .where(and(eq(annotations.bookId, book.id), eq(annotations.id, snapshot.id)));
  if (!parent || parent.type !== snapshot.type) return fail(400, "Некорректная заметка");
  return db.transaction(async tx => {
    const [current] = await tx.select({ id: books.id }).from(books)
      .where(and(eq(books.id, book.id), eq(books.owner, book.owner))).for("update");
    if (!current) return fail(404, "Книга не найдена");
    await tx.insert(annotationHistory).values({
      bookId: book.id, annotationId: snapshot.id, id: key, snapshot: syncMark(snapshot),
    }).onConflictDoNothing();
    return Response.json({ ok: true });
  });
}

export async function PUT(req: Request, ctx: Ctx) {
  const book = await load(req, ctx);
  if (!book) return fail(404, "Книга не найдена");
  const a = await req.json().catch(() => null);
  if (
    !a ||
    !isUuid(String(a.id)) ||
    (a.revision != null && !isUuid(a.revision)) ||
    !ANNOTATION_TYPES.includes(a.type) ||
    !Number.isInteger(a.page) ||
    a.page < 1 ||
    !valid(a, 2147483647) ||
    !/^#[0-9a-f]{6}$/i.test(a.color) ||
    typeof a.data !== "object" ||
    a.data === null ||
    JSON.stringify(a.data).length > 200_000
  )
    return fail(400, "Некорректная заметка");

  a.data = syncMark(a).data;
  const db = await getDb();
  const updatedAt = new Date(a.updatedAt ?? a.createdAt ?? Date.now());
  const createdAt = new Date(a.createdAt ?? updatedAt);
  const deletedAt = a.deletedAt ? new Date(a.deletedAt) : null;
  if (![updatedAt, createdAt, deletedAt ?? updatedAt].every(d => Number.isFinite(d.getTime())))
    return fail(400, "Некорректная заметка");
  const action = await db.transaction(async tx => {
    // Lock the parent as well, so two first writes to the same mark cannot race.
    const [current] = await tx.select({ id: books.id }).from(books)
      .where(and(eq(books.id, book.id), eq(books.owner, book.owner))).for("update");
    if (!current) return null;
    const where = and(eq(annotations.id, a.id), eq(annotations.bookId, book.id));
    const [row] = await tx.select().from(annotations).where(where);
    const old: Annotation | undefined = row && JSON.parse(JSON.stringify(row));
    const result = resolveWrite(old, a, Array.isArray(a.bases) ? a.bases : [], a.restore === true);
    if (result === "skip" || result === "rejected") return result;
    const revision = a.revision ?? null;
    const value = { color: a.color, data: a.data, updatedAt, deletedAt, revision };
    if (old && result === "draft") {
      await tx.insert(annotationHistory).values({
        id: revision ?? crypto.randomUUID(), annotationId: a.id, bookId: book.id,
        snapshot: { ...old, ...value, draft: true },
      }).onConflictDoNothing();
    } else if (old && result === "write") {
      if (old.type === "note") await tx.insert(annotationHistory).values({
        annotationId: a.id, bookId: book.id, snapshot: old,
      });
      await tx.update(annotations).set(value).where(where);
    } else {
      await tx.insert(annotations).values({ ...value, createdAt,
        id: old ? revision ?? crypto.randomUUID() : a.id, bookId: book.id,
        page: a.page, type: a.type }).onConflictDoNothing();
    }
    return result;
  });
  return action ? Response.json({ ok: true, action }) : fail(404, "Книга не найдена");
}

// Legacy clients do not specify a base version on DELETE.
export async function DELETE(req: Request, ctx: Ctx) {
  if (!await load(req, ctx)) return fail(404, "Книга не найдена");
  return fail(409, "Пометки изменились. Обновите страницу.");
}
