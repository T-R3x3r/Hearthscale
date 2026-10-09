ALTER TABLE "hearthscale"."market_entry" DROP CONSTRAINT "market_entry_owner_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ALTER COLUMN "owner_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ADD CONSTRAINT "market_entry_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "hearthscale"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ADD CONSTRAINT "market_entry_owner_kept" CHECK ("hearthscale"."market_entry"."owner_user_id" is not null or "hearthscale"."market_entry"."state" = 'removed');