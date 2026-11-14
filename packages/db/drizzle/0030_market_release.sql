CREATE TABLE "hearthscale"."market_release" (
	"entry_id" text NOT NULL,
	"version" text NOT NULL,
	"entry" jsonb NOT NULL,
	"replaced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_release_entry_id_version_pk" PRIMARY KEY("entry_id","version")
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."market_release" ADD CONSTRAINT "market_release_entry_id_market_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "hearthscale"."market_entry"("id") ON DELETE cascade ON UPDATE no action;