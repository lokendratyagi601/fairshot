/** Shared by the browser forms and the API so both enforce the same rules. */
export const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;
export const MOBILE_RE = /^[6-9]\d{9}$/; // Indian mobile: 10 digits starting 6–9, shown with +91
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type SignUpInput = {
  firstName: string;
  lastName: string;
  mobile: string;
  email: string;
  password: string;
  confirm: string;
};

export function nameError(v: string, label: string): string | null {
  if (!v.trim()) return `${label} is required.`;
  if (!NAME_RE.test(v.trim())) return `${label} can only contain letters, spaces, . ' and -`;
  return null;
}

export function mobileError(v: string): string | null {
  if (!v) return "Mobile number is required.";
  if (/\D/.test(v)) return "Use digits only (no spaces, letters or symbols).";
  if (v.length !== 10) return "Enter exactly 10 digits after +91.";
  if (!MOBILE_RE.test(v)) return "Indian mobile numbers start with 6, 7, 8 or 9.";
  return null;
}

export function emailError(v: string): string | null {
  if (!v.trim()) return "Email is required.";
  if (!EMAIL_RE.test(v.trim())) return "Enter a valid email, like name@example.com.";
  return null;
}

export const PASSWORD_RULES = [
  { test: (p: string) => p.length >= 8, label: "8+ characters" },
  { test: (p: string) => /[A-Za-z]/.test(p), label: "a letter" },
  { test: (p: string) => /\d/.test(p), label: "a number" },
];

export function passwordError(p: string): string | null {
  if (!p) return "Password is required.";
  const missing = PASSWORD_RULES.filter((r) => !r.test(p)).map((r) => r.label);
  return missing.length ? `Password needs ${missing.join(", ")}.` : null;
}

export function signUpErrors(i: SignUpInput): Partial<Record<keyof SignUpInput, string>> {
  const e: Partial<Record<keyof SignUpInput, string>> = {};
  const set = (k: keyof SignUpInput, m: string | null) => {
    if (m) e[k] = m;
  };
  set("firstName", nameError(i.firstName ?? "", "First name"));
  set("lastName", nameError(i.lastName ?? "", "Last name"));
  set("mobile", mobileError(i.mobile ?? ""));
  set("email", emailError(i.email ?? ""));
  set("password", passwordError(i.password ?? ""));
  if (!i.confirm) e.confirm = "Confirm your password.";
  else if (i.confirm !== i.password) e.confirm = "Passwords don't match.";
  return e;
}

export const normEmail = (e: string) => e.trim().toLowerCase();
