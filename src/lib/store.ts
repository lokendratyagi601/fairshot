import "server-only";
import { createHash, randomBytes, randomUUID, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { EmployeeKind, ReferralStatus } from "./referrals";
import type { Profile } from "./types";

/**
 * Lightweight persistence for the demo: one JSON file, written atomically, one writer at a time.
 * Passwords are scrypt-hashed with a per-user salt; session tokens are stored only as SHA-256 hashes.
 * Location: $FAIRSHOT_DATA_DIR or ./.data (git-ignored).
 */
const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  mobile: string; // 10 digits, displayed with +91
  email: string; // lower-cased, unique login id
  passHash: string; // hex scrypt(password, salt)
  salt: string; // hex
  createdAt: string;
  updatedAt: string;
};
export type PublicUser = Omit<User, "passHash" | "salt">;
type Session = { tokenHash: string; userId: string; createdAt: string; expiresAt: string };
export type SavedResume = {
  id: string;
  userId: string;
  filename: string;
  source: "pdf" | "image" | "text" | "paste" | "voice";
  savedAt: string;
  textHash: string;
  text: string;
  profile: Profile;
};
export type Application = {
  id: string;
  userId: string;
  jobId: number;
  title: string;
  company: string;
  fit: number | null;
  note: string;
  appliedAt: string;
};
export type ReferralRecord = {
  id: string;
  userId: string;
  jobId: number;
  jobTitle: string;
  company: string;
  employeeId: string;
  employeeName: string;
  employeeTitle: string;
  linkedin: string;
  sample: boolean;
  status: ReferralStatus;
  message: string;
  updatedAt: string;
};
/** A real person the user added themselves (with their own LinkedIn URL). */
export type Contact = {
  id: string;
  userId: string;
  company: string;
  name: string;
  title: string;
  kind: EmployeeKind;
  linkedin: string;
  note: string;
  createdAt: string;
};
type DB = {
  users: User[];
  sessions: Session[];
  resumes: SavedResume[];
  applications: Application[];
  referrals: ReferralRecord[];
  contacts: Contact[];
};

const DIR = process.env.FAIRSHOT_DATA_DIR || path.join(process.cwd(), ".data");
const FILE = path.join(DIR, "fairshot.json");
export const SESSION_DAYS = 30;

let chain: Promise<unknown> = Promise.resolve();

async function load(): Promise<DB> {
  try {
    const db = JSON.parse(await fs.readFile(FILE, "utf8")) as Partial<DB>;
    return {
      users: db.users ?? [],
      sessions: db.sessions ?? [],
      resumes: db.resumes ?? [],
      applications: db.applications ?? [],
      referrals: db.referrals ?? [],
      contacts: db.contacts ?? [],
    };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      return { users: [], sessions: [], resumes: [], applications: [], referrals: [], contacts: [] };
    throw e;
  }
}

async function save(db: DB) {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db), { mode: 0o600 });
  await fs.rename(tmp, FILE);
}

