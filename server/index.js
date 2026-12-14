// Express API for authentication and PIWC church membership records.
import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import sqlite3 from "sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getMemberAgeGroup, memberAgeGroups } from "../memberGroups.js";
import { membershipStatuses } from "../memberOptions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const production = process.env.NODE_ENV === "production";
const bundledDatabasePath = path.join(__dirname, "piwc.db");
const distPath = path.resolve(__dirname, "../dist");
if (production && !existsSync(path.join(distPath, "index.html")))
  throw new Error("Production frontend build is missing; run npm run build");
const databasePath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : bundledDatabasePath;
if (production && databasePath === bundledDatabasePath)
  throw new Error(
    "Set DATABASE_PATH to a persistent database outside the app bundle",
  );
if (production && !process.env.DATABASE_PATH)
  throw new Error("DATABASE_PATH is required in production");
if (production && !process.env.TRUST_PROXY)
  throw new Error(
    "TRUST_PROXY must identify the HTTPS reverse proxy in production",
  );

const configuredJwtSecret = process.env.JWT_SECRET;
if (production && !configuredJwtSecret)
  throw new Error("JWT_SECRET is required in production");
if (configuredJwtSecret && Buffer.byteLength(configuredJwtSecret) < 32)
  throw new Error("JWT_SECRET must be at least 32 bytes");
const JWT_SECRET = configuredJwtSecret || randomBytes(32).toString("hex");
const PORT = Number(process.env.PORT) || 3001;
const APP_ORIGIN =
  process.env.APP_ORIGIN || (production ? "" : "http://localhost:5174");
if (!APP_ORIGIN) throw new Error("APP_ORIGIN is required in production");
let appOrigin;
try {
  const parsedOrigin = new URL(APP_ORIGIN);
  if (
    parsedOrigin.origin !== APP_ORIGIN.replace(/\/$/, "") ||
    (production && parsedOrigin.protocol !== "https:")
  )
    throw new Error();
  appOrigin = parsedOrigin.origin;
} catch {
  throw new Error(
    "APP_ORIGIN must be a valid origin, and must use HTTPS in production",
  );
}

function validateTrustedProxy(value) {
  const entries = value.split(",").map((entry) => entry.trim());
  const hasInvalidEntry = entries.some((entry) => {
    if (entry === "loopback") return false;
    const [address, prefix, ...extra] = entry.split("/");
    const version = isIP(address);
    if (!version || extra.length) return true;
    if (prefix === undefined) return false;
    if (!/^\d+$/.test(prefix)) return true;
    const bits = Number(prefix);
    const maximum = version === 4 ? 32 : 128;
    const minimum = version === 4 ? 24 : 64;
    return bits < minimum || bits > maximum;
  });
  if (hasInvalidEntry)
    throw new Error(
      "TRUST_PROXY must use exact proxy IPs, loopback, or narrow CIDRs (/24+ IPv4, /64+ IPv6)",
    );
  return value;
}

const trustedProxy = production
  ? validateTrustedProxy(process.env.TRUST_PROXY)
  : false;

const officerRoles = [
  "Admin",
  "District Pastor",
  "Secretary",
  "Finance",
  "Protocol",
];
const shepherdRoles = ["Secretary", "Finance", "Protocol"];

const withMemberAgeGroup = (member) => {
  const grouping = getMemberAgeGroup(member.date_of_birth);
  return {
    ...member,
    age: grouping?.age ?? null,
    age_group: grouping?.age_group ?? null,
    age_group_key: grouping?.age_group_key ?? null,
    ministry_group: grouping?.ministry_group ?? null,
  };
};

const db = new sqlite3.Database(databasePath);
db.configure("busyTimeout", 30000);
const app = express();
app.set("trust proxy", trustedProxy);
app.use((req, res, next) => {
  if (production && !req.secure && req.path !== "/healthz")
    return res.redirect(308, `${appOrigin}${req.originalUrl}`);
  next();
});
app.use(
  helmet({
    contentSecurityPolicy: production
      ? {
          directives: {
            defaultSrc: ["'self'"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            imgSrc: ["'self'", "data:"],
            objectSrc: ["'none'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "https://fonts.googleapis.com"],
            styleSrcAttr: ["'unsafe-inline'"],
          },
        }
      : false,
  }),
);
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(cors({ origin: appOrigin, credentials: true }));
app.use((req, res, next) => {
  if (
    ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
    req.get("origin") &&
    req.get("origin") !== appOrigin
  )
    return res.status(403).json({ error: "Request origin is not allowed" });
  next();
});
app.use(cookieParser());
app.use(express.text({ type: "text/csv", limit: "5mb" }));
app.use(express.json({ limit: "5mb" }));

// Promise wrappers keep asynchronous SQLite calls readable and consistent.
const run = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.run(sql, params, function (error) {
      if (error) reject(error);
      else resolve({ id: this.lastID, changes: this.changes });
    }),
  );
const exec = (sql) =>
  new Promise((resolve, reject) =>
    db.exec(sql, (error) => (error ? reject(error) : resolve())),
  );
const get = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row))),
  );
const all = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.all(sql, params, (error, rows) =>
      error ? reject(error) : resolve(rows),
    ),
  );

app.get("/healthz", async (_req, res, next) => {
  try {
    await get("SELECT 1");
    res.set("Cache-Control", "no-store").json({ status: "ok" });
  } catch (error) {
    next(error);
  }
});

// Tables are created with IF NOT EXISTS so startup is safe for existing databases.
const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'Secretary', member_id INTEGER,
  session_version INTEGER NOT NULL DEFAULT 0, is_shepherd INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, leader TEXT NOT NULL, description TEXT
);
CREATE TABLE IF NOT EXISTS homecells (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, leader TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL, gender TEXT, date_of_birth TEXT,
  phone TEXT, whatsapp TEXT, email TEXT, home_address TEXT, town TEXT, marital_status TEXT,
  occupation TEXT, department TEXT, date_joined TEXT, baptism_date TEXT, water_baptism TEXT,
  holy_spirit_baptism TEXT, emergency_name TEXT, emergency_phone TEXT, next_of_kin TEXT,
  photo_url TEXT, membership_status TEXT DEFAULT 'Active', position TEXT DEFAULT 'Member',
  spouse TEXT, children TEXT, spouse_name TEXT, spouse_phone TEXT, spouse_church TEXT,
  number_of_children INTEGER, pastor_notes TEXT, missed_services INTEGER DEFAULT 0,
  homecell_id INTEGER REFERENCES homecells(id),
  shepherd_id INTEGER REFERENCES users(id),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL, service_date TEXT NOT NULL,
  service_type TEXT NOT NULL, present INTEGER NOT NULL DEFAULT 0,
  UNIQUE(member_id, service_date, service_type)
);
CREATE TABLE IF NOT EXISTS attendance_guest_counts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, service_date TEXT NOT NULL,
  service_type TEXT NOT NULL, attendee_count INTEGER NOT NULL DEFAULT 0 CHECK(attendee_count >= 0),
  UNIQUE(service_date, service_type)
);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
  audience TEXT DEFAULT 'All Members', author TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

