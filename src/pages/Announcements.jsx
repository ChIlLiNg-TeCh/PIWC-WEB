// List, create, and publish church announcements.
import { useEffect, useState } from "react";
import { Megaphone, Plus, Send } from "lucide-react";
import { api, formatDate } from "../api";
import { ErrorMessage, Loading } from "../components/Shared";

export default function Announcements() {
  const currentUser = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canPublish = ["Admin", "District Pastor", "Secretary"].includes(
    currentUser.role,
  );
  // Keep the form separate from the saved announcement list.
  const [announcements, setAnnouncements] = useState([]),
    [open, setOpen] = useState(false),
    [form, setForm] = useState({
      title: "",
      body: "",
      audience: "All Members",
    }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [submitting, setSubmitting] = useState(false);
  // Reload after publishing so the newest announcement appears immediately.
  const load = () =>
    api("/announcements")
      .then(setAnnouncements)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, []);
  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await api("/announcements", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setForm({ title: "", body: "", audience: "All Members" });
      setOpen(false);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div>
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
            Stay Informed
          </p>
          <h1 className="page-title">Announcements</h1>
          <p className="mt-2 text-slate-500">
            Important updates for the PIWC Akim Tafo family.
          </p>
        </div>
        <ErrorMessage message={error} />
        <button
          onClick={() => setOpen(!open)}
          className="btn-primary"
          disabled={!canPublish}
        >
          <Plus size={18} />
          New Announcement
        </button>
      </div>
      {open && (
        <form onSubmit={submit} className="card mb-6 p-6">
          <h2 className="mb-5 text-lg font-bold text-church-blue">
            Post an Announcement
          </h2>
          <div className="grid gap-4 md:grid-cols-[1fr_220px]">
            <div>
              <label className="label">Title</label>
              <input
                className="field"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">Audience</label>
              <select
                className="field"
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
              >
                <option>All Members</option>
                <option>Leaders</option>
                <option>Important Notices</option>
                <option>Youth Ministry</option>
                <option>Music Department</option>
                <option>Prayer Department</option>
                <option>Children's Ministry</option>
                <option>Women's Ministry</option>
                <option>PEMEM Ministry</option>
                <option>Evangelism Ministry</option>
                <option>Sanitation Department</option>
              </select>
            </div>
          </div>
          <label className="label mt-4">Announcement</label>
          <textarea
            className="field min-h-28"
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            required
          />
          <button className="btn-primary mt-4" disabled={submitting}>
            <Send size={17} />
            {submitting ? "Publishing..." : "Publish Announcement"}
          </button>
        </form>
      )}
      {loading ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          {announcements.map((item) => (
            <article key={item.id} className="card flex gap-5 p-6">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-church-gold/10 text-church-gold">
                <Megaphone />
              </span>
              <div className="flex-1">
                <div className="flex flex-col justify-between gap-2 sm:flex-row">
                  <h2 className="text-lg font-bold text-church-blue">
                    {item.title}
                  </h2>
                  <span className="text-xs text-slate-400">
                    {formatDate(item.created_at.slice(0, 10))}
                  </span>
                </div>
                <p className="mt-3 leading-7 text-slate-600">{item.body}</p>
                <p className="mt-4 text-xs font-semibold text-slate-400">
                  Posted by {item.author} • {item.audience}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
