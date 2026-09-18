CREATE TABLE "hearthscale"."docs_feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"path" text NOT NULL,
	"opinion" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "docs_feedback_opinion_valid" CHECK ("hearthscale"."docs_feedback"."opinion" in ('good', 'bad'))
);
--> statement-breakpoint
CREATE INDEX "docs_feedback_path_idx" ON "hearthscale"."docs_feedback" USING btree ("path");