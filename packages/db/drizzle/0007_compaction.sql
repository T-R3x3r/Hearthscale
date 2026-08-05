ALTER TABLE "hearthscale"."conversation" ADD COLUMN "compacted_through_sequence" integer;--> statement-breakpoint
ALTER TABLE "hearthscale"."conversation" ADD COLUMN "compaction_summary" text;