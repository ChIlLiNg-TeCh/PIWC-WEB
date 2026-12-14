import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  password: text().notNull(),
  role: text().notNull().default("Secretary"),
  memberId: integer("member_id"),
  sessionVersion: integer("session_version").notNull().default(0),
  isShepherd: integer("is_shepherd").notNull().default(0),
});

export const departments = pgTable("departments", {
  id: serial().primaryKey(),
  name: text().notNull().unique(),
  leader: text().notNull(),
  description: text(),
  leaderMemberId: integer("leader_member_id").references(() => members.id, {
    onDelete: "set null",
  }),
});

export const homecells = pgTable("homecells", {
  id: serial().primaryKey(),
  name: text().notNull().unique(),
  leader: text().notNull(),
  leaderMemberId: integer("leader_member_id").references(
    (): AnyPgColumn => members.id,
    { onDelete: "set null" },
  ),
});

export const members = pgTable("members", {
  id: serial().primaryKey(),
  fullName: text("full_name").notNull(),
  gender: text(),
  dateOfBirth: text("date_of_birth"),
  phone: text(),
  whatsapp: text(),
  email: text(),
  homeAddress: text("home_address"),
  town: text(),
  maritalStatus: text("marital_status"),
  occupation: text(),
  department: text(),
  waterBaptism: text("water_baptism"),
  holySpiritBaptism: text("holy_spirit_baptism"),
  photoUrl: text("photo_url"),
  membershipStatus: text("membership_status").default("Active"),
  position: text().default("Member"),
  spouseName: text("spouse_name"),
  spousePhone: text("spouse_phone"),
  spouseChurch: text("spouse_church"),
  numberOfChildren: integer("number_of_children"),
  pastorNotes: text("pastor_notes"),
  missedServices: integer("missed_services").default(0),
  homecellId: integer("homecell_id").references(
    (): AnyPgColumn => homecells.id,
  ),
  shepherdId: integer("shepherd_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

export const attendance = pgTable(
  "attendance",
  {
    id: serial().primaryKey(),
    memberId: integer("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    serviceDate: text("service_date").notNull(),
    serviceType: text("service_type").notNull(),
    present: integer().notNull().default(0),
  },
  (table) => [
    unique().on(table.memberId, table.serviceDate, table.serviceType),
  ],
);

export const attendanceGuestCounts = pgTable(
  "attendance_guest_counts",
  {
    id: serial().primaryKey(),
    serviceDate: text("service_date").notNull(),
    serviceType: text("service_type").notNull(),
    attendeeCount: integer("attendee_count").notNull().default(0),
  },
  (table) => [
    unique().on(table.serviceDate, table.serviceType),
    check(
      "attendance_guest_count_nonnegative",
      sql`${table.attendeeCount} >= 0`,
    ),
  ],
);

export const announcements = pgTable("announcements", {
  id: serial().primaryKey(),
  title: text().notNull(),
  body: text().notNull(),
  audience: text().default("All Members"),
  author: text(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

export const apiSettings = pgTable(
  "api_settings",
  {
    id: integer().primaryKey(),
    signingKey: text("signing_key")
      .notNull()
      .default(sql`(gen_random_uuid()::text || gen_random_uuid()::text)`),
  },
  (table) => [check("api_settings_singleton", sql`${table.id} = 1`)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    visitor: text().primaryKey(),
    attempts: integer().notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
  },
  (table) => [index().on(table.expiresAt)],
);