async function ensureHomecellColumn() {
  const columns = await all("PRAGMA table_info(members)");
  if (!columns.some((column) => column.name === "homecell_id"))
    await run(
      "ALTER TABLE members ADD COLUMN homecell_id INTEGER REFERENCES homecells(id)",
    );
}

async function ensureShepherdColumn() {
  const columns = await all("PRAGMA table_info(members)");
  if (!columns.some((column) => column.name === "shepherd_id"))
    await run(
      "ALTER TABLE members ADD COLUMN shepherd_id INTEGER REFERENCES users(id)",
    );
}

async function ensureUserSessionVersion() {
  const columns = await all("PRAGMA table_info(users)");
  if (!columns.some((column) => column.name === "session_version"))
    await run(
      "ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0",
    );
}

async function ensureUserShepherdFlag() {
  const columns = await all("PRAGMA table_info(users)");
  if (!columns.some((column) => column.name === "is_shepherd"))
    await run(
      "ALTER TABLE users ADD COLUMN is_shepherd INTEGER NOT NULL DEFAULT 0",
    );
}

async function ensureGroupLeaderColumns() {
  for (const table of ["departments", "homecells"]) {
    const columns = await all(`PRAGMA table_info(${table})`);
    if (!columns.some((column) => column.name === "leader_member_id"))
      await run(
        `ALTER TABLE ${table} ADD COLUMN leader_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL`,
      );
  }
}

async function migrateNationalServiceStatus() {
  await run(
    "UPDATE members SET membership_status = 'National Service Personnel' WHERE LOWER(membership_status) = 'visitor'",
  );
}

const departmentRenames = [
  ["Choir / Music Ministry", "Music Department"],
  ["Ushering / Protocol", "Protocol Department"],
  ["Media / Sound / IT", "Media Department"],
  ["Prayer Ministry / Intercessors", "Prayer Department"],
  ["Youth Ministry (PENSA / Youth)", "Youth Ministry"],
  ["Children’s Ministry", "Children's Ministry"],
  ["Women’s Ministry", "Women's Ministry"],
  ["Men’s Ministry (PEMEM)", "PEMEM Ministry"],
  ["Men's Ministry", "PEMEM Ministry"],
  ["Evangelism / Outreach", "Evangelism Ministry"],
  ["Welfare / Visitation", "Sanitation Department"],
  ["Welfare Ministry", "Sanitation Department"],
];

