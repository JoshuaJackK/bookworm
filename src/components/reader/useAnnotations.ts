"use client";

import { translate as tr } from "@/lib/client/i18n";
import { useCallback, useRef, useState } from "react";
import { removeAnnotation, saveAnnotation } from "@/lib/client/api";
import type { Annotation } from "@/lib/types";

type Change = { id: string; before: Annotation | null; after: Annotation | null };

/** Оптимистичные изменения, очередь отправки на сервер и отмена/повтор. */
export function useAnnotations(bookId: string, onError: (m: string) => void) {
  const [list, setList] = useState<Annotation[]>([]);
  const ref = useRef<Annotation[]>([]);
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  const version = useRef(0);
  const past = useRef<Change[]>([]);
  const future = useRef<Change[]>([]);
  const [history, setHistory] = useState({ undo: false, redo: false });

  const put = useCallback((next: Annotation[]) => {
    ref.current = next;
    setList(next);
  }, []);

  const apply = useCallback(
    (id: string, value: Annotation | null) => {
      version.current++;
      pending.current++;
      const rest = ref.current.filter((a) => a.id !== id);
      put(value ? [...rest, value] : rest);
      queue.current = queue.current
        .then(async () => {
          if (value) await saveAnnotation(bookId, value);
          else await removeAnnotation(bookId, id);
        })
        .catch((e) => onError(tr("Не сохранено: {0}", tr((e as Error).message))))
        .finally(() => {
          pending.current--;
        });
    },
    [bookId, onError, put],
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
          item.page === a.page && item.type === a.type &&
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
    const v = version.current;
    return (remote: Annotation[]) => {
      if (pending.current || version.current !== v) return;
      const key = (l: Annotation[]) =>
        JSON.stringify(l.map((a) => [a.id, a.color, a.data.text, a.data.label]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))));
      if (key(remote) !== key(ref.current)) put(remote);
    };
  }, [put]);

  return { list, ref, history, create, update: commit, step, snapshot };
}
