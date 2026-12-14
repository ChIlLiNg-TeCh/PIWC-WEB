// Authenticate an authorized church officer and store their session locally.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LockKeyhole, Mail } from "lucide-react";
import { api } from "../api";
import { CopyrightFooter, ErrorMessage } from "../components/Shared";

export default function Login() {
  // Form values, request status, and user-visible errors are tracked separately.
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    localStorage.removeItem("piwc_token");
  }, []);
  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify(form),
      });
      localStorage.removeItem("piwc_token");
      localStorage.setItem("piwc_user", JSON.stringify(data.user));
      localStorage.setItem("piwc_session_active", "1");
      navigate("/dashboard");
      // Keep error feedback visible without changing the entered credentials.
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="flex min-h-screen flex-col">
      <div className="grid flex-1 lg:grid-cols-[1fr_1fr]">
        <div className="relative hidden overflow-hidden bg-church-navy lg:block">
          {/* The logo fills the desktop panel and a gradient keeps text readable. */}
          <img
            className="absolute inset-0 h-full w-full object-cover"
            src="/piwc-logo.png"
            alt="PIWC Akim Tafo logo"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-church-navy via-church-navy/25 to-church-navy/10" />
          <div className="absolute bottom-16 left-16 right-16 text-white">
            <h2 className="font-serif text-4xl font-bold">
              Welcome back to the family.
            </h2>
            <p className="mt-4 text-white/65">
              Sign in to manage your church membership and stay connected.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center p-6">
          <div className="w-full max-w-md">
            <Link
              to="/"
              className="mb-12 flex flex-col items-center text-center font-serif text-4xl font-bold tracking-wide text-church-blue"
            >
              <span className="relative block h-48 w-48">
                <img
                  src="/piwc-logo.png"
                  alt="PIWC Akim Tafo logo"
                  className="h-full w-full rounded-full object-contain"
                />
                <span className="absolute inset-x-0 bottom-2 text-sm font-semibold tracking-[0.2em] text-church-gold">
                  PIWC AKIM TAFO
                </span>
              </span>
              <span className="mt-2">THE FAITH CENTER</span>
            </Link>
            <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
              Admin Portal
            </p>
            <h1 className="mt-3 text-3xl font-bold text-church-blue">
              Sign in to your account
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Use your registered email and password.
            </p>
            <form onSubmit={submit} className="mt-8 space-y-5">
              <ErrorMessage message={error} />
              <div>
                <label className="label">Email address</label>
                <div className="relative">
                  <Mail
                    className="absolute left-4 top-3.5 text-slate-400"
                    size={18}
                  />
                  <input
                    className="field pl-11"
                    type="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    required
                  />
                </div>
              </div>
              <div>
                <label className="label">Password</label>
                <div className="relative">
                  <LockKeyhole
                    className="absolute left-4 top-3.5 text-slate-400"
                    size={18}
                  />
                  <input
                    className="field pl-11"
                    type="password"
                    placeholder="Your password"
                    value={form.password}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value })
                    }
                    required
                  />
                </div>
              </div>
              <button className="btn-primary w-full" disabled={loading}>
                {loading ? "Signing in..." : "Sign In"}
              </button>
            </form>
            <p className="mt-8 text-center text-sm text-slate-500">
              This portal is restricted to authorized church officers.
            </p>
          </div>
        </div>
      </div>
      <CopyrightFooter />
    </div>
  );
}
