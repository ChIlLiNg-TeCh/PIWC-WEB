// Application routes and the shared page watermark.
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import Members from "./pages/Members";
import MemberProfile from "./pages/MemberProfile";
import Birthdays from "./pages/Birthdays";
import Attendance from "./pages/Attendance";
import Departments from "./pages/Departments";
import Announcements from "./pages/Announcements";
import Admin from "./pages/Admin";
import Homecells from "./pages/Homecells";
import Shepherds from "./pages/Shepherds";

export default function App() {
  return (
    <div className="relative min-h-screen">
      <UserInitialsWatermark />
      <div className="relative z-10">
        <Routes>
          {/* The portal is private; unauthenticated visitors start at sign-in. */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route
            path="/login.html"
            element={<Navigate to="/login" replace />}
          />
          <Route
            path="/signup.html"
            element={<Navigate to="/login" replace />}
          />
          <Route path="/login" element={<Login />} />
          {/* Church work routes require a saved authentication token. */}
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/signup" element={<Signup />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route
                path="/dashboard.html"
                element={<Navigate to="/dashboard" replace />}
              />
              <Route path="/members" element={<Members />} />
              <Route
                path="/members.html"
                element={<Navigate to="/members" replace />}
              />
              <Route path="/members/:id" element={<MemberProfile />} />
              <Route
                path="/member-profile.html"
                element={<Navigate to="/members" replace />}
              />
              <Route path="/birthdays" element={<Birthdays />} />
              <Route
                path="/birthdays.html"
                element={<Navigate to="/birthdays" replace />}
              />
              <Route path="/attendance" element={<Attendance />} />
              <Route
                path="/attendance.html"
                element={<Navigate to="/attendance" replace />}
              />
              <Route path="/departments" element={<Departments />} />
              <Route path="/shepherds" element={<Shepherds />} />
              <Route path="/homecells" element={<Homecells />} />
              <Route
                path="/departments.html"
                element={<Navigate to="/departments" replace />}
              />
              <Route path="/announcements" element={<Announcements />} />
              <Route
                path="/announcements.html"
                element={<Navigate to="/announcements" replace />}
              />
              <Route path="/admin" element={<Admin />} />
              <Route
                path="/admin.html"
                element={<Navigate to="/admin" replace />}
              />
            </Route>
          </Route>
          {/* Unknown URLs return to the private sign-in page. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}

function UserInitialsWatermark() {
  const { pathname } = useLocation();
  const userName = JSON.parse(localStorage.getItem("piwc_user") || "{}").name;
  const watermarkInitials =
    userName
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "P";
  return (
    <div
      key={pathname}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 grid place-items-center overflow-hidden text-[min(55vw,520px)] font-bold leading-none text-church-blue/5"
    >
      {watermarkInitials}
    </div>
  );
}
