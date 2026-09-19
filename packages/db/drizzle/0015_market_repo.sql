DROP INDEX "hearthscale"."market_entry_repo_idx";--> statement-breakpoint
CREATE INDEX "market_entry_repo_idx" ON "hearthscale"."market_entry" USING btree ("repo");