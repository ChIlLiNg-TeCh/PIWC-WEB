// Administrative records, role information, and export tools.
import { useEffect, useState } from "react";
import { Download, FileText, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ErrorMessage, Loading } from "../components/Shared";
import BulkMemberImport from "../components/BulkMemberImport";

const csvCell = (value) => {
  const text = String(value ?? "");
  const safeText =
    /^[\t\r\n]/.test(text) || /^[\s\uFEFF]*[=+\-@]/.test(text)
      ? `'${text}`
      : text;
  return `"${safeText.replaceAll('"', '""')}"`;
};

export default function Admin() {
  // Load both member and department records once for every admin tab.
  const [members, setMembers] = useState([]),
    [departments, setDepartments] = useState([]),
    [departmentLeaderEdits, setDepartmentLeaderEdits] = useState({}),
    [users, setUsers] = useState([]),
    [loading, setLoading] = useState(true),
    [tab, setTab] = useState("members"),
    [error, setError] = useState(""),
    [submitting, setSubmitting] = useState(false),
    [savingDepartmentLeader, setSavingDepartmentLeader] = useState(null),
    [userForm, setUserForm] = useState({
      name: "",
      email: "",
      password: "",
      role: "Secretary",
      is_shepherd: false,
    });
  const currentUser = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canManageUsers = ["Admin", "District Pastor"].includes(
    currentUser.role,
  );
  const canImportMembers = [
    "Admin",
    "District Pastor",
    "Secretary",
    "Protocol",
  ].includes(currentUser.role);
  const shepherdEligibleRoles = ["Secretary", "Finance", "Protocol"];
  useEffect(() => {
    const requests = [api("/members"), api("/departments")];
    if (canManageUsers) requests.push(api("/users"));
    Promise.all(requests)
      .then(([m, d, userRows = []]) => {
        setMembers(m);
        setDepartments(d);
        setDepartmentLeaderEdits(
          Object.fromEntries(
            d.map((department) => [
              department.id,
              department.leader_member_id || "",
            ]),
          ),
        );
        setUsers(userRows);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);
  const createUser = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const created = await api("/users", {
        method: "POST",
        body: JSON.stringify(userForm),
      });
      setUsers((rows) =>
        [...rows, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setUserForm({
        name: "",
        email: "",
        password: "",
        role: "Secretary",
        is_shepherd: false,
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };
  const deleteUser = async (user) => {
    if (!confirm(`Delete user ${user.name}?`)) return;
    setError("");
    try {
      await api(`/users/${user.id}`, { method: "DELETE" });
      setUsers((rows) => rows.filter((row) => row.id !== user.id));
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const toggleShepherd = async (user) => {
    setError("");
    try {
      await api(`/users/${user.id}/shepherd`, {
        method: "PATCH",
        body: JSON.stringify({ is_shepherd: !user.is_shepherd }),
      });
      setUsers((rows) =>
        rows.map((row) =>
          row.id === user.id
            ? { ...row, is_shepherd: user.is_shepherd ? 0 : 1 }
            : row,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const saveDepartmentLeader = async (department) => {
    setSavingDepartmentLeader(department.id);
    setError("");
    try {
      const leader = await api(`/departments/${department.id}/leader`, {
        method: "PATCH",
        body: JSON.stringify({
          leader_member_id: departmentLeaderEdits[department.id] || null,
        }),
      });
      setDepartments((rows) =>
        rows.map((row) =>
          row.id === department.id ? { ...row, ...leader } : row,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingDepartmentLeader(null);
    }
  };
  const exportCsv = () => {
    // Quote every field and escape embedded quotes so the CSV remains valid.
    const fields = [
      "full_name",
      "gender",
      "date_of_birth",
      "phone",
      "whatsapp",
      "email",
      "town",
      "department",
      "shepherd_email",
      "homecell",
      "membership_status",
      "position",
    ];
    const rows = [
      fields,
      ...members.map((member) =>
        fields.map((field) =>
          field === "homecell"
            ? member.homecell_name || ""
            : member[field] || "",
        ),
      ),
    ];
    const blob = new Blob(
      [rows.map((row) => row.map(csvCell).join(",")).join("\n")],
      { type: "text/csv" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = "piwc-akim-tafo-members.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  if (loading) return <Loading />;
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
          Church Office
        </p>
        <h1 className="page-title">Admin Settings</h1>
        <p className="mt-2 text-slate-500">
          Manage church records, departments and exports.
        </p>
      </div>
      <ErrorMessage message={error} />
      {/* Tabs keep the administrative tools on one page. */}
      <div className="mb-6 flex gap-2 overflow-x-auto rounded-xl bg-white p-2 shadow-card">
        {[
          ["members", "Members"],
          ["departments", "Departments"],
          ["users", "Manage Users"],
          ["exports", "Exports"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`whitespace-nowrap rounded-lg px-5 py-2.5 text-sm font-semibold ${tab === key ? "bg-church-blue text-white" : "text-slate-500"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "members" && (
        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-church-blue">
                Member Records
              </h2>
              <p className="text-sm text-slate-500">
                {members.length} registered members
              </p>
            </div>
            <Link to="/signup" className="btn-primary">
              <Plus size={17} />
              Add Member
            </Link>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {members.slice(0, 8).map((m) => (
              <div key={m.id} className="rounded-xl border p-4">
                <p className="font-semibold text-church-blue">{m.full_name}</p>
                <p className="mt-1 text-xs text-slate-500">{m.department}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "departments" && (
        <section className="card p-6">
          <h2 className="text-lg font-bold text-church-blue">Departments</h2>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {departments.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border p-4"
              >
                <div>
                  <p className="font-semibold text-church-blue">{d.name}</p>
                  <p className="text-xs text-slate-500">
                    Leader: {d.leader_member_name || d.leader}
                  </p>
                  {canManageUsers && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select
                        className="field min-w-48"
                        aria-label={`Leader for ${d.name}`}
                        value={departmentLeaderEdits[d.id] || ""}
                        onChange={(event) =>
                          setDepartmentLeaderEdits((edits) => ({
                            ...edits,
                            [d.id]: event.target.value,
                          }))
                        }
                      >
                        <option value="">Unassigned</option>
                        {members.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.full_name}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn-outline"
                        onClick={() => saveDepartmentLeader(d)}
                        disabled={savingDepartmentLeader === d.id}
                      >
                        {savingDepartmentLeader === d.id
                          ? "Saving..."
                          : "Save leader"}
                      </button>
                    </div>
                  )}
                </div>
                <span className="text-sm font-bold text-church-gold">
                  {d.total_members}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "users" && (
        <section className="card p-6">
          <h2 className="text-lg font-bold text-church-blue">User Roles</h2>
          <p className="mt-2 text-sm text-slate-500">
            Create officer accounts and select eligible officers to serve as
            shepherds. Admin and District Pastor accounts cannot be shepherds.
          </p>
          {!canManageUsers ? (
            <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
              Only the District Pastor and Administrator can manage accounts.
            </p>
          ) : (
            <>
              <form
                onSubmit={createUser}
                className="mt-6 grid gap-4 rounded-xl bg-slate-50 p-5 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_180px_180px_auto]"
              >
                <input
                  className="field"
                  placeholder="Full name"
                  value={userForm.name}
                  onChange={(event) =>
                    setUserForm({ ...userForm, name: event.target.value })
                  }
                  required
                />
                <input
                  className="field"
                  type="email"
                  placeholder="Email"
                  value={userForm.email}
                  onChange={(event) =>
                    setUserForm({ ...userForm, email: event.target.value })
                  }
                  required
                />
                <input
                  className="field"
                  type="password"
                  placeholder="Temporary password (12+ characters)"
                  value={userForm.password}
                  onChange={(event) =>
                    setUserForm({ ...userForm, password: event.target.value })
                  }
                  minLength={12}
                  maxLength={72}
                  required
                />
                <select
                  className="field"
                  value={userForm.role}
                  onChange={(event) => {
                    const role = event.target.value;
                    setUserForm({
                      ...userForm,
                      role,
                      is_shepherd: shepherdEligibleRoles.includes(role)
                        ? userForm.is_shepherd
                        : false,
                    });
                  }}
                >
                  {[
                    "District Pastor",
                    "Secretary",
                    "Finance",
                    "Protocol",
                    "Admin",
                  ].map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={userForm.is_shepherd}
                    disabled={!shepherdEligibleRoles.includes(userForm.role)}
                    onChange={(event) =>
                      setUserForm({
                        ...userForm,
                        is_shepherd: event.target.checked,
                      })
                    }
                  />
                  Designate as shepherd
                </label>
                <button className="btn-primary" disabled={submitting}>
                  {submitting ? "Adding..." : "Add User"}
                </button>
              </form>
              <div className="mt-6 overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Shepherd</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id} className="border-t">
                        <td className="font-semibold">{user.name}</td>
                        <td>{user.email}</td>
                        <td>{user.role}</td>
                        <td>
                          {shepherdEligibleRoles.includes(user.role) ? (
                            <input
                              type="checkbox"
                              checked={Boolean(user.is_shepherd)}
                              onChange={() => toggleShepherd(user)}
                              aria-label={`${user.is_shepherd ? "Remove" : "Designate"} ${user.name} as a shepherd`}
                            />
                          ) : (
                            <span className="text-xs text-slate-400">
                              Not eligible
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            onClick={() => deleteUser(user)}
                            disabled={user.id === currentUser.id}
                            className="text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={`Delete ${user.name}`}
                          >
                            <Trash2 size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
      {tab === "exports" && (
        <div className="space-y-6">
          {canImportMembers ? (
            <BulkMemberImport />
          ) : (
            <p className="card p-4 text-sm text-slate-600">
              Only authorized membership officers can import member records.
            </p>
          )}
          <section className="card p-6">
            <h2 className="text-lg font-bold text-church-blue">Export Data</h2>
            <p className="mt-2 text-sm text-slate-500">
              Download records for reporting or printing.
            </p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <button
                onClick={exportCsv}
                className="flex items-center gap-4 rounded-xl border p-5 text-left hover:bg-slate-50"
              >
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Download />
                </span>
                <div>
                  <p className="font-semibold text-church-blue">
                    Export Members to Excel
                  </p>
                  <p className="text-xs text-slate-500">
                    CSV format, compatible with Excel
                  </p>
                </div>
              </button>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-4 rounded-xl border p-5 text-left hover:bg-slate-50"
              >
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-red-50 text-red-600">
                  <FileText />
                </span>
                <div>
                  <p className="font-semibold text-church-blue">
                    Print / Save as PDF
                  </p>
                  <p className="text-xs text-slate-500">
                    Use your browser print dialog
                  </p>
                </div>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
