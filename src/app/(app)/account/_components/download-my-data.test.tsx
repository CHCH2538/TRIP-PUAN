// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";

const openInPhoneBrowser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/liff", () => ({ openInPhoneBrowser }));
const { DownloadMyData } = await import("./download-my-data");

const t = getStrings().account.data;
const HREF = "/api/account/export";
const LINE_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.20.0";
const SAFARI_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Safari/604.1";
const JSON_TEXT = '{\n  "profile": { "name": "กาย" }\n}';

const fetchExport = vi.fn();
const share = vi.fn();
const canShare = vi.fn();
const createObjectURL = vi.fn();

const exportResponse = () =>
  new Response(JSON_TEXT, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="trip-puan-my-data-2026-12-06.json"',
    },
  });
const browser = (userAgent: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
const named = (name: string) => Object.assign(new Error(name), { name });
const link = () => screen.getByRole("link", { name: t.download });
/** A tap on the link; true when the browser was left to follow it (a plain download). */
const tap = () => fireEvent.click(link());

beforeEach(() => {
  browser(LINE_UA);
  fetchExport.mockImplementation(async () => exportResponse());
  canShare.mockReturnValue(true);
  share.mockResolvedValue(undefined);
  openInPhoneBrowser.mockResolvedValue(true);
  vi.stubGlobal("fetch", fetchExport);
  Object.defineProperty(window.navigator, "canShare", { value: canShare, configurable: true });
  Object.defineProperty(window.navigator, "share", { value: share, configurable: true });
  URL.createObjectURL = createObjectURL;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("download my data (SUC-81)", () => {
  it("outside LINE: a plain download link the browser follows itself, as before", () => {
    browser(SAFARI_UA);
    render(<DownloadMyData href={HREF} />);
    expect(link().getAttribute("href")).toBe(HREF);
    expect(link().hasAttribute("download")).toBe(true);
    expect(tap()).toBe(true);
    expect(fetchExport).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it("inside LINE: fetches the export with the session cookie and hands it to the share sheet as a file", async () => {
    render(<DownloadMyData href={HREF} />);
    expect(tap()).toBe(false);
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    // The same route, the same session: no token, nothing in the address.
    expect(fetchExport).toHaveBeenCalledWith(HREF, { credentials: "same-origin", cache: "no-store" });
    const file: File = share.mock.calls[0]![0].files[0];
    // The file and nothing else: no text, no title and no url go to the share sheet.
    expect(share.mock.calls[0]).toStrictEqual([{ files: [file] }]);
    expect(file.name).toBe("trip-puan-my-data-2026-12-06.json");
    expect(file.type).toBe("application/json");
    expect(await file.text()).toBe(JSON_TEXT);
    // The data never becomes a URL.
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByText(t.failed)).toBeNull();
  });

  it("says it is getting the file ready, and a second press meanwhile starts nothing new", async () => {
    let answer: (response: Response) => void = () => {};
    fetchExport.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    render(<DownloadMyData href={HREF} />);
    tap();
    expect(await screen.findByText(t.preparing)).toBeTruthy();
    expect(link().getAttribute("aria-busy")).toBe("true");
    tap();
    answer(exportResponse());
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(fetchExport).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(screen.queryByText(t.preparing)).toBeNull());
    expect(link().hasAttribute("aria-busy")).toBe(false);
  });

  it.each([
    ["the sheet wouldn't open so long after the press", "NotAllowedError"],
    ["the person closed the sheet", "AbortError"],
  ])("%s: the file is kept, and the next press opens the sheet at once without asking the server again", async (_case, errorName) => {
    share.mockRejectedValueOnce(named(errorName));
    render(<DownloadMyData href={HREF} />);
    tap();
    expect(await screen.findByText(t.ready)).toBeTruthy();
    tap();
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect(share.mock.calls[1]![0].files[0]).toBe(share.mock.calls[0]![0].files[0]);
    expect(fetchExport).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(screen.queryByText(t.ready)).toBeNull());
  });

  it.each([
    ["this phone can't share this file", () => canShare.mockReturnValue(false)],
    ["this browser has no file sharing", () => Object.defineProperty(window.navigator, "canShare", { value: undefined, configurable: true })],
    ["the share sheet fails", () => share.mockRejectedValue(named("DataError"))],
    ["the sheet is refused even on a fresh press", () => share.mockRejectedValue(named("NotAllowedError")), 2],
  ])("%s: says why, and opens this page in the phone's browser (no data and no token in that link)", async (_case, arrange, presses = 1) => {
    // Whatever this page's address carries (a query, a fragment with a token) is not in the link.
    window.history.replaceState(null, "", "/account?delete=1#access_token=x");
    arrange();
    render(<DownloadMyData href={HREF} />);
    tap();
    if (presses === 2) {
      await screen.findByText(t.ready);
      tap();
    }
    // A problem reads in ink, not as muted small print.
    expect((await screen.findByText(t.lineCantSave)).className).toContain("font-semibold text-ink");
    expect(screen.getByText(t.lineCantSave).className).not.toContain("text-ink-muted");
    const open = screen.getByRole("link", { name: t.openInBrowser });
    expect(fireEvent.click(open)).toBe(false);
    expect(openInPhoneBrowser.mock.calls).toStrictEqual([[`${window.location.origin}/account?openExternalBrowser=1`]]);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ["signed out (401)", async () => new Response(null, { status: 401 })],
    ["too many exports (429)", async () => new Response(null, { status: 429 })],
    ["offline", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s: says it didn't work, shares nothing, and the next press tries again", async (_case, answer) => {
    fetchExport.mockImplementationOnce(answer);
    render(<DownloadMyData href={HREF} />);
    tap();
    expect((await screen.findByText(t.failed)).className).toContain("font-semibold text-ink");
    expect(screen.getByText(t.failed).className).not.toContain("text-ink-muted");
    expect(share).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: t.openInBrowser })).toBeNull();
    tap();
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(fetchExport).toHaveBeenCalledTimes(2);
  });

  it("the two progress lines stay muted: getting the file ready, and ready for the next press", async () => {
    let answer: (response: Response) => void = () => {};
    fetchExport.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    share.mockRejectedValueOnce(named("AbortError"));
    render(<DownloadMyData href={HREF} />);
    tap();
    const status = await screen.findByText(t.preparing);
    expect(status.className).toContain("text-ink-muted");
    expect(status.className).not.toContain("font-semibold");
    answer(exportResponse());
    expect((await screen.findByText(t.ready)).className).toContain("text-ink-muted");
    expect(screen.getByText(t.ready).className).not.toContain("font-semibold");
  });

  it("the can't-save line says to sign in again in the phone's browser (designer, Jira 12334)", () => {
    expect(t.lineCantSave).toBe("LINE บันทึกไฟล์นี้ไม่ได้ เปิดหน้านี้ในเบราว์เซอร์ของเครื่อง เข้าสู่ระบบ แล้วกดดาวน์โหลดอีกครั้ง");
    expect(en.account.data.lineCantSave).toBe("LINE can't save this file. Open this page in your phone's browser, sign in, then tap Download again.");
  });
});

