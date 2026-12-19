"use client";
import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, IndianRupee, Loader2, MessageSquareReply, Target, Users } from "lucide-react";
import { useState } from "react";
import { api, type User } from "@/lib/client";
import { emailError, mobileError, nameError, PASSWORD_RULES, passwordError, signUpErrors, type SignUpInput } from "@/lib/validate";
import { ThemeSwitcher } from "./ThemeSwitcher";

type Mode = "signin" | "signup";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-lg font-black text-on-accent">F</div>
      {!compact && (
        <div>
          <p className="text-lg font-bold leading-none">FairShot</p>
          <p className="text-xs text-muted">Know your odds before you apply</p>
        </div>
      )}
    </div>
  );
}

export function AuthScreen({ onAuthed, notice }: { onAuthed: (u: User) => void; notice?: string | null }) {
  const [mode, setMode] = useState<Mode>("signin");
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <ThemeSwitcher />
      </header>
      <main className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-4 lg:grid-cols-[1.1fr_1fr] lg:pt-12">
        <section className="hidden lg:block">
          <h1 className="text-5xl font-bold leading-tight">
            Stop applying blind.
            <br />
            <span className="text-accent">See your real odds.</span>
          </h1>
          <ul className="mt-8 grid max-w-md grid-cols-2 gap-3">
            {(
              [
                [Target, "Real fit"],
                [Users, "Your rank"],
                [MessageSquareReply, "Reply odds"],
                [IndianRupee, "Fair pay"],
              ] as const
            ).map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12 text-accent">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-sm font-medium">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-md rounded-3xl border border-line bg-panel p-6 shadow-xl md:p-8">
          <div role="tablist" aria-label="Account" className="mb-6 grid grid-cols-2 rounded-xl bg-panel-2 p-1 text-sm">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`rounded-lg py-2 font-medium transition ${mode === m ? "bg-panel text-foreground shadow" : "text-muted hover:text-foreground"}`}
              >
                {m === "signin" ? "Sign in" : "Sign up"}
              </button>
            ))}
          </div>
          {notice && <p className="mb-4 rounded-lg border border-warn/40 bg-warn/10 p-2 text-sm">{notice}</p>}
          <AnimatePresence mode="wait">
            <motion.div key={mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
              {mode === "signin" ? <SignIn onAuthed={onAuthed} toSignUp={() => setMode("signup")} /> : <SignUp onAuthed={onAuthed} toSignIn={() => setMode("signin")} />}
            </motion.div>
          </AnimatePresence>
          <p className="mt-6 text-center text-[11px] text-muted">Demo accounts: no email or OTP verification. Identity isn&apos;t verified.</p>
        </section>
      </main>
    </div>
  );
}

export function Field({
  label,
  error,
  children,
  hint,
}: {
  label: string;
  error?: string | null;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-bad" role="alert">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls = (bad?: boolean) =>
  `w-full rounded-xl border bg-panel-2 px-3 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-accent/40 ${bad ? "border-bad" : "border-line focus:border-accent"}`;

export function PasswordInput({
  value,
  onChange,
  bad,
  autoComplete,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  bad?: boolean;
  autoComplete: string;
  id?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className={`${inputCls(bad)} pr-10`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-foreground"
        aria-label={show ? "Hide password" : "Show password"}
        title={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** +91 prefix + 10 digits; non-digits are stripped as you type. */
export function MobileInput({ value, onChange, bad }: { value: string; onChange: (v: string) => void; bad?: boolean }) {
  return (
    <div className={`flex items-center overflow-hidden rounded-xl border bg-panel-2 focus-within:ring-2 focus-within:ring-accent/40 ${bad ? "border-bad" : "border-line focus-within:border-accent"}`}>
      <span className="select-none border-r border-line px-3 py-2.5 text-sm text-muted">+91</span>
      <input
        inputMode="numeric"
        autoComplete="tel-national"
        maxLength={10}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 10))}
        placeholder="9876543210"
        className="w-full bg-transparent px-3 py-2.5 text-sm outline-none"
        aria-label="Mobile number (10 digits after +91)"
      />
    </div>
  );
}

function Submit({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-2.5 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-60">
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

function SignIn({ onAuthed, toSignUp }: { onAuthed: (u: User) => void; toSignUp: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const emailErr = touched ? emailError(email) : null;
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setTouched(true);
        setErr(null);
        if (emailError(email) || !password) return setErr(emailError(email) ?? "Enter your password.");
        setBusy(true);
        try {
          const { user } = await api<{ user: User }>("/api/auth/signin", { body: { email, password } });
          onAuthed(user);
        } catch (e) {
          setErr((e as Error).message);
          setBusy(false);
        }
      }}
    >
      <h2 className="text-xl font-semibold">Welcome back</h2>
      <Field label="Email" error={emailErr}>
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls(!!emailErr)} placeholder="you@example.com" />
      </Field>
      <Field label="Password">
        <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      </Field>
      {err && <p className="rounded-lg border border-bad/40 bg-bad/10 p-2 text-sm text-bad" role="alert">{err}</p>}
      <Submit busy={busy}>Sign in</Submit>
      <p className="text-center text-sm text-muted">
        New to FairShot?{" "}
        <button type="button" onClick={toSignUp} className="font-medium text-accent hover:underline">
          Create an account
        </button>
      </p>
    </form>
  );
}

function SignUp({ onAuthed, toSignIn }: { onAuthed: (u: User) => void; toSignIn: () => void }) {
  const [f, setF] = useState<SignUpInput>({ firstName: "", lastName: "", mobile: "", email: "", password: "", confirm: "" });
  const [touched, setTouched] = useState<Partial<Record<keyof SignUpInput, boolean>>>({});
  const [serverFields, setServerFields] = useState<Partial<Record<keyof SignUpInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // server errors (e.g. duplicate email) win, but only where one actually exists
  const errors: Partial<Record<keyof SignUpInput, string>> = { ...signUpErrors(f) };
  for (const [k, v] of Object.entries(serverFields)) if (v) errors[k as keyof SignUpInput] = v;
  const show = (k: keyof SignUpInput) => (touched[k] ? errors[k] : undefined);
  const set = (k: keyof SignUpInput) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setServerFields((s) => {
      const next = { ...s };
      delete next[k];
      return next;
    });
  };
  const blur = (k: keyof SignUpInput) => () => setTouched((t) => ({ ...t, [k]: true }));
  return (
    <form
      className="space-y-3.5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setTouched({ firstName: true, lastName: true, mobile: true, email: true, password: true, confirm: true });
        setErr(null);
        if (Object.keys(signUpErrors(f)).length) return;
        setBusy(true);
        try {
          const { user } = await api<{ user: User }>("/api/auth/signup", { body: f });
          onAuthed(user);
        } catch (e) {
          const x = e as Error & { fields?: Record<string, string> };
          if (x.fields) setServerFields(x.fields);
          setErr(x.message);
          setBusy(false);
        }
      }}
    >
      <h2 className="text-xl font-semibold">Create your account</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" error={show("firstName")}>
          <input autoComplete="given-name" value={f.firstName} onChange={(e) => set("firstName")(e.target.value)} onBlur={blur("firstName")} className={inputCls(!!show("firstName"))} />
        </Field>
        <Field label="Last name" error={show("lastName")}>
          <input autoComplete="family-name" value={f.lastName} onChange={(e) => set("lastName")(e.target.value)} onBlur={blur("lastName")} className={inputCls(!!show("lastName"))} />
        </Field>
      </div>
      <Field label="Mobile number" error={show("mobile")} hint="10 digits, starting with 6, 7, 8 or 9">
        <div onBlur={blur("mobile")}>
          <MobileInput value={f.mobile} onChange={set("mobile")} bad={!!show("mobile")} />
        </div>
      </Field>
      <Field label="Email" error={show("email")}>
        <input type="email" autoComplete="email" value={f.email} onChange={(e) => set("email")(e.target.value)} onBlur={blur("email")} className={inputCls(!!show("email"))} placeholder="you@example.com" />
      </Field>
      <Field label="Create password" error={touched.password && f.password ? show("password") : undefined}>
        <div onBlur={blur("password")}>
          <PasswordInput value={f.password} onChange={set("password")} autoComplete="new-password" bad={!!(touched.password && show("password"))} />
        </div>
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {PASSWORD_RULES.map((r) => (
            <span key={r.label} className={`rounded-full px-2 py-0.5 text-[11px] ${r.test(f.password) ? "bg-good/15 text-good" : "bg-panel-2 text-muted"}`}>
              {r.test(f.password) ? "✓ " : ""}
              {r.label}
            </span>
          ))}
        </span>
      </Field>
      <Field label="Confirm password" error={show("confirm")}>
        <div onBlur={blur("confirm")}>
          <PasswordInput value={f.confirm} onChange={set("confirm")} autoComplete="new-password" bad={!!show("confirm")} />
        </div>
      </Field>
      {err && <p className="rounded-lg border border-bad/40 bg-bad/10 p-2 text-sm text-bad" role="alert">{err}</p>}
      <Submit busy={busy}>Create account</Submit>
      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <button type="button" onClick={toSignIn} className="font-medium text-accent hover:underline">
          Sign in
        </button>
      </p>
    </form>
  );
}

// re-exported for Edit Profile so both forms validate identically
export { mobileError, nameError, passwordError };
