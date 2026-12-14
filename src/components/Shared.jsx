// Small reusable UI components shared by portal pages.
import { AlertCircle, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { memberPositions } from "../../memberOptions.js";

export function Loading() {
  return (
    <div className="grid min-h-64 place-items-center">
      <LoaderCircle className="animate-spin text-church-blue" />
    </div>
  );
}

export function ErrorMessage({ message }) {
  return message ? (
    <div className="mb-5 flex items-center gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-700">
      <AlertCircle size={18} />
      {message}
    </div>
  ) : null;
}

export function Avatar({ member, size = "md" }) {
  // Match the requested avatar size to a fixed Tailwind class.
  const sizes = {
    sm: "h-9 w-9",
    md: "h-12 w-12",
    lg: "h-20 w-20",
    xl: "h-28 w-28",
  };
  const initials =
    member?.full_name
      ?.split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("") || "?";
  return member?.photo_url ? (
    <img
      src={member.photo_url}
      alt={member.full_name}
      className={`${sizes[size]} rounded-full object-cover`}
    />
  ) : (
    <span
      className={`${sizes[size]} grid place-items-center rounded-full bg-church-blue/10 font-bold text-church-blue`}
    >
      {initials}
    </span>
  );
}

export function StatusBadge({ status }) {
  // Fall back to the Active style for statuses not included in the map.
  const map = {
    Active: "bg-emerald-50 text-emerald-700",
    Inactive: "bg-slate-100 text-slate-600",
    "New Convert": "bg-blue-50 text-blue-700",
    "National Service Personnel": "bg-amber-50 text-amber-700",
    Transferred: "bg-violet-50 text-violet-700",
  };
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${map[status] || map.Active}`}
    >
      {status}
    </span>
  );
}

export function PositionField({ value, onChange }) {
  const [usingOther, setUsingOther] = useState(false);
  const knownPosition = memberPositions.includes(value);
  useEffect(() => {
    if (value) setUsingOther(!knownPosition);
  }, [knownPosition, value]);

  return (
    <div>
      <label className="label">Officership Position</label>
      <select
        className="field"
        value={usingOther ? "Other" : knownPosition ? value : ""}
        onChange={(event) => {
          const selection = event.target.value;
          setUsingOther(selection === "Other");
          onChange(selection === "Other" ? "" : selection);
        }}
      >
        <option value="">Select...</option>
        {memberPositions.map((position) => (
          <option key={position}>{position}</option>
        ))}
        <option value="Other">Other</option>
      </select>
      {usingOther && (
        <input
          className="field mt-2"
          value={value || ""}
          maxLength={60}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Enter officership position"
          aria-label="Custom officership position"
          required
        />
      )}
    </div>
  );
}

export function CopyrightFooter() {
  return (
    <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500">
      © {new Date().getFullYear()} @ChIlLiNg_TeCh
    </footer>
  );
}