// SUC-94: inside LINE the file goes to the share sheet, where one wrong tap sends it to a chat. One
// line says what the file holds, before the press. The designer's words (Jira 12334).
describe("the warning before the share sheet (SUC-94)", () => {
  const WARNING = "ไฟล์นี้มีรหัสบัญชี LINE และเลขบัญชีรับเงินของคุณแบบเต็ม บันทึกเก็บไว้ในเครื่อง อย่าส่งเข้าแชต";
  const WARNING_EN = "This file has your LINE user ID and your full receiving account numbers. Save it to your phone. Don't send it to a chat.";
  const isBefore = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("inside LINE: on screen before any press, above the download button, and read out with it", () => {
    render(<DownloadMyData href={HREF} />);
    const warning = screen.getByText(WARNING);
    expect(isBefore(warning, link())).toBe(true);
    expect(link().getAttribute("aria-describedby")).toBe(warning.id);
    // Ink and semibold with one icon: not muted small print, and not an alert that interrupts.
    expect(warning.className).toContain("font-semibold");
    expect(warning.className).toContain("text-ink");
    expect(warning.className).not.toContain("text-ink-muted");
    expect(warning.querySelectorAll("svg")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    // Nothing was fetched or shared just to show it.
    expect(fetchExport).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it("inside LINE, in English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <DownloadMyData href={HREF} />
      </StringsProvider>,
    );
    expect(screen.getByText(WARNING_EN)).toBeTruthy();
  });

  it("outside LINE: no line, since the browser saves the file and no share sheet opens", () => {
    browser(SAFARI_UA);
    render(<DownloadMyData href={HREF} />);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(link().hasAttribute("aria-describedby")).toBe(false);
  });

  it("stays on screen through every step: preparing, ready, shared", async () => {
    let answer: (response: Response) => void = () => {};
    fetchExport.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    share.mockRejectedValueOnce(named("AbortError"));
    render(<DownloadMyData href={HREF} />);
    tap();
    await screen.findByText(t.preparing);
    expect(screen.getByText(WARNING)).toBeTruthy();
    answer(exportResponse());
    await screen.findByText(t.ready);
    expect(screen.getByText(WARNING)).toBeTruthy();
    tap();
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(screen.queryByText(t.ready)).toBeNull());
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it("stays on screen when the download failed, and when LINE can't save the file", async () => {
    fetchExport.mockImplementationOnce(async () => new Response(null, { status: 401 }));
    render(<DownloadMyData href={HREF} />);
    tap();
    await screen.findByText(t.failed);
    expect(screen.getByText(WARNING)).toBeTruthy();
    cleanup();

    canShare.mockReturnValue(false);
    render(<DownloadMyData href={HREF} />);
    tap();
    await screen.findByText(t.lineCantSave);
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it("the share sheet still opens on the first press: the line adds no confirm step", async () => {
    render(<DownloadMyData href={HREF} />);
    tap();
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(fetchExport).toHaveBeenCalledTimes(1);
  });
});
