"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { overlay, type Outbox } from "@/lib/client/outbox";
import type { Annotation } from "@/lib/types";

type Change = { id: string; before: Annotation | null; after: Annotation | null };

/** Оптимистичные изменения, очередь отправки на сервер и отмена/повтор. */
export function useAnnotations(outbox: RefObject<Outbox | null>) {
  const [list, setList] = useState<Annotation[]>([]);
  const ref = useRef<Annotation[]>([]);
  const past = useRef<Change[]>([]);
  const future = useRef<Change[]>([]);
  const [history, setHistory] = useState({ undo: false, redo: false });

  const put = useCallback((next: Annotation[]) => {
    ref.current = next;
    setList(next.filter(a => !a.deletedAt));
  }, []);

  const apply = useCallback(
    (id: string, value: Annotation | null) => {
      const previous = ref.current.find(a => a.id === id);
      const base = previous?.updatedAt ?? previous?.createdAt;
      const now = new Date(Math.max(Date.now(), base ? Date.parse(base) + 1 : 0)).toISOString();
      if (!value && previous) value = { ...previous, deletedAt: now, updatedAt: now };
      else if (value && previous) value = { ...value, updatedAt: now, deletedAt: value.deletedAt ?? null };
      else if (value) value = { ...value, updatedAt: value.updatedAt ?? value.createdAt, deletedAt: value.deletedAt ?? null };
      const rest = ref.current.filter((a) => a.id !== id);
      put(value ? [...rest, value] : rest);
      outbox.current!.add({ key: id, value, bases: base ? [base] : [] });
    },
    [outbox, put],
  );

  const commit = useCallback(
    (id: string, after: Annotation | null) => {
      const before = ref.current.find((a) => a.id === id) ?? null;
      past.current.push({ id, before, after });
      future.current = [];
      setHistory({ undo: true, redo: false });
      apply(id, after);
    },
    [apply],
  );

  const create = useCallback(
    (a: Pick<Annotation, "page" | "type" | "color" | "data">) => {
      // Повторный проход по тем же словам меняет оттенок, не наслаивая чернила.
      const range = a.data.wordRange;
      if (range && (a.type === "highlight" || a.type === "underline")) {
        const existing = ref.current.find(item =>
          !item.deletedAt && item.page === a.page && item.type === a.type &&
          item.data.wordRange?.[0] === range[0] && item.data.wordRange[1] === range[1],
        );
        if (existing) {
          if (existing.color !== a.color) commit(existing.id, { ...existing, ...a });
          return;
        }
      }
      const id =
        typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
              (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
            );
      commit(id, { ...a, id, createdAt: new Date().toISOString() });
    },
    [commit],
  );

  const step = useCallback(
    (redo: boolean) => {
      const change = (redo ? future : past).current.pop();
      if (!change) return;
      (redo ? past : future).current.push(change);
      setHistory({ undo: past.current.length > 0, redo: future.current.length > 0 });
      apply(change.id, redo ? change.after : change.before);
    },
    [apply],
  );

  /** Принимает серверное состояние, только если локально ничего не менялось во время запроса. */
  const snapshot = useCallback(() => {
    const queue = outbox.current!;
    const revision = queue.revision;
    return (remote: Annotation[]) => {
      if (queue.revision !== revision) return;
      const next = overlay(remote, queue.pending.values());
      if (JSON.stringify(next) !== JSON.stringify(ref.current)) put(next);
    };
  }, [outbox, put]);

  return { list, ref, history, create, update: commit, step, snapshot };
}
