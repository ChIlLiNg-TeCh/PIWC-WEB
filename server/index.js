import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";
import { getMemberAgeGroup, memberAgeGroups } from "../memberGroups.js";
import { membershipStatuses } from "../memberOptions.js";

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

export function createApp({ run, get, all, transaction }, options = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use((req, res, next) => {
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      req.get("origin") &&
      req.get("origin") !== req.websiteOrigin
    )
      return res.status(403).json({ error: "Request origin is not allowed" });
    next();
  });
  app.use(cookieParser());
  app.use(express.text({ type: "text/csv", limit: "4mb" }));
  app.use(express.json({ limit: "4mb" }));

  app.get("/healthz", async (_req, res) => {
    try {
      await get("SELECT id FROM users LIMIT 1");
      res.json({ status: "ok" });
    } catch (error) {
      console.error(
        "API health check failed",
        error.cause?.code ?? error.code ?? error.name,
      );
      res.status(503).json({ status: "unavailable" });
    }
  });

  async function getSigningKey(create = false) {
    const settings = await get(
      "SELECT signing_key FROM api_settings WHERE id = 1",
    );
    if (settings || !create) return settings?.signing_key;
    const created = await get(`INSERT INTO api_settings(id) VALUES (1)
    ON CONFLICT (id) DO NOTHING RETURNING signing_key`);
    return created?.signing_key ?? getSigningKey();
  }

  async function ensureInitialAdmin(email) {
    const configuredEmail = options.adminEmail?.trim().toLowerCase();
    const password = options.adminPassword;
    if (!configuredEmail || email !== configuredEmail || !password) return;
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configuredEmail) ||
      password.length < 12 ||
      Buffer.byteLength(password) > 72
    )
      throw new Error("Invalid initial administrator configuration");
    if (await get("SELECT id FROM users WHERE role = 'Admin' LIMIT 1")) return;
    const hash = await bcrypt.hash(password, 12);
    await run(
      `INSERT INTO users(name, email, password, role)
    SELECT ?, ?, ?, 'Admin' WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'Admin')
    ON CONFLICT (email) DO NOTHING`,
      [options.adminName?.trim() || "Administrator", configuredEmail, hash],
    );
  }

  const auth = async (req, res, next) => {
    const token = req.cookies?.piwc_session;
    if (!token)
      return res.status(401).json({ error: "Authentication required" });
    const key = await getSigningKey();
    let claims;
    try {
      claims = jwt.verify(token, key, {
        algorithms: ["HS256"],
        audience: req.websiteOrigin,
      });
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
          return res
            .status(403)
            .json({ error: "Admin portal access required" });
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
    const condition =
      period === "today"
        ? "next_birthday = today"
        : period === "this-week"
          ? "next_birthday BETWEEN today AND today + 7"
          : "birth_month = EXTRACT(MONTH FROM today)";
    return `SELECT m.*, EXTRACT(YEAR FROM next_birthday)::integer - birth_year AS age,
      birth_month, birth_day
    FROM members m
    CROSS JOIN (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date AS today) calendar
    CROSS JOIN LATERAL (SELECT substring(date_of_birth FROM '^([0-9]{4})-[0-9]{2}-[0-9]{2}$')::integer AS birth_year,
      substring(date_of_birth FROM '^[0-9]{4}-([0-9]{2})-[0-9]{2}$')::integer AS birth_month,
      substring(date_of_birth FROM '^[0-9]{4}-[0-9]{2}-([0-9]{2})$')::integer AS birth_day) birth
    CROSS JOIN LATERAL (SELECT EXTRACT(YEAR FROM today)::integer AS year) current_year
    CROSS JOIN LATERAL (SELECT make_date(year, CASE WHEN birth_month BETWEEN 1 AND 12 THEN birth_month END, 1)
      + (birth_day - 1) AS birthday_this_year) birthday
    CROSS JOIN LATERAL (SELECT CASE WHEN birthday_this_year >= today THEN birthday_this_year
      ELSE make_date(year + 1, CASE WHEN birth_month BETWEEN 1 AND 12 THEN birth_month END, 1) + (birth_day - 1)
      END AS next_birthday) next
    WHERE birth_year > 0 AND birth_month BETWEEN 1 AND 12 AND birth_day BETWEEN 1 AND 31 AND ${condition}
    ORDER BY ${period === "this-month" ? "birth_month, birth_day" : "next_birthday"}, m.id`;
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

  function getMemberFieldValue(
    record,
    field,
    clearMaritalFamilyFields = false,
  ) {
    if (clearMaritalFamilyFields && maritalFamilyFields.includes(field))
      return null;
    if (field === "homecell_id" || field === "shepherd_id")
      return record[field] ?? null;
    if (field === "number_of_children")
      return record[field] == null || record[field] === ""
        ? null
        : Number(record[field]);
    if (field === "missed_services") return Number(record[field] || 0);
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
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31)
      return false;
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
        !Number.isSafeInteger(Number(record.missed_services)) ||
        Number(record.missed_services) > 2147483647)
    )
      return "missed_services must be a non-negative whole number";
    if (
      record.number_of_children != null &&
      record.number_of_children !== "" &&
      (!/^\d+$/.test(String(record.number_of_children)) ||
        !Number.isSafeInteger(Number(record.number_of_children)) ||
        Number(record.number_of_children) > 2147483647)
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
    return Number.isInteger(parsed) && parsed > 0 && parsed <= 2147483647
      ? parsed
      : null;
  }

  async function insertRows(run, table, fields, rows, conflict = "") {
    const placeholders = `(${fields.map(() => "?").join(",")})`;
    for (let offset = 0; offset < rows.length; offset += 250) {
      const batch = rows.slice(offset, offset + 250);
      await run(
        `INSERT INTO ${table}(${fields.join(",")}) VALUES ${batch.map(() => placeholders).join(",")} ${conflict}`,
        batch.flat(),
      );
    }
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
    if (values.some((cell) => cell.trim()))
      rows.push({ line: rowLine, values });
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

  const cookieOptions = (req) => ({
    httpOnly: true,
    secure: req.websiteOrigin.startsWith("https://"),
    sameSite: "strict",
    path: "/",
  });

  const loginLimiter = async (req, res, next) => {
    const visitor = createHash("sha256")
      .update(req.ip || "unknown")
      .digest("hex");
    const { attempts, retry_after } = await get(
      `INSERT INTO login_attempts(visitor, attempts, expires_at)
    VALUES (?, 1, now() + interval '15 minutes') ON CONFLICT (visitor) DO UPDATE
    SET attempts = CASE WHEN login_attempts.expires_at <= now() THEN 1 ELSE LEAST(login_attempts.attempts + 1, 9) END,
      expires_at = CASE WHEN login_attempts.expires_at <= now() THEN EXCLUDED.expires_at ELSE login_attempts.expires_at END
    RETURNING attempts, GREATEST(0, ceil(EXTRACT(EPOCH FROM (expires_at - now()))))::integer AS retry_after`,
      [visitor],
    );
    res.set("RateLimit-Limit", "8");
    res.set("RateLimit-Remaining", String(Math.max(0, 8 - attempts)));
    res.set("RateLimit-Reset", String(retry_after));
    if (attempts > 8) {
      res.set("Retry-After", String(retry_after));
      return res
        .status(429)
        .json({ error: "Too many sign-in attempts. Try again later." });
    }
    if (attempts === 1)
      await run(
        "DELETE FROM login_attempts WHERE expires_at <= now() AND visitor <> ?",
        [visitor],
      );
    next();
  };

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
    const normalizedEmail = email.trim().toLowerCase();
    await ensureInitialAdmin(normalizedEmail);
    const user = await get("SELECT * FROM users WHERE email = ?", [
      normalizedEmail,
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
      await getSigningKey(true),
      { expiresIn: "1h", audience: req.websiteOrigin },
    );
    res.cookie("piwc_session", token, {
      ...cookieOptions(req),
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
    res.clearCookie("piwc_session", cookieOptions(req));
    res.status(204).end();
  });

  app.get("/api/auth/session", auth, async (req, res) => {
    const user = await get(
      'SELECT id, name, email, role, member_id AS "memberId" FROM users WHERE id = ?',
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
      const values = imported.map((member) =>
        fields.map((field) => {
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
        }),
      );
      await transaction(({ run }) =>
        insertRows(run, "members", fields, values),
      );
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
      clauses.push(
        "(m.full_name ILIKE ? OR m.phone ILIKE ? OR m.town ILIKE ?)",
      );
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
      const result = await transaction(async ({ run }) => {
        await run(
          "UPDATE departments SET leader = 'Unassigned', leader_member_id = NULL WHERE leader_member_id = ?",
          [memberId],
        );
        await run(
          "UPDATE homecells SET leader = 'Unassigned', leader_member_id = NULL WHERE leader_member_id = ?",
          [memberId],
        );
        return run("DELETE FROM members WHERE id = ?", [memberId]);
      });
      if (!result.changes)
        return res.status(404).json({ error: "Member not found" });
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
          error:
            "Other attendee count must be a whole number between 0 and 5000",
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
      await transaction(async ({ run }) => {
        await run(
          `INSERT INTO attendance_guest_counts(service_date, service_type, attendee_count)
      VALUES (?, ?, ?) ON CONFLICT(service_date, service_type) DO UPDATE SET attendee_count = excluded.attendee_count`,
          [serviceDate, serviceType, otherCount],
        );
        await insertRows(
          run,
          "attendance",
          ["member_id", "service_date", "service_type", "present"],
          records.map(({ memberId, present }) => [
            memberId,
            serviceDate,
            serviceType,
            present ? 1 : 0,
          ]),
          "ON CONFLICT (member_id, service_date, service_type) DO UPDATE SET present = excluded.present",
        );
      });
      res.json({ message: "Attendance saved successfully" });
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
      SUM(records)::integer AS records, SUM(present)::integer AS present
    FROM attendance_totals
    GROUP BY month
    ORDER BY month DESC
    LIMIT 12`,
    );
    res.json(rows.reverse());
  });

  app.patch(
    "/api/departments/:id/leader",
    auth,
    adminOnly,
    async (req, res) => {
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
    },
  );

  app.get("/api/departments", auth, async (req, res) => {
    // Count members per department with a left join so empty departments remain visible.
    const rows =
      await all(`SELECT d.*, leader_member.full_name AS leader_member_name,
    COUNT(m.id)::integer AS total_members FROM departments d
    LEFT JOIN members leader_member ON leader_member.id = d.leader_member_id
    LEFT JOIN members m ON m.department = d.name
    GROUP BY d.id, leader_member.full_name ORDER BY d.name`);
    res.json(rows);
  });

  app.get("/api/shepherds", auth, async (req, res) => {
    const rows = await all(
      `
    SELECT u.id, u.name, u.email, u.role, COUNT(m.id)::integer AS assigned_members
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
      COUNT(m.id)::integer AS total_members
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
    const result = await run(
      "INSERT INTO homecells(name, leader, leader_member_id) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING RETURNING id",
      [name, leader, leaderMemberId],
    );
    if (!result.changes)
      return res
        .status(409)
        .json({ error: "A homecell with this name already exists" });
    res.status(201).json({
      id: result.id,
      name,
      leader,
      leader_member_id: leaderMemberId,
      leader_member_name: leaderMember?.full_name || null,
      total_members: 0,
    });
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
      const { title, body, audience = "All Members" } = req.body || {};
      if (
        typeof title !== "string" ||
        !title.trim() ||
        typeof body !== "string" ||
        !body.trim() ||
        typeof audience !== "string"
      )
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
        get("SELECT COUNT(*)::integer AS total FROM members"),
        all(birthdaySql("today")),
        all(birthdaySql("this-week")),
        all(birthdaySql("this-month")),
        get(
          "SELECT COUNT(*)::integer AS total FROM members WHERE date_trunc('month', created_at AT TIME ZONE 'UTC') = date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')",
        ),
        get(
          "SELECT COUNT(*)::integer AS total FROM members WHERE membership_status = 'Active'",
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

    const normalizedEmail = email.trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(password, 12);
    const result = await run(
      "INSERT INTO users(name, email, password, role, is_shepherd) VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id",
      [name.trim(), normalizedEmail, hashedPassword, role, is_shepherd ? 1 : 0],
    );
    if (!result.changes)
      return res
        .status(409)
        .json({ error: "A user with this email already exists" });
    res.status(201).json({
      id: result.id,
      name: name.trim(),
      email: normalizedEmail,
      role,
      is_shepherd: is_shepherd ? 1 : 0,
    });
  });

  app.patch("/api/users/:id/shepherd", auth, adminOnly, async (req, res) => {
    const userId = parsePositiveInteger(req.params.id);
    if (userId === null)
      return res
        .status(400)
        .json({ error: "User ID must be a positive integer" });
    const { is_shepherd } = req.body || {};
    if (typeof is_shepherd !== "boolean")
      return res.status(400).json({ error: "Invalid shepherd designation" });

    const user = await get(
      "SELECT id, role, is_shepherd FROM users WHERE id = ?",
      [userId],
    );
    if (!user) return res.status(404).json({ error: "User not found" });
    if (is_shepherd && !shepherdRoles.includes(user.role))
      return res.status(400).json({
        error: "Admin and District Pastor accounts cannot be shepherds",
      });

    if (!is_shepherd && user.is_shepherd) {
      const assignment = await get(
        "SELECT COUNT(*)::integer AS count FROM members WHERE shepherd_id = ?",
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
    const userId = parsePositiveInteger(req.params.id);
    if (userId === null)
      return res
        .status(400)
        .json({ error: "User ID must be a positive integer" });
    if (userId === req.user.id)
      return res
        .status(400)
        .json({ error: "You cannot delete your own account" });
    const assignment = await get(
      "SELECT COUNT(*)::integer AS count FROM members WHERE shepherd_id = ?",
      [userId],
    );
    if (assignment.count)
      return res.status(409).json({
        error:
          "Reassign this user's shepherded members before deleting the account",
      });
    const result = await run("DELETE FROM users WHERE id = ?", [userId]);
    if (!result.changes)
      return res.status(404).json({ error: "User not found" });
    res.json({ message: "User deleted successfully" });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid JSON request body" });
    if (error.type === "entity.too.large")
      return res.status(413).json({ error: "Request body is too large" });
    if (["charset.unsupported", "encoding.unsupported"].includes(error.type))
      return res
        .status(415)
        .json({ error: "Unsupported request body encoding" });
    if (error instanceof URIError || error.type === "request.size.invalid")
      return res.status(400).json({ error: "Invalid request" });
    const code = error.cause?.code ?? error.code;
    if (code === "23503")
      return res
        .status(409)
        .json({ error: "Related records changed; refresh and try again" });
    console.error("API request failed", code ?? error.name);
    res.status(500).json({ error: "An unexpected server error occurred" });
  });

  return app;
}
