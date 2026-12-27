import type { BookMeta } from "../types";

export function shelfNames(books: BookMeta[], language: string) {
  const counts = new Map<string, number>([["", 0]]);
  for (const book of books) {
    const name = book.shelf ?? "";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b, language));
}

export function shelfRows(books: BookMeta[], capacity: number, names: [string, number][]) {
  // Group after sorting so every shelf preserves the selected reading order.
  const byName = new Map<string, BookMeta[]>();
  for (const book of books) {
    const name = book.shelf ?? "";
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name)!.push(book);
  }
  const rows = [];
  for (const [name] of names) {
    const group = byName.get(name);
    if (!group) continue;
    for (let i = 0; i < group.length; i += capacity) {
      rows.push({ name, number: i / capacity + 1, count: Math.ceil(group.length / capacity),
        books: group.slice(i, i + capacity) });
    }
  }
  return rows;
}

// Limit concurrent writes and let the user retry only the books that failed.
export async function moveBooks(ids: string[], save: (id: string) => Promise<unknown>) {
  const failed: string[] = [];
  for (let i = 0; i < ids.length; i += 6) {
    const batch = ids.slice(i, i + 6);
    const results = await Promise.allSettled(batch.map(id => save(id)));
    results.forEach((result, j) => { if (result.status === "rejected") failed.push(batch[j]); });
  }
  return failed;
}
