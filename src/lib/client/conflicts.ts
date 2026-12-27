import type { Annotation } from "../types";

export type WriteAction = "write" | "skip" | "copy" | "draft" | "rejected";
export type NoteVersion = Annotation & { draft?: boolean };

// Existing installations and pending edits used the timestamp as the version.
export const versionOf = (a: Annotation) => a.revision ?? a.updatedAt ?? a.createdAt;

export function newRevision() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
}

export function revise(previous: Annotation, next: Annotation | null): Annotation {
  const last = Date.parse(previous.updatedAt ?? previous.createdAt);
  const updatedAt = new Date(Math.max(Date.now(), last + 1)).toISOString();
  return { ...(next ?? previous), revision: newRevision(), updatedAt,
    deletedAt: next ? next.deletedAt ?? null : updatedAt };
}

// Only an explicit restore based on the current tombstone may bring it back.
export function resolveWrite(old: Annotation | undefined, next: Annotation, bases: string[] = [],
  restore = false): WriteAction {
  if (!old) return restore ? "rejected" : "write";
  const version = versionOf(old);
  if (version === versionOf(next) && old.color === next.color &&
      old.type === next.type && old.page === next.page && !!old.deletedAt === !!next.deletedAt &&
      JSON.stringify(old.data) === JSON.stringify(next.data)) return "skip";
  if (restore) return bases.includes(version) ? "write" : "rejected";
  if (old.deletedAt && !next.deletedAt && old.type === "note") return "draft";
  if (bases.includes(version)) return "write";
  return next.deletedAt ? "rejected" : "copy";
}
