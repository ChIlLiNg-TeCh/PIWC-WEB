// Show upcoming birthdays and provide CSV export and WhatsApp contact actions.
import { useEffect, useState } from "react";
import { Cake, Download, MessageCircle } from "lucide-react";
import { api, formatDate, whatsappUrl } from "../api";
import { Avatar, ErrorMessage, Loading } from "../components/Shared";

export default function Birthdays() {
  // Changing the period requests a fresh list from the birthday API.
  const [period, setPeriod] = useState("this-week"),
    [members, setMembers] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    setLoading(true);
    setError("");
    api(`/birthdays/${period}`)
      .then(setMembers)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [period]);
  const exportCsv = () => {
    // Build a downloadable CSV from the currently displayed birthday list.
    const rows = [
      ["Name", "Age", "Phone", "Department", "Birthday"],
      ...members.map((m) => [
        m.full_name,
        m.age,
        m.phone,
        m.department,
        formatDate(m.date_of_birth),
      ]),
    ];
    const blob = new Blob(
      [
        rows
          .map((r) =>
            r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
          )
          .join("\n"),
      ],
      { type: "text/csv" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `piwc-birthdays-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const tabs = [
    ["today", "Today"],
    ["this-week", "This Week"],
    ["this-month", "This Month"],
  ];
  return (
    <div>
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
            Celebrate Together
          </p>
          <h1 className="page-title">Birthday Reminders</h1>
          <p className="mt-2 text-slate-500">
            Bless and connect with members on their special day.
          </p>
        </div>
        <ErrorMessage message={error} />
        <button onClick={exportCsv} className="btn-outline">
          <Download size={18} />
          Export Birthdays
        </button>
      </div>
      <div className="mb-6 flex items-center gap-3 rounded-2xl bg-amber-50 p-4 text-amber-800">
        <Cake />
        <p className="text-sm font-semibold">
          {members.length} birthdays{" "}
          {period === "today"
            ? "today"
            : period === "this-week"
              ? "this week"
              : "this month"}{" "}
          at PIWC Akim Tafo
        </p>
      </div>
      <div className="mb-6 flex gap-2 rounded-xl bg-white p-2 shadow-card">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setPeriod(key)}
            className={`rounded-lg px-5 py-2.5 text-sm font-semibold ${period === key ? "bg-church-blue text-white" : "text-slate-500 hover:bg-slate-50"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {loading ? (
        <Loading />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {members.map((member) => (
            <article key={member.id} className="card p-6 text-center">
              <div className="mx-auto w-fit rounded-full bg-church-gold/10 p-1">
                <Avatar member={member} size="xl" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-church-blue">
                {member.full_name}
              </h2>
              <p className="mt-1 text-sm text-church-gold">
                Turning {member.age} • {formatDate(member.date_of_birth)}
              </p>
              <p className="mt-2 text-sm text-slate-500">{member.department}</p>
              <a
                href={whatsappUrl(member.whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="btn-primary mt-5 w-full bg-emerald-600 hover:bg-emerald-700"
              >
                <MessageCircle size={18} />
                Send Happy Birthday
              </a>
            </article>
          ))}
        </div>
      )}
      {!loading && !error && !members.length && (
        <div className="card p-12 text-center text-slate-500">
          No birthdays in this period.
        </div>
      )}
    </div>
  );
}
