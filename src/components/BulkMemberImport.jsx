// Import a CSV of member records with row-level validation feedback.
import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { api } from "../api";
import { ErrorMessage } from "./Shared";

const fields = [
  "full_name",
  "gender",
  "date_of_birth",
  "phone",
  "whatsapp",
  "email",
  "home_address",
  "town",
  "marital_status",
  "occupation",
  "department",
  "water_baptism",
  "holy_spirit_baptism",
  "photo_url",
  "membership_status",
  "position",
  "spouse_name",
  "spouse_phone",
  "spouse_church",
  "number_of_children",
  "pastor_notes",
  "missed_services",
  "homecell",
  "shepherd_email",
];

export default function BulkMemberImport({ onImportComplete }) {
  const [file, setFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [issues, setIssues] = useState([]);
  const [error, setError] = useState("");
  const [importedCount, setImportedCount] = useState(null);

  const downloadTemplate = () => {
    const blob = new Blob([fields.join(",")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "piwc-members-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (event) => {
    event.preventDefault();
    if (!file) {
      setError("Choose a CSV file to import.");
      return;
    }
    setImporting(true);
    setError("");
    setIssues([]);
    setImportedCount(null);
    try {
      const result = await api("/members/import", {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: await file.text(),
      });
      setImportedCount(result.imported);
      setFile(null);
      event.target.reset();
      onImportComplete?.();
    } catch (requestError) {
      setError(requestError.message);
      setIssues(requestError.details || []);
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="card mb-6 p-6">
      <h2 className="text-lg font-bold text-church-blue">
        Bulk Member Data Upload
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Upload a CSV using the template. The import is all-or-nothing: duplicate
        emails or matching name and phone, invalid rows, or unknown homecells or
        shepherd accounts cancel the entire upload. The optional shepherd_email
        column must match an officer designated as a shepherd.
      </p>
      <ErrorMessage message={error} />
      <button
        onClick={downloadTemplate}
        className="btn-outline mt-4"
        type="button"
      >
        <Download size={17} /> Download CSV Template
      </button>
      <form
        onSubmit={importCsv}
        className="mt-5 flex flex-col gap-3 sm:flex-row"
      >
        <input
          className="field"
          type="file"
          accept=".csv,text/csv"
          aria-label="Choose member CSV file"
          onChange={(event) => {
            setFile(event.target.files?.[0] || null);
            setImportedCount(null);
            setIssues([]);
          }}
        />
        <button className="btn-primary shrink-0" disabled={importing || !file}>
          <Upload size={17} />
          {importing ? "Importing..." : "Import Members"}
        </button>
      </form>
      {importedCount !== null && (
        <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
          Successfully imported {importedCount} member
          {importedCount === 1 ? "" : "s"}.
        </p>
      )}
      {!!issues.length && (
        <ul className="mt-4 space-y-1 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {issues.map((issue, index) => (
            <li key={`${issue.row}-${index}`}>
              Row {issue.row}: {issue.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
