import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { settings } from "@/db/schema";
import { fail, ownerFrom } from "@/lib/server/owner";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const db = await getDb();
  const [row] = await db.select().from(settings).where(eq(settings.owner, owner));
  return Response.json({ settings: row?.data ?? null });
}

export async function PUT(req: Request) {
  const owner = ownerFrom(req);
  if (!owner) return fail(401, "Нет кода библиотеки");
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== "object" || JSON.stringify(data).length > 10_000)
    return fail(400, "Некорректные настройки");
  const db = await getDb();
  await db
    .insert(settings)
    .values({ owner, data })
    .onConflictDoUpdate({ target: settings.owner, set: { data, updatedAt: new Date() } });
  return Response.json({ ok: true });
}
