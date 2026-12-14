# PIWC Akim Tafo Membership Portal

System documentation for the private PIWC Akim Tafo church administration
portal. This document describes the behavior implemented in the current source
code; deployment-specific instructions are in [DEPLOYMENT.md](./DEPLOYMENT.md).

## 1. Overview

The portal is a single-origin React application with an Express API and SQLite
database. It is intended for authorized church officers, not public member
self-service. Officers can maintain member records, groups, attendance,
announcements, and portal accounts.

### Main capabilities

- Search and filter the member directory; view and edit member profiles.
- Add a member through the protected registration form or upload CSV records.
- Automatically calculate age group and ministry from date of birth.
- Assign members to homecells and designated shepherds.
- Assign member-record leaders to homecells and departments.
- Record member attendance and an aggregate count of non-member attendees.
- View birthday lists, dashboard summaries, and attendance trends.
- Publish announcements and manage officer accounts.
- Export member and birthday lists as CSV files.

## 2. Architecture

```text
Browser
  └── React 18 single-page app
        └── same-origin /api requests
              └── Express 4 API
                    └── SQLite database
```

- **Development:** Vite serves the frontend on port `5174` and proxies `/api`
  requests to Express on port `3001`.
- **Production:** Express serves the Vite build from `dist/` and the API from
  the same origin. A trusted HTTPS reverse proxy should terminate TLS and
  forward requests to the app.
- **Database:** SQLite is configured for one running application instance.
  The production database must be on persistent writable storage outside the
  application directory.

Principal source files:

- `src/App.jsx` — client routes and authentication-protected layout.
- `src/pages/` — feature screens.
- `src/components/` — shared layout, controls, and CSV import.
- `src/api.js` — same-origin API helper.
- `server/index.js` — API, authentication, validation, schema, and migrations.
- `memberGroups.js` and `memberOptions.js` — age groups, statuses, and officer
  titles.

## 3. Roles and access

The server recognizes these portal roles: **Admin**, **District Pastor**,
**Secretary**, **Finance**, and **Protocol**. A hidden menu item is not an
authorization boundary; the API enforces access independently.

| Action | Roles |
|---|---|
| Sign in and read member, birthday, dashboard, department, homecell, shepherd, and announcement data | All five officer roles |
| Add, edit, or bulk-import members | Admin, District Pastor, Secretary, Protocol |
| Delete a member | Admin, District Pastor, Secretary |
| Save attendance | Admin, District Pastor, Secretary, Protocol |
| Publish announcements | Admin, District Pastor, Secretary |
| Create homecells or assign homecell leaders | Admin, District Pastor |
| Assign department leaders | Admin, District Pastor |
| Create/delete portal accounts or designate shepherd accounts | Admin, District Pastor |

All authenticated officer roles can read member records through the API. Member
records include personal and household information; confirm that this access
matches church privacy policy before granting officer accounts.

Shepherds are existing portal users who have been designated for that purpose.
Only **Secretary**, **Finance**, and **Protocol** accounts are eligible.
Admin and District Pastor accounts cannot be shepherds.

## 4. Features and workflows

### Sign-in and sessions

1. An authorized officer signs in at `/login`.
2. The server verifies the password and issues a one-hour JWT in an
   HTTP-only cookie.
3. Protected pages check the server session; browser-stored role/name data is
   not sufficient to authorize API requests.
4. Sign out requests that the server clear the cookie and clears local UI
   state.

Accounts are created by an Admin or District Pastor. The initial Admin is
provisioned from deployment environment variables; later accounts are created
from **Admin Settings → Manage Users**. The account form enforces a password
length of 12–72 bytes. The current portal has no self-service password-reset or
MFA workflow.

### Member records

Member registration is a protected staff workflow; it is not public sign-up.
Manual member creation requires a full name and date of birth. Profiles support:

- Name, gender, date of birth, phone, WhatsApp, email, home address, town,
  occupation, and profile photo.
- Marital status and, when married, spouse name, spouse phone, spouse's church,
  and number of children.
- Department, membership status, officership title, homecell, shepherd,
  water-baptism status, and Holy Spirit-baptism status.
- Pastoral notes and a manually maintained missed-services count.

Admins, District Pastors, Secretaries, and Protocol officers can edit member
profiles. Finance officers can read profiles but cannot use the member edit
API. Age and ministry group are calculated from date of birth and are not
editable.

The former Date Joined, Baptism Date, Emergency Name, Emergency Phone, and Next
of Kin fields are not part of the current member API or profile editor. Older
database columns may remain for compatibility; the application does not expose
them as current editable fields.

### Age and ministry grouping

Age is calculated from date of birth using the current date:

| Age | Age group | Ministry group |
|---|---|---|
| 0–12 | Children | Children's Ministry |
| 13–19 | Teens | Youth Ministry |
| 20–35 | Young Adults | Youth Ministry |
| 36+ | Adult Members | Adult Members |

Members without a valid date of birth are not classified. This grouping is
separate from the member's service department.

### Membership statuses and positions

The available membership statuses are **Active**, **Inactive**, **New Convert**,
**National Service Personnel**, and **Transferred**.

The standard officership titles are **Member**, **Resident Pastor**,
**Presiding Elder**, **Financial Chairman**, **District Chairman**,
**District Secretary**, **Executive Member**, **Elder**, **Deacon**, and
**Deaconess**. The profile control also supports a custom **Other** title.

### Homecells and shepherd groups

- A homecell is created by an Admin or District Pastor and must have a member
  leader. Members can be assigned to a homecell during registration, profile
  editing, or CSV import.
- A shepherd group is represented by a designated eligible portal officer.
  Members can be assigned from registration, profile editing, or CSV import.
- Member profiles show the assigned shepherd. The homecell and shepherd pages
  show group totals and provide links to the associated member list.
- Removing a member clears that member's homecell/department leader assignment.
  A portal user who still has assigned members cannot be deleted until those
  members are reassigned.

### Departments

Department records show the department name, description, member count, and
assigned member leader. Admins and District Pastors can assign a leader from
the member list.

