// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh }) }));

const { ChangedNotice } = await import("./changed-notice");

const copy = { title: "Someone edited this expense before you saved", body: "Your changes weren't saved.", action: "Load the latest" };

beforeEach(() => {
  refresh.mockClear();
  replace.mockClear();
});
afterEach(cleanup);

describe("ChangedNotice (SUC-76)", () => {
  it("says what happened in an alert, and puts focus on the one way on", () => {
    render(<ChangedNotice {...copy} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(copy.title);
    expect(alert.textContent).toContain(copy.body);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: copy.action }));
  });

  it("leaves focus alone when it can show on page load (autoFocus false), so the page doesn't jump", () => {
    render(<ChangedNotice {...copy} autoFocus={false} />);
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: copy.action }));
  });

  it("reloads where it is, after its own step", async () => {
    const order: string[] = [];
    refresh.mockImplementation(() => order.push("refresh"));
    render(<ChangedNotice {...copy} onReload={() => order.push("onReload")} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: copy.action })));
    expect(order).toEqual(["onReload", "refresh"]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("in a sheet, closes onto the page instead (a refresh would cancel that navigation)", async () => {
    render(<ChangedNotice {...copy} closeHref="/trips/t1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: copy.action })));
    expect(replace).toHaveBeenCalledWith("/trips/t1", { scroll: false });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("tries again in place when told how, without reloading the page (the Receipt photo)", async () => {
    const retry = vi.fn();
    render(<ChangedNotice {...copy} onRetry={retry} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: copy.action })));
    expect(retry).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("has no button where the sheet's footer already carries the way on", () => {
    render(<ChangedNotice title={copy.title} body={copy.body} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
