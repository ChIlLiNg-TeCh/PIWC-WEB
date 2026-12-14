// Manage homecell groups and view their assigned members.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Home, Plus, Users } from "lucide-react";
import { api } from "../api";
import { ErrorMessage, Loading } from "../components/Shared";

export default function Homecells() {
  const user = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canManage = ["Admin", "District Pastor"].includes(user.role);
  const [homecells, setHomecells] = useState([]);
  const [members, setMembers] = useState([]);
  const [leaderSelections, setLeaderSelections] = useState({});
  const [form, setForm] = useState({ name: "", leader_member_id: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingLeader, setSavingLeader] = useState(null);
  const [error, setError] = useState("");

  const load = () =>
    Promise.all([api("/homecells"), api("/members")])
      .then(([groups, memberRows]) => {
        setHomecells(groups);
        setMembers(memberRows);
        setLeaderSelections(
          Object.fromEntries(
            groups.map((group) => [group.id, group.leader_member_id || ""]),
          ),
        );
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, []);

  const create = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const created = await api("/homecells", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          leader_member_id: form.leader_member_id,
        }),
      });
      setHomecells((rows) =>
        [...rows, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setLeaderSelections((selections) => ({
        ...selections,
        [created.id]: created.leader_member_id || "",
      }));
      setForm({ name: "", leader_member_id: "" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };
  const updateLeader = async (homecell) => {
    setSavingLeader(homecell.id);
    setError("");
    try {
      const leader = await api(`/homecells/${homecell.id}/leader`, {
        method: "PATCH",
        body: JSON.stringify({
          leader_member_id: leaderSelections[homecell.id] || null,
        }),
      });
      setHomecells((rows) =>
        rows.map((row) =>
          row.id === homecell.id ? { ...row, ...leader } : row,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingLeader(null);
    }
  };

  if (loading) return <Loading />;
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
          Small Groups
        </p>
        <h1 className="page-title">Homecells</h1>
        <p className="mt-2 text-slate-500">
          Organize homecell groups and assign members to them.
        </p>
      </div>
      <ErrorMessage message={error} />

      {canManage ? (
        <form
          onSubmit={create}
          className="card mb-6 grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto]"
        >
          <div>
            <label className="label" htmlFor="homecell-name">
              Homecell name
            </label>
            <input
              id="homecell-name"
              className="field"
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="homecell-leader">
              Homecell leader
            </label>
            <select
              id="homecell-leader"
              className="field"
              value={form.leader_member_id}
              onChange={(event) =>
                setForm({ ...form, leader_member_id: event.target.value })
              }
              required
            >
              <option value="">Select a member</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.full_name}
                </option>
              ))}
            </select>
          </div>
          <button className="btn-primary self-end" disabled={submitting}>
            <Plus size={17} />
            {submitting ? "Adding..." : "Add Homecell"}
          </button>
        </form>
      ) : (
        <p className="card mb-6 p-4 text-sm text-slate-600">
          Only an Administrator or District Pastor can create homecells.
        </p>
      )}

      {homecells.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {homecells.map((homecell) => (
            <article key={homecell.id} className="card p-5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-church-blue/5 text-church-gold">
                <Home />
              </span>
              <h2 className="mt-4 text-lg font-bold text-church-blue">
                {homecell.name}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Leader: {homecell.leader_member_name || homecell.leader}
              </p>
              {canManage && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <select
                    className="field min-w-48"
                    aria-label={`Leader for ${homecell.name}`}
                    value={leaderSelections[homecell.id] || ""}
                    onChange={(event) =>
                      setLeaderSelections((selections) => ({
                        ...selections,
                        [homecell.id]: event.target.value,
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
                    onClick={() => updateLeader(homecell)}
                    disabled={savingLeader === homecell.id}
                  >
                    {savingLeader === homecell.id ? "Saving..." : "Save leader"}
                  </button>
                </div>
              )}
              <div className="mt-5 flex items-center justify-between border-t pt-4">
                <span className="flex items-center gap-2 text-sm text-slate-500">
                  <Users size={16} />
                  {homecell.total_members} members
                </span>
                <Link
                  to={`/members?homecell_id=${homecell.id}`}
                  className="text-sm font-semibold text-church-blue"
                >
                  View members
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="card p-10 text-center text-slate-500">
          No homecells yet. Add one above to begin assigning members.
        </p>
      )}
    </div>
  );
}
