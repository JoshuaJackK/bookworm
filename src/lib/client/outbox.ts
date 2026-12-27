import type { Annotation } from "../types";

export type Edit = { key: string; value: Annotation | null | number; bases?: string[] };
export type Journal = {
  put: (edit: Edit) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

// Serialize writes per record. A newer edit always supersedes a failed one.
export class Outbox {
  pending = new Map<string, Edit>();
  private running = new Set<string>();
  private failed = new Set<string>();
  private journal: Journal;
  private send: (edit: Edit) => Promise<void>;
  private changed: (failed: boolean) => void;
  private disk = new Map<string, Promise<void>>();
  revision = 0;

  constructor(journal: Journal, send: (edit: Edit) => Promise<void>, changed: (failed: boolean) => void) {
    this.journal = journal;
    this.send = send;
    this.changed = changed;
  }

  // Disk writes must not wait for a slow or offline network request.
  private write(key: string, fn: () => Promise<void>) {
    const task = (this.disk.get(key) ?? Promise.resolve()).then(fn).catch(() => {
      this.failed.add(key);
      this.changed(true);
    });
    this.disk.set(key, task);
    return task;
  }

  add(edit: Edit) {
    this.revision++;
    const previous = this.pending.get(edit.key);
    if (edit.bases && previous?.bases) edit.bases = [...new Set([...previous.bases, ...edit.bases])];
    this.pending.set(edit.key, edit);
    this.write(edit.key, () => this.journal.put(edit));
    void this.flush(edit.key);
  }

  retry = () => {
    for (const key of this.pending.keys()) void this.flush(key);
  };

  private async flush(key: string) {
    if (this.running.has(key)) return;
    this.running.add(key);
    try {
      while (this.pending.has(key)) {
        await this.disk.get(key);
        const edit = this.pending.get(key)!;
        try {
          await this.send(edit);
        } catch {
          if (this.pending.get(key) !== edit) continue;
          this.failed.add(key);
          this.changed(true);
          return;
        }
        if (this.pending.get(key) !== edit) continue;
        this.failed.delete(key);
        await this.write(key, () => this.journal.remove(key));
        if (this.pending.get(key) !== edit) continue;
        if (this.failed.has(key)) return;
        this.disk.delete(key);
        this.pending.delete(key);
        this.revision++;
        this.changed(this.failed.size > 0);
      }
    } finally {
      this.running.delete(key);
    }
  }
}

export function overlay(remote: Annotation[], edits: Iterable<Edit>) {
  const merged = new Map(remote.map(a => [a.id, a]));
  for (const { key, value } of edits) {
    if (value === null) merged.delete(key);
    else if (typeof value !== "number") merged.set(key, value);
  }
  return [...merged.values()];
}
