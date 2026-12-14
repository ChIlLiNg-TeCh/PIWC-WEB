// Verify the server-side session before rendering authenticated routes.
import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { api } from "../api";
import { Loading } from "./Shared";

export default function ProtectedRoute() {
  const officerRoles = [
    "Admin",
    "District Pastor",
    "Secretary",
    "Finance",
    "Protocol",
  ];
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("piwc_user") || "{}");
    if (
      !localStorage.getItem("piwc_session_active") ||
      !officerRoles.includes(user.role)
    ) {
      setChecking(false);
      return;
    }
    api("/auth/session")
      .then(({ user: sessionUser }) => {
        localStorage.setItem("piwc_user", JSON.stringify(sessionUser));
        setAuthorized(officerRoles.includes(sessionUser.role));
      })
      .catch(() => {
        localStorage.removeItem("piwc_session_active");
        localStorage.removeItem("piwc_user");
      })
      .finally(() => setChecking(false));
  }, []);

  if (checking) return <Loading />;
  return authorized ? <Outlet /> : <Navigate to="/login" replace />;
}
