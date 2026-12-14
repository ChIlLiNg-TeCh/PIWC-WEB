// Shared API and formatting helpers used throughout the frontend.
export async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: options.credentials || "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  // Some server errors may not include JSON, so use an empty object as a safe fallback.
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Request failed");
    error.details = data.issues || [];
    throw error;
  }
  return data;
}

export const formatDate = (value) =>
  // Adding a local midnight time prevents timezone shifts when formatting dates.
  value
    ? new Intl.DateTimeFormat("en-GH", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(`${value}T00:00:00`))
    : "—";

export const initials = (name = "") =>
  // Use the first two words to create a compact avatar label.
  name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpper();

export const whatsappUrl = (
  phone,
  message = "Happy Birthday! May God bless you abundantly.",
) =>
  // Convert a local Ghanaian phone number to the international WhatsApp format.
  `https://wa.me/${String(phone || "")
    .replace(/\D/g, "")
    .replace(/^0/, "233")}?text=${encodeURIComponent(message)}`;
