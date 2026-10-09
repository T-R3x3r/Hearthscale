ALTER TABLE "hearthscale"."market_entry" DROP CONSTRAINT "market_entry_kind_valid";--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ALTER COLUMN "owner_user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ALTER COLUMN "repo" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ADD CONSTRAINT "market_entry_kind_valid" CHECK ("hearthscale"."market_entry"."kind" in ('app', 'headless', 'connector', 'theme'));