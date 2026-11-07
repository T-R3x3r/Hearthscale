CREATE TABLE "hearthscale"."model_part" (
	"id" serial PRIMARY KEY NOT NULL,
	"family" text NOT NULL,
	"role" text NOT NULL,
	"rank" integer NOT NULL,
	"repo" text NOT NULL,
	"path" text NOT NULL,
	"revision" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "model_part_file_idx" ON "hearthscale"."model_part" USING btree ("family","role","repo","path");