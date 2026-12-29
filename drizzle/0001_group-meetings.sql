ALTER TABLE "bookings" ADD COLUMN "co_host_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "ical_uid" text;