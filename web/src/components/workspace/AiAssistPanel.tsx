"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, isAssistOffError, runAssist } from "@/lib/api";
import type { AssistRequest, AssistResponse, AssistTask, Evidence, ReplyKind } from "@/lib/contract";
import { buttonClass, primaryButtonClass } from "@/components/QueryStates";

const TASK_BUTTON: Record<AssistTask, string> = {
  proof_check: "Check my proof",
  handoff_note: "Write engineering note",
  client_reply: "Draft client reply",
};

const REPLY_LABEL: Record<ReplyKind, string> = {
  missing_info: "Ask for missing info",
  known_issue: "Known issue update",
  how_to: "How-to steps",
  config: "Config suggestion",
  escalated: "Sent to engineering",
};

function failureMessage(error: unknown) {
  if (isAssistOffError(error)) return "AI assistant is not set up on this server.";
  if (error instanceof ApiError && error.detail) return error.detail;
  return "AI assistant did not answer. Try again.";
}

function Result({ data }: { data: AssistResponse }) {
  const [copied, setCopied] = useState(false);
  const isDraft = data.task !== "proof_check";
  return (
    <div className="mt-3 space-y-3" aria-live="polite">
      {data.flags.length > 0 ? (
        <ul className="space-y-1.5">
          {data.flags.map((flag) => (
            <li key={flag.key} className="flex gap-2">
              <span className={flag.looks_ok ? "text-good" : "text-critical-text"} aria-hidden>
                {flag.looks_ok ? "✓" : "!"}
              </span>
              <span>
                <span className="font-medium">{flag.label}:</span> {flag.comment}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {isDraft ? (
        <>
          <label htmlFor="ai-draft" className="sr-only">
            AI draft
          </label>
          <textarea
            id="ai-draft"
            readOnly
            rows={8}
            value={data.text}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
          />
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              void navigator.clipboard?.writeText(data.text).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy draft"}
          </button>
        </>
      ) : (
        <p>{data.text}</p>
      )}
      <p className="text-[13px] text-ink-2">{data.notice}</p>
    </div>
  );
}

export function AiAssistPanel({
  ticketId,
  evidence,
  note,
}: {
  ticketId: string;
  evidence: Evidence;
  note: string;
}) {
  const [open, setOpen] = useState(false);
  const [replyKind, setReplyKind] = useState<ReplyKind | "">("");
  const assist = useMutation({ mutationFn: (body: AssistRequest) => runAssist(ticketId, body) });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const ask = (task: AssistTask) =>
    assist.mutate({
      task,
      evidence,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(task === "client_reply" && replyKind ? { reply_kind: replyKind } : {}),
    });

  return (
    <>
      <button
        type="button"
        aria-label={open ? "Close AI Assistant" : "Open AI Assistant"}
        aria-expanded={open}
        aria-controls="ai-assist-panel"
        title="AI Assistant"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-6 left-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[linear-gradient(135deg,#5b86f2,#2f62e6)] text-white shadow-lg shadow-[#2f62e6]/30 transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f62e6]"
      >
        {open ? <CloseIcon /> : <SparkleIcon />}
        {assist.isPending ? (
          <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 animate-pulse rounded-full border-2 border-white bg-warning" />
        ) : null}
      </button>
      <section
        id="ai-assist-panel"
        hidden={!open}
        aria-labelledby="ai-assist-title"
        className="card fixed bottom-24 left-6 z-50 max-h-[calc(100vh-8rem)] w-[min(28rem,calc(100vw-3rem))] overflow-y-auto border border-line shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#5b86f2,#2f62e6)] text-white">
              <SparkleIcon size={18} />
            </span>
            <div>
              <h3 id="ai-assist-title" className="card-title text-accent">
                AI Assistant
              </h3>
              <p className="text-[13px] text-ink-2">Drafts and flags only. You decide and you send.</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close AI Assistant"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:bg-raised"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="mt-4 grid gap-2">
          {(Object.keys(TASK_BUTTON) as AssistTask[]).map((task) => (
            <button
              key={task}
              type="button"
              className={primaryButtonClass}
              disabled={assist.isPending}
              onClick={() => ask(task)}
            >
              {TASK_BUTTON[task]}
            </button>
          ))}
          <label className="sr-only" htmlFor="ai-reply-kind">
            Client reply type
          </label>
          <select
            id="ai-reply-kind"
            value={replyKind}
            onChange={(event) => setReplyKind(event.target.value as ReplyKind | "")}
            className="min-h-10 rounded-xl border border-line bg-surface px-3 text-sm"
          >
            <option value="">Reply type: match the check</option>
            {(Object.keys(REPLY_LABEL) as ReplyKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {REPLY_LABEL[kind]}
              </option>
            ))}
          </select>
        </div>
        {assist.isPending ? (
          <p role="status" className="mt-3 text-ink-2">
            AI is writing…
          </p>
        ) : null}
        {assist.isError ? (
          <p role="alert" className="mt-3 text-critical-text">
            {failureMessage(assist.error)}
          </p>
        ) : null}
        {assist.data && !assist.isPending ? <Result data={assist.data} /> : null}
      </section>
    </>
  );
}

function SparkleIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M10 3.5l1.6 4.4a2 2 0 0 0 1.2 1.2l4.4 1.6-4.4 1.6a2 2 0 0 0-1.2 1.2L10 17.9l-1.6-4.4a2 2 0 0 0-1.2-1.2l-4.4-1.6 4.4-1.6a2 2 0 0 0 1.2-1.2L10 3.5z"
        fill="currentColor"
      />
      <path
        d="M18 14l.7 1.8a1 1 0 0 0 .5.5L21 17l-1.8.7a1 1 0 0 0-.5.5L18 20l-.7-1.8a1 1 0 0 0-.5-.5L15 17l1.8-.7a1 1 0 0 0 .5-.5L18 14z"
        fill="currentColor"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
