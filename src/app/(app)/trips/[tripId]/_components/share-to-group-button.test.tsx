// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";

const liff = vi.hoisted(() => ({
  canShareToLine: vi.fn(),
  shareToLine: vi.fn(),
  liffShareUrl: vi.fn(),
  pendingSharePosition: vi.fn(),
  clearPendingShare: vi.fn(),
}));
vi.mock("@/lib/liff", () => ({ canShareToLine: liff.canShareToLine, shareToLine: liff.shareToLine }));
vi.mock("@/lib/liff-share-link", () => ({
  liffShareUrl: liff.liffShareUrl,
  pendingSharePosition: liff.pendingSharePosition,
  clearPendingShare: liff.clearPendingShare,
}));
const { ShareToGroupButton } = await import("./share-to-group-button");

const t = getStrings().share;
const messages = [{ type: "text" as const, text: "ชวนเข้าทริป" }];
const fallbackUrl = "https://line.me/R/share?text=x";
const props = { messages, fallbackUrl, label: "แชร์ในกลุ่ม" };

beforeEach(() => {
  liff.shareToLine.mockResolvedValue("sent");
  // Outside LINE, on a page nobody reopened to share.
  liff.liffShareUrl.mockReturnValue(null);
  liff.pendingSharePosition.mockReturnValue(null);
});
afterEach(cleanup);

describe("ShareToGroupButton inside LINE on a page opened by its normal URL (SUC-80)", () => {
  const otherMessages = [{ type: "text" as const, text: "ครบแล้ว" }];
  const liffUrl = (position: number) => `https://liff.line.me/1234567890-AbCdEfGh/trips/t1?share=${position}`;

  it("no picker here: the button goes to this page through LIFF, in the same tab, marked with its place on the page", async () => {
    liff.canShareToLine.mockResolvedValue(false);
    liff.liffShareUrl.mockImplementation(liffUrl);
    render(
      <>
        <ShareToGroupButton {...props} label="แชร์ใบแรก" />
        <ShareToGroupButton {...props} label="แชร์ใบที่สอง" />
      </>,
    );
    await vi.waitFor(() => expect(screen.getByRole("link", { name: "แชร์ใบแรก" }).getAttribute("href")).toBe(liffUrl(0)));
    const second = screen.getByRole("link", { name: "แชร์ใบที่สอง" });
    expect(second.getAttribute("href")).toBe(liffUrl(1));
    expect(second.hasAttribute("target")).toBe(false);
    expect(liff.shareToLine).not.toHaveBeenCalled();
  });

  it("reopened through LIFF for this button: the picker opens by itself, once, with its card", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    liff.pendingSharePosition.mockReturnValue(1);
    liff.clearPendingShare.mockImplementation(() => liff.pendingSharePosition.mockReturnValue(null));
    render(
      <>
        <ShareToGroupButton {...props} messages={otherMessages} label="แชร์ใบแรก" />
        <ShareToGroupButton {...props} label="แชร์ใบที่สอง" />
      </>,
    );
    await vi.waitFor(() => expect(liff.shareToLine).toHaveBeenCalledWith(messages));
    expect(await screen.findByText(t.sent)).toBeTruthy();
    expect(liff.shareToLine).toHaveBeenCalledTimes(1);
    expect(liff.clearPendingShare).toHaveBeenCalledTimes(1);
  });

  it("reopened through LIFF but the picker still can't open: LINE's share link, never a second hop", async () => {
    liff.canShareToLine.mockResolvedValue(false);
    liff.pendingSharePosition.mockReturnValue(0);
    render(<ShareToGroupButton {...props} />);
    const link = await screen.findByRole("link", { name: "แชร์ในกลุ่ม" });
    await vi.waitFor(() => expect(liff.liffShareUrl).toHaveBeenCalled());
    expect(link.getAttribute("href")).toBe(fallbackUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(liff.shareToLine).not.toHaveBeenCalled();
  });

  it("with the picker and no mark: nothing opens until the button is pressed", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    render(<ShareToGroupButton {...props} />);
    await screen.findByRole("button", { name: "แชร์ในกลุ่ม" });
    expect(liff.shareToLine).not.toHaveBeenCalled();
    expect(liff.clearPendingShare).not.toHaveBeenCalled();
  });
});

describe("ShareToGroupButton", () => {
  it("without LINE's share picker: a link to LINE's share URL, in a new tab", async () => {
    liff.canShareToLine.mockResolvedValue(false);
    render(<ShareToGroupButton {...props} />);
    const link = await screen.findByRole("link", { name: "แชร์ในกลุ่ม" });
    expect(link.getAttribute("href")).toBe(fallbackUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    fireEvent.click(link);
    expect(liff.shareToLine).not.toHaveBeenCalled();
  });

  it("is the share link until LIFF answers, so it always works", () => {
    liff.canShareToLine.mockReturnValue(new Promise(() => {}));
    render(<ShareToGroupButton {...props} />);
    expect(screen.getByRole("link", { name: "แชร์ในกลุ่ม" }).getAttribute("href")).toBe(fallbackUrl);
  });

  it("with the picker: sends the messages through it and says they were sent", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    render(<ShareToGroupButton {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "แชร์ในกลุ่ม" }));
    expect(liff.shareToLine).toHaveBeenCalledWith(messages);
    expect(await screen.findByText(t.sent)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("with the picker closed without sending: says nothing was shared yet", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    liff.shareToLine.mockResolvedValue("cancelled");
    render(<ShareToGroupButton {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "แชร์ในกลุ่ม" }));
    expect(await screen.findByText(t.cancelled)).toBeTruthy();
    expect(screen.getByRole("button", { name: "แชร์ในกลุ่ม" })).toBeTruthy();
  });

  it("with onResult: hands the result to the screen's toast and shows none of its own (A-30)", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    liff.shareToLine.mockResolvedValue("cancelled");
    const onResult = vi.fn();
    render(<ShareToGroupButton {...props} onResult={onResult} />);
    fireEvent.click(await screen.findByRole("button", { name: "แชร์ในกลุ่ม" }));
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith({ message: t.cancelled, isSent: false }));
    expect(screen.queryByText(t.cancelled)).toBeNull();
  });

  it("its own toast sits clear of the home indicator", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    render(<ShareToGroupButton {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "แชร์ในกลุ่ม" }));
    const toast = (await screen.findByText(t.sent)).closest("[aria-live]");
    expect(toast?.className).toContain("bottom-[calc(24px+env(safe-area-inset-bottom))]");
  });

  it("when the picker fails: says nothing was shared and falls back to the share link", async () => {
    liff.canShareToLine.mockResolvedValue(true);
    liff.shareToLine.mockResolvedValue("unavailable");
    render(<ShareToGroupButton {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "แชร์ในกลุ่ม" }));
    expect(await screen.findByText(t.cancelled)).toBeTruthy();
    expect(screen.getByRole("link", { name: "แชร์ในกลุ่ม" }).getAttribute("href")).toBe(fallbackUrl);
  });
});
