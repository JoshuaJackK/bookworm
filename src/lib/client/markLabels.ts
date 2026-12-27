import type { Annotation } from "../types";

export const KIND: Record<Annotation["type"], string> = {
  highlight: "Выделение",
  underline: "Подчёркивание",
  pen: "Рисунок пером",
  pencil: "Карандаш",
  note: "Заметка",
  bookmark: "Закладка",
};
