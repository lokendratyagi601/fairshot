"use client";
import { Check, Copy, ExternalLink, Info, Loader2, Plus, Search, Send, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { type Employee, type EmployeeKind, hueOf, initialsOf, KIND_LABEL, linkedinError, REFERRAL_STATUSES, type ReferralStatus } from "@/lib/referrals";
import type { Profile } from "@/lib/types";
import { nameError } from "@/lib/validate";
import { Modal } from "./Account";

type RecordRow = { employeeId: string; status: ReferralStatus; message: string; updatedAt: string };
type Data = { job: { id: number; title: string; company: string }; employees: Employee[]; records: RecordRow[] };

const STATUS_TONE: Record<ReferralStatus, string> = {
  Identified: "bg-panel-2 text-muted",
  "Message drafted": "bg-accent/15 text-accent",
  Contacted: "bg-warn/15 text-warn",
  Replied: "bg-good/15 text-good",
  "Referral received": "bg-good text-on-accent",
};

export function ReferralDialog({ jobId, profile, resumeText, onClose }: { jobId: number; profile: Profile; resumeText: string; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<EmployeeKind | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = () =>
    api<Data>(`/api/referrals?jobId=${jobId}`)
      .then(setData)
      .catch((e) => setErr((e as Error).message));
  useEffect(() => {
    load();
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  const records = useMemo(() => new Map((data?.records ?? []).map((r) => [r.employeeId, r])), [data]);
  const kinds = useMemo(() => [...new Set((data?.employees ?? []).map((e) => e.kind))], [data]);
  const shown = (data?.employees ?? []).filter(
    (e) => (kind === "all" || e.kind === kind) && (!q.trim() || `${e.name} ${e.title} ${KIND_LABEL[e.kind]}`.toLowerCase().includes(q.trim().toLowerCase())),
  );

  async function save(e: Employee, status: ReferralStatus, message: string) {
    if (!data) return;
    const { record } = await api<{ record: RecordRow }>("/api/referrals", {
      method: "PUT",
      body: { jobId, jobTitle: data.job.title, company: data.job.company, employee: e, status, message },
    });
    setData((d) => d && { ...d, records: [...d.records.filter((r) => r.employeeId !== e.id), record] });
  }

  return (
    <Modal title="Get a referral" onClose={onClose} wide>
      {!data && !err && (
        <div className="space-y-2">
          <div className="skeleton h-10" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
      )}
      {err && <p className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{err}</p>}
      {data && (
        <>
          <p className="-mt-3 text-sm">
            <b>{data.job.title}</b> <span className="text-muted">· {data.job.company}</span>
          </p>
          <p className="mt-1 text-sm text-muted">Ask someone here to refer you. Draft a note, send it yourself on LinkedIn, then track it.</p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name or role"
                aria-label="Search people by name or role"
                className="w-full rounded-xl border border-line bg-panel-2 py-2 pl-9 pr-3 text-sm outline-none focus:border-accent"
              />
            </label>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter people">
              {(["all", ...kinds] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  aria-pressed={kind === k}
                  className={`rounded-full px-3 py-1.5 text-xs transition ${kind === k ? "bg-accent font-semibold text-on-accent" : "border border-line text-muted hover:text-foreground"}`}
                >
                  {k === "all" ? "All" : KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </div>

          <ul className="mt-3 space-y-2">
            {shown.map((e) => (
              <EmployeeCard
                key={e.id}
                e={e}
                jobId={jobId}
                record={records.get(e.id)}
                expanded={open === e.id}
                onToggle={() => setOpen((o) => (o === e.id ? null : e.id))}
                profile={profile}
                resumeText={resumeText}
                onSave={(status, message) => save(e, status, message)}
              />
            ))}
            {shown.length === 0 && <li className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">No one matches. Clear the search or filter.</li>}
          </ul>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted/80">
            <Info className="h-3 w-3 shrink-0" /> Suggested people are illustrative. Find on LinkedIn shows the real people in that role at {data.job.company}.
          </p>

          {adding ? (
            <AddContact
              company={data.job.company}
              onCancel={() => setAdding(false)}
              onAdded={() => {
                setAdding(false);
                load();
              }}
            />
          ) : (
            <button onClick={() => setAdding(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm text-accent hover:bg-accent/10">
              <Plus className="h-4 w-4" /> Add someone you know at {data.job.company}
            </button>
          )}
        </>
      )}
    </Modal>
  );
}

function Avatar({ name }: { name: string }) {
  const h = hueOf(name);
  return (
    <span
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white"
      style={{ background: `linear-gradient(135deg, hsl(${h} 65% 55%), hsl(${(h + 40) % 360} 65% 45%))` }}
      aria-hidden
    >
      {initialsOf(name)}
    </span>
  );
}

function EmployeeCard({
  e,
  jobId,
  record,
  expanded,
  onToggle,
  profile,
  resumeText,
  onSave,
}: {
  e: Employee;
  jobId: number;
  record?: RecordRow;
  expanded: boolean;
  onToggle: () => void;
  profile: Profile;
  resumeText: string;
  onSave: (status: ReferralStatus, message: string) => Promise<void>;
}) {
  const [msg, setMsg] = useState(record?.message ?? "");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const status = record?.status;

  /** Saves the tracker row; a failed save is shown on the card instead of being lost. */
  async function persist(next: ReferralStatus, message: string) {
    setErr(null);
    try {
      await onSave(next, message);
    } catch (x) {
      setErr(`Couldn't save: ${(x as Error).message}`);
    }
  }

  async function generate() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ message: string }>("/api/referrals/message", { body: { jobId, employee: e, profile, resumeText } });
      setMsg(r.message);
      // drafting is a fact we can record; "Contacted" only when the user says they sent it
      const next: ReferralStatus = !status || status === "Identified" ? "Message drafted" : status;
      await onSave(next, r.message);
      if (!expanded) onToggle();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`rounded-2xl border bg-panel-2/60 p-3 transition ${expanded ? "border-accent/60" : "border-line hover:border-accent/40"}`}>
      <div className="flex items-start gap-3">
        <Avatar name={e.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-semibold">{e.name}</p>
            {!e.sample && (
              <span className="rounded-full bg-good/15 px-2 py-0.5 text-[10px] font-semibold text-good" title="Added by you">
                Your contact
              </span>
            )}
          </div>
          <p className="truncate text-xs text-muted">
            {e.title} · {e.company}
          </p>
          {e.background && <p className="mt-0.5 truncate text-xs text-muted">{e.background}</p>}
          <p className="mt-1 text-xs text-foreground/85">{e.why}</p>
        </div>
        <select
          value={status ?? ""}
          onChange={(ev) => ev.target.value && persist(ev.target.value as ReferralStatus, msg)}
          aria-label={`Referral status for ${e.name}`}
          title="Update the status yourself as things progress"
          className={`shrink-0 rounded-full border-0 px-2.5 py-1 text-[11px] font-semibold outline-none ${status ? STATUS_TONE[status] : "bg-panel text-muted"}`}
        >
          <option value="">Not tracked</option>
          {REFERRAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={msg ? onToggle : generate}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {busy ? "Writing…" : msg ? (expanded ? "Hide message" : "View message") : "Generate referral message"}
        </button>
        <a
          href={e.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          title={e.sample ? `Search LinkedIn for ${e.title} at ${e.company}` : "Open their LinkedIn profile"}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs hover:border-accent"
        >
          <ExternalLink className="h-3.5 w-3.5" /> {e.sample ? "Find on LinkedIn" : "LinkedIn profile"}
        </a>
      </div>
      {err && <p className="mt-2 text-xs text-bad">{err}</p>}

      {expanded && msg && (
        <div className="mt-3">
          <textarea
            value={msg}
            onChange={(ev) => setMsg(ev.target.value)}
            onBlur={() => msg !== record?.message && persist(status ?? "Message drafted", msg)}
            rows={7}
            aria-label={`Referral message to ${e.name}`}
            className="w-full rounded-xl border border-line bg-panel p-3 text-sm leading-relaxed outline-none focus:border-accent"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(msg);
                } catch {
                  setErr("Couldn't copy automatically. Select the message and copy it.");
                  return;
                }
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs hover:border-accent"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-good" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
            </button>
            <button onClick={generate} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs hover:border-accent disabled:opacity-60">
              <Sparkles className="h-3.5 w-3.5" /> Rewrite
            </button>
            {(!status || status === "Identified" || status === "Message drafted") && (
              <button
                onClick={() => persist("Contacted", msg)}
                title="Mark as contacted once you've sent it on LinkedIn"
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-good/15 px-3 py-1.5 text-xs font-semibold text-good hover:bg-good/25"
              >
                <Send className="h-3.5 w-3.5" /> I sent it
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function AddContact({ company, onCancel, onAdded }: { company: string; onCancel: () => void; onAdded: () => void }) {
  const [f, setF] = useState({ name: "", title: "", kind: "engineer" as EmployeeKind, linkedin: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const errors = { name: nameError(f.name, "Name"), linkedin: linkedinError(f.linkedin) };
  const input = "w-full rounded-xl border border-line bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent";
  return (
    <form
      noValidate
      className="mt-3 space-y-2 rounded-2xl border border-line p-3"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setTouched(true);
        if (errors.name || errors.linkedin) return;
        setBusy(true);
        setErr(null);
        try {
          await api("/api/referrals/contacts", { body: { company, ...f } });
          onAdded();
        } catch (x) {
          setErr((x as Error).message);
          setBusy(false);
        }
      }}
    >
      <p className="text-sm font-semibold">Add someone you know</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Name" aria-label="Name" className={input} />
          {touched && errors.name && <p className="mt-1 text-xs text-bad">{errors.name}</p>}
        </div>
        <div className="flex gap-2">
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Role (optional)" aria-label="Role" className={input} />
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as EmployeeKind })} aria-label="Type" className="rounded-xl border border-line bg-panel-2 px-2 text-sm">
            {(Object.keys(KIND_LABEL) as EmployeeKind[]).map((k) => (
              <option key={k} value={k}>
                {k === "alumni" ? "Alumni" : KIND_LABEL[k].replace(/s$/, "")}
              </option>
            ))}
          </select>
        </div>
      </div>
      <input value={f.linkedin} onChange={(e) => setF({ ...f, linkedin: e.target.value })} placeholder="https://www.linkedin.com/in/their-name" aria-label="LinkedIn profile URL" className={input} />
      {touched && errors.linkedin && <p className="text-xs text-bad">{errors.linkedin}</p>}
      {err && <p className="text-xs text-bad">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl px-3 py-1.5 text-sm text-muted hover:text-foreground">
          Cancel
        </button>
        <button type="submit" disabled={busy} className="rounded-xl bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60">
          {busy ? "Adding…" : "Add"}
        </button>
      </div>
    </form>
  );
}