**Current limitation:** there is no in-app department create, edit, or delete
workflow. Production startup does not populate departments. A clean production
database therefore has an empty department list until departments are
provisioned through a reviewed administrative process. See
[Deployment notes](./DEPLOYMENT.md#sqlite-deployment-limits).

### Bulk member import

The **Members → Bulk Import** control and **Admin Settings → Exports** use a
CSV template. Download the template from the portal, preserve the header names,
and upload the completed file.

Supported headers:

```text
full_name,gender,date_of_birth,phone,whatsapp,email,home_address,town,marital_status,occupation,department,water_baptism,holy_spirit_baptism,photo_url,membership_status,position,spouse_name,spouse_phone,spouse_church,number_of_children,pastor_notes,missed_services,homecell,shepherd_email
```

`full_name` is required. `homecell` must match an existing
homecell name, and `shepherd_email` must match an existing officer designated
as a shepherd. Duplicate email addresses or matching normalized name-and-phone
identities are rejected. Validation errors cancel the entire import; no valid
rows are inserted until all rows pass. The CSV request body limit is 5 MB.

### Attendance

Attendance is saved per service date and service type. Supported service types:

- Sunday Service
- Wednesday Bible Study
- Friday Prayer Meeting
- All Night
- Special Program

Each member receives a present/absent record. Non-member attendees are stored
as a single non-negative count per date and service type (0–5000); they are not
stored as individual guest profiles. Re-saving a date/service updates its
existing records rather than creating duplicates.

The monthly chart includes member records and guest counts. The dashboard's
“Needs Follow-up” list uses the member's `missed_services` field; that field is
not automatically calculated from attendance records and must be maintained
in the member profile.

The attendance API accepts a payload in this shape:

```json
{
  "serviceDate": "2026-12-13",
  "serviceType": "Sunday Service",
  "otherCount": 2,
  "records": [
    { "memberId": 1, "present": true },
    { "memberId": 2, "present": false }
  ]
}
```

### Birthdays, announcements, and exports

- Birthday periods are **Today**, **This Week**, and **This Month**. The page
  can export the current list and open WhatsApp using a member's number.
- Announcements can be read by all portal roles and published by Admin,
  District Pastor, or Secretary.
- Admin Settings exports a selected set of member fields to CSV. The Birthday
  page exports the currently displayed birthday list. Treat downloaded files
  as sensitive personal data.

## 5. Data model

SQLite creates or migrates these tables at startup:

| Table | Purpose |
|---|---|
| `users` | Portal identities, password hashes, role, session version, and shepherd designation |
| `members` | Member personal, contact, church, family, photo, and pastoral information |
| `departments` | Service departments and member leader references |
| `homecells` | Homecell groups and member leader references |
| `attendance` | Per-member attendance, unique by member/date/service |
| `attendance_guest_counts` | Non-member count, unique by date/service |
| `announcements` | Published announcements and timestamps |

`members.homecell_id` references a homecell; `members.shepherd_id` references
an eligible portal user. Department and homecell leader IDs reference member
records. The app derives age-group fields at read time rather than persisting
them.

Important fields by table:

- `users`: `name`, unique `email`, password hash, `role`, optional `member_id`,
  `session_version`, and `is_shepherd`.
- `members`: `full_name`, `gender`, `date_of_birth`, `phone`, `whatsapp`,
  `email`, `home_address`, `town`, `marital_status`, `occupation`,
  `department`, `water_baptism`, `holy_spirit_baptism`, `photo_url`,
  `membership_status`, `position`, spouse details, `number_of_children`,
  `pastor_notes`, `missed_services`, `homecell_id`, and `shepherd_id`.
- `departments`: unique `name`, legacy leader display text, description, and
  optional `leader_member_id`.
- `homecells`: unique `name`, legacy leader display text, and optional
  `leader_member_id`.
- `attendance`: `member_id`, `service_date`, `service_type`, and `present`.
- `attendance_guest_counts`: `service_date`, `service_type`, and
  `attendee_count`.
- `announcements`: `title`, `body`, `audience`, `author`, and `created_at`.

The schema may retain older compatibility columns such as `date_joined`,
`baptism_date`, emergency contact fields, `next_of_kin`, and the former
`spouse`/`children` fields. They are not current supported member API fields.

Profile photos are stored in the member record as data URLs. The UI limits
uploaded files to 2 MB; the API allows the encoded `photo_url` field up to 4
MiB. Use the database backup controls in the deployment guide to protect these
records.

## 6. API reference

All API routes are under `/api`. Except for `/healthz`, authentication and
authorization apply as described below. JSON endpoints use JSON request bodies;
CSV import uses `Content-Type: text/csv`.

| Method and path | Purpose | Access |
|---|---|---|
| `GET /healthz` | Database readiness check | Public |
| `POST /api/auth/login` | Sign in and issue session cookie | Public; rate limited |
| `POST /api/auth/logout` | Clear session cookie | Public |
| `GET /api/auth/session` | Validate current session | Signed-in officer |
| `GET /api/members` | List/search/filter members | Signed-in officer |
| `POST /api/members` | Create one member | Admin, District Pastor, Secretary, Protocol |
| `POST /api/members/import` | Import CSV member records | Admin, District Pastor, Secretary, Protocol |
| `GET /api/members/:id` | Read one member | Signed-in officer |
| `PUT /api/members/:id` | Update supported member fields | Admin, District Pastor, Secretary, Protocol |
| `DELETE /api/members/:id` | Delete a member | Admin, District Pastor, Secretary |
| `GET /api/birthdays/:period` | Read birthday list (`today`, `this-week`, `this-month`) | Signed-in officer |
| `POST /api/attendance` | Save member attendance and guest count | Admin, District Pastor, Secretary, Protocol |
| `GET /api/attendance` | Read attendance; optional `date=YYYY-MM-DD` | Signed-in officer |
| `GET /api/attendance/other-count` | Read guest count by date and service type | Signed-in officer |
| `GET /api/attendance/summary` | Read monthly attendance summary | Signed-in officer |
| `GET /api/departments` | List departments and counts | Signed-in officer |
| `PATCH /api/departments/:id/leader` | Assign department leader | Admin, District Pastor |
| `GET /api/homecells` | List homecells and counts | Signed-in officer |
| `POST /api/homecells` | Create homecell | Admin, District Pastor |
| `PATCH /api/homecells/:id/leader` | Assign homecell leader | Admin, District Pastor |
| `GET /api/shepherds` | List designated shepherd officers | Signed-in officer |
| `GET /api/announcements` | List announcements | Signed-in officer |
| `POST /api/announcements` | Publish an announcement | Admin, District Pastor, Secretary |
| `GET /api/dashboard` | Read dashboard totals and follow-up data | Signed-in officer |
| `GET /api/users` | List portal accounts | Admin, District Pastor |
| `POST /api/users` | Create portal account | Admin, District Pastor |
| `PATCH /api/users/:id/shepherd` | Designate/remove eligible shepherd | Admin, District Pastor |
| `DELETE /api/users/:id` | Delete portal account | Admin, District Pastor |

Member list filters include `search`, `department`, `gender`, `maritalStatus`,
`homecell_id`, `shepherd_id`, and `ageGroup`. A `shepherd_id` value of
`unassigned` selects members without an assigned shepherd.

## 7. Local development and validation

### Requirements

- Node.js `>=22.22.2`
- npm

### Start development servers

```sh
npm ci
npm run dev
```

The frontend is served at `http://localhost:5174`; the API listens on
`http://localhost:3001`. Vite requires port `5174` to be available.

Development startup uses `server/piwc.db` unless `DATABASE_PATH` is set. When
there is no member data, development startup may seed sample departments and
announcements, but it does not create sample member records. If no Admin exists
and no initial Admin environment variables are set, a local Admin password is
generated and printed by the server; do not use that development behavior for
production.

### Build and production start

```sh
npm run build
npm start
```

`npm start` forces production mode and requires production configuration. The
server refuses to start without a built `dist/index.html`, persistent database
path, trusted-proxy configuration, HTTPS application origin, JWT secret, and
initial Admin credentials. See [DEPLOYMENT.md](./DEPLOYMENT.md) for all
settings, reverse-proxy requirements, and backup/recovery steps.

Available package scripts are `dev`, `server`, `start`, `web`, `build`,
`test`, `format`, and `preview`. `npm test` runs the built-in Node test suite.
There is no separate lint script configured in `package.json`.

### Netlify frontend

The repository's [netlify.toml](./netlify.toml) configures `npm run build`,
publishes `dist/`, and routes SPA paths to `index.html`. The Netlify Function in
`netlify/functions/` proxies `/api/*` and `/healthz` to the separately hosted
Express API. Set the Netlify runtime environment variable `API_ORIGIN` to the
backend's bare HTTPS origin. The backend's `APP_ORIGIN` must be the exact
public Netlify site origin.

Netlify is not the persistent API/database host in this arrangement. Deploy
`server/` to a Node.js host with persistent storage and configure its
production environment separately. Follow the complete setup in
[DEPLOYMENT.md](./DEPLOYMENT.md#netlify-frontend-with-an-external-api).

## 8. Security and privacy

- Passwords are hashed with bcrypt; login is rate limited to 8 attempts per
  15-minute window.
- Production sessions use an HTTP-only, Secure, SameSite=Strict cookie with a
  one-hour JWT expiry. Session validation also checks the current database
  role and session version.
- Production config enables Helmet security headers and a content security
  policy. Mutating requests with a foreign `Origin` are rejected.
- API responses are marked `Cache-Control: no-store`; SQL statements use
  parameterized values and member updates use an explicit field allowlist.
- Production HTTPS is expected at a trusted reverse proxy. The proxy must be
  identified accurately in `TRUST_PROXY`, and direct public access to the app
  port must be blocked.
- Member exports, database files, backups, and profile photos contain sensitive
  information. Restrict access, encrypt backups/storage, and follow the church's
  retention and privacy policies.

Before public hosting, review role access to full member records, provision
backup monitoring and restore tests, and establish an account recovery process.
The portal currently does not provide MFA or self-service password recovery.

## 9. Known limitations and operational notes

1. **Department provisioning:** production startup skips development seed data,
   and there is no in-app department create/edit/delete API. Provision
   departments before relying on department selection in member registration.
2. **Department filters:** the member directory's department filter contains a
   fixed list; custom department names will not appear there without a code
   update.
3. **Follow-up count:** `missed_services` is manually maintained, not computed
   from attendance history.
4. **Account recovery:** administrators can create or delete portal users,
   but there is no password reset/change screen for existing accounts.
5. **SQLite scale:** use one application instance only. SQLite on network
   filesystems or multiple replicas is not supported by this configuration.
6. **Automated tests:** no project test suite is configured. Build success is
   not a substitute for workflow and authorization testing.

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| Production process exits on startup | Confirm all required variables in `DEPLOYMENT.md`; ensure `dist/index.html` exists and the database path is writable. |
| Browser repeatedly redirects or API calls fail | Check `APP_ORIGIN`, HTTPS termination, `X-Forwarded-Proto: https`, and `TRUST_PROXY`. |
| `/healthz` is unhealthy | Verify the database file is readable/writable and run SQLite `PRAGMA integrity_check;` on a backup copy. |
| Member import is rejected | Use the downloaded template, check exact headers, duplicates, validation feedback, and existing homecell/shepherd names. |
| Department selection is empty | Provision department rows; clean production databases do not seed them automatically. |
| A shepherd account cannot be assigned | Confirm the account has an eligible role and is designated as a shepherd in Admin Settings. |
| SQLite reports locking or storage errors | Confirm only one app instance uses the database and that storage is persistent and writable. |
