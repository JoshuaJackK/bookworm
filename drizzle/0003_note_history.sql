CREATE TABLE "annotation_history" (
	"book_id" uuid NOT NULL,
	"annotation_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "annotation_history_book_id_annotation_id_id_pk" PRIMARY KEY("book_id","annotation_id","id")
);
--> statement-breakpoint
ALTER TABLE "annotations" ADD COLUMN "revision" uuid;--> statement-breakpoint
ALTER TABLE "annotation_history" ADD CONSTRAINT "annotation_history_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;