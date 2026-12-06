// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { TOOLS } from "@/server/mcp/tools";
import { READ_SCOPE, WRITE_BOXES, WRITE_SCOPE, type WriteBox } from "@/server/oauth/scopes";
import { getStrings } from "@/strings";
import { ClaudeConsent } from "./claude-consent";

beforeAll(() => {
  // The Radix tick box measures itself; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const t = getStrings().claudeConnection.consent;
const noop = vi.fn(async (): Promise<ActionResult> => ({ ok: true, data: undefined }));

/**
 * SUC-89, ADR 0007 section 4: nothing an AI app can change is missing from the consent page. This
 * renders the page as a request for every write scope shows it, ticks every box it draws, reads what
 * Allow would send, and then walks the real tool list.
 */
describe("the consent page covers every write tool (SUC-89)", () => {
  it("every tool that changes something needs a scope that a box drawn on the consent page grants", () => {
    render(<ClaudeConsent client={{ name: "Claude", host: "claude.ai" }} signedInAs="นุ่น" loopback={false} returnsToHost="claude.ai" asks={WRITE_BOXES} allowAction={noop} denyAction={noop} />);
    const drawn = screen.getAllByRole("checkbox");
    for (const box of drawn) fireEvent.click(box);
    const sent = new FormData(screen.getByRole("button", { name: t.allow }).closest("form")!).getAll("box") as WriteBox[];
    // One box drawn per name sent, each with its own label and text.
    expect(sent).toHaveLength(drawn.length);
    for (const [n, box] of sent.entries()) {
      expect(drawn[n]!.textContent).toContain(t.write.boxes[box].label);
      expect(drawn[n]!.textContent!.length).toBeGreaterThan(t.write.boxes[box].label.length);
    }
    const shown = new Set<string>(sent.map((box) => WRITE_SCOPE[box]));

    const writes = [...TOOLS].filter(([, tool]) => !tool.hints.readOnlyHint);
    expect(writes.length).toBeGreaterThan(0);
    for (const [name, tool] of writes) {
      expect(tool.scope, `${name} has no scope`).toBeTruthy();
      expect(tool.scope, `${name} changes something on the read scope`).not.toBe(READ_SCOPE);
      expect(shown.has(tool.scope), `${name} needs ${tool.scope}, which no box on the consent page grants`).toBe(true);
    }
    // And a tool on the read scope never changes anything.
    for (const [name, tool] of TOOLS) {
      if (tool.scope === READ_SCOPE) expect(tool.hints.readOnlyHint, `${name} is on the read scope`).toBe(true);
    }
  });
});
