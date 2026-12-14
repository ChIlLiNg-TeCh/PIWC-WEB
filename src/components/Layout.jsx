// Shared navigation, branding, and authenticated page layout.
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  Cake,
  CalendarCheck,
  Church,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Home,
  Users,
  X,
} from "lucide-react";
import { api } from "../api";
import { CopyrightFooter } from "./Shared";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/members", label: "Members", icon: Users },
  { to: "/birthdays", label: "Birthdays", icon: Cake },
  { to: "/attendance", label: "Attendance", icon: CalendarCheck },
  { to: "/departments", label: "Departments", icon: Church },
  { to: "/shepherds", label: "Shepherds", icon: Users },
  { to: "/homecells", label: "Homecells", icon: Home },
  { to: "/announcements", label: "Announcements", icon: Megaphone },
  { to: "/admin", label: "Admin Settings", icon: Settings },
];

const roleNavItems = {
  Admin: navItems,
  "District Pastor": navItems,
  Secretary: navItems.filter((item) => item.to !== "/admin"),
  Finance: navItems.filter(
    (item) => !["/attendance", "/admin"].includes(item.to),
  ),
  Protocol: navItems.filter((item) => item.to !== "/admin"),
};

// Reusable church logo used by public and protected pages.
export function Logo({ light = false }) {
  return (
    <Link to="/" className="flex items-center gap-3">
      <img
        src="/piwc-logo.png"
        alt="PIWC Akim Tafo logo"
        className="h-16 w-16 rounded-full object-contain"
      />
      <span className="leading-tight">
        <b
          className={`block text-sm ${light ? "text-white" : "text-church-blue"}`}
        >
          PIWC AKIM TAFO
        </b>
        <small className={light ? "text-white/60" : "text-slate-400"}>
          Admin Portal
        </small>
      </span>
    </Link>
  );
}

export default function Layout() {
  // Mobile navigation is closed by default and opens from the header menu button.
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("piwc_user") || "{}");
  const visibleNavItems = roleNavItems[user.role] || [];
  // Clear the server session cookie before returning to sign-in.
  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (error) {
      console.error("Could not clear the server session", error);
    }
    localStorage.removeItem("piwc_token");
    localStorage.removeItem("piwc_session_active");
    localStorage.removeItem("piwc_user");
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* The sidebar slides in on small screens and remains fixed on large screens. */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 bg-church-navy p-5 text-white transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between">
          <Logo light />
          <button className="lg:hidden" onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <nav className="mt-10 space-y-1">
          {visibleNavItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${isActive ? "bg-white text-church-blue" : "text-white/65 hover:bg-white/10 hover:text-white"}`
              }
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="absolute bottom-5 left-5 right-5 rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-xs text-white/50">Signed in as</p>
          <p className="mt-1 font-semibold">{user.name || "Church Officer"}</p>
          <p className="text-xs text-church-gold">{user.role || "Officer"}</p>
          <button
            onClick={logout}
            className="mt-4 flex items-center gap-2 text-sm text-white/60 hover:text-white"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
      {open && (
        <button
          aria-label="Close menu"
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      {/* Protected page content is offset to make room for the desktop sidebar. */}
      <div className="flex min-h-screen flex-col lg:pl-72">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-100 bg-white/95 px-4 backdrop-blur md:px-8">
          <button
            className="rounded-lg p-2 lg:hidden"
            onClick={() => setOpen(true)}
          >
            <Menu />
          </button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-church-gold">
              THE FAITH CENTER
            </p>
            <p className="text-sm text-slate-500">
              Akim Tafo, Eastern Region, Ghana
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button className="relative rounded-full border border-slate-200 p-2 text-slate-500">
              <Bell size={19} />
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
            </button>
            <div className="grid h-10 w-10 place-items-center rounded-full bg-church-blue text-sm font-bold text-white">
              {user.name?.[0] || "A"}
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">
          <Outlet />
        </main>
        <CopyrightFooter />
      </div>
    </div>
  );
}
