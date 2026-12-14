// Administrative form for adding a member to the church directory.
import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { api } from "../api";
import { ErrorMessage, PositionField } from "../components/Shared";
import { getMemberAgeGroup } from "../../memberGroups.js";
import { membershipStatuses } from "../../memberOptions.js";

const initial = {
  full_name: "",
  gender: "",
  date_of_birth: "",
  phone: "",
  whatsapp: "",
  email: "",
  home_address: "",
  town: "Akim Tafo",
  marital_status: "",
  occupation: "",
  department: "",
  homecell_id: "",
  shepherd_id: "",
  water_baptism: "No",
  holy_spirit_baptism: "No",
  photo_url: "",
  membership_status: "New Convert",
  position: "Member",
  spouse_name: "",
  spouse_phone: "",
  spouse_church: "",
  number_of_children: "",
  pastor_notes: "",
};

export default function Signup() {
  const [form, setForm] = useState(initial),
    [homecells, setHomecells] = useState([]),
    [shepherds, setShepherds] = useState([]),
    [departments, setDepartments] = useState([]),
    [error, setError] = useState(""),
    [done, setDone] = useState(false),
    [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const ageGrouping = getMemberAgeGroup(form.date_of_birth);
  useEffect(() => {
    api("/homecells")
      .then(setHomecells)
      .catch((requestError) => setError(requestError.message));
    api("/shepherds")
      .then(setShepherds)
      .catch((requestError) => setError(requestError.message));
    api("/departments")
      .then(setDepartments)
      .catch((requestError) => setError(requestError.message));
  }, []);
  // Update one field without replacing the rest of the form state.
  const set = (key, value) =>
    setForm((form) => {
      const updated = { ...form, [key]: value };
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
    if (file.size > 2 * 1024 * 1024) {
      setError("Photo must be smaller than 2 MB.");
      event.target.value = "";
      return;
    }
    // Convert the selected image to a data URL for storage with the member record.
    const reader = new FileReader();
    reader.onload = () => set("photo_url", reader.result);
    reader.onerror = () => setError("The selected photo could not be read.");
    reader.readAsDataURL(file);
  };
  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/members", { method: "POST", body: JSON.stringify(form) });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  if (done)
    return (
      <div className="grid min-h-screen place-items-center bg-church-cream p-5">
        <div className="card max-w-lg p-10 text-center">
          <CheckCircle2 className="mx-auto text-emerald-500" size={56} />
          <h1 className="mt-5 text-3xl font-bold text-church-blue">
            Member added successfully
          </h1>
          <p className="mt-3 text-slate-500">
            The member record has been added to the church directory.
          </p>
          <button
            className="btn-primary mt-8"
            onClick={() => navigate("/members")}
          >
            View Members
          </button>
        </div>
      </div>
    );
  return (
    <div className="min-h-screen bg-church-cream">
      <header className="bg-church-navy py-5 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5">
          <Link to="/" className="flex items-center gap-3">
            <img
              src="/piwc-logo.png"
              alt="PIWC Akim Tafo logo"
              className="h-16 w-16 rounded-full object-contain"
            />
            <b>PIWC AKIM TAFO</b>
          </Link>
          <Link
            to="/dashboard"
            className="flex items-center gap-2 text-sm text-white/70"
          >
            <ArrowLeft size={16} /> Back to portal
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-12">
        <div className="mb-8">
          <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
            Member Registration
          </p>
          <h1 className="mt-2 text-4xl font-bold text-church-blue">
            Add a Member
          </h1>
          <p className="mt-3 text-slate-500">
            Enter the member details below. Fields marked * are required.
          </p>
        </div>
        <form onSubmit={submit} className="card p-6 md:p-10">
          <ErrorMessage message={error} />
          <Section title="Personal Information">
            {[
              ["full_name", "Full Name *", "text"],
              ["gender", "Gender *", "select"],
              ["date_of_birth", "Date of Birth *", "date"],
              ["phone", "Phone Number *", "tel"],
              ["whatsapp", "WhatsApp Number", "tel"],
              ["email", "Email Address", "email"],
              ["home_address", "Home Address", "text"],
              ["town", "Town", "text"],
              ["marital_status", "Marital Status", "select"],
              ["occupation", "Occupation", "text"],
            ].map(([key, label, type]) => (
              <Fragment key={key}>
                <Field
                  label={label}
                  type={type}
                  value={form[key]}
                  onChange={(v) => set(key, v)}
                  options={
                    key === "gender"
                      ? ["Male", "Female"]
                      : key === "marital_status"
                        ? ["Single", "Married", "Widowed", "Divorced"]
                        : null
                  }
                />
                {key === "marital_status" &&
                  form.marital_status === "Married" && (
                    <>
                      <Field
                        label="Spouse Name"
                        type="text"
                        value={form.spouse_name}
                        onChange={(value) => set("spouse_name", value)}
                      />
                      <Field
                        label="Spouse Phone"
                        type="tel"
                        value={form.spouse_phone}
                        onChange={(value) => set("spouse_phone", value)}
                      />
                      <Field
                        label="Spouse's Church"
                        type="text"
                        value={form.spouse_church}
                        onChange={(value) => set("spouse_church", value)}
                      />
                      <Field
                        label="Number of Children"
                        type="number"
                        min="0"
                        step="1"
                        value={form.number_of_children}
                        onChange={(value) => set("number_of_children", value)}
                      />
                    </>
                  )}
              </Fragment>
            ))}
          </Section>
          {ageGrouping && (
            <div className="mb-8 rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
              This member will be grouped as{" "}
              <strong>
                {ageGrouping.age_group} ({ageGrouping.age})
              </strong>{" "}
              under <strong>{ageGrouping.ministry_group}</strong>. Age-based
              grouping is separate from the selected service department.
            </div>
          )}
          <Section title="Church & Department">
            {[
              ["department", "Department", "select"],
              ["water_baptism", "Water Baptism", "select"],
              ["holy_spirit_baptism", "Holy Spirit Baptism", "select"],
              ["membership_status", "Membership Status", "select"],
            ].map(([key, label, type]) => (
              <Field
                key={key}
                label={label}
                type={type}
                value={form[key]}
                onChange={(v) => set(key, v)}
                options={
                  key === "department"
                    ? departments.map((department) => department.name)
                    : key === "membership_status"
                      ? membershipStatuses
                      : ["Yes", "No"]
                }
              />
            ))}
            <PositionField
              value={form.position}
              onChange={(value) => set("position", value)}
            />
            <div>
              <label className="label">Homecell</label>
              <select
                className="field"
                value={form.homecell_id}
                onChange={(event) => set("homecell_id", event.target.value)}
              >
                <option value="">Not assigned</option>
                {homecells.map((homecell) => (
                  <option key={homecell.id} value={homecell.id}>
                    {homecell.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Assigned Shepherd (optional)</label>
              <select
                className="field"
                value={form.shepherd_id}
                onChange={(event) => set("shepherd_id", event.target.value)}
              >
                <option value="">Not assigned</option>
                {shepherds.map((shepherd) => (
                  <option key={shepherd.id} value={shepherd.id}>
                    {shepherd.name} ({shepherd.role})
                  </option>
                ))}
              </select>
            </div>
          </Section>
          <div className="mb-10">
            <label className="label">Profile Photo</label>
            <input
              className="field file:mr-4 file:rounded-lg file:border-0 file:bg-church-blue file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
              type="file"
              accept="image/*"
              onChange={uploadPhoto}
            />
            <p className="mt-2 text-xs text-slate-400">
              Maximum file size: 2 MB.
            </p>
          </div>
          <div className="mt-8 flex justify-end">
            <button className="btn-primary" disabled={loading}>
              {loading ? "Adding Member..." : "Add Member"}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
// Reusable section wrapper for grouping related form fields.
function Section({ title, children }) {
  return (
    <section className="mb-10">
      <h2 className="mb-5 border-b pb-3 text-lg font-bold text-church-blue">
        {title}
      </h2>
      <div className="grid gap-5 md:grid-cols-2">{children}</div>
    </section>
  );
}
// Render a select when options are supplied; otherwise render a text-style input.
function Field({ label, type, value, onChange, options, min, step }) {
  return (
    <div>
      <label className="label">{label}</label>
      {type === "select" ? (
        <select
          className="field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Select...</option>
          {options?.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          className="field"
          type={type}
          min={min}
          step={step}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={label.includes("*")}
        />
      )}
    </div>
  );
}