async function ensureMemberFamilyFields() {
  const columns = await all("PRAGMA table_info(members)");
  const existingColumns = new Set(columns.map((column) => column.name));
  const additions = [
    ["spouse_name", "TEXT"],
    ["spouse_phone", "TEXT"],
    ["spouse_church", "TEXT"],
    ["number_of_children", "INTEGER"],
  ];
  for (const [name, type] of additions) {
    if (!existingColumns.has(name))
      await run(`ALTER TABLE members ADD COLUMN ${name} ${type}`);
  }

  if (existingColumns.has("spouse") && existingColumns.has("children")) {
    const legacyMembers = await all(
      `SELECT id, spouse, children, spouse_name, number_of_children FROM members
      WHERE ((spouse_name IS NULL OR spouse_name = '') AND COALESCE(spouse, '') <> '')
        OR (number_of_children IS NULL AND TRIM(COALESCE(children, '')) <> '')`,
    );
    for (const member of legacyMembers) {
      const updates = [];
      const values = [];
      if (!member.spouse_name && member.spouse) {
        updates.push("spouse_name = ?");
        values.push(member.spouse);
      }
      const childCount = String(member.children || "")
        .trim()
        .match(/^(\d+)(?:\s+children?)?$/i);
      if (member.number_of_children == null && childCount) {
        const count = Number(childCount[1]);
        if (Number.isSafeInteger(count)) {
          updates.push("number_of_children = ?");
          values.push(count);
        }
      }
      if (updates.length)
        await run(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`, [
          ...values,
          member.id,
        ]);
    }
  }
}

async function migrateDepartmentNames() {
  // Rename existing records while avoiding duplicate department rows.
  for (const [oldName, newName] of departmentRenames) {
    await run("UPDATE members SET department = ? WHERE department = ?", [
      newName,
      oldName,
    ]);
    await run(
      "DELETE FROM departments WHERE name = ? AND EXISTS (SELECT 1 FROM departments WHERE name = ?)",
      [oldName, newName],
    );
    await run("UPDATE departments SET name = ? WHERE name = ?", [
      newName,
      oldName,
    ]);
  }
}

async function ensureAdminAccount() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const name = process.env.INITIAL_ADMIN_NAME?.trim() || "Administrator";
  if (!!email !== !!password)
    throw new Error(
      "INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD must be configured together",
    );
  if (production && !email)
    throw new Error(
      "INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are required in production",
    );
  if (
    email &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 12 ||
      Buffer.byteLength(password) > 72)
  )
    throw new Error(
      "Initial admin email must be valid and password 12-72 bytes",
    );

  if (email) {
    const [configuredUser, legacyAdmin] = await Promise.all([
      get("SELECT id, role, name, email, password FROM users WHERE email = ?", [
        email,
      ]),
      get("SELECT id, role, name, email, password FROM users WHERE email = ?", [
        "admin@piwcakimtafo.com",
      ]),
    ]);
    if (configuredUser && configuredUser.role !== "Admin")
      throw new Error(
        "INITIAL_ADMIN_EMAIL is already assigned to a non-admin user",
      );
    const target = configuredUser || legacyAdmin;
    if (target) {
      const configurationMatches =
        target.email === email &&
        target.name === name &&
        target.role === "Admin" &&
        (await bcrypt.compare(password, target.password));
      if (!configurationMatches) {
        const hashedPassword = await bcrypt.hash(password, 12);
        await run(
          "UPDATE users SET name = ?, email = ?, password = ?, role = 'Admin', session_version = session_version + 1 WHERE id = ?",
          [name, email, hashedPassword, target.id],
        );
      }
      if (legacyAdmin && legacyAdmin.id !== target.id)
        await run("UPDATE users SET role = 'Member' WHERE id = ?", [
          legacyAdmin.id,
        ]);
    } else {
      const hashedPassword = await bcrypt.hash(password, 12);
      await run(
        "INSERT INTO users(name, email, password, role) VALUES (?, ?, ?, 'Admin')",
        [name, email, hashedPassword],
      );
      if (legacyAdmin)
        await run("UPDATE users SET role = 'Member' WHERE id = ?", [
          legacyAdmin.id,
        ]);
    }
    return;
  }

  const admin = await get("SELECT id FROM users WHERE role = 'Admin' LIMIT 1");
  if (admin) return;
  const generatedPassword = randomBytes(24).toString("base64url");
  await run(
    "INSERT INTO users(name, email, password, role) VALUES (?, ?, ?, ?)",
    [
      "Local Administrator",
      "admin@localhost.invalid",
      await bcrypt.hash(generatedPassword, 12),
      "Admin",
    ],
  );
  console.warn(
    `Generated local admin credentials for admin@localhost.invalid: ${generatedPassword}`,
  );
}

async function initializeDatabase() {
  // Create tables and migrate existing data before loading optional development defaults.
  await exec(schema);
  await ensureHomecellColumn();
  await ensureShepherdColumn();
  await ensureUserSessionVersion();
  await ensureUserShepherdFlag();
  await ensureGroupLeaderColumns();
  await ensureMemberFamilyFields();
  await migrateNationalServiceStatus();
  await migrateDepartmentNames();
  const existingMembers = await get("SELECT COUNT(*) AS count FROM members");
  await ensureAdminAccount();
  if (production || existingMembers.count) return;

  const departments = [
    [
      "Music Department",
      "Kofi Mensah",
      "Leading worship through music and praise.",
    ],
    [
      "Protocol Department",
      "Akosua Darko",
      "Welcoming and serving congregants with excellence.",
    ],
    [
      "Media Department",
      "Kwame Osei",
      "Supporting worship through technology and media.",
    ],
    [
      "Prayer Department",
      "Ama Boateng",
      "Standing in prayer for the church and community.",
    ],
    [
      "Youth Ministry",
      "Yaw Asare",
      "Nurturing young people in faith and leadership.",
    ],
    [
      "Children's Ministry",
      "Adwoa Nyame",
      "Teaching children the Word of God.",
    ],
    [
      "Women's Ministry",
      "Grace Addo",
      "Encouraging women in spiritual growth and service.",
    ],
    [
      "PEMEM Ministry",
      "Emmanuel Tetteh",
      "Building godly men and strong families.",
    ],
    [
      "Evangelism Ministry",
      "Samuel Kusi",
      "Taking the Gospel to our community.",
    ],
    [
      "Sanitation Department",
      "Esi Acheampong",
      "Caring for members through visits and support.",
    ],
  ];
  const departmentCount = await get(
    "SELECT COUNT(*) AS count FROM departments",
  );
  if (!departmentCount.count)
    for (const department of departments)
      await run(
        "INSERT INTO departments(name, leader, description) VALUES (?, ?, ?)",
        department,
      );

  const announcementCount = await get(
    "SELECT COUNT(*) AS count FROM announcements",
  );
  if (!announcementCount.count) {
    await run(
      "INSERT INTO announcements(title,body,audience,author) VALUES (?, ?, ?, ?)",
      [
        "Welcome to PIWC Akim Tafo",
        "The church office is using the membership records system to support our congregation.",
        "All Members",
        "Pastor",
      ],
    );
    await run(
      "INSERT INTO announcements(title,body,audience,author) VALUES (?, ?, ?, ?)",
      [
        "Midweek Bible Study",
        "Join us this Wednesday at 6:30 PM for Bible study. Please arrive early for fellowship.",
        "All Members",
        "Secretary",
      ],
    );
  }
}

async function seed() {
  await run("PRAGMA foreign_keys = ON");
  await run("BEGIN IMMEDIATE");
  try {
    await initializeDatabase();
    await run("COMMIT");
  } catch (error) {
    await run("ROLLBACK");
    throw error;
  }
}

const auth = (req, res, next) => {
  const token = req.cookies?.piwc_session;
  if (!token) return res.status(401).json({ error: "Authentication required" });
  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
  get("SELECT role, session_version FROM users WHERE id = ?", [claims.id])
    .then((user) => {
      if (
        !user ||
        user.role !== claims.role ||
        user.session_version !== claims.sessionVersion
      )
        return res.status(401).json({ error: "Invalid or expired session" });
      if (!officerRoles.includes(user.role))
        return res.status(403).json({ error: "Admin portal access required" });
      req.user = { ...claims, role: user.role };
      next();
    })
    .catch(next);
};

const adminOnly = (req, res, next) => {
  if (!["Admin", "District Pastor"].includes(req.user.role))
    return res.status(403).json({ error: "Administrator access required" });
  next();
};

const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role))
      return res
        .status(403)
        .json({ error: "You do not have permission for this action" });
    next();
  };

const birthdaySql = (period) => {
  // Calculate the next occurrence of each birthday in the current or following year.
  const nextBirthday = `CASE
    WHEN date(CAST(strftime('%Y', 'now') AS INTEGER) || '-' || substr(date_of_birth, 6, 5)) >= date('now')
    THEN date(CAST(strftime('%Y', 'now') AS INTEGER) || '-' || substr(date_of_birth, 6, 5))
    ELSE date(CAST(strftime('%Y', 'now') AS INTEGER) + 1 || '-' || substr(date_of_birth, 6, 5))
  END`;
  const condition =
    period === "today"
      ? `${nextBirthday} = date('now')`
      : period === "this-week"
        ? `${nextBirthday} BETWEEN date('now') AND date('now', '+7 days')`
        : `strftime('%m', date_of_birth) = strftime('%m', 'now')`;
  // Return age and month/day fields so the frontend can display and sort birthdays.
  return `SELECT *, CAST(strftime('%Y', ${nextBirthday}) AS INTEGER) - CAST(substr(date_of_birth,1,4) AS INTEGER) AS age,
    CAST(strftime('%m', date_of_birth) AS INTEGER) AS birth_month,
    CAST(strftime('%d', date_of_birth) AS INTEGER) AS birth_day
    FROM members WHERE ${condition}
    ORDER BY birth_month, birth_day`;
};

const memberFields = [
  "full_name",
  "gender",
  "date_of_birth",
  "phone",
  "whatsapp",
  "email",
  "home_address",
  "town",
  "marital_status",
  "occupation",
  "department",
  "water_baptism",
  "holy_spirit_baptism",
  "photo_url",
  "membership_status",
  "position",
  "spouse_name",
  "spouse_phone",
  "spouse_church",
  "number_of_children",
  "pastor_notes",
  "missed_services",
];
const importFields = [...memberFields, "homecell", "shepherd_email"];
const maritalFamilyFields = [
  "spouse_name",
  "spouse_phone",
  "spouse_church",
  "number_of_children",
];

function getMemberFieldValue(record, field, clearMaritalFamilyFields = false) {
  if (clearMaritalFamilyFields && maritalFamilyFields.includes(field))
    return null;
  if (field === "homecell_id" || field === "shepherd_id")
    return record[field] ?? null;
  if (field === "number_of_children")
    return record[field] == null || record[field] === ""
      ? null
      : Number(record[field]);
  return record[field] ?? "";
}

const attendanceServiceTypes = [
  "Sunday Service",
  "Wednesday Bible Study",
  "Friday Prayer Meeting",
  "All Night",
  "Special Program",
];
const memberTextLimits = {
  full_name: 200,
  gender: 20,
  phone: 50,
  whatsapp: 50,
  email: 254,
  home_address: 500,
  town: 120,
  marital_status: 30,
  occupation: 120,
  department: 120,
  water_baptism: 20,
  holy_spirit_baptism: 20,
  photo_url: 4 * 1024 * 1024,
  membership_status: 30,
  position: 60,
  spouse_name: 200,
  spouse_phone: 50,
  spouse_church: 200,
  pastor_notes: 5000,
  homecell: 200,
  shepherd_email: 254,
};
function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateMemberRecord(
  record,
  { requireName = false, requireDateOfBirth = false } = {},
) {
  if (!record || typeof record !== "object" || Array.isArray(record))
    return "Member data must be an object";
  if (
    (requireName || "full_name" in record) &&
    (typeof record.full_name !== "string" || !record.full_name.trim())
  )
    return "Full name is required";
  if (
    requireDateOfBirth &&
    (typeof record.date_of_birth !== "string" || !record.date_of_birth)
  )
    return "Date of birth is required";

  for (const [field, maximum] of Object.entries(memberTextLimits)) {
    const value = record[field];
    if (value == null) continue;
    if (typeof value !== "string") return `${field} must be a text value`;
    if (value.length > maximum)
      return `${field} must be ${maximum} characters or fewer`;
  }

  for (const field of ["date_of_birth"]) {
    const value = record[field];
    if (value == null || value === "") continue;
    if (!isValidDate(value) || value > new Date().toISOString().slice(0, 10))
      return `${field} must be a valid date that is not in the future`;
  }
  if (record.gender && !["Male", "Female"].includes(record.gender))
    return "gender must be Male or Female";
  if (
    record.marital_status &&
    !["Single", "Married", "Widowed", "Divorced"].includes(
      record.marital_status,
    )
  )
    return "marital_status is invalid";
  if (
    record.membership_status &&
    !membershipStatuses.includes(record.membership_status)
  )
    return "membership_status is invalid";
  if (record.water_baptism && !["Yes", "No"].includes(record.water_baptism))
    return "water_baptism must be Yes or No";
  if (
    record.holy_spirit_baptism &&
    !["Yes", "No"].includes(record.holy_spirit_baptism)
  )
    return "holy_spirit_baptism must be Yes or No";
  if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email))
    return "Email address is invalid";
  if (
    record.missed_services != null &&
    record.missed_services !== "" &&
    (!/^\d+$/.test(String(record.missed_services)) ||
      !Number.isSafeInteger(Number(record.missed_services)))
  )
    return "missed_services must be a non-negative whole number";
  if (
    record.number_of_children != null &&
    record.number_of_children !== "" &&
    (!/^\d+$/.test(String(record.number_of_children)) ||
      !Number.isSafeInteger(Number(record.number_of_children)))
  )
    return "number_of_children must be a non-negative whole number";
  return null;
}

function parsePositiveInteger(value) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+$/.test(value))
  )
    return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseCsv(text) {
  const rows = [];
  let values = [];
  let value = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (quoted) {
      if (character === '"' && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
        if (character === "\n") line += 1;
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === ",") {
      values.push(value);
      value = "";
    } else if (character === "\n" || character === "\r") {
      values.push(value);
      if (values.some((cell) => cell.trim()))
        rows.push({ line: rowLine, values });
      values = [];
      value = "";
      if (character === "\r" && text[i + 1] === "\n") i += 1;
      line += 1;
      rowLine = line;
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field");
  values.push(value);
  if (values.some((cell) => cell.trim())) rows.push({ line: rowLine, values });
  return rows;
}

const memberIdentity = (member) => ({
  email: String(member.email || "")
    .trim()
    .toLowerCase(),
  nameAndPhone:
    member.phone && member.full_name
      ? `${String(member.full_name).trim().toLowerCase()}|${String(member.phone).replace(/\D/g, "")}`
      : "",
});

const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "strict",
  path: "/",
};
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again later." },
});

app.post("/api/auth/login", loginLimiter, async (req, res) => {
  // Validate credentials and issue a short-lived, HTTP-only session cookie.
  const { email, password } = req.body || {};
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password ||
    email.length > 254 ||
    Buffer.byteLength(password) > 72
  )
    return res.status(400).json({ error: "Email and password are required" });
  const user = await get("SELECT * FROM users WHERE email = ?", [
    email.trim().toLowerCase(),
  ]);
  if (!user || !(await bcrypt.compare(password, user.password)))
    return res.status(401).json({ error: "Invalid email or password" });
  if (!officerRoles.includes(user.role))
    return res.status(403).json({ error: "Admin portal access required" });
  const token = jwt.sign(
    {
      id: user.id,
      role: user.role,
      memberId: user.member_id,
      sessionVersion: user.session_version,
    },
    JWT_SECRET,
    { expiresIn: "1h" },
  );
  res.cookie("piwc_session", token, {
    ...cookieOptions,
    maxAge: 60 * 60 * 1000,
  });
  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      memberId: user.member_id,
    },
  });
});

app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("piwc_session", cookieOptions);
  res.status(204).end();
});

app.get("/api/auth/session", auth, async (req, res) => {
  const user = await get(
    "SELECT id, name, email, role, member_id AS memberId FROM users WHERE id = ?",
    [req.user.id],
  );
  if (!user)
    return res.status(401).json({ error: "Invalid or expired session" });
  res.json({ user });
});

app.post(
  "/api/members",
  auth,
  authorize("Admin", "District Pastor", "Secretary", "Protocol"),
  async (req, res) => {
    // Whitelist accepted fields so callers cannot insert arbitrary database columns.
    const validationError = validateMemberRecord(req.body, {
      requireName: true,
      requireDateOfBirth: true,
    });
    if (validationError)
      return res.status(400).json({ error: validationError });
    const homecellProvided =
      req.body.homecell_id != null && req.body.homecell_id !== "";
    const homecellId = homecellProvided
      ? parsePositiveInteger(req.body.homecell_id)
      : null;
    if (
      homecellProvided &&
      (homecellId === null ||
        !(await get("SELECT id FROM homecells WHERE id = ?", [homecellId])))
    )
      return res.status(400).json({ error: "Select a valid homecell" });
    const shepherdProvided =
      req.body.shepherd_id != null && req.body.shepherd_id !== "";
    const shepherdId = shepherdProvided
      ? parsePositiveInteger(req.body.shepherd_id)
      : null;
    if (
      shepherdProvided &&
      (shepherdId === null ||
        !(await get(
          "SELECT id FROM users WHERE id = ? AND is_shepherd = 1 AND role IN (?, ?, ?)",
          [shepherdId, ...shepherdRoles],
        )))
    )
      return res.status(400).json({ error: "Select a valid shepherd" });
    const fields = [...memberFields, "homecell_id", "shepherd_id"];
    const values = fields.map((field) =>
      field === "homecell_id"
        ? homecellId
        : field === "shepherd_id"
          ? shepherdId
          : getMemberFieldValue(
              req.body,
              field,
              req.body.marital_status !== "Married",
            ),
    );
    await run(
      `INSERT INTO members(${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`,
      values,
    );
    res.status(201).json({ message: "Member registered successfully" });
  },
);

app.post(
  "/api/members/import",
  auth,
  authorize("Admin", "District Pastor", "Secretary", "Protocol"),
  async (req, res) => {
    if (typeof req.body !== "string" || !req.body.trim())
      return res.status(400).json({ error: "Select a non-empty CSV file" });

    let rows;
    try {
      rows = parseCsv(req.body);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    if (rows.length < 2)
      return res
        .status(400)
        .json({ error: "CSV must contain a header and member rows" });

    const headers = rows[0].values.map((header, index) =>
      header
        .replace(index === 0 ? /^\uFEFF/ : /$^/, "")
        .trim()
        .toLowerCase(),
    );
    if (!headers.includes("full_name"))
      return res
        .status(400)
        .json({ error: "CSV must include a full_name column" });
    if (new Set(headers).size !== headers.length)
      return res
        .status(400)
        .json({ error: "CSV contains duplicate column names" });
    const unknownHeaders = headers.filter(
      (header) => header && !importFields.includes(header),
    );
    if (unknownHeaders.length)
      return res.status(400).json({
        error: `Unsupported CSV column${unknownHeaders.length > 1 ? "s" : ""}: ${unknownHeaders.join(", ")}`,
      });

    const [existingMembers, homecells, shepherds] = await Promise.all([
      all("SELECT email, full_name, phone FROM members"),
      all("SELECT id, name FROM homecells"),
      all(
        "SELECT id, email FROM users WHERE is_shepherd = 1 AND role IN (?, ?, ?)",
        shepherdRoles,
      ),
    ]);
    const knownEmails = new Set();
    const knownNamePhones = new Set();
    for (const member of existingMembers) {
      const identity = memberIdentity(member);
      if (identity.email) knownEmails.add(identity.email);
      if (identity.nameAndPhone) knownNamePhones.add(identity.nameAndPhone);
    }
    const homecellIds = new Map(
      homecells.map((homecell) => [
        homecell.name.trim().toLowerCase(),
        homecell.id,
      ]),
    );
    const shepherdIds = new Map(
      shepherds.map((shepherd) => [
        shepherd.email.trim().toLowerCase(),
        shepherd.id,
      ]),
    );
    const issues = [];
    const imported = [];

    for (const row of rows.slice(1)) {
      if (row.values.length > headers.length) {
        issues.push({
          row: row.line,
          message: "There are more values than CSV columns",
        });
        continue;
      }
      const record = Object.fromEntries(
        headers.map((header, index) => [
          header,
          (row.values[index] || "").trim(),
        ]),
      );
      const validationError = validateMemberRecord(record, {
        requireName: true,
      });
      if (validationError) {
        issues.push({ row: row.line, message: validationError });
        continue;
      }

      const identity = memberIdentity(record);
      if (
        (identity.email && knownEmails.has(identity.email)) ||
        (identity.nameAndPhone && knownNamePhones.has(identity.nameAndPhone))
      ) {
        issues.push({
          row: row.line,
          message:
            "This member matches an existing member or another row in the CSV",
        });
        continue;
      }
      const homecellId = record.homecell
        ? homecellIds.get(record.homecell.toLowerCase())
        : null;
      if (record.homecell && !homecellId) {
        issues.push({
          row: row.line,
          message: `Homecell "${record.homecell}" does not exist`,
        });
        continue;
      }
      const shepherdId = record.shepherd_email
        ? shepherdIds.get(record.shepherd_email.toLowerCase())
        : null;
      if (record.shepherd_email && !shepherdId) {
        issues.push({
          row: row.line,
          message: `Designated shepherd account "${record.shepherd_email}" does not exist`,
        });
        continue;
      }

      if (identity.email) knownEmails.add(identity.email);
      if (identity.nameAndPhone) knownNamePhones.add(identity.nameAndPhone);
      imported.push({
        ...record,
        homecell_id: homecellId,
        shepherd_id: shepherdId,
      });
    }

    if (issues.length)
      return res.status(400).json({
        error: `Import canceled. Fix ${issues.length} CSV row${issues.length === 1 ? "" : "s"} and upload again.`,
        issues,
      });
    if (!imported.length)
      return res
        .status(400)
        .json({ error: "CSV does not contain any member rows" });

    const fields = [...memberFields, "homecell_id", "shepherd_id"];
    try {
      await run("BEGIN TRANSACTION");
      for (const member of imported) {
        const values = fields.map((field) => {
          if (field === "homecell_id") return member.homecell_id;
          if (field === "shepherd_id") return member.shepherd_id;
          if (field === "membership_status") return member[field] || "Active";
          if (field === "position") return member[field] || "Member";
          if (field === "missed_services")
            return member[field] ? Number(member[field]) : 0;
          return getMemberFieldValue(
            member,
            field,
            member.marital_status !== "Married",
          );
        });
        await run(
          `INSERT INTO members(${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`,
          values,
        );
      }
      await run("COMMIT");
    } catch (error) {
      await run("ROLLBACK");
      throw error;
    }
    res.status(201).json({ imported: imported.length });
  },
);

app.get("/api/members", auth, async (req, res) => {
  // Build filters dynamically only when a query parameter has a value.
  const {
    search,
    department,
    gender,
    maritalStatus,
    homecell_id,
    shepherd_id,
    ageGroup,
  } = req.query;
  if (ageGroup && !memberAgeGroups.some((group) => group.key === ageGroup))
    return res.status(400).json({ error: "Select a valid member age group" });
  const clauses = [],
    params = [];
  if (search) {
    clauses.push("(m.full_name LIKE ? OR m.phone LIKE ? OR m.town LIKE ?)");
    params.push(...[`%${search}%`, `%${search}%`, `%${search}%`]);
  }
  if (department) {
    clauses.push("m.department = ?");
    params.push(department);
  }
  if (gender) {
    clauses.push("m.gender = ?");
    params.push(gender);
  }
  if (maritalStatus) {
    clauses.push("m.marital_status = ?");
    params.push(maritalStatus);
  }
  if (homecell_id) {
    const homecellId = parsePositiveInteger(homecell_id);
    if (homecellId === null)
      return res.status(400).json({ error: "Select a valid homecell" });
    clauses.push("m.homecell_id = ?");
    params.push(homecellId);
  }
  if (shepherd_id === "unassigned") {
    clauses.push("m.shepherd_id IS NULL");
  } else if (shepherd_id) {
    const shepherdId = parsePositiveInteger(shepherd_id);
    if (shepherdId === null)
      return res.status(400).json({ error: "Select a valid shepherd" });
    clauses.push("m.shepherd_id = ?");
    params.push(shepherdId);
  }
  const rows = await all(
    `SELECT m.*, h.name AS homecell_name, s.name AS shepherd_name,
      s.email AS shepherd_email FROM members m
      LEFT JOIN homecells h ON h.id = m.homecell_id
      LEFT JOIN users s ON s.id = m.shepherd_id
      ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
      ORDER BY m.full_name`,
    params,
  );
  const groupedMembers = rows.map(withMemberAgeGroup);
  res.json(
    ageGroup
      ? groupedMembers.filter((member) => member.age_group_key === ageGroup)
      : groupedMembers,
  );
});

app.get("/api/members/:id", auth, async (req, res) => {
  const memberId = parsePositiveInteger(req.params.id);
  if (memberId === null)
    return res
      .status(400)
      .json({ error: "Member ID must be a positive integer" });
  const member = await get(
    `SELECT m.*, h.name AS homecell_name, s.name AS shepherd_name,
      s.email AS shepherd_email FROM members m
      LEFT JOIN homecells h ON h.id = m.homecell_id
      LEFT JOIN users s ON s.id = m.shepherd_id
      WHERE m.id = ?`,
    [memberId],
  );
  if (!member) return res.status(404).json({ error: "Member not found" });
  res.json(withMemberAgeGroup(member));
});

app.put(
  "/api/members/:id",
  auth,
  authorize("Admin", "District Pastor", "Secretary", "Protocol"),
  async (req, res) => {
    // Update only fields included by the caller and reject empty update requests.
    const memberId = parsePositiveInteger(req.params.id);
    if (memberId === null)
      return res
        .status(400)
        .json({ error: "Member ID must be a positive integer" });
    const validationError = validateMemberRecord(req.body);
    if (validationError)
      return res.status(400).json({ error: validationError });
    const fields = [...memberFields, "homecell_id", "shepherd_id"];
    const updates = fields.filter((field) => field in req.body);
    const clearMaritalFamilyFields =
      "marital_status" in req.body && req.body.marital_status !== "Married";
    if (clearMaritalFamilyFields)
      for (const field of maritalFamilyFields)
        if (!updates.includes(field)) updates.push(field);
    if (!updates.length)
      return res.status(400).json({ error: "No fields to update" });
    if (updates.includes("homecell_id")) {
      const homecellProvided =
        req.body.homecell_id != null && req.body.homecell_id !== "";
      const homecellId = homecellProvided
        ? parsePositiveInteger(req.body.homecell_id)
        : null;
      if (
        homecellProvided &&
        (homecellId === null ||
          !(await get("SELECT id FROM homecells WHERE id = ?", [homecellId])))
      )
        return res.status(400).json({ error: "Select a valid homecell" });
      req.body.homecell_id = homecellId;
    }
    if (updates.includes("shepherd_id")) {
      const shepherdProvided =
        req.body.shepherd_id != null && req.body.shepherd_id !== "";
      const shepherdId = shepherdProvided
        ? parsePositiveInteger(req.body.shepherd_id)
        : null;
      if (
        shepherdProvided &&
        (shepherdId === null ||
          !(await get(
            "SELECT id FROM users WHERE id = ? AND is_shepherd = 1 AND role IN (?, ?, ?)",
            [shepherdId, ...shepherdRoles],
          )))
      )
        return res.status(400).json({ error: "Select a valid shepherd" });
      req.body.shepherd_id = shepherdId;
    }
    await run(
      `UPDATE members SET ${updates.map((field) => `${field} = ?`).join(", ")} WHERE id = ?`,
      [
        ...updates.map((field) =>
          getMemberFieldValue(req.body, field, clearMaritalFamilyFields),
        ),
        memberId,
      ],
    );
    res.json({ message: "Member updated successfully" });
  },
);

app.delete(
  "/api/members/:id",
  auth,
  authorize("Admin", "District Pastor", "Secretary"),
  async (req, res) => {
    const memberId = parsePositiveInteger(req.params.id);
    if (memberId === null)
      return res
        .status(400)
        .json({ error: "Member ID must be a positive integer" });
    await run("BEGIN TRANSACTION");
    try {
      await run(
        "UPDATE departments SET leader = 'Unassigned', leader_member_id = NULL WHERE leader_member_id = ?",
        [memberId],
      );
      await run(
        "UPDATE homecells SET leader = 'Unassigned', leader_member_id = NULL WHERE leader_member_id = ?",
        [memberId],
      );
      const result = await run("DELETE FROM members WHERE id = ?", [memberId]);
      if (!result.changes) {
        await run("ROLLBACK");
        return res.status(404).json({ error: "Member not found" });
      }
      await run("COMMIT");
    } catch (error) {
      await run("ROLLBACK");
      throw error;
    }
    res.json({ message: "Member deleted successfully" });
  },
);

app.get("/api/birthdays/:period", auth, async (req, res) => {
  // Restrict periods to values supported by the birthday query builder.
  const period = req.params.period;
  if (!["today", "this-week", "this-month"].includes(period))
    return res.status(400).json({ error: "Invalid birthday period" });
  const rows = await all(birthdaySql(period));
  res.json(rows);
});

app.post(
  "/api/attendance",
  auth,
  authorize("Admin", "District Pastor", "Secretary", "Protocol"),
  async (req, res) => {
    // Validate the request before opening a transaction.
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body))
      return res
        .status(400)
        .json({ error: "Attendance data must be an object" });
    const { serviceDate, serviceType, records, otherCount = 0 } = req.body;
    if (
      typeof serviceDate !== "string" ||
      !isValidDate(serviceDate) ||
      serviceDate > new Date().toISOString().slice(0, 10)
    )
      return res
        .status(400)
        .json({ error: "Service date must be valid and not in the future" });
    if (!attendanceServiceTypes.includes(serviceType))
      return res.status(400).json({ error: "Select a valid service type" });
    if (
      !Number.isSafeInteger(otherCount) ||
      otherCount < 0 ||
      otherCount > 5000
    )
      return res.status(400).json({
        error: "Other attendee count must be a whole number between 0 and 5000",
      });
    if (!Array.isArray(records) || records.length > 5000)
      return res.status(400).json({
        error: "Attendance records must be an array of at most 5000 items",
      });
    if (
      records.some(
        (record) =>
          !record ||
          typeof record !== "object" ||
          Array.isArray(record) ||
          !Number.isSafeInteger(record.memberId) ||
          record.memberId < 1 ||
          typeof record.present !== "boolean",
      )
    )
      return res.status(400).json({
        error:
          "Each attendance record needs a positive member ID and boolean presence",
      });
    const memberIds = records.map((record) => record.memberId);
    if (new Set(memberIds).size !== memberIds.length)
      return res
        .status(400)
        .json({ error: "Attendance records cannot repeat a member ID" });
    if (memberIds.length) {
      const placeholders = memberIds.map(() => "?").join(",");
      const existingMembers = await all(
        `SELECT id FROM members WHERE id IN (${placeholders})`,
        memberIds,
      );
      if (existingMembers.length !== memberIds.length)
        return res.status(400).json({
          error: "Attendance contains a member ID that does not exist",
        });
    }
    await run("BEGIN TRANSACTION");
    try {
      // Upsert each member so repeated saves update rather than duplicate records.
      for (const record of records)
        await run(
          `INSERT INTO attendance(member_id, service_date, service_type, present)
      VALUES (?, ?, ?, ?) ON CONFLICT(member_id, service_date, service_type) DO UPDATE SET present = excluded.present`,
          [record.memberId, serviceDate, serviceType, record.present ? 1 : 0],
        );
      await run(
        `INSERT INTO attendance_guest_counts(service_date, service_type, attendee_count)
      VALUES (?, ?, ?) ON CONFLICT(service_date, service_type) DO UPDATE SET attendee_count = excluded.attendee_count`,
        [serviceDate, serviceType, otherCount],
      );
      await run("COMMIT");
      res.json({ message: "Attendance saved successfully" });
    } catch (error) {
      // Roll back all attendance changes if any single insert fails.
      await run("ROLLBACK");
      throw error;
    }
  },
);

app.get("/api/attendance", auth, async (req, res) => {
  // An empty date returns all attendance records; otherwise filter to one date.
  const date = req.query.date || "";
  if (date && !isValidDate(date))
    return res
      .status(400)
      .json({ error: "Date must use the YYYY-MM-DD format" });
  const rows = await all(
    `SELECT a.*, m.full_name FROM attendance a JOIN members m ON m.id = a.member_id
    WHERE (? = '' OR a.service_date = ?) ORDER BY a.service_date DESC`,
    [date, date],
  );
  res.json(rows);
});

app.get("/api/attendance/other-count", auth, async (req, res) => {
  const { date, serviceType } = req.query;
  if (!date || !isValidDate(date))
    return res
      .status(400)
      .json({ error: "Date must use the YYYY-MM-DD format" });
  if (!attendanceServiceTypes.includes(serviceType))
    return res.status(400).json({ error: "Select a valid service type" });
  const row = await get(
    "SELECT attendee_count FROM attendance_guest_counts WHERE service_date = ? AND service_type = ?",
    [date, serviceType],
  );
  res.json({ count: row?.attendee_count ?? 0 });
});

app.get("/api/attendance/summary", auth, async (req, res) => {
  const rows = await all(
    `WITH attendance_totals AS (
      SELECT service_date, COUNT(*) AS records, SUM(present) AS present
      FROM attendance GROUP BY service_date
      UNION ALL
      SELECT service_date, attendee_count AS records, attendee_count AS present
      FROM attendance_guest_counts WHERE attendee_count > 0
    )
    SELECT substr(service_date, 1, 7) AS month,
      SUM(records) AS records, SUM(present) AS present
    FROM attendance_totals
    GROUP BY month
    ORDER BY month DESC
    LIMIT 12`,
  );
  res.json(rows.reverse());
});

app.patch("/api/departments/:id/leader", auth, adminOnly, async (req, res) => {
  const departmentId = parsePositiveInteger(req.params.id);
  if (departmentId === null)
    return res
      .status(400)
      .json({ error: "Department ID must be a positive integer" });
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    !("leader_member_id" in req.body)
  )
    return res.status(400).json({ error: "Select a member leader" });
  const rawMemberId = req.body.leader_member_id;
  const leaderMemberId =
    rawMemberId == null || rawMemberId === ""
      ? null
      : parsePositiveInteger(rawMemberId);
  if (rawMemberId != null && rawMemberId !== "" && leaderMemberId === null)
    return res.status(400).json({ error: "Select a valid member leader" });
  const leaderMember =
    leaderMemberId === null
      ? null
      : await get("SELECT full_name FROM members WHERE id = ?", [
          leaderMemberId,
        ]);
  if (leaderMemberId !== null && !leaderMember)
    return res.status(400).json({ error: "Select a valid member leader" });
  const leaderName = leaderMember?.full_name || "Unassigned";
  const result = await run(
    "UPDATE departments SET leader = ?, leader_member_id = ? WHERE id = ?",
    [leaderName, leaderMemberId, departmentId],
  );
  if (!result.changes)
    return res.status(404).json({ error: "Department not found" });
  res.json({
    leader: leaderName,
    leader_member_id: leaderMemberId,
    leader_member_name: leaderMember?.full_name || null,
  });
});

app.get("/api/departments", auth, async (req, res) => {
  // Count members per department with a left join so empty departments remain visible.
  const rows =
    await all(`SELECT d.*, leader_member.full_name AS leader_member_name,
    COUNT(m.id) AS total_members FROM departments d
    LEFT JOIN members leader_member ON leader_member.id = d.leader_member_id
    LEFT JOIN members m ON m.department = d.name
    GROUP BY d.id, leader_member.full_name ORDER BY d.name`);
  res.json(rows);
});

app.get("/api/shepherds", auth, async (req, res) => {
  const rows = await all(
    `
    SELECT u.id, u.name, u.email, u.role, COUNT(m.id) AS assigned_members
    FROM users u
    LEFT JOIN members m ON m.shepherd_id = u.id
    WHERE u.is_shepherd = 1 AND u.role IN (?, ?, ?)
    GROUP BY u.id
    ORDER BY u.name
  `,
    shepherdRoles,
  );
  res.json(rows);
});

app.get("/api/homecells", auth, async (req, res) => {
  const rows = await all(`
    SELECT h.*, leader_member.full_name AS leader_member_name,
      COUNT(m.id) AS total_members
    FROM homecells h
    LEFT JOIN members leader_member ON leader_member.id = h.leader_member_id
    LEFT JOIN members m ON m.homecell_id = h.id
    GROUP BY h.id, leader_member.full_name
    ORDER BY h.name
  `);
  res.json(rows);
});

app.post("/api/homecells", auth, adminOnly, async (req, res) => {
  const body =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const rawMemberId = body.leader_member_id;
  const leaderMemberId =
    rawMemberId == null || rawMemberId === ""
      ? null
      : parsePositiveInteger(rawMemberId);
  if (rawMemberId != null && rawMemberId !== "" && leaderMemberId === null)
    return res.status(400).json({ error: "Select a valid member leader" });
  const leaderMember =
    leaderMemberId === null
      ? null
      : await get("SELECT full_name FROM members WHERE id = ?", [
          leaderMemberId,
        ]);
  if (leaderMemberId !== null && !leaderMember)
    return res.status(400).json({ error: "Select a valid member leader" });
  const legacyLeader =
    typeof body.leader === "string" ? body.leader.trim() : "";
  const leader = leaderMember?.full_name || legacyLeader;
  if (!name || !leader)
    return res
      .status(400)
      .json({ error: "Homecell name and leader are required" });
  try {
    const result = await run(
      "INSERT INTO homecells(name, leader, leader_member_id) VALUES (?, ?, ?)",
      [name, leader, leaderMemberId],
    );
    res.status(201).json({
      id: result.id,
      name,
      leader,
      leader_member_id: leaderMemberId,
      leader_member_name: leaderMember?.full_name || null,
      total_members: 0,
    });
  } catch (error) {
    if (error.message.includes("UNIQUE constraint failed: homecells.name"))
      return res
        .status(409)
        .json({ error: "A homecell with this name already exists" });
    throw error;
  }
});

app.patch("/api/homecells/:id/leader", auth, adminOnly, async (req, res) => {
  const homecellId = parsePositiveInteger(req.params.id);
  if (homecellId === null)
    return res
      .status(400)
      .json({ error: "Homecell ID must be a positive integer" });
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    !("leader_member_id" in req.body)
  )
    return res.status(400).json({ error: "Select a member leader" });
  const rawMemberId = req.body.leader_member_id;
  const leaderMemberId =
    rawMemberId == null || rawMemberId === ""
      ? null
      : parsePositiveInteger(rawMemberId);
  if (rawMemberId != null && rawMemberId !== "" && leaderMemberId === null)
    return res.status(400).json({ error: "Select a valid member leader" });
  const leaderMember =
    leaderMemberId === null
      ? null
      : await get("SELECT full_name FROM members WHERE id = ?", [
          leaderMemberId,
        ]);
  if (leaderMemberId !== null && !leaderMember)
    return res.status(400).json({ error: "Select a valid member leader" });
  const leaderName = leaderMember?.full_name || "Unassigned";
  const result = await run(
    "UPDATE homecells SET leader = ?, leader_member_id = ? WHERE id = ?",
    [leaderName, leaderMemberId, homecellId],
  );
  if (!result.changes)
    return res.status(404).json({ error: "Homecell not found" });
  res.json({
    leader: leaderName,
    leader_member_id: leaderMemberId,
    leader_member_name: leaderMember?.full_name || null,
  });
});

app.get("/api/announcements", auth, async (req, res) => {
  const rows = await all(
    "SELECT * FROM announcements ORDER BY created_at DESC",
  );
  res.json(rows);
});
app.post(
  "/api/announcements",
  auth,
  authorize("Admin", "District Pastor", "Secretary"),
  async (req, res) => {
    const { title, body, audience = "All Members" } = req.body;
    if (!title || !body)
      return res
        .status(400)
        .json({ error: "Title and announcement text are required" });
    await run(
      "INSERT INTO announcements(title,body,audience,author) VALUES (?, ?, ?, ?)",
      [title, body, audience, req.user.role],
    );
    res.status(201).json({ message: "Announcement published" });
  },
);

app.get("/api/dashboard", auth, async (req, res) => {
  // Fetch independent dashboard metrics together to reduce waiting time.
  const [totals, today, week, month, newMembers, active, followUp] =
    await Promise.all([
      get("SELECT COUNT(*) AS total FROM members"),
      all(birthdaySql("today")),
      all(birthdaySql("this-week")),
      all(birthdaySql("this-month")),
      get(
        "SELECT COUNT(*) AS total FROM members WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')",
      ),
      get(
        "SELECT COUNT(*) AS total FROM members WHERE membership_status = 'Active'",
      ),
      all(
        "SELECT * FROM members WHERE missed_services >= 3 ORDER BY missed_services DESC",
      ),
    ]);
  res.json({
    totalMembers: totals.total,
    birthdaysToday: today,
    birthdaysThisWeek: week,
    birthdaysThisMonth: month,
    newMembersThisMonth: newMembers.total,
    activeMembers: active.total,
    followUp,
  });
});

app.get("/api/users", auth, adminOnly, async (req, res) => {
  const users = await all(
    "SELECT id, name, email, role, member_id, is_shepherd FROM users ORDER BY name",
  );
  res.json(users);
});

app.post("/api/users", auth, adminOnly, async (req, res) => {
  const {
    name,
    email,
    password,
    role = "Secretary",
    is_shepherd = false,
  } = req.body || {};
  const allowedRoles = officerRoles;
  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !name.trim() ||
    !email.trim() ||
    !password
  )
    return res
      .status(400)
      .json({ error: "Name, email and password are required" });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    return res.status(400).json({ error: "Enter a valid email address" });
  if (!allowedRoles.includes(role))
    return res.status(400).json({ error: "Invalid user role" });
  if (typeof is_shepherd !== "boolean")
    return res.status(400).json({ error: "Invalid shepherd designation" });
  if (is_shepherd && !shepherdRoles.includes(role))
    return res.status(400).json({
      error: "Only Secretary, Finance, or Protocol accounts can be shepherds",
    });
  if (password.length < 12 || Buffer.byteLength(password) > 72)
    return res.status(400).json({ error: "Password must be 12-72 bytes" });

  const existing = await get("SELECT id FROM users WHERE email = ?", [
    email.toLowerCase(),
  ]);
  if (existing)
    return res
      .status(409)
      .json({ error: "A user with this email already exists" });

  const hashedPassword = await bcrypt.hash(password, 12);
  const result = await run(
    "INSERT INTO users(name, email, password, role, is_shepherd) VALUES (?, ?, ?, ?, ?)",
    [
      name.trim(),
      email.toLowerCase(),
      hashedPassword,
      role,
      is_shepherd ? 1 : 0,
    ],
  );
  res.status(201).json({
    id: result.id,
    name: name.trim(),
    email: email.toLowerCase(),
    role,
    is_shepherd: is_shepherd ? 1 : 0,
  });
});

app.patch("/api/users/:id/shepherd", auth, adminOnly, async (req, res) => {
  const { is_shepherd } = req.body || {};
  if (typeof is_shepherd !== "boolean")
    return res.status(400).json({ error: "Invalid shepherd designation" });

  const user = await get(
    "SELECT id, role, is_shepherd FROM users WHERE id = ?",
    [req.params.id],
  );
  if (!user) return res.status(404).json({ error: "User not found" });
  if (is_shepherd && !shepherdRoles.includes(user.role))
    return res.status(400).json({
      error: "Admin and District Pastor accounts cannot be shepherds",
    });

  if (!is_shepherd && user.is_shepherd) {
    const assignment = await get(
      "SELECT COUNT(*) AS count FROM members WHERE shepherd_id = ?",
      [user.id],
    );
    if (assignment.count)
      return res.status(409).json({
        error:
          "Reassign this user's shepherded members before removing the designation",
      });
  }

  await run("UPDATE users SET is_shepherd = ? WHERE id = ?", [
    is_shepherd ? 1 : 0,
    user.id,
  ]);
  res.json({ id: user.id, is_shepherd: is_shepherd ? 1 : 0 });
});

app.delete("/api/users/:id", auth, adminOnly, async (req, res) => {
  if (Number(req.params.id) === req.user.id)
    return res
      .status(400)
      .json({ error: "You cannot delete your own account" });
  const assignment = await get(
    "SELECT COUNT(*) AS count FROM members WHERE shepherd_id = ?",
    [req.params.id],
  );
  if (assignment.count)
    return res.status(409).json({
      error:
        "Reassign this user's shepherded members before deleting the account",
    });
  const result = await run("DELETE FROM users WHERE id = ?", [req.params.id]);
  if (!result.changes) return res.status(404).json({ error: "User not found" });
  res.json({ message: "User deleted successfully" });
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found" });
});

if (production) {
  app.use(express.static(distPath, { index: false }));
  app.get("*", (req, res, next) => {
    res.sendFile(path.join(distPath, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}

app.use((error, req, res, next) => {
  // Log unexpected errors server-side while returning a generic client-safe message.
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred" });
});

seed()
  .then(() => {
    // Start accepting requests only after schema creation and seeding complete.
    const server = app.listen(PORT, () =>
      console.log(`PIWC server listening on port ${PORT}`),
    );
    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`${signal} received; closing HTTP server and database`);
      const timeout = setTimeout(() => {
        console.error(
          "Graceful shutdown timed out; closing active connections",
        );
        server.closeAllConnections();
      }, 10000);
      server.close((serverError) => {
        if (serverError) {
          console.error("HTTP server shutdown failed", serverError);
          process.exitCode = 1;
        }
        db.close((databaseError) => {
          clearTimeout(timeout);
          if (databaseError) {
            console.error("Database shutdown failed", databaseError);
            process.exitCode = 1;
          } else {
            console.log("HTTP server and database closed");
          }
        });
      });
    };
    process.once("SIGTERM", () => shutdown("SIGTERM"));
    process.once("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((error) => {
    console.error("Database initialization failed", error);
    process.exit(1);
  });
