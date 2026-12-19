"use client";
import { AnimatePresence, motion } from "motion/react";
import { Briefcase, ChevronUp, LogOut, Pencil, Settings, Trash2, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type Application, fmtDate, type SavedResumeMeta, type User } from "@/lib/client";
import { mobileError, nameError } from "@/lib/validate";
import { Field, inputCls, MobileInput } from "./Auth";
import { applyTheme, currentTheme, THEMES, type ThemeName } from "./ThemeSwitcher";

export type AccountView = "account" | "edit" | "applications" | "settings" | "logout" | null;

const initials = (u: User) => `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();

/** Bottom-left account chip with a menu that opens upward. */
export function AccountMenu({ user, onOpen }: { user: User; onOpen: (v: Exclude<AccountView, null>) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  const items: [Exclude<AccountView, null>, string, typeof UserRound][] = [
    ["account", "My account", UserRound],
    ["edit", "Edit profile", Pencil],
    ["applications", "My applications", Briefcase],
    ["settings", "Settings", Settings],
  ];
  return (
    <div ref={ref} className="fixed bottom-4 left-4 z-40">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="menu"
            className="absolute bottom-full left-0 mb-2 w-60 overflow-hidden rounded-2xl border border-line bg-panel p-1.5 shadow-2xl"
          >
            {items.map(([k, label, Icon]) => (
              <button
                key={k}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpen(k);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-panel-2"
              >
                <Icon className="h-4 w-4 text-muted" /> {label}
              </button>
            ))}
            <div className="my-1 h-px bg-line" />
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpen("logout");
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-bad hover:bg-bad/10"
            >
              <LogOut className="h-4 w-4" /> Log out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Account, settings and log out"
        className="flex items-center gap-2.5 rounded-full border border-line bg-panel py-1.5 pl-1.5 pr-2 shadow-lg transition hover:border-accent sm:pr-3"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">{initials(user)}</span>
        <span className="hidden min-w-0 text-left leading-tight sm:block">
          <span className="block max-w-[150px] truncate text-sm font-medium">{user.firstName}</span>
          <span className="block max-w-[150px] truncate text-[11px] text-muted">{user.email}</span>
        </span>
        <ChevronUp className={`hidden h-4 w-4 text-muted transition sm:block ${open ? "" : "rotate-180"}`} />
      </button>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16 }}
        className={`relative max-h-[85vh] w-full overflow-y-auto rounded-3xl border border-line bg-panel p-6 shadow-2xl scroll-thin ${wide ? "max-w-2xl" : "max-w-md"}`}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-foreground" aria-label="Close" title="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-2.5 text-sm last:border-0">
      <span className="text-muted">{k}</span>
      <span className="min-w-0 truncate text-right font-medium">{v}</span>
    </div>
  );
}

export function AccountDialogs({
  view,
  setView,
  user,
  onUser,
  onSignedOut,
  applications,
  saved,
  onDeleteSaved,
}: {
  view: AccountView;
  setView: (v: AccountView) => void;
  user: User;
  onUser: (u: User) => void;
  onSignedOut: () => void;
  applications: Application[];
  saved: SavedResumeMeta[];
  onDeleteSaved: (id: string) => void;
}) {
  const close = () => setView(null);
  if (!view) return null;
  if (view === "account")
    return (
      <Modal title="My account" onClose={close}>
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-base font-bold text-on-accent">{initials(user)}</span>
          <div className="min-w-0">
            <p className="truncate font-semibold">
              {user.firstName} {user.lastName}
            </p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
        </div>
        <Row k="First name" v={user.firstName} />
        <Row k="Last name" v={user.lastName} />
        <Row k="Email" v={user.email} />
        <Row k="Mobile" v={`+91 ${user.mobile}`} />
        <Row k="Member since" v={fmtDate(user.createdAt)} />
        <Row k="Saved résumés" v={saved.length} />
        <Row k="Applications tracked" v={applications.length} />
        <Row k="Verification" v={<span className="text-muted">Email not verified</span>} />
        <button onClick={() => setView("edit")} className="mt-5 w-full rounded-xl bg-accent py-2.5 text-sm font-semibold text-on-accent hover:brightness-110">
          Edit profile
        </button>
      </Modal>
    );
  if (view === "edit") return <EditProfile user={user} onClose={close} onSaved={(u) => { onUser(u); setView("account"); }} />;
  if (view === "applications")
    return (
      <Modal title="My applications" onClose={close} wide>
        {applications.length === 0 ? (
          <p className="text-sm text-muted">No applications yet. Open a job in My odds and press Apply.</p>
        ) : (
          <ul className="space-y-2">
            {applications.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-line bg-panel-2 p-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-good/15 text-sm font-bold text-good">{a.fit ?? "✓"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{a.title}</p>
                  <p className="truncate text-xs text-muted">
                    {a.company} · {fmtDate(a.appliedAt)}
                  </p>
                </div>
                <span className="rounded-full bg-good/15 px-2.5 py-0.5 text-xs font-semibold text-good">Applied ✓</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-muted">Tracked in FairShot. The job data has no employer apply link, so nothing was sent to employers on your behalf.</p>
      </Modal>
    );
  if (view === "settings") return <SettingsDialog onClose={close} saved={saved} onDeleteSaved={onDeleteSaved} />;
  return <LogoutDialog onClose={close} onSignedOut={onSignedOut} />;
}

function EditProfile({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: (u: User) => void }) {
  const [f, setF] = useState({ firstName: user.firstName, lastName: user.lastName, mobile: user.mobile });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const errors = { firstName: nameError(f.firstName, "First name"), lastName: nameError(f.lastName, "Last name"), mobile: mobileError(f.mobile) };
  const invalid = Object.values(errors).some(Boolean);
  const unchanged = f.firstName === user.firstName && f.lastName === user.lastName && f.mobile === user.mobile;
  return (
    <Modal title="Edit profile" onClose={onClose}>
      <form
        className="space-y-3.5"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (invalid) return;
          setBusy(true);
          setErr(null);
          try {
            const { user: u } = await api<{ user: User }>("/api/auth/me", { method: "PATCH", body: f });
            onSaved(u);
          } catch (e) {
            setErr((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" error={errors.firstName}>
            <input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} className={inputCls(!!errors.firstName)} />
          </Field>
          <Field label="Last name" error={errors.lastName}>
            <input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} className={inputCls(!!errors.lastName)} />
          </Field>
        </div>
        <Field label="Mobile number" error={f.mobile ? errors.mobile : "Mobile number is required."}>
          <MobileInput value={f.mobile} onChange={(v) => setF({ ...f, mobile: v })} bad={!!errors.mobile} />
        </Field>
        <Field label="Email (login id, can't be changed)">
          <input value={user.email} disabled className={`${inputCls()} opacity-60`} />
        </Field>
        {err && <p className="text-sm text-bad">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-muted hover:text-foreground">
            Cancel
          </button>
          <button type="submit" disabled={busy || invalid || unchanged} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-50">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SettingsDialog({ onClose, saved, onDeleteSaved }: { onClose: () => void; saved: SavedResumeMeta[]; onDeleteSaved: (id: string) => void }) {
  const [theme, setTheme] = useState<ThemeName>(() => currentTheme());
  return (
    <Modal title="Settings" onClose={onClose}>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Theme</p>
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              applyTheme(t.key);
              setTheme(t.key);
            }}
            aria-pressed={theme === t.key}
            className={`rounded-2xl border p-2 text-left transition ${theme === t.key ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-accent/60"}`}
          >
            <span className="block h-12 rounded-xl p-1.5" style={{ background: t.preview.bg }}>
              <span className="block h-full w-2/3 rounded-md" style={{ background: t.preview.card }}>
                <span className="ml-1.5 mt-1.5 inline-block h-1.5 w-6 rounded-full" style={{ background: t.preview.accent }} />
              </span>
            </span>
            <span className="mt-1.5 block text-center text-xs font-medium">{t.label}</span>
          </button>
        ))}
      </div>
      <p className="mb-2 mt-6 text-xs font-medium uppercase tracking-wider text-muted">Saved résumés</p>
      {saved.length === 0 ? (
        <p className="text-sm text-muted">None yet. They&apos;re saved when you press Check my odds.</p>
      ) : (
        <ul className="space-y-1.5">
          {saved.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-xl bg-panel-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{r.filename}</span>
              <span className="shrink-0 text-xs text-muted">{fmtDate(r.savedAt)}</span>
              <button onClick={() => onDeleteSaved(r.id)} className="rounded-md p-1 text-muted hover:text-bad" aria-label={`Delete ${r.filename}`} title="Delete this saved résumé">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function LogoutDialog({ onClose, onSignedOut }: { onClose: () => void; onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title="Log out?" onClose={onClose}>
      <p className="text-sm text-muted">Your saved résumés and applications stay in your account.</p>
      {err && <p className="mt-3 text-sm text-bad">{err}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-muted hover:text-foreground">
          Cancel
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await api("/api/auth/signout", { method: "POST" });
              onSignedOut();
            } catch (e) {
              // the server session is still alive: say so instead of pretending we logged out
              setErr(`Couldn't log out: ${(e as Error).message}`);
              setBusy(false);
            }
          }}
          className="rounded-xl bg-bad px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        >
          {busy ? "Logging out…" : "Log out"}
        </button>
      </div>
    </Modal>
  );
}
