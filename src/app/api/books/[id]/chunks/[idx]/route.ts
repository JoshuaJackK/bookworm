import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookChunks } from "@/db/schema";
import { fail, findBook, ownerFrom } from "@/lib/server/owner";
import { CHUNK_SIZE } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; idx: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  const { id, idx } = await ctx.params;
  const book = owner ? await findBook(owner, id) : null;
  if (!book) return fail(404, "Книга не найдена");
  const i = Number(idx);
  if (book.ready || !Number.isInteger(i) || i < 0 || i >= book.chunkCount) return fail(400, "Неверная часть");
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length || data.length > CHUNK_SIZE) return fail(413, "Неверный размер части");
  const db = await getDb();
  await db
    .insert(bookChunks)
    .values({ bookId: book.id, idx: i, data })
    .onConflictDoUpdate({ target: [bookChunks.bookId, bookChunks.idx], set: { data } });
  return Response.json({ ok: true });
}

export async function GET(req: Request, ctx: Ctx) {
  const owner = ownerFrom(req);
  const { id, idx } = await ctx.params;
  const book = owner ? await findBook(owner, id) : null;
  if (!book) return fail(404, "Книга не найдена");
  const db = await getDb();
  const [chunk] = await db
    .select({ data: bookChunks.data })
    .from(bookChunks)
    .where(and(eq(bookChunks.bookId, book.id), eq(bookChunks.idx, Number(idx) || 0)));
  if (!chunk) return fail(404, "Часть не найдена");
  return new Response(new Uint8Array(chunk.data), {
    headers: { "content-type": "application/octet-stream", "cache-control": "private, max-age=31536000" },
  });
}
