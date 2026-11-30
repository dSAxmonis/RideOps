import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiAssistPanel } from "@/components/workspace/AiAssistPanel";

function renderClosed() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AiAssistPanel ticketId="T-1" evidence={{ logs: "checked" }} note="" />
    </QueryClientProvider>,
  );
}

async function renderPanel() {
  renderClosed();
  await userEvent.click(screen.getByRole("button", { name: "Open AI Assistant" }));
}

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("AiAssistPanel", () => {
  it("stays closed behind a corner button until opened, and keeps its result when closed", async () => {
    mockFetch(200, {
      ticket_id: "T-1",
      task: "handoff_note",
      text: "Problem: roster not syncing.",
      flags: [],
      reply_kind: null,
      verdict: "needs_info",
      notice: "AI draft.",
    });
    renderClosed();
    expect(screen.queryByRole("button", { name: "Check my proof" })).not.toBeInTheDocument();
    const launcher = screen.getByRole("button", { name: "Open AI Assistant" });
    expect(launcher).toHaveClass("fixed", "bottom-6", "left-6");
    await userEvent.click(launcher);
    expect(launcher).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: "Write engineering note" }));
    expect(await screen.findByDisplayValue("Problem: roster not syncing.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Copy draft" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open AI Assistant" }));
    expect(screen.getByDisplayValue("Problem: roster not syncing.")).toBeInTheDocument();
  });

  it("shows proof flags without changing anything else", async () => {
    const fetchMock = mockFetch(200, {
      ticket_id: "T-1",
      task: "proof_check",
      text: "AI thinks these need a closer look: Logs attached.",
      flags: [{ key: "logs", label: "Logs attached", looks_ok: false, comment: "No log reference." }],
      reply_kind: null,
      verdict: "ready_to_escalate",
      notice: "AI draft. It does not change the verdict.",
    });
    await renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Check my proof" }));
    expect(await screen.findByText("No log reference.")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/proxy/tickets/T-1/assist");
    expect(JSON.parse(init.body)).toEqual({ task: "proof_check", evidence: { logs: "checked" } });
  });

  it("shows a draft the agent can copy", async () => {
    mockFetch(200, {
      ticket_id: "T-1",
      task: "client_reply",
      text: "Hello, please send the employee IDs.",
      flags: [],
      reply_kind: "missing_info",
      verdict: "needs_info",
      notice: "AI draft.",
    });
    await renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Draft client reply" }));
    expect(await screen.findByDisplayValue("Hello, please send the employee IDs.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy draft" })).toBeInTheDocument();
  });

  it("says when AI is not set up", async () => {
    mockFetch(501, { detail: "AI assistant is not configured" });
    await renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Write engineering note" }));
    expect(await screen.findByText("AI assistant is not set up on this server.")).toBeInTheDocument();
  });
});
