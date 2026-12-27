ALTER TABLE "annotations" DROP CONSTRAINT "annotations_pkey";--> statement-breakpoint
ALTER TABLE "annotations" ADD CONSTRAINT "annotations_book_id_id_pk" PRIMARY KEY("book_id","id");--> statement-breakpoint
ALTER TABLE "annotations" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "sha256" text;