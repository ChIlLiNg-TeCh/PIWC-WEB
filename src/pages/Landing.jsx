// Public church website with navigation, services, departments, and member-add call-to-actions.
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Church,
  Clock3,
  MapPin,
  Users,
} from "lucide-react";
import { Logo } from "../components/Layout";

const departments = [
  "Music Department",
  "Protocol Department",
  "Media Department",
  "Prayer Department",
  "Youth Ministry",
  "Children's Ministry",
  "Women's Ministry",
  "PEMEM Ministry",
  "Evangelism Ministry",
  "Sanitation Department",
];

export default function Landing() {
  return (
    <div className="bg-white">
      <header className="fixed inset-x-0 top-0 z-30 border-b border-white/10 bg-church-navy/95 text-white backdrop-blur">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5">
          <Logo light />
          <nav className="hidden items-center gap-8 text-sm font-medium md:flex">
            <a href="#about" className="hover:text-church-gold">
              About
            </a>
            <a href="#services" className="hover:text-church-gold">
              Services
            </a>
            <a href="#departments" className="hover:text-church-gold">
              Departments
            </a>
            <a href="#contact" className="hover:text-church-gold">
              Contact
            </a>
          </nav>
          <div className="flex gap-2">
            <Link
              to="/login"
              className="hidden rounded-xl border border-white/30 px-4 py-2 text-sm font-semibold hover:bg-white/10 sm:inline-flex"
            >
              Login
            </Link>
            <Link
              to="/signup"
              className="rounded-xl bg-church-gold px-4 py-2 text-sm font-semibold text-church-navy"
            >
              Add Member
            </Link>
          </div>
        </div>
      </header>

      {/* Hero section introduces the church and primary actions. */}
      <section className="relative flex min-h-[760px] items-center overflow-hidden bg-church-navy pt-20">
        <img
          className="absolute inset-0 h-full w-full object-cover opacity-35"
          src="https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1800&q=85"
          alt="Church congregation worshipping"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-church-navy via-church-navy/85 to-transparent" />
        <div className="relative mx-auto w-full max-w-7xl px-5 py-24">
          <span className="mb-6 inline-flex rounded-full border border-church-gold/40 bg-church-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[.25em] text-church-gold">
            Welcome to PIWC Akim Tafo
          </span>
          <h1 className="max-w-4xl font-serif text-5xl font-bold leading-tight text-white md:text-7xl">
            A place to worship,
            <br />
            <span className="text-church-gold">grow & belong.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-white/75">
            Experience the transforming presence of God and become part of a
            loving family committed to caring for one another.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/signup" className="btn-gold">
              Add a Member <ArrowRight size={18} />
            </Link>
            <a
              href="#services"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3 font-semibold text-white hover:bg-white/10"
            >
              Plan Your Visit
            </a>
          </div>
          <div className="mt-16 flex flex-wrap gap-8 text-white/70">
            <span className="flex items-center gap-2">
              <MapPin size={18} className="text-church-gold" /> Akim Tafo, Ghana
            </span>
            <span className="flex items-center gap-2">
              <Clock3 size={18} className="text-church-gold" /> Sunday 8:00 AM -
              11:30 AM
            </span>
          </div>
        </div>
      </section>

      {/* About and service sections provide public church information. */}
      <section
        id="about"
        className="mx-auto grid max-w-7xl gap-12 px-5 py-24 md:grid-cols-2 md:items-center"
      >
        <div>
          <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
            About Our Church
          </p>
          <h2 className="mt-3 font-serif text-4xl font-bold text-church-blue">
            A family rooted in faith and love.
          </h2>
          <p className="mt-6 leading-8 text-slate-600">
            Pentecost International Worship Center Akim Tafo is a vibrant
            assembly of The Church of Pentecost. We exist to glorify God,
            disciple believers, and serve our community through the power of the
            Holy Spirit.
          </p>
          <p className="mt-4 leading-8 text-slate-600">
            Whether you are searching for a church family or ready to deepen
            your walk with Christ, you are welcome here.
          </p>
          <div className="mt-8 rounded-2xl border-l-4 border-church-gold bg-church-cream p-6">
            <p className="font-serif text-xl italic text-church-blue">
              “Our mission is to make Christ known and to care for every soul
              entrusted to us.”
            </p>
            <p className="mt-3 text-sm font-semibold text-slate-500">
              — Resident Pastor, PIWC Akim Tafo
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <img
            className="h-72 w-full rounded-3xl object-cover"
            src="https://images.unsplash.com/photo-1507692049790-9739cb199d1e?auto=format&fit=crop&w=700&q=80"
            alt="Church worship"
          />
          <img
            className="mt-10 h-72 w-full rounded-3xl object-cover"
            src="https://images.unsplash.com/photo-1473177104440-ffee2f4a00a3?auto=format&fit=crop&w=700&q=80"
            alt="Congregation fellowship"
          />
        </div>
      </section>

      <section id="services" className="bg-church-cream py-24">
        <div className="mx-auto max-w-7xl px-5">
          <div className="text-center">
            <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
              Come & Worship
            </p>
            <h2 className="mt-3 font-serif text-4xl font-bold text-church-blue">
              Our Weekly Services
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              [
                "Sunday Service",
                "8:00 AM - 11:30 AM",
                "Worship, Word & Communion",
              ],
              ["Wednesday Bible Study", "6:30 PM", "Growing through the Word"],
              [
                "Friday Prayer Meeting",
                "6:30 PM",
                "Prayer, intercession & fellowship",
              ],
            ].map(([title, time, description]) => (
              <article key={title} className="card p-8 text-center">
                <CalendarDays className="mx-auto text-church-gold" size={34} />
                <h3 className="mt-5 text-xl font-bold text-church-blue">
                  {title}
                </h3>
                <p className="mt-2 font-semibold text-church-gold">{time}</p>
                <p className="mt-3 text-sm text-slate-500">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Department cards are generated from the shared list above. */}
      <section id="departments" className="mx-auto max-w-7xl px-5 py-24">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-bold uppercase tracking-[.2em] text-church-gold">
              Serve With Us
            </p>
            <h2 className="mt-3 font-serif text-4xl font-bold text-church-blue">
              Find Your Place
            </h2>
          </div>
          <p className="max-w-md text-slate-500">
            Every member has a gift. Discover a department where you can serve
            and grow.
          </p>
        </div>
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {departments.map((department, index) => (
            <div
              key={department}
              className="flex items-center gap-3 rounded-xl border border-slate-100 p-4 text-sm font-semibold text-church-blue"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-church-blue/5 text-xs text-church-gold">
                {String(index + 1).padStart(2, "0")}
              </span>
              {department}
            </div>
          ))}
        </div>
      </section>

      <section className="bg-church-blue py-20 text-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-8 px-5 text-center md:flex-row md:text-left">
          <div>
            <h2 className="font-serif text-3xl font-bold">
              Grow the membership directory.
            </h2>
            <p className="mt-2 text-white/65">
              Add members and keep their church records up to date.
            </p>
          </div>
          <Link to="/signup" className="btn-gold">
            Add a Member <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      <footer id="contact" className="bg-church-navy py-12 text-white/60">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 md:grid-cols-3">
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-sm leading-6">THE FAITH CENTER</p>
          </div>
          <div>
            <p className="font-semibold text-white">Location</p>
            <p className="mt-3 text-sm">
              Akim Tafo, Eastern Region
              <br />
              Ghana
            </p>
          </div>
          <div>
            <p className="font-semibold text-white">Quick Links</p>
            <div className="mt-3 flex gap-5 text-sm">
              <Link to="/login">Member Login</Link>
              <Link to="/signup">Add Member</Link>
            </div>
          </div>
        </div>
        <p className="mx-auto mt-10 max-w-7xl border-t border-white/10 px-5 pt-6 text-xs">
          © {new Date().getFullYear()} PIWC Akim Tafo. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
