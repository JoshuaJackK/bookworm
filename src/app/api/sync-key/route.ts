import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { books, settings, syncKeys } from "@/db/schema";
import { fail, keyDigest, ownerFrom, retired, revoked } from "@/lib/server/owner";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  if (await retired(owner)) return revoked();
  const previous = keyDigest(req.headers.get("x-previous-key"));
  return Response.json({ replaces: !!previous && await retired(previous) === owner },
    { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const next = keyDigest((await req.json().catch(() => null))?.next);
  if (!next || next === owner) return fail(400, "Неверный код");
  const db = await getDb();
  return db.transaction(async tx => {
    // Both book registration and rotation serialize on this row, including empty libraries.
    await tx.insert(syncKeys).values({ owner }).onConflictDoNothing();
    const [current] = await tx.select().from(syncKeys).where(eq(syncKeys.owner, owner)).for("update");
    if (current.successor) {
      // The original response may have been lost after commit.
      if (current.successor !== next) return revoked();
      const [target] = await tx.select().from(syncKeys).where(eq(syncKeys.owner, next));
      return target && !target.successor ? Response.json({ rotated: true }) : revoked();
    }
    // Libraries created before this migration might not have a sync_keys row yet.
    if ((await tx.select({ id: books.id }).from(books).where(eq(books.owner, next)).limit(1)).length ||
        (await tx.select({ id: settings.owner }).from(settings).where(eq(settings.owner, next))).length ||
        !(await tx.insert(syncKeys).values({ owner: next }).onConflictDoNothing().returning()).length)
      return fail(409, "Код уже используется");
    await tx.update(books).set({ owner: next }).where(eq(books.owner, owner));
    await tx.update(settings).set({ owner: next }).where(eq(settings.owner, owner));
    await tx.update(syncKeys).set({ successor: next }).where(eq(syncKeys.owner, owner));
    return Response.json({ rotated: true });
  });
}
