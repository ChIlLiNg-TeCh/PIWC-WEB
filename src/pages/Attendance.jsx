// Record attendance for a selected service and show a monthly trend.
import { useEffect, useState } from "react";
import { BarChart3, CheckCircle2, Save } from "lucide-react";
import { api } from "../api";
import { Avatar, ErrorMessage, Loading } from "../components/Shared";

export default function Attendance() {
  const currentUser = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canSaveAttendance = [
    "Admin",
    "District Pastor",
    "Secretary",
    "Protocol",
  ].includes(currentUser.role);
  // The record map uses member IDs as keys for quick checkbox updates.
  const [members, setMembers] = useState([]),
    [records, setRecords] = useState({}),
    [otherCount, setOtherCount] = useState(0),
    [serviceDate, setServiceDate] = useState(
      new Date().toISOString().slice(0, 10),
    ),
    [serviceType, setServiceType] = useState("Sunday Service"),
    [saved, setSaved] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [summary, setSummary] = useState([]);
  // Reload saved attendance whenever the service date or type changes.
  useEffect(() => {
    setLoading(true);
    setError("");
    const otherCountQuery = new URLSearchParams({
      date: serviceDate,
      serviceType,
    });
    Promise.all([
      api("/members"),
      api(`/attendance?date=${serviceDate}`),
      api(`/attendance/other-count?${otherCountQuery}`),
    ])
      .then(([m, a, otherAttendance]) => {
        setMembers(m);
        const map = {};
        a.filter((x) => x.service_type === serviceType).forEach(
          (x) => (map[x.member_id] = !!x.present),
        );
        setRecords(map);
        setOtherCount(otherAttendance.count);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [serviceDate, serviceType]);
  useEffect(() => {
    api("/attendance/summary")
      .then(setSummary)
      .catch((requestError) => setError(requestError.message));
  }, []);
  const toggle = (id) => setRecords((r) => ({ ...r, [id]: !r[id] }));
  const submit = async () => {
    const normalizedOtherCount = Number(otherCount);
    if (
      !Number.isSafeInteger(normalizedOtherCount) ||
      normalizedOtherCount < 0 ||
      normalizedOtherCount > 5000
    ) {
      setError("Enter a whole number between 0 and 5000 for other attendees.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("/attendance", {
        method: "POST",
        body: JSON.stringify({
          serviceDate,
          serviceType,
          otherCount: normalizedOtherCount,
          records: members.map((m) => ({
            memberId: m.id,
            present: !!records[m.id],
          })),
        }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      const updatedSummary = await api("/attendance/summary");
      setSummary(updatedSummary);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  const present =
    Object.values(records).filter(Boolean).length + Number(otherCount || 0);
  const chart = summary.map((item) => {
    const percentage = item.records
      ? Math.round((item.present / item.records) * 100)
      : 0;
    return [item.month, percentage];
  });
  return (
    <div>
      <div className="mb-8">
        <h1 className="page-title">Attendance Register</h1>
        <p className="mt-2 text-slate-500">
          Record service attendance and monitor participation.
        </p>
      </div>
      <ErrorMessage message={error} />
      <div className="card mb-6 grid gap-4 p-5 md:grid-cols-[1fr_1fr_1fr_auto]">
        <div>
          <label className="label">Service Date</label>
          <input
            type="date"
            className="field"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Service Type</label>
          <select
            className="field"
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
          >
            {[
              "Sunday Service",
              "Wednesday Bible Study",
              "Friday Prayer Meeting",
              "All Night",
              "Special Program",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Other attendees (non-members)</label>
          <input
            type="number"
            className="field"
            min="0"
            max="5000"
            step="1"
            value={otherCount}
            onChange={(event) => setOtherCount(event.target.value)}
          />
        </div>
        <button
          onClick={submit}
          className="btn-primary self-end"
          disabled={saving || loading || !canSaveAttendance}
        >
          <Save size={18} />
          {saving ? "Saving..." : saved ? "Saved!" : "Save Attendance"}
        </button>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <section className="table-wrap">
          {loading ? (
            <Loading />
          ) : (
            <table className="table-base">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Department</th>
                  <th className="text-center">Present</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-t">
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar member={member} size="sm" />
                        <span className="font-semibold">
                          {member.full_name}
                        </span>
                      </div>
                    </td>
                    <td>{member.department}</td>
                    <td className="text-center">
                      <button
                        onClick={() => toggle(member.id)}
                        aria-label={`Mark ${member.full_name}`}
                        className={`mx-auto grid h-8 w-8 place-items-center rounded-lg border ${records[member.id] ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 text-transparent"}`}
                      >
                        <CheckCircle2 size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <aside className="card p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-church-blue">
              <BarChart3 />
            </span>
            <div>
              <h2 className="font-bold text-church-blue">Monthly Attendance</h2>
              <p className="text-xs text-slate-500">Average attendance trend</p>
            </div>
          </div>
          <div className="mt-8 flex h-52 items-end gap-2">
            {chart.map(([month, value]) => (
              <div
                key={month}
                className="flex flex-1 flex-col items-center gap-2"
              >
                <div
                  title={`${value}%`}
                  className="w-full rounded-t bg-church-blue"
                  style={{ height: `${value}%` }}
                />
                <span className="text-[9px] text-slate-400">
                  {month.slice(5)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-center">
            <p className="text-3xl font-bold text-church-blue">{present}</p>
            <p className="text-sm text-slate-500">attendees present</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
