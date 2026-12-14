// View, edit, and delete one member record.
import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Edit3,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Trash2,
} from "lucide-react";
import { api, formatDate, whatsappUrl } from "../api";
import {
  Avatar,
  ErrorMessage,
  Loading,
  PositionField,
  StatusBadge,
} from "../components/Shared";
import { membershipStatuses } from "../../memberOptions.js";

export default function MemberProfile() {
  // The route parameter identifies the member currently being displayed.
  const { id } = useParams(),
    [member, setMember] = useState(null),
    [homecells, setHomecells] = useState([]),
    [shepherds, setShepherds] = useState([]),
    [departments, setDepartments] = useState([]),
    [editing, setEditing] = useState(false),
    [saving, setSaving] = useState(false),
    [readingPhoto, setReadingPhoto] = useState(false),
    [error, setError] = useState(""),
    photoInput = useRef(null),
    navigate = useNavigate();
  const currentUser = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const canEditMembers = [
    "Admin",
    "District Pastor",
    "Secretary",
    "Protocol",
  ].includes(currentUser.role);
  const canDeleteMembers = ["Admin", "District Pastor", "Secretary"].includes(
    currentUser.role,
  );
  const updateMemberField = (key, value) =>
    setMember((current) => {
      const updated = { ...current, [key]: value };
      if (key === "marital_status" && value !== "Married") {
        updated.spouse_name = "";
        updated.spouse_phone = "";
        updated.spouse_church = "";
        updated.number_of_children = "";
      }
      return updated;
    });
  const uploadPhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    if (file.size > 2 * 1024 * 1024) {
      setError("Photo must be smaller than 2 MB.");
      event.target.value = "";
      return;
    }
    setReadingPhoto(true);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string")
        updateMemberField("photo_url", reader.result);
      else setError("The selected photo could not be read.");
      setReadingPhoto(false);
      event.target.value = "";
    };
    reader.onerror = () => {
      setError("The selected photo could not be read.");
      setReadingPhoto(false);
      event.target.value = "";
    };
    reader.readAsDataURL(file);
  };
  const removePhoto = () => {
    updateMemberField("photo_url", "");
    setError("");
    if (photoInput.current) photoInput.current.value = "";
  };
  useEffect(() => {
    setError("");
    api(`/members/${id}`)
      .then(setMember)
      .catch((requestError) => setError(requestError.message));
    api("/homecells")
      .then(setHomecells)
      .catch((requestError) => setError(requestError.message));
    api("/shepherds")
      .then(setShepherds)
      .catch((requestError) => setError(requestError.message));
    api("/departments")
      .then(setDepartments)
      .catch((requestError) => setError(requestError.message));
  }, [id]);
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api(`/members/${id}`, {
        method: "PUT",
        body: JSON.stringify(member),
      });
      setMember(await api(`/members/${id}`));
      setEditing(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  // Confirm destructive actions before deleting the record.
  const remove = async () => {
    if (confirm(`Delete ${member.full_name}?`)) {
      setError("");
      try {
        await api(`/members/${id}`, { method: "DELETE" });
        navigate("/members");
      } catch (requestError) {
        setError(requestError.message);
      }
    }
  };
  if (!member && !error) return <Loading />;
  if (!member)
    return (
      <div>
        <ErrorMessage message={error} />
        <Link to="/members" className="btn-outline">
          Back to members
        </Link>
      </div>
    );
  const Info = ({ label, value }) => (
    <div>
      <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 font-medium text-slate-700">{value || "—"}</p>
    </div>
  );
  return (
    <div>
      <Link
        to="/members"
        className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-500"
      >
        <ArrowLeft size={17} />
        Back to members
      </Link>
      <ErrorMessage message={error} />
      <div className="card overflow-hidden">
        <div className="h-32 bg-gradient-to-r from-church-navy to-church-blue" />
        <div className="px-6 pb-6 md:px-8">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div className="flex min-w-0 items-end gap-5">
              <div className="-mt-14 shrink-0 rounded-full border-4 border-white bg-white">
                <Avatar member={member} size="xl" />
              </div>
              <div className="min-w-0 pb-1">
                <h1 className="break-words text-2xl font-bold text-church-blue">
                  {member.full_name}
                </h1>
                <p className="mt-1 text-sm font-semibold text-church-blue">
                  Shepherd: {member.shepherd_name || "Not assigned"}
                </p>
                <p className="text-sm text-slate-500">
                  {[member.position, member.department]
                    .filter(Boolean)
                    .join(" • ") || "Member"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={whatsappUrl(member.whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="btn-outline text-emerald-600"
              >
                <MessageCircle size={17} />
                WhatsApp
              </a>
              {canEditMembers && (
                <button
                  onClick={() => setEditing(!editing)}
                  className="btn-primary"
                >
                  <Edit3 size={17} />
                  {editing ? "Cancel" : "Edit"}
                </button>
              )}
              {canDeleteMembers && (
                <button onClick={remove} className="btn-outline text-red-600">
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {editing ? (
        <form onSubmit={save} className="card mt-6 p-6">
          <h2 className="mb-6 text-xl font-bold text-church-blue">
            Edit Member
          </h2>
          <div className="grid gap-5 md:grid-cols-3">
            {[
              "full_name",
              "gender",
              "date_of_birth",
              "phone",
              "whatsapp",
              "email",
              "home_address",
              "town",
              "marital_status",
              ...(member.marital_status === "Married"
                ? [
                    "spouse_name",
                    "spouse_phone",
                    "spouse_church",
                    "number_of_children",
                  ]
                : []),
              "occupation",
              "department",
              "homecell_id",
              "shepherd_id",
              "membership_status",
              "position",
              "water_baptism",
              "holy_spirit_baptism",
              "pastor_notes",
              "missed_services",
            ].map((key) => (
              <Fragment key={key}>
                <div>
                  {key !== "position" && (
                    <label className="label">
                      {key === "shepherd_id"
                        ? "Assigned Shepherd"
                        : key === "spouse_name"
                          ? "Spouse Name"
                          : key === "spouse_phone"
                            ? "Spouse Phone"
                            : key === "spouse_church"
                              ? "Spouse's Church"
                              : key === "number_of_children"
                                ? "Number of Children"
                                : key === "marital_status"
                                  ? "Marital Status"
                                  : key.replaceAll("_", " ")}
                    </label>
                  )}
                  {key === "position" ? (
                    <PositionField
                      value={member.position || ""}
                      onChange={(value) => updateMemberField("position", value)}
                    />
                  ) : key === "membership_status" ? (
                    <select
                      className="field"
                      value={member.membership_status || ""}
                      onChange={(event) =>
                        updateMemberField(
                          "membership_status",
                          event.target.value,
                        )
                      }
                    >
                      <option value="">Select status...</option>
                      {membershipStatuses.map((status) => (
                        <option key={status}>{status}</option>
                      ))}
                    </select>
                  ) : key === "department" ? (
                    <select
                      className="field"
                      value={member.department || ""}
                      onChange={(event) =>
                        updateMemberField("department", event.target.value)
                      }
                    >
                      <option value="">Unassigned</option>
                      {member.department &&
                        !departments.some(
                          (department) => department.name === member.department,
                        ) && (
                          <option value={member.department}>
                            {member.department}
                          </option>
                        )}
                      {departments.map((department) => (
                        <option key={department.id} value={department.name}>
                          {department.name}
                        </option>
                      ))}
                    </select>
                  ) : key === "homecell_id" || key === "shepherd_id" ? (
                    <select
                      className="field"
                      value={member[key] || ""}
                      onChange={(e) => updateMemberField(key, e.target.value)}
                    >
                      <option value="">Not assigned</option>
                      {key === "homecell_id"
                        ? homecells.map((homecell) => (
                            <option key={homecell.id} value={homecell.id}>
                              {homecell.name}
                            </option>
                          ))
                        : shepherds.map((shepherd) => (
                            <option key={shepherd.id} value={shepherd.id}>
                              {shepherd.name} ({shepherd.role})
                            </option>
                          ))}
                    </select>
                  ) : key === "marital_status" ? (
                    <select
                      className="field"
                      value={member.marital_status || ""}
                      onChange={(e) =>
                        updateMemberField("marital_status", e.target.value)
                      }
                    >
                      <option value="">Select marital status</option>
                      {["Single", "Married", "Widowed", "Divorced"].map(
                        (status) => (
                          <option key={status}>{status}</option>
                        ),
                      )}
                    </select>
                  ) : [
                      "gender",
                      "water_baptism",
                      "holy_spirit_baptism",
                    ].includes(key) ? (
                    <select
                      className="field"
                      value={member[key] || ""}
                      onChange={(event) =>
                        updateMemberField(key, event.target.value)
                      }
                    >
                      <option value="">Select...</option>
                      {(key === "gender"
                        ? ["Male", "Female"]
                        : ["Yes", "No"]
                      ).map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  ) : key === "home_address" || key === "pastor_notes" ? (
                    <textarea
                      className="field min-h-24"
                      rows={key === "home_address" ? 3 : 5}
                      value={member[key] ?? ""}
                      onChange={(event) =>
                        updateMemberField(key, event.target.value)
                      }
                    />
                  ) : (
                    <input
                      className="field"
                      type={
                        key === "date_of_birth"
                          ? "date"
                          : key === "spouse_phone"
                            ? "tel"
                            : key === "phone" || key === "whatsapp"
                              ? "tel"
                              : key === "email"
                                ? "email"
                                : key === "number_of_children" ||
                                    key === "missed_services"
                                  ? "number"
                                  : "text"
                      }
                      min={
                        key === "number_of_children" ||
                        key === "missed_services"
                          ? "0"
                          : undefined
                      }
                      step={
                        key === "number_of_children" ||
                        key === "missed_services"
                          ? "1"
                          : undefined
                      }
                      value={member[key] ?? ""}
                      onChange={(e) => updateMemberField(key, e.target.value)}
                    />
                  )}
                </div>
              </Fragment>
            ))}
          </div>
          <div className="mt-6">
            <label className="label" htmlFor="member-profile-photo">
              Profile Photo
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <Avatar member={member} size="lg" />
              <div className="min-w-60 flex-1">
                <input
                  ref={photoInput}
                  id="member-profile-photo"
                  className="field file:mr-4 file:rounded-lg file:border-0 file:bg-church-blue file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
                  type="file"
                  accept="image/*"
                  onChange={uploadPhoto}
                />
                <p className="mt-2 text-xs text-slate-400">
                  Maximum file size: 2 MB.
                </p>
              </div>
              {member.photo_url && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={removePhoto}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
          <button
            className="btn-primary mt-6"
            disabled={saving || readingPhoto}
          >
            {saving
              ? "Saving..."
              : readingPhoto
                ? "Reading photo..."
                : "Save Changes"}
          </button>
        </form>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <section className="card p-6 lg:col-span-2">
            <div className="mb-5 flex justify-between">
              <h2 className="text-lg font-bold text-church-blue">
                Personal Information
              </h2>
              <StatusBadge status={member.membership_status} />
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              <Info label="Full Name" value={member.full_name} />
              <Info label="Gender" value={member.gender} />
              <Info
                label="Age Group"
                value={
                  member.age_group
                    ? `${member.age_group} (${member.age})`
                    : "Date of birth needed"
                }
              />
              <Info label="Ministry Group" value={member.ministry_group} />
              <Info
                label="Date of Birth"
                value={formatDate(member.date_of_birth)}
              />
              <Info label="Marital Status" value={member.marital_status} />
              {member.marital_status === "Married" && (
                <>
                  <Info label="Spouse Name" value={member.spouse_name} />
                  <Info label="Spouse Phone" value={member.spouse_phone} />
                  <Info label="Spouse's Church" value={member.spouse_church} />
                  <Info
                    label="Number of Children"
                    value={
                      member.number_of_children == null
                        ? ""
                        : String(member.number_of_children)
                    }
                  />
                </>
              )}
              <Info label="Occupation" value={member.occupation} />
              <Info label="Homecell" value={member.homecell_name} />
              <Info
                label="Shepherd"
                value={member.shepherd_name || "Not assigned"}
              />
            </div>
          </section>
          <section className="card p-6">
            <h2 className="text-lg font-bold text-church-blue">Contact</h2>
            <div className="mt-5 space-y-4">
              <p className="flex gap-3 text-sm">
                <Phone size={18} className="text-church-gold" />
                {member.phone}
              </p>
              <p className="flex gap-3 text-sm">
                <Mail size={18} className="text-church-gold" />
                {member.email || "—"}
              </p>
              <p className="flex gap-3 text-sm">
                <MapPin size={18} className="text-church-gold" />
                {member.home_address}, {member.town}
              </p>
            </div>
          </section>
          <section className="card p-6">
            <h2 className="text-lg font-bold text-church-blue">Baptism</h2>
            <div className="mt-5 grid gap-5">
              <Info label="Water Baptism" value={member.water_baptism} />
              <Info
                label="Holy Spirit Baptism"
                value={member.holy_spirit_baptism}
              />
            </div>
          </section>
          <section className="card p-6 lg:col-span-2">
            <h2 className="text-lg font-bold text-church-blue">
              Pastor’s Notes
            </h2>
            <p className="mt-4 leading-7 text-slate-600">
              {member.pastor_notes || "No notes recorded."}
            </p>
            {member.missed_services >= 3 && (
              <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
                Needs follow-up: {member.missed_services} consecutive missed
                services.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
