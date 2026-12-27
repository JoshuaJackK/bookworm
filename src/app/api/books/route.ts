import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { books } from "@/db/schema";
import { fail, ownerFrom, publicBook } from "@/lib/server/owner";
import { CHUNK_SIZE, MAX_FILE_SIZE } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const db = await getDb();
  const rows = await db
    .select()
    .from(books)
    .where(and(eq(books.owner, owner), eq(books.ready, 1)))
    .orderBy(desc(books.createdAt));
  return Response.json({ books: rows.map(publicBook) });
}

export async function POST(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const body = await req.json().catch(() => null);
  const size = Number(body?.size);
  const pageCount = Number(body?.pageCount);
  const title = String(body?.title ?? "").trim().slice(0, 240);
  if (!title || !Number.isInteger(size) || size <= 0 || !Number.isInteger(pageCount) || pageCount <= 0)
    return fail(400, "Некорректные данные книги");
  if (size > MAX_FILE_SIZE) return fail(413, "Файл слишком большой");
  const color = /^#[0-9a-f]{6}$/i.test(body?.color) ? body.color : "#6e2a2a";

  const db = await getDb();
  const [book] = await db
    .insert(books)
    .values({
      owner,
      sha256: typeof body.sha256 === "string" && /^[a-f0-9]{64}$/.test(body.sha256) ? body.sha256 : null,
      title,
      author: String(body?.author ?? "").trim().slice(0, 120),
      shelf: typeof body.shelf === "string" ? body.shelf.trim().slice(0, 60) : "",
      pageCount,
      ...(Number.isInteger(body.lastPage) && body.lastPage >= 1 && body.lastPage <= pageCount ? {
        lastPage: body.lastPage,
        lastDevice: String(body.lastDevice ?? "").slice(0, 60),
        lastOpenedAt: typeof body.lastOpenedAt === "string" && Number.isFinite(Date.parse(body.lastOpenedAt))
          ? new Date(body.lastOpenedAt) : null,
        createdAt: typeof body.createdAt === "string" && Number.isFinite(Date.parse(body.createdAt))
          ? new Date(body.createdAt) : new Date(),
      } : {}),
      size,
      chunkCount: Math.ceil(size / CHUNK_SIZE),
      color,
    })
    .returning();
  return Response.json({ book: publicBook(book) });
}