/** Runs `fn` with exclusive access; writes the DB back if `fn` returns { write: true }. */
function tx<T>(fn: (db: DB) => Promise<{ value: T; write?: boolean }> | { value: T; write?: boolean }): Promise<T> {
  const run = chain.then(async () => {
    const db = await load();
    const now = Date.now();
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((s) => Date.parse(s.expiresAt) > now);
    const { value, write } = await fn(db);
    if (write || db.sessions.length !== before) await save(db);
    return value;
  });
  chain = run.catch(() => {});
  return run;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const publicUser = ({ passHash: _p, salt: _s, ...u }: User): PublicUser => u; // eslint-disable-line @typescript-eslint/no-unused-vars

async function hashPassword(pw: string, salt = randomBytes(16)) {
  return { passHash: (await scrypt(pw, salt, 64)).toString("hex"), salt: salt.toString("hex") };
}

export class DuplicateEmail extends Error {}

export async function createUser(input: { firstName: string; lastName: string; mobile: string; email: string; password: string }) {
  const { passHash, salt } = await hashPassword(input.password); // hash outside the lock (slow by design)
  return tx((db) => {
    if (db.users.some((u) => u.email === input.email)) throw new DuplicateEmail("An account with this email already exists. Sign in instead.");
    const now = new Date().toISOString();
    const user: User = {
      id: randomUUID(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      mobile: input.mobile,
      email: input.email,
      passHash,
      salt,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(user);
    return { value: publicUser(user), write: true };
  });
}

/** Constant-time check; returns the user or null. Does the same work for unknown emails. */
export async function verifyLogin(email: string, password: string): Promise<PublicUser | null> {
  const user = await tx((db) => ({ value: db.users.find((u) => u.email === email) ?? null }));
  const salt = Buffer.from(user?.salt ?? "00".repeat(16), "hex");
  const { passHash } = await hashPassword(password, salt);
  const expected = Buffer.from(user?.passHash ?? "00".repeat(64), "hex");
  const ok = timingSafeEqual(Buffer.from(passHash, "hex"), expected);
  return user && ok ? publicUser(user) : null;
}

export async function createSession(userId: string): Promise<{ token: string; expires: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await tx((db) => {
    db.sessions.push({ tokenHash: sha256(token), userId, createdAt: new Date().toISOString(), expiresAt: expires.toISOString() });
    return { value: null, write: true };
  });
  return { token, expires };
}

export function deleteSession(token: string) {
  const h = sha256(token);
  return tx((db) => {
    const n = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.tokenHash !== h);
    return { value: null, write: db.sessions.length !== n };
  });
}

export function userForToken(token: string): Promise<PublicUser | null> {
  const h = sha256(token);
  return tx((db) => {
    const s = db.sessions.find((x) => x.tokenHash === h);
    const u = s && db.users.find((x) => x.id === s.userId);
    return { value: u ? publicUser(u) : null };
  });
}

export function updateUser(id: string, patch: { firstName: string; lastName: string; mobile: string }) {
  return tx((db) => {
    const u = db.users.find((x) => x.id === id);
    if (!u) return { value: null };
    Object.assign(u, { firstName: patch.firstName.trim(), lastName: patch.lastName.trim(), mobile: patch.mobile, updatedAt: new Date().toISOString() });
    return { value: publicUser(u), write: true };
  });
}

/* ---------- saved résumés (always scoped to the signed-in user) ---------- */

export function listResumes(userId: string) {
  return tx((db) => ({
    value: db.resumes
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      .map(({ text, ...r }) => ({ ...r, chars: text.length })),
  }));
}

export function getResume(userId: string, id: string) {
  return tx((db) => ({ value: db.resumes.find((r) => r.id === id && r.userId === userId) ?? null }));
}

/** Saves a résumé; the same text saved again just refreshes its date and profile (no duplicates). */
export function saveResume(userId: string, r: { filename: string; source: SavedResume["source"]; text: string; profile: Profile }) {
  const textHash = sha256(r.text.trim());
  return tx((db) => {
    const now = new Date().toISOString();
    const existing = db.resumes.find((x) => x.userId === userId && x.textHash === textHash);
    if (existing) {
      Object.assign(existing, { savedAt: now, profile: r.profile, filename: r.filename || existing.filename });
      return { value: existing, write: true };
    }
    const doc: SavedResume = { id: randomUUID(), userId, filename: r.filename, source: r.source, savedAt: now, textHash, text: r.text, profile: r.profile };
    db.resumes.push(doc);
    const mine = db.resumes.filter((x) => x.userId === userId);
    if (mine.length > 10) {
      const oldest = mine.sort((a, b) => a.savedAt.localeCompare(b.savedAt))[0];
      db.resumes = db.resumes.filter((x) => x !== oldest);
    }
    return { value: doc, write: true };
  });
}

export function deleteResume(userId: string, id: string) {
  return tx((db) => {
    const n = db.resumes.length;
    db.resumes = db.resumes.filter((r) => !(r.id === id && r.userId === userId));
    return { value: db.resumes.length !== n, write: db.resumes.length !== n };
  });
}

/* ---------- application tracker ---------- */

export function listApplications(userId: string) {
  return tx((db) => ({
    value: db.applications.filter((a) => a.userId === userId).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)),
  }));
}

/** Records an application once per (user, job). Returns { created: false } for a duplicate. */
export function addApplication(userId: string, a: Omit<Application, "id" | "userId" | "appliedAt">) {
  return tx((db) => {
    const existing = db.applications.find((x) => x.userId === userId && x.jobId === a.jobId);
    if (existing) return { value: { application: existing, created: false } };
    const app: Application = { ...a, id: randomUUID(), userId, appliedAt: new Date().toISOString() };
    db.applications.push(app);
    return { value: { application: app, created: true }, write: true };
  });
}

/* ---------- referral tracker (one record per user + job + employee) ---------- */

const norm = (s: string) => s.trim().toLowerCase();

export function listReferrals(userId: string, jobId: number) {
  return tx((db) => ({ value: db.referrals.filter((r) => r.userId === userId && r.jobId === jobId) }));
}

export function upsertReferral(userId: string, r: Omit<ReferralRecord, "id" | "userId" | "updatedAt">) {
  return tx((db) => {
    const now = new Date().toISOString();
    const existing = db.referrals.find((x) => x.userId === userId && x.jobId === r.jobId && x.employeeId === r.employeeId);
    if (existing) {
      Object.assign(existing, { status: r.status, message: r.message, updatedAt: now });
      return { value: existing, write: true };
    }
    const rec: ReferralRecord = { ...r, id: randomUUID(), userId, updatedAt: now };
    db.referrals.push(rec);
    return { value: rec, write: true };
  });
}

export function listContacts(userId: string, company: string) {
  return tx((db) => ({ value: db.contacts.filter((c) => c.userId === userId && norm(c.company) === norm(company)) }));
}

export class DuplicateContact extends Error {}

export function addContact(userId: string, c: Omit<Contact, "id" | "userId" | "createdAt">) {
  return tx((db) => {
    const dup = db.contacts.find((x) => x.userId === userId && norm(x.company) === norm(c.company) && norm(x.linkedin) === norm(c.linkedin));
    if (dup) throw new DuplicateContact("You've already added this person for this company.");
    const rec: Contact = { ...c, id: randomUUID(), userId, createdAt: new Date().toISOString() };
    db.contacts.push(rec);
    return { value: rec, write: true };
  });
}
