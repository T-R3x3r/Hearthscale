CREATE TABLE "hearthscale"."linked_device" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint_id" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."linked_device" ADD CONSTRAINT "linked_device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "hearthscale"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "linked_device_endpoint_id_idx" ON "hearthscale"."linked_device" USING btree ("endpoint_id");--> statement-breakpoint
CREATE UNIQUE INDEX "linked_device_token_hash_idx" ON "hearthscale"."linked_device" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "linked_device_user_id_idx" ON "hearthscale"."linked_device" USING btree ("user_id");