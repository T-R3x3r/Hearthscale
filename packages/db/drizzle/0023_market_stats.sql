CREATE TABLE "hearthscale"."market_rating" (
	"entry_id" text NOT NULL,
	"user_id" text NOT NULL,
	"stars" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_rating_entry_id_user_id_pk" PRIMARY KEY("entry_id","user_id"),
	CONSTRAINT "market_rating_stars_valid" CHECK ("hearthscale"."market_rating"."stars" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."market_entry" ADD COLUMN "downloads" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_rating" ADD CONSTRAINT "market_rating_entry_id_market_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "hearthscale"."market_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."market_rating" ADD CONSTRAINT "market_rating_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "hearthscale"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_rating_user_idx" ON "hearthscale"."market_rating" USING btree ("user_id");