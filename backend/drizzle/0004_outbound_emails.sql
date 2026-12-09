CREATE TYPE "public"."outbound_email_kind" AS ENUM('confirmation', 'shipped', 'delivered', 'refund');--> statement-breakpoint
CREATE TABLE "outbound_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"kind" "outbound_email_kind" NOT NULL,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "outbound_emails_dedupe" ON "outbound_emails" USING btree ("order_id","kind","dedupe_key");--> statement-breakpoint
CREATE INDEX "outbound_emails_unsent" ON "outbound_emails" USING btree ("sent_at");