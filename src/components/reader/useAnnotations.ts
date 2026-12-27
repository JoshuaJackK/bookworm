"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { newRevision, revise, versionOf } from "@/lib/client/conflicts";
import { overlay, type Outbox } from "@/lib/client/outbox";
import type { Annotation } from "@/lib/types";

type Change = { expected: string; id: string; before: Annotation | null; after: Annotation | null };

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
    (id: string, value: Annotation | null, source?: Annotation, restore = false) => {
      const next = source ? revise(source, value) : value && {
        ...value, updatedAt: value.updatedAt ?? value.createdAt, deletedAt: value.deletedAt ?? null,
      };
      if (!next) return;
      const rest = ref.current.filter(a => a.id !== id);
      put([...rest, next]);
      outbox.current!.add({ key: id, value: next, bases: source ? [versionOf(source)] : [], restore });
      return versionOf(next);
    },
    [outbox, put],
  );

  const commit = useCallback(
    (id: string, after: Annotation | null, source?: Annotation, restore = false) => {
      const before = ref.current.find(a => a.id === id);
      const expected = apply(id, after, source ?? before, restore);
      if (!expected) return;
      past.current.push({ id, before: before ?? null, after, expected });
      future.current = [];
      setHistory({ undo: true, redo: false });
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
      const id = newRevision();
      commit(id, { ...a, id, createdAt: new Date().toISOString() });
    },
    [commit],
  );

  const step = useCallback(
    (redo: boolean) => {
      const change = (redo ? future : past).current.pop();
      if (!change) return;
      const current = ref.current.find(a => a.id === change.id);
      if (current && versionOf(current) === change.expected) {
        const value = redo ? change.after : change.before;
        const expected = apply(change.id, value, current, !!current.deletedAt && !!value && !value.deletedAt);
        if (expected) {
          (redo ? past : future).current.push({ ...change, expected });
          const next = (redo ? future : past).current.findLast(item => item.id === change.id);
          if (next) next.expected = expected;
        }
      }
      setHistory({ undo: past.current.length > 0, redo: future.current.length > 0 });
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
