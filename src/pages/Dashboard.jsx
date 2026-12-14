// Summarize membership, birthdays, and pastoral follow-up needs.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Cake,
  CalendarPlus,
  ChevronRight,
  MessageCircle,
  UserCheck,
  Users,
} from "lucide-react";
import { api, whatsappUrl } from "../api";
import { Avatar, ErrorMessage, Loading } from "../components/Shared";

export default function Dashboard() {
  // Dashboard data is loaded once and rendered only after the request completes.
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    api("/dashboard")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  if (!data && !error) return <Loading />;
  if (!data)
    return (
      <div>
        <ErrorMessage message={error} />
      </div>
    );
  const cards = [
    ["Total Members", data.totalMembers, Users, "bg-blue-50 text-blue-700"],
    [
      "Birthdays Today",
      data.birthdaysToday.length,
      Cake,
      "bg-pink-50 text-pink-700",
    ],
    [
      "This Week",
      data.birthdaysThisWeek.length,
      Cake,
      "bg-amber-50 text-amber-700",
    ],
    [
      "This Month",
      data.birthdaysThisMonth.length,
      CalendarPlus,
      "bg-violet-50 text-violet-700",
    ],
    [
      "New This Month",
      data.newMembersThisMonth,
      UserCheck,
      "bg-emerald-50 text-emerald-700",
    ],
    ["Active Members", data.activeMembers, Users, "bg-cyan-50 text-cyan-700"],
  ];
  // A failed dashboard request is shown without hiding the rest of the page.
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm font-medium text-church-gold">Welcome back</p>
        <h1 className="page-title">Church Overview</h1>
        <p className="mt-2 text-slate-500">
        </p>
      </div>
      <ErrorMessage message={error} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(([label, value, Icon, color]) => (
          <div key={label} className="card flex items-center gap-5 p-5">
            <span
              className={`grid h-14 w-14 place-items-center rounded-2xl ${color}`}
            >
              <Icon />
            </span>
            <div>
              <p className="text-3xl font-bold text-church-blue">{value}</p>
              <p className="text-sm text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="card p-5 md:p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-church-blue">
                Upcoming Birthdays
              </h2>
              <p className="text-sm text-slate-500">
                PIWC Akim Tafo members celebrating this week
              </p>
            </div>
            <Link
              to="/birthdays"
              className="text-sm font-semibold text-church-blue"
            >
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {data.birthdaysThisWeek.slice(0, 5).map((member) => (
              <div
                key={member.id}
                className="flex items-center gap-4 rounded-xl border border-slate-100 p-3"
              >
                <Avatar member={member} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-800">
                    {member.full_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Turning {member.age} • {member.department}
                  </p>
                </div>
                <a
                  href={whatsappUrl(member.whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="grid h-9 w-9 place-items-center rounded-full bg-emerald-50 text-emerald-600"
                >
                  <MessageCircle size={18} />
                </a>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-5 md:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-50 text-red-600">
              <AlertTriangle />
            </span>
            <div>
              <h2 className="font-bold text-church-blue">Needs Follow-up</h2>
              <p className="text-xs text-slate-500">
                Missed 3 or more services
              </p>
            </div>
          </div>
          <div className="mt-5 space-y-3">
            {data.followUp.length ? (
              data.followUp.map((member) => (
                <Link
                  to={`/members/${member.id}`}
                  key={member.id}
                  className="flex items-center gap-3 rounded-xl bg-red-50 p-3"
                >
                  <Avatar member={member} size="sm" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-red-800">
                      {member.full_name}
                    </p>
                    <p className="text-xs text-red-600">
                      {member.missed_services} consecutive absences
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-red-400" />
                </Link>
              ))
            ) : (
              <p className="text-sm text-slate-500">
                No members currently need follow-up.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
