DELETE FROM "hearthscale"."linked_device";--> statement-breakpoint
ALTER TABLE "hearthscale"."linked_device" ADD COLUMN "kind" text NOT NULL;
