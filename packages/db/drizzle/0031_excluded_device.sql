CREATE TABLE "hearthscale"."excluded_device" (
	"device_id" text PRIMARY KEY NOT NULL,
	"excluded_at" timestamp with time zone DEFAULT now() NOT NULL
);
