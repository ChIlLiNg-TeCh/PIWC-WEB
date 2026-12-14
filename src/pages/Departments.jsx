// Display church departments and their current member counts.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Church, Users } from "lucide-react";
import { api } from "../api";
import { ErrorMessage, Loading } from "../components/Shared";

export default function Departments() {
  // Department totals are calculated by the API from the member records.
  const [departments, setDepartments] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    api("/departments")
      .then(setDepartments)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Loading />;
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
          Serve & Grow
        </p>
        <h1 className="page-title">Church Departments</h1>
        <p className="mt-2 text-slate-500">
          Explore the ministries that make PIWC Akim Tafo thrive.
        </p>
      </div>
      <ErrorMessage message={error} />
      {!error && !departments.length && (
        <p className="card p-10 text-center text-slate-500">
          No departments found.
        </p>
      )}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {departments.map((department, index) => (
          <Link
            key={department.id}
            to={`/members?department=${encodeURIComponent(department.name)}`}
            aria-label={`View members in ${department.name}`}
            className="card block p-6 transition hover:-translate-y-1 hover:border-church-blue/20"
          >
            <div className="flex items-start justify-between">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-church-blue/5 text-church-gold">
                <Church />
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
                #{index + 1}
              </span>
            </div>
            <h2 className="mt-5 text-lg font-bold text-church-blue">
              {department.name}
            </h2>
            <p className="mt-2 min-h-12 text-sm leading-6 text-slate-500">
              {department.description}
            </p>
            <div className="mt-5 border-t pt-4">
              <p className="text-xs text-slate-400">Department Leader</p>
              <p className="mt-1 font-semibold text-slate-700">
                {department.leader_member_name || department.leader}
              </p>
              <div className="mt-4 flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-slate-500">
                  <Users size={16} />
                  {department.total_members} members
                </span>
                <span className="flex items-center gap-1 text-sm font-semibold text-church-blue">
                  View members <ArrowRight size={15} />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
