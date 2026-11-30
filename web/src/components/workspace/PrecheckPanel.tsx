"use client";

import type {
  ChecklistItem,
  KnownIssueMatch,
  Playbook,
  PrecheckResponse,
  SimilarTicket,
  Verdict,
} from "@/lib/contract";
import { MAX_PROOF_CHARS, MIN_PROOF_CHARS, formatDateTime, humanize, proofChars } from "@/lib/domain";
import { Icon, type IconName } from "@/components/Icon";

const VERDICT_COPY: Record<
  Verdict,
  { label: string; lead: string; icon: IconName; tone: string; tile: string; wash: string }
> = {
  likely_known_issue: {
    label: "Likely a known issue",
    lead: "Past tickets suggest this may not need engineering.",
    icon: "info",
    tone: "text-serious-text",
    tile: "bg-serious-soft",
    wash: "from-serious-soft",
  },
  try_l1_fix: {
    label: "Try an L1 fix first",
    lead: "An L1 fix may resolve this without engineering.",
    icon: "wrench",
    tone: "text-serious-text",
    tile: "bg-serious-soft",
    wash: "from-serious-soft",
  },
  needs_info: {
    label: "More information needed",
    lead: "Engineering would likely need more detail to act on this.",
    icon: "alert",
    tone: "text-serious-text",
    tile: "bg-serious-soft",
    wash: "from-serious-soft",
  },
  ready_to_escalate: {
    label: "Ready to escalate",
    lead: "The evidence supports sending this to engineering.",
    icon: "check",
    tone: "text-good",
    tile: "bg-good-soft",
    wash: "from-good-soft",
  },
};

export const verdictLabel = (verdict: Verdict) => VERDICT_COPY[verdict].label;

export function P1FastPath() {
  return (
    <section
      aria-label="P1 fast path"
      className="card flex items-start gap-3 border border-critical/30 bg-linear-to-br from-critical-soft via-surface to-surface"
    >
      <span className="icon-tile bg-critical-soft text-critical">
        <Icon name="bolt" />
      </span>
      <span>
        <span className="card-title block">P1 fast path: escalate now</span>
        <span className="text-ink-2">Evidence is optional. This check never advises holding a P1.</span>
      </span>
    </section>
  );
}

function VerdictSummary({ data, updating }: { data: PrecheckResponse; updating: boolean }) {
  const copy = VERDICT_COPY[data.verdict];
  return (
    <section
      aria-label="Advice"
      aria-busy={updating}
      className={`card bg-linear-to-br ${copy.wash} via-surface to-surface`}
    >
      <div className="flex items-start gap-3">
        <span className={`icon-tile ${copy.tile} ${copy.tone} ring-1 ring-current/20`}>
          <Icon name={copy.icon} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <h2 className="card-title">{copy.label}</h2>
            <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium text-tint-text">
              {humanize(data.confidence_band)} confidence
            </span>
            {updating ? <span role="status" className="ml-auto text-xs text-ink-2">Re-checking</span> : null}
          </div>
          <p className="text-ink-2">{copy.lead}</p>
        </div>
      </div>
      {data.suggested_action ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-accent/20 bg-tint px-3 py-2.5">
          <Icon name="arrow" className="mt-0.5 text-tint-text" />
          <span>
            <span className="font-semibold text-tint-text">Next: </span>
            {data.suggested_action}
          </span>
        </p>
      ) : null}
      {data.reasons.length > 0 ? (
        <details className="disclosure mt-3">
          <summary>Why this advice</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-ink-2">
            {data.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function proofStatus(item: ChecklistItem) {
  if (item.done) return "Done";
  const count = proofChars(item.proof);
  if (count === 0) return item.required ? "Required" : "Optional";
  if (count < MIN_PROOF_CHARS) return `${MIN_PROOF_CHARS - count} more characters`;
  return "Add real detail";
}

function ProofBadge({ text }: { text: string }) {
  const tone =
    text === "Done"
      ? "bg-good-soft text-good"
      : text === "Required"
        ? "bg-serious-soft text-serious-text"
        : text === "Optional"
          ? "bg-raised text-ink-2"
          : "bg-warning-soft text-warning-text";
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${tone}`}>{text}</span>;
}

function Checklist({
  items,
  fastPath,
  onProofChange,
}: {
  items: ChecklistItem[];
  fastPath: boolean;
  onProofChange: (key: string, proof: string) => void;
}) {
  const done = items.filter((item) => item.done).length;
  const percent = items.length === 0 ? 100 : Math.round((done / items.length) * 100);
  const complete = items.length > 0 && done === items.length;
  return (
    <section aria-label="Evidence checklist" className="card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="card-title flex items-center gap-2.5">
          <span className="icon-tile-sm bg-tint text-tint-text">
            <Icon name="list" />
          </span>
          Evidence{fastPath ? " (optional)" : ""}
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium tabular-nums ${complete ? "bg-good-soft text-good" : "bg-raised text-ink-2"}`}
        >
          {done} of {items.length} done
        </span>
      </div>
      {items.length > 0 ? (
        <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised">
          <div
            className={`h-full rounded-full bg-linear-to-r transition-[width] duration-500 ${complete ? "from-good to-teal" : "from-hero-from to-accent"}`}
            style={{ width: `${Math.max(percent, 3)}%` }}
          />
        </div>
      ) : null}
      {items.length === 0 ? <p className="mt-2 text-ink-2">No evidence needed for this ticket.</p> : null}
      <ul className="mt-4 space-y-3.5">
        {items.map((item, index) => {
          const inputId = `proof-${item.key}`;
          const hintId = `${inputId}-hint`;
          return (
            <li key={item.key}>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${item.done ? "bg-good text-white" : "bg-tint text-tint-text"}`}
                >
                  {item.done ? <Icon name="check" className="h-3 w-3" /> : index + 1}
                </span>
                <label htmlFor={inputId} className="min-w-0 flex-1 font-medium">
                  {item.label}
                </label>
                <ProofBadge
                  text={fastPath && !item.done && proofChars(item.proof) === 0 ? "Optional" : proofStatus(item)}
                />
              </div>
              <input
                id={inputId}
                value={item.proof}
                maxLength={MAX_PROOF_CHARS}
                onChange={(event) => onProofChange(item.key, event.target.value)}
                placeholder={item.proof_hint || "Short proof"}
                aria-describedby={item.proof_hint ? hintId : undefined}
                autoComplete="off"
                className={`mt-1.5 h-10 w-full rounded-xl border px-3 transition-colors placeholder:text-ink-3 ${item.done ? "border-good/40 bg-good-soft/50" : "border-line bg-surface hover:border-accent/40"}`}
              />
              {item.proof_hint ? <span id={hintId} className="sr-only">{item.proof_hint}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function KnownIssue({ issue, fastPath }: { issue: KnownIssueMatch; fastPath: boolean }) {
  return (
    <section aria-label="Known issue" className="flex items-start gap-3 rounded-[18px] border border-serious/30 bg-linear-to-r from-serious-soft to-serious-soft/40 px-4 py-3">
      <span className="icon-tile-sm bg-serious/15 text-serious">
        <Icon name="info" />
      </span>
      <div className="min-w-0">
        <p className="font-medium">{issue.title}</p>
        <p className="text-[13px] text-ink-2">
          Known issue · {issue.duplicate_count} past duplicates · last seen {formatDateTime(issue.last_seen)}
          {fastPath ? " · context only, do not delay this P1" : ""}
        </p>
      </div>
    </section>
  );
}

function PlaybookSteps({ playbook, fastPath }: { playbook: Playbook; fastPath: boolean }) {
  return (
    <details className="disclosure card">
      <summary>
        <span className="flex items-center gap-2.5">
          <span className="icon-tile-sm bg-purple-soft text-purple-text">
            <Icon name="book" />
          </span>
          <span>
            {playbook.draft ? "Draft playbook" : "Playbook"}: {playbook.title}
          </span>
        </span>
      </summary>
      {fastPath ? <p className="mt-2 text-xs text-ink-2">For reference after escalating.</p> : null}
      <ol className="mt-3 space-y-2">
        {playbook.steps.map((step, index) => (
          <li key={`${index}-${step}`} className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-soft text-[11px] font-semibold text-purple-text">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      {playbook.draft ? <p className="mt-2 text-xs text-ink-2">Draft: check each step before using it.</p> : null}
    </details>
  );
}

function MatchPill({ percent }: { percent: number }) {
  const tone =
    percent >= 80 ? "bg-good-soft text-good" : percent >= 60 ? "bg-teal-soft text-teal-text" : "bg-raised text-ink-2";
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>
      {percent}% match
    </span>
  );
}

function SimilarTickets({ items }: { items: SimilarTicket[] }) {
  return (
    <details className="disclosure card">
      <summary>
        <span className="flex items-center gap-2.5">
          <span className="icon-tile-sm bg-teal-soft text-teal-text">
            <Icon name="clock" />
          </span>
          Similar past tickets ({items.length})
        </span>
      </summary>
      {items.length === 0 ? <p className="mt-2 text-ink-2">No similar past tickets found.</p> : null}
      <ul className="mt-1 divide-y divide-line">
        {items.map((item) => (
          <li key={item.ticket_id} className="py-2.5">
            <div className="flex items-start justify-between gap-3">
              <p className="line-clamp-2 font-medium">{item.description}</p>
              <MatchPill percent={Math.round(item.similarity <= 1 ? item.similarity * 100 : item.similarity)} />
            </div>
            <p className="text-[13px] text-ink-2">
              <span className="font-mono">{item.ticket_id}</span>
              {" · "}
              {item.eng_outcome ? humanize(item.eng_outcome) : "Not recorded"}
              {" · closed "}
              {formatDateTime(item.closed_at)}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PrecheckPanel({
  data,
  isP1Ticket,
  updating,
  onProofChange,
}: {
  data: PrecheckResponse;
  isP1Ticket: boolean;
  updating: boolean;
  onProofChange: (key: string, proof: string) => void;
}) {
  return (
    <div className="space-y-3">
      {isP1Ticket ? null : <VerdictSummary data={data} updating={updating} />}
      {data.known_issue ? <KnownIssue issue={data.known_issue} fastPath={isP1Ticket} /> : null}
      <Checklist items={data.checklist} fastPath={isP1Ticket} onProofChange={onProofChange} />
      {data.playbook && data.playbook.steps.length > 0 ? (
        <PlaybookSteps playbook={data.playbook} fastPath={isP1Ticket} />
      ) : null}
      <SimilarTickets items={data.similar} />
    </div>
  );
}
