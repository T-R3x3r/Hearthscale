CREATE TABLE "hearthscale"."sign_in_mail" (
	"id" text PRIMARY KEY NOT NULL,
	"email_hash" text NOT NULL,
	"payload" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_mail_email_hash_unique" UNIQUE("email_hash")
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."sign_in_request" (
	"id" text PRIMARY KEY NOT NULL,
	"email_hash" text NOT NULL,
	"ip_hash" text NOT NULL,
	"kind" text NOT NULL,
	"sent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sign_in_request_created_idx" ON "hearthscale"."sign_in_request" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "sign_in_request_email_idx" ON "hearthscale"."sign_in_request" USING btree ("email_hash","created_at");--> statement-breakpoint
CREATE INDEX "sign_in_request_ip_idx" ON "hearthscale"."sign_in_request" USING btree ("ip_hash","created_at");--> statement-breakpoint
DELETE FROM "hearthscale"."account" WHERE "provider_id" = 'credential';
--> statement-breakpoint
DELETE FROM "hearthscale"."verification";
--> statement-breakpoint
DELETE FROM "hearthscale"."session";
--> statement-breakpoint
ALTER TABLE "hearthscale"."account" DROP COLUMN "password";
