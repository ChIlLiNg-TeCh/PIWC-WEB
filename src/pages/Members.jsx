// Search and browse the church member directory.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, Upload, UserPlus } from "lucide-react";
import { api, formatDate } from "../api";
import BulkMemberImport from "../components/BulkMemberImport";
import { memberAgeGroups } from "../../memberGroups.js";
import {
  Avatar,
  ErrorMessage,
  Loading,
  StatusBadge,
} from "../components/Shared";

export default function Members() {
  const [searchParams] = useSearchParams();
  const initialDepartment = searchParams.get("department") || "";
  const currentUser = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canAddMembers = [
    "Admin",
    "District Pastor",
    "Secretary",
    "Protocol",
  ].includes(currentUser.role);

  // Filters are sent to the API as URL query parameters.
  const [members, setMembers] = useState([]),
    [homecells, setHomecells] = useState([]),
    [shepherds, setShepherds] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [showBulkImport, setShowBulkImport] = useState(false),
    [filters, setFilters] = useState({
      search: "",
      department: initialDepartment,
      gender: "",
      maritalStatus: "",
      homecell_id: searchParams.get("homecell_id") || "",
      shepherd_id: searchParams.get("shepherd_id") || "",
      ageGroup: searchParams.get("ageGroup") || "",
    });
  const load = () => {
    setLoading(true);
    setError("");
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
    );
    api(`/members?${q}`)
      .then(setMembers)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
    api("/homecells")
      .then(setHomecells)
      .catch((requestError) => setError(requestError.message));
    api("/shepherds")
      .then(setShepherds)
      .catch((requestError) => setError(requestError.message));
  }, []);
  const update = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  return (
    <div>
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="page-title">Members Directory</h1>
          <p className="mt-2 text-slate-500">
            Age groups are calculated from date of birth: Children (0-12), Teens
            (13-19) and Young Adults (20-35) in Youth Ministry, and Adult
            Members (36+). This is separate from each member's service
            department.
          </p>
        </div>
        {canAddMembers && (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setShowBulkImport((visible) => !visible)}
              className="btn-outline"
              aria-expanded={showBulkImport}
            >
              <Upload size={18} />
              Bulk Import
            </button>
            <Link to="/signup" className="btn-primary">
              <UserPlus size={18} /> Add Member
            </Link>
          </div>
        )}
      </div>
      {showBulkImport && <BulkMemberImport onImportComplete={load} />}
      <div className="card mb-6 grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-[1fr_180px_150px_170px_180px_180px_180px_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-3 text-slate-400" size={18} />
          <input
            className="field pl-10"
            placeholder="Name, phone or town"
            value={filters.search}
            onChange={(e) => update("search", e.target.value)}
          />
        </div>
        <select
          className="field"
          value={filters.department}
          onChange={(e) => update("department", e.target.value)}
        >
          <option value="">All Departments</option>
          {[
            "Music Department",
            "Protocol Department",
            "Media Department",
            "Prayer Department",
            "Youth Ministry",
            "Children's Ministry",
            "Women's Ministry",
            "PEMEM Ministry",
            "Evangelism Ministry",
            "Sanitation Department",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className="field"
          value={filters.gender}
          onChange={(e) => update("gender", e.target.value)}
        >
          <option value="">Gender</option>
          <option>Male</option>
          <option>Female</option>
        </select>
        <select
          className="field"
          value={filters.maritalStatus}
          onChange={(e) => update("maritalStatus", e.target.value)}
        >
          <option value="">Marital Status</option>
          <option>Single</option>
          <option>Married</option>
          <option>Widowed</option>
          <option>Divorced</option>
        </select>
        <select
          className="field"
          value={filters.homecell_id}
          onChange={(e) => update("homecell_id", e.target.value)}
        >
          <option value="">All Homecells</option>
          {homecells.map((homecell) => (
            <option key={homecell.id} value={homecell.id}>
              {homecell.name}
            </option>
          ))}
        </select>
        <select
          className="field"
          value={filters.ageGroup}
          onChange={(e) => update("ageGroup", e.target.value)}
        >
          <option value="">All Age Groups</option>
          {memberAgeGroups.map((group) => (
            <option key={group.key} value={group.key}>
              {group.label} ({group.ageRange})
            </option>
          ))}
        </select>
        <select
          className="field"
          value={filters.shepherd_id}
          onChange={(e) => update("shepherd_id", e.target.value)}
        >
          <option value="">All Shepherds</option>
          <option value="unassigned">Unassigned</option>
          {shepherds.map((shepherd) => (
            <option key={shepherd.id} value={shepherd.id}>
              {shepherd.name}
            </option>
          ))}
        </select>
        <button className="btn-primary" onClick={load}>
          Search
        </button>
      </div>
      <ErrorMessage message={error} />
      {loading ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="table-base">
            <thead>
              <tr>
                <th>Member</th>
                <th>Age Group / Ministry</th>
                <th>Shepherd</th>
                <th>Phone</th>
                <th>Department</th>
                <th>Homecell</th>
                <th>Birthday</th>
                <th>Town</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id} className="border-t hover:bg-slate-50">
                  <td>
                    <Link
                      to={`/members/${member.id}`}
                      className="flex items-center gap-3 font-semibold text-church-blue"
                    >
                      <Avatar member={member} size="sm" />
                      {member.full_name}
                    </Link>
                  </td>
                  <td>
                    <span className="font-semibold text-church-blue">
                      {member.age_group || "Not classified"}
                    </span>
                    <p className="text-xs text-slate-500">
                      {member.ministry_group || "Date of birth needed"}
                    </p>
                  </td>
                  <td>{member.shepherd_name || "Not assigned"}</td>
                  <td>{member.phone}</td>
                  <td>{member.department}</td>
                  <td>{member.homecell_name || "—"}</td>
                  <td>{formatDate(member.date_of_birth)}</td>
                  <td>{member.town}</td>
                  <td>
                    <StatusBadge status={member.membership_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!members.length && (
            <p className="p-10 text-center text-slate-500">No members found.</p>
          )}
        </div>
      )}
    </div>
  );
}
