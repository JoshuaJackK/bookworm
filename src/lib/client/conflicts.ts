import type { Annotation } from "../types";

// Do not use device clocks to decide which of two concurrent edits to discard.
export function resolveWrite(old: Annotation | undefined, next: Annotation, bases: string[] = []) {
  if (!old) return "write";
  const version = old.updatedAt ?? old.createdAt;
  if (version === (next.updatedAt ?? next.createdAt) && old.color === next.color &&
      old.type === next.type && old.page === next.page && !!old.deletedAt === !!next.deletedAt &&
      JSON.stringify(old.data) === JSON.stringify(next.data)) return "skip";
  if (bases.includes(version)) return "write";
  return next.deletedAt ? "skip" : "copy";
}
