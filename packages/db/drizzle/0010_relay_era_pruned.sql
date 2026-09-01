DROP TABLE "hearthscale"."conversation" CASCADE;--> statement-breakpoint
DROP TABLE "hearthscale"."device" CASCADE;--> statement-breakpoint
DROP TABLE "hearthscale"."message" CASCADE;--> statement-breakpoint
DROP TABLE "hearthscale"."pairing_code" CASCADE;--> statement-breakpoint
ALTER TABLE "hearthscale"."linked_device" DROP COLUMN "last_seen_at";