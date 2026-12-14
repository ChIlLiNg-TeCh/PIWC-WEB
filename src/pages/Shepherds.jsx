// Show eligible portal accounts and the members assigned to each shepherd.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Users } from "lucide-react";
import { api } from "../api";
import { ErrorMessage, Loading } from "../components/Shared";

export default function Shepherds() {
  const user = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canManageDesignations = ["Admin", "District Pastor"].includes(
    user.role,
  );
  const [shepherds, setShepherds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/shepherds")
      .then(setShepherds)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
          Pastoral Care
        </p>
        <h1 className="page-title">Shepherds</h1>
        <p className="mt-2 text-slate-500">
          Each selected officer leads a shepherd group. Admin and District
          Pastor accounts are not eligible; administrators designate eligible
          officers in Admin Settings. Assign members from their profiles, during
          registration, or with the shepherd_email column in a member CSV.
        </p>
      </div>
      <ErrorMessage message={error} />
      <div className="mb-6">
        <Link to="/members?shepherd_id=unassigned" className="btn-outline">
          View unassigned members
        </Link>
      </div>
      {!shepherds.length && !error ? (
        <div className="card p-8 text-center">
          <p className="text-slate-600">
            No eligible officers have been designated as shepherds yet.
          </p>
          {canManageDesignations && (
            <Link to="/admin" className="btn-primary mt-4 inline-flex">
              Manage portal accounts
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {shepherds.map((shepherd) => (
            <article key={shepherd.id} className="card p-6">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-church-blue/5 text-church-gold">
                <Users />
              </span>
              <h2 className="mt-5 text-lg font-bold text-church-blue">
                {shepherd.name}'s Group
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Group leader: {shepherd.name} ({shepherd.role})
              </p>
              <div className="mt-5 flex items-center justify-between border-t pt-4">
                <span className="flex items-center gap-2 text-sm text-slate-500">
                  <Users size={16} />
                  {shepherd.assigned_members} assigned members
                </span>
                <Link
                  to={`/members?shepherd_id=${shepherd.id}`}
                  className="flex items-center gap-1 text-sm font-semibold text-church-blue"
                >
                  View members <ArrowRight size={15} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
