import {
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

// Digests only. A retired key must never bootstrap a second, empty library.
export const syncKeys = pgTable("sync_keys", {
  owner: text("owner").primaryKey(),
  successor: text("successor"),
});

export const books = pgTable(
  "books",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    owner: text("owner").notNull(),
    title: text("title").notNull(),
    author: text("author").notNull().default(""),
    sha256: text("sha256"),
    shelf: text("shelf").notNull().default(""),
    pageCount: integer("page_count").notNull(),
    size: integer("size").notNull(),
    chunkCount: integer("chunk_count").notNull(),
    ready: integer("ready").notNull().default(0),
    color: text("color").notNull(),
    lastPage: integer("last_page").notNull().default(1),
    lastDevice: text("last_device").notNull().default(""),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("books_owner_idx").on(t.owner)],
);

export const bookChunks = pgTable(
  "book_chunks",
  {
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    data: bytea("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.bookId, t.idx] })],
);

export const annotations = pgTable(
  "annotations",
  {
    id: uuid("id").notNull(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    page: integer("page").notNull(),
    type: text("type").notNull(),
    color: text("color").notNull(),
    data: jsonb("data").notNull(),
    revision: uuid("revision"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.bookId, t.id] }), index("annotations_book_idx").on(t.bookId)],
);

export const annotationHistory = pgTable(
  "annotation_history",
  {
    bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
    annotationId: uuid("annotation_id").notNull(),
    id: uuid("id").defaultRandom().notNull(),
    snapshot: jsonb("snapshot").notNull(),
  },
  t => [primaryKey({ columns: [t.bookId, t.annotationId, t.id] })],
);

export const settings = pgTable("settings", {
  owner: text("owner").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
