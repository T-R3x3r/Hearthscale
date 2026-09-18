CREATE TABLE "hearthscale"."market_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"owner_user_id" text,
	"repo" text,
	"source_repo" text,
	"state" text NOT NULL,
	"entry" jsonb,
	"featured" boolean DEFAULT false NOT NULL,
	"release_etag" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_entry_kind_valid" CHECK ("hearthscale"."market_entry"."kind" in ('app', 'plugin', 'connector', 'theme')),
	CONSTRAINT "market_entry_state_valid" CHECK ("hearthscale"."market_entry"."state" in ('listed', 'withheld', 'archived', 'removed'))
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."market_scan" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_id" text NOT NULL,
	"version" text NOT NULL,
	"findings" jsonb NOT NULL,
	"passed" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ADD CONSTRAINT "market_entry_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "hearthscale"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_scan" ADD CONSTRAINT "market_scan_entry_id_market_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "hearthscale"."market_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_entry_repo_idx" ON "hearthscale"."market_entry" USING btree ("repo");--> statement-breakpoint
CREATE INDEX "market_entry_owner_idx" ON "hearthscale"."market_entry" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "market_entry_state_idx" ON "hearthscale"."market_entry" USING btree ("state");--> statement-breakpoint
CREATE INDEX "market_scan_entry_idx" ON "hearthscale"."market_scan" USING btree ("entry_id","created_at");