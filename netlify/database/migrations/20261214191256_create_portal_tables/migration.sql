CREATE TABLE "announcements" (
	"id" serial PRIMARY KEY,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"audience" text DEFAULT 'All Members',
	"author" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_settings" (
	"id" integer PRIMARY KEY,
	"signing_key" text DEFAULT (gen_random_uuid()::text || gen_random_uuid()::text) NOT NULL,
	CONSTRAINT "api_settings_singleton" CHECK ("id" = 1)
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" serial PRIMARY KEY,
	"member_id" integer NOT NULL,
	"service_date" text NOT NULL,
	"service_type" text NOT NULL,
	"present" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "attendance_member_id_service_date_service_type_unique" UNIQUE("member_id","service_date","service_type")
);
--> statement-breakpoint
CREATE TABLE "attendance_guest_counts" (
	"id" serial PRIMARY KEY,
	"service_date" text NOT NULL,
	"service_type" text NOT NULL,
	"attendee_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "attendance_guest_counts_service_date_service_type_unique" UNIQUE("service_date","service_type"),
	CONSTRAINT "attendance_guest_count_nonnegative" CHECK ("attendee_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL UNIQUE,
	"leader" text NOT NULL,
	"description" text,
	"leader_member_id" integer
);
--> statement-breakpoint
CREATE TABLE "homecells" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL UNIQUE,
	"leader" text NOT NULL,
	"leader_member_id" integer
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"visitor" text PRIMARY KEY,
	"attempts" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" serial PRIMARY KEY,
	"full_name" text NOT NULL,
	"gender" text,
	"date_of_birth" text,
	"phone" text,
	"whatsapp" text,
	"email" text,
	"home_address" text,
	"town" text,
	"marital_status" text,
	"occupation" text,
	"department" text,
	"water_baptism" text,
	"holy_spirit_baptism" text,
	"photo_url" text,
	"membership_status" text DEFAULT 'Active',
	"position" text DEFAULT 'Member',
	"spouse_name" text,
	"spouse_phone" text,
	"spouse_church" text,
	"number_of_children" integer,
	"pastor_notes" text,
	"missed_services" integer DEFAULT 0,
	"homecell_id" integer,
	"shepherd_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"password" text NOT NULL,
	"role" text DEFAULT 'Secretary' NOT NULL,
	"member_id" integer,
	"session_version" integer DEFAULT 0 NOT NULL,
	"is_shepherd" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "login_attempts_expires_at_index" ON "login_attempts" ("expires_at");--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_member_id_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_leader_member_id_members_id_fkey" FOREIGN KEY ("leader_member_id") REFERENCES "members"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "homecells" ADD CONSTRAINT "homecells_leader_member_id_members_id_fkey" FOREIGN KEY ("leader_member_id") REFERENCES "members"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_homecell_id_homecells_id_fkey" FOREIGN KEY ("homecell_id") REFERENCES "homecells"("id");--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_shepherd_id_users_id_fkey" FOREIGN KEY ("shepherd_id") REFERENCES "users"("id");