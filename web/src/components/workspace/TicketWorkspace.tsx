"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { fetchTicket, runPrecheck, submitDecision } from "@/lib/api";
import type { DecisionAction, DecisionRequest, Evidence, Ticket } from "@/lib/contract";
import { formatDateTime, humanize, isP1, isTicketClosed, isValidProof, validEvidence } from "@/lib/domain";
import { Icon } from "@/components/Icon";
import { ErrorNotice, LoadingRows, QueryBoundary } from "@/components/QueryStates";
import { AiAssistPanel } from "@/components/workspace/AiAssistPanel";
import { DecisionBar } from "@/components/workspace/DecisionBar";
import { P1FastPath, PrecheckPanel } from "@/components/workspace/PrecheckPanel";

const PROOF_DEBOUNCE_MS = 500;

function TicketDetails({ ticket }: { ticket: Ticket }) {
  const more: [string, string][] = [
    ["Client tier", ticket.client_tier ?? "n/a"],
    ["Channel", ticket.channel ?? "n/a"],
    ["Agent", ticket.assigned_agent ?? "Unassigned"],
    ["Sent to engineering", ticket.escalated_to_eng ? "Yes" : "No"],
  ];
  // Post-triage fields are null on open tickets, so these rows appear only on history.
  const optional: [string, string | null][] = [
    ["Client ID", ticket.client_id],
    ["First response", ticket.first_response_at && formatDateTime(ticket.first_response_at)],
    ["Engineering ticket", ticket.eng_ticket_id],
    ["Engineering handoffs", ticket.eng_handoffs === null ? null : String(ticket.eng_handoffs)],
    ["Engineering outcome", ticket.eng_outcome && humanize(ticket.eng_outcome)],
    ["First closed", ticket.first_closed_at && formatDateTime(ticket.first_closed_at)],
    ["Final closed", ticket.final_closed_at && formatDateTime(ticket.final_closed_at)],
    ["Reopens", ticket.reopen_count === null ? null : String(ticket.reopen_count)],
    ["CSAT", ticket.csat_score === null ? null : String(ticket.csat_score)],
  ];
  for (const [label, value] of optional) {
    if (value !== null) more.push([label, value]);
  }
  const list = (rows: [string, string][]) => (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-2">{label}</dt>
          <dd className="text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
  const status = humanize(ticket.status);
  return (
    <article className="card overflow-hidden p-0">
      <div className="relative bg-linear-to-br from-hero-from to-hero-to px-5 pt-5 pb-6 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-10 h-44 w-44 rounded-full bg-white/10"
        />
        <div className="relative flex items-center gap-2">
          <span
            className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${PRIORITY_ON_HERO[ticket.priority] ?? "bg-white/20 text-white"}`}
          >
            {ticket.priority}
          </span>
          <span className="font-mono text-[13px] text-white/80">{ticket.ticket_id}</span>
        </div>
        <h1 className="relative mt-3 text-2xl leading-tight font-medium tracking-tight break-words">
          {ticket.description || "No description"}
        </h1>
      </div>
      <div className="px-5 pt-4 pb-5">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-6 gap-y-2.5">
          <dt className="text-ink-2">Client</dt>
          <dd className="text-right font-medium break-words">{ticket.client_name ?? "n/a"}</dd>
          <dt className="text-ink-2">Category</dt>
          <dd className="text-right">
            <span className="inline-block rounded-lg bg-purple-soft px-2.5 py-1 text-[13px] font-medium text-purple-text">
              {ticket.category ?? "n/a"}
            </span>
          </dd>
          <dt className="text-ink-2">Status</dt>
          <dd className="text-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium ${statusTone(status)}`}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
              {status}
            </span>
          </dd>
          <dt className="text-ink-2">Created</dt>
          <dd className="text-right tabular-nums">{formatDateTime(ticket.created_at)}</dd>
        </dl>
        <details className="disclosure mt-4 border-t border-line pt-3">
          <summary>More details</summary>
          <div className="mt-3">{list(more)}</div>
        </details>
      </div>
    </article>
  );
}

const PRIORITY_ON_HERO: Record<string, string> = {
  P1: "bg-critical text-white",
  P2: "bg-serious text-white",
};

function statusTone(status: string) {
  const text = status.toLowerCase();
  if (text.includes("closed") || text.includes("resolved")) return "bg-good-soft text-good";
  if (text.includes("engineering")) return "bg-tint text-tint-text";
  if (text.includes("reopen")) return "bg-critical-soft text-critical-text";
  return "bg-serious-soft text-serious-text";
}

function CheckColumn({ ticket }: { ticket: Ticket }) {
  const queryClient = useQueryClient();
  const id = ticket.ticket_id;
  const fastPath = isP1(ticket.priority);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sentEvidence, setSentEvidence] = useState<Evidence>({});
  const [note, setNote] = useState("");
  const [sentNote, setSentNote] = useState("");
  const [recorded, setRecorded] = useState<DecisionAction | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSentNote(note.trim()), 600);
    return () => clearTimeout(timer);
  }, [note]);

  const evidence = useMemo(() => validEvidence(drafts), [drafts]);
  const evidenceKey = JSON.stringify(evidence);
  // The AI proof check also reviews proof that is still too short for the basic rule.
  const typedEvidence = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(drafts)
          .map(([key, value]) => [key, value.trim().slice(0, 300)] as const)
          .filter(([, value]) => value.length > 0),
      ),
    [drafts],
  );
  useEffect(() => {
    const timer = setTimeout(() => setSentEvidence(JSON.parse(evidenceKey) as Evidence), PROOF_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [evidenceKey]);
  const evidencePending = evidenceKey !== JSON.stringify(sentEvidence);

  const precheck = useQuery({
    queryKey: ["precheck", id, sentEvidence, sentNote],
    queryFn: ({ signal }) =>
      runPrecheck(id, { evidence: sentEvidence, ...(sentNote ? { note: sentNote } : {}) }, signal),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: 60_000,
  });

  const decision = useMutation({
    mutationFn: (body: DecisionRequest) => submitDecision(id, body),
    onSuccess: async (_result, body) => {
      setRecorded(body.action);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tickets"] }),
        queryClient.invalidateQueries({ queryKey: ["ticket", id] }),
        queryClient.invalidateQueries({ queryKey: ["burndown"] }),
        queryClient.invalidateQueries({ queryKey: ["metrics", "live"] }),
      ]);
    },
  });

  const verdict = precheck.isError ? null : (precheck.data?.verdict ?? null);
  const noActionNeeded = recorded === null && (isTicketClosed(ticket.status) || ticket.escalated_to_eng);
  const actions = noActionNeeded ? (
    <p
      role="status"
      className={`card flex items-center gap-3 ${ticket.escalated_to_eng ? "bg-tint text-tint-text" : "bg-good-soft text-good"}`}
    >
      <span className="icon-tile-sm bg-surface/70">
        <Icon name={ticket.escalated_to_eng ? "send" : "check"} />
      </span>
      <span>
        <span className="font-medium">
          {ticket.escalated_to_eng ? "Already with engineering." : "This ticket is closed."}
        </span>{" "}
        No action needed.
      </span>
    </p>
  ) : (
    <DecisionBar
      priority={ticket.priority}
      verdict={verdict}
      gated={precheck.isError ? undefined : precheck.data?.escalation_gated}
      evidence={evidence}
      checking={precheck.isFetching || evidencePending}
      submitting={decision.isPending}
      error={decision.error}
      recorded={recorded}
      onSubmit={(body, options) => decision.mutate(body, options)}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="card-title flex items-center gap-2">
          <span aria-hidden="true" className="h-5 w-1.5 rounded-full bg-linear-to-b from-hero-from to-hero-to" />
          Pre-Escalation Check
        </h2>
        <p
          className={`rounded-full px-3 py-1 text-[12px] font-medium ${precheck.data?.mode === "enforce" ? "bg-serious-soft text-serious-text" : "bg-tint text-tint-text"}`}
        >
          {precheck.data?.mode === "enforce"
            ? "Enforce: missing proof needs a logged reason. P1s are never gated."
            : "Monitor: advice is logged and nothing is gated."}
        </p>
      </div>

      {fastPath ? <P1FastPath /> : null}
      {fastPath ? actions : null}

      {precheck.isError ? (
        <ErrorNotice error={precheck.error} onRetry={() => void precheck.refetch()} />
      ) : (
        <QueryBoundary query={precheck} loading={<LoadingRows rows={4} />}>
          {(data) => {
            const checklist = data.checklist.map((item) => {
              const draft = drafts[item.key];
              return draft === undefined
                ? item
                : { ...item, proof: draft, done: isValidProof(draft) };
            });
            return (
              <PrecheckPanel
                data={{ ...data, checklist }}
                isP1Ticket={fastPath}
                updating={precheck.isFetching || evidencePending}
                onProofChange={(key, proof) => setDrafts((current) => ({ ...current, [key]: proof }))}
              />
            );
          }}
        </QueryBoundary>
      )}

      <details className="disclosure card">
        <summary>
          <span className="flex items-center gap-2.5">
            <span className="icon-tile-sm bg-warning-soft text-warning-text">
              <Icon name="pencil" />
            </span>
            Add a note (optional)
          </span>
        </summary>
        <label htmlFor="precheck-note" className="sr-only">
          Note for the check (optional)
        </label>
        <textarea
          id="precheck-note"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="mt-3 w-full rounded-xl border border-line bg-surface px-3 py-2"
        />
      </details>

      <AiAssistPanel ticketId={id} evidence={typedEvidence} note={note} />

      {fastPath ? null : actions}
    </div>
  );
}

export function TicketWorkspace({ id }: { id: string }) {
  const ticket = useQuery({
    queryKey: ["ticket", id],
    queryFn: ({ signal }) => fetchTicket(id, signal),
  });
  return (
    <div className="space-y-4">
      <nav aria-label="Back" className="flex gap-4 text-ink-2">
        <Link href="/burndown" className="hover:text-ink">← Burn-down</Link>
        <Link href="/queue" className="hover:text-ink">← Queue</Link>
      </nav>
      <QueryBoundary query={ticket} loading={<LoadingRows rows={8} />}>
        {(data) => (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <TicketDetails ticket={data} />
            <CheckColumn key={data.ticket_id} ticket={data} />
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}
