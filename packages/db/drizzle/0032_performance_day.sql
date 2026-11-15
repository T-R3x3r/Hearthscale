ALTER TABLE "hearthscale"."model_performance" RENAME COLUMN "week" TO "day";--> statement-breakpoint
ALTER INDEX "hearthscale"."model_performance_week_idx" RENAME TO "model_performance_day_idx";