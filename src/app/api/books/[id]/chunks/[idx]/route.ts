import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookChunks } from "@/db/schema";
import { fail, findBook, ownerFrom } from "@/lib/server/owner";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; idx: string }> };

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
    headers: { "content-type": "application/octet-stream", "cache-control": "private, no-store" },
  });
}
