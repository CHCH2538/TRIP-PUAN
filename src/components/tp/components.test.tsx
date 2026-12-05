// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Plus } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Amount } from "./amount";
import { Banner } from "./banner";
import { Button } from "./button";
import { RadioChoices } from "./choice";
import { Field, TextAreaField } from "./field";
import { StringsProvider } from "@/strings/client";
import { Pill } from "./pill";
import { PoolHero } from "./pool-hero";
import { Section } from "./section";
import { TOAST_ANNOUNCE_DELAY, Toast } from "./toast";
import { IconButton } from "./icon-button";
import { List, ListRow } from "./list-row";
import { TopBar } from "./top-bar";
import { List, ListRow } from "./list-row";
import { TripTile } from "./trip-tile";

// Radix radio groups measure themselves; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(cleanup);

describe("Button", () => {
  it("is not clickable while busy and announces its busy label", () => {
    const onClick = vi.fn();
    render(
      <Button busy busyLabel="กำลังสร้างทริป…" onClick={onClick}>
        สร้างทริป
      </Button>,
    );
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("กำลังสร้างทริป…");
    // Still focusable, so keyboard focus is not lost while it works.
    expect(button.hasAttribute("disabled")).toBe(false);
  });

  it("clicks normally when not busy, with an empty status region ready", () => {
    const onClick = vi.fn();
    render(
      <Button busy={false} onClick={onClick}>
        สร้างทริป
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "สร้างทริป" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("Field", () => {
  it("asks a date picker for the app's language (SUC-63), and leaves text fields alone", () => {
    const { container, rerender } = render(<Field label="วันที่" type="date" />);
    expect(container.querySelector("input")!.getAttribute("lang")).toBe("th-TH");
    rerender(
      <StringsProvider locale="en">
        <Field label="Date" type="date" />
      </StringsProvider>,
    );
    expect(container.querySelector("input")!.getAttribute("lang")).toBe("en-GB");
    rerender(<Field label="ชื่อทริป" />);
    expect(container.querySelector("input")!.hasAttribute("lang")).toBe(false);
  });

  it("wires the error to the input: aria-invalid, aria-describedby, text and icon", () => {
    render(<Field label="ชื่อทริป" error="ใส่ชื่อทริป" help="เช่น โตเกียว 5 วัน" />);
    const input = screen.getByLabelText("ชื่อทริป");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const message = document.getElementById(describedBy!);
    expect(message?.textContent).toBe("ใส่ชื่อทริป");
    expect(message?.querySelector("svg")).not.toBeNull();
    // The error replaces the help while it is shown.
    expect(screen.queryByText("เช่น โตเกียว 5 วัน")).toBeNull();
  });

  it("points to the help text when there is no error", () => {
    render(<Field label="ไปที่ไหน" help="เมืองหรือประเทศ" />);
    const input = screen.getByLabelText("ไปที่ไหน");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe("เมืองหรือประเทศ");
  });

  it("the code variant is still a labelled text input with its help", () => {
    render(<Field variant="code" label="ตัวย่อ 3 ตัว" value="HND" readOnly help="ตามปลายทาง" />);
    const input = screen.getByLabelText("ตัวย่อ 3 ตัว") as HTMLInputElement;
    expect(input.value).toBe("HND");
    expect(input.className).toContain("font-display");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe("ตามปลายทาง");
  });

  it("counts characters in a textarea", () => {
    render(<TextAreaField label="เหตุผล" maxLength={200} help="แพรจะเห็นข้อความนี้" />);
    const area = screen.getByLabelText("เหตุผล");
    fireEvent.change(area, { target: { value: "รูปไม่ชัด" } });
    expect(document.getElementById(area.getAttribute("aria-describedby")!)?.textContent).toContain("9/200");
  });
});

describe("Pill", () => {
  it.each(["paid", "unpaid", "wait", "alert"] as const)("%s renders its word plus an icon", (variant) => {
    const { container } = render(<Pill variant={variant}>ต้องจ่าย ฿10,000</Pill>);
    const pill = container.firstElementChild!;
    expect(pill.textContent).toBe("ต้องจ่าย ฿10,000");
    expect(pill.querySelector("svg")).not.toBeNull();
  });
});

// formatBaht and the whole-satang check are tested in src/domain/money.test.ts.
describe("Amount", () => {
  it("renders ฿10,000 and −฿770 with a true minus", () => {
    const { container } = render(
      <>
        <Amount satang={1000000} size="lg" />
        <Amount satang={-77000} size="sm" />
      </>,
    );
    const [big, small] = Array.from(container.querySelectorAll(".tp-amt"));
    if (!big || !small) throw new Error("amounts not rendered");
    expect(big.textContent).toBe("฿10,000");
    expect(small.textContent).toBe("−฿770");
    expect(small.textContent!.charCodeAt(0)).toBe(0x2212);
    expect(big.querySelector(".tp-cur")?.textContent).toBe("฿");
  });
});

describe("PoolHero", () => {
  it("shows a signed amount with plus, or words in place of the amount with value", () => {
    const { container, rerender } = render(<PoolHero label="ยอดของฉัน" satang={108000} plus />);
    expect(container.querySelector(".tp-amt")?.textContent).toBe("+฿1,080");
    rerender(<PoolHero label="ปิดทริปแล้ว 12 เม.ย." satang={0} value="ทุกคนเหลือ ฿0" />);
    expect(container.querySelector(".tp-amt")).toBeNull();
    expect(screen.getByText("ทุกคนเหลือ ฿0")).toBeTruthy();
  });

  it("names its progress bar with the short label, not the line under it (C-24)", () => {
    render(
      <PoolHero label="กองกลาง" satang={0} progress={{ value: 67, label: "เก็บเงินเข้ากองกลาง" }} sub="เก็บแล้ว ฿40,000 จากเป้า ฿60,000" />,
    );
    expect(screen.getByRole("progressbar", { name: "เก็บเงินเข้ากองกลาง" }).getAttribute("aria-valuenow")).toBe("67");
    expect(screen.getByText("เก็บแล้ว ฿40,000 จากเป้า ฿60,000")).toBeTruthy();
  });
});

describe("RadioChoices segmented", () => {
  const tones = [
    { value: "sod", label: "สด" },
    { value: "pastel", label: "พาสเทล" },
    { value: "khem", label: "เข้ม" },
  ];

  it("is one labelled radio group of words, with no tick squares", () => {
    const onValueChange = vi.fn();
    render(<RadioChoices layout="segmented" label="โทน" value="sod" onValueChange={onValueChange} options={tones} />);
    const group = screen.getByRole("radiogroup", { name: "โทน" });
    expect(group.querySelectorAll("[aria-hidden]")).toHaveLength(0);
    expect(screen.getByRole("radio", { name: "สด" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "พาสเทล" }));
    expect(onValueChange).toHaveBeenCalledWith("pastel");
  });
});

describe("RadioChoices", () => {
  const methods = [
    { value: "transfer", label: "โอน" },
    { value: "cash", label: "เงินสด" },
  ];

  it("ties an error to the group and each radio", () => {
    render(
      <>
        <RadioChoices label="จ่ายยังไง" options={methods} describedBy="method-error" invalid />
        <p id="method-error">เลือกว่าจ่ายยังไง</p>
      </>,
    );
    const group = screen.getByRole("radiogroup", { name: "จ่ายยังไง" });
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(group.getAttribute("aria-describedby")).toBe("method-error");
    for (const radio of screen.getAllByRole("radio")) expect(radio.getAttribute("aria-describedby")).toBe("method-error");
  });

  it("keeps a controlled choice when the form is reset (React resets a form after every action)", async () => {
    const onValueChange = vi.fn();
    const group = (value: string) => (
      <form data-testid="form">
        <RadioChoices label="จ่ายยังไง" options={methods} value={value} onValueChange={onValueChange} />
      </form>
    );
    // Starts with nothing chosen, as the record sheet does; the person then picks เงินสด.
    const { rerender } = render(group(""));
    rerender(group("cash"));
    fireEvent.reset(screen.getByTestId("form"));
    expect(onValueChange).not.toHaveBeenCalled();
    await Promise.resolve();
    fireEvent.click(screen.getByRole("radio", { name: "โอน" }));
    expect(onValueChange).toHaveBeenCalledWith("transfer");
  });
});

describe("TopBar", () => {
  it("goes back with a button when given onBack", () => {
    const onBack = vi.fn();
    render(<TopBar title="สร้างทริป" onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: "ย้อนกลับ" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("prefers a link when given backHref, and has no back without either", () => {
    const { unmount } = render(<TopBar title="สร้างทริป" backHref="/" onBack={vi.fn()} />);
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/");
    expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
    unmount();
    render(<TopBar title="ทริปของฉัน" />);
    expect(screen.queryByLabelText("ย้อนกลับ")).toBeNull();
  });

  it("draws back as a solid 40px ink disc inside the 44px target, link or button (SUC-66)", () => {
    const { unmount } = render(<TopBar title="สร้างทริป" backHref="/" />);
    const link = screen.getByRole("link", { name: "ย้อนกลับ" });
    expect(link.className).toContain("size-11");
    expect(link.className).not.toContain("hover:bg-[color-mix(in_srgb,currentColor_10%");
    const disc = link.firstElementChild as HTMLElement;
    expect(disc.tagName).toBe("SPAN");
    expect(disc.className).toContain("size-10");
    expect(disc.className).toContain("bg-ink");
    expect(disc.className).toContain("text-surface");
    expect(disc.className).toContain("motion-reduce:group-active/ib:opacity-80");
    expect(disc.querySelector("svg")?.getAttribute("stroke-width")).toBe("2.5");
    unmount();
    render(<TopBar title="สร้างทริป" onBack={vi.fn()} />);
    const button = screen.getByRole("button", { name: "ย้อนกลับ" });
    expect((button.firstElementChild as HTMLElement).className).toContain("bg-ink");
  });
});

describe("IconButton", () => {
  it("stays a plain glyph with the hover tint unless asked for solid", () => {
    render(<IconButton icon={Plus} label="เพิ่ม" />);
    const button = screen.getByRole("button", { name: "เพิ่ม" });
    expect(button.className).toContain("hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)]");
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("tints the plain button while it is pressed, so a phone sees feedback (SUC-74)", () => {
    render(<IconButton icon={Plus} label="เพิ่ม" />);
    const cls = screen.getByRole("button", { name: "เพิ่ม" }).className;
    expect(cls).toContain("active:bg-[color-mix(in_srgb,currentColor_10%,transparent)]");
    expect(cls).toContain("disabled:active:bg-transparent");
  });

  it("does not darken a disabled solid disc on hover (SUC-74)", () => {
    render(<IconButton icon={Plus} label="กลับ" variant="solid" disabled />);
    const button = screen.getByRole("button", { name: "กลับ" });
    expect(button.className).toContain("[&:not(:disabled):not([aria-disabled=true]):hover>span]:bg-");
    expect((button.firstElementChild as HTMLElement).className).not.toContain("hover/ib");
  });
});

describe("ListRow", () => {
  it("shades a link row while it is pressed, and leaves a plain row alone (SUC-74)", () => {
    render(
      <List>
        <ListRow title="ค่าที่พัก" href="/x" />
        <ListRow title="ค่าอาหาร" />
      </List>,
    );
    expect(screen.getByRole("link").className).toContain("active:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]");
    expect(screen.getByText("ค่าอาหาร").closest("div")!.className).not.toContain("active:");
  });
});

describe("TripTile", () => {
  it("rests lifted on a touch screen and flattens when pressed, without motion when reduced (SUC-74)", () => {
    render(<TripTile href="/t" theme="mint" code="TYO" sticker="mount_fuji" name="โตเกียว" meta="3 คน" />);
    const cls = screen.getByRole("link").className;
    expect(cls).toContain("pointer-coarse:not-active:-translate-y-0.5");
    expect(cls).toContain("pointer-coarse:not-active:shadow-hard");
    expect(cls).toContain("active:translate-0");
    expect(cls).toContain("motion-reduce:transition-none");
  });
});

describe("ListRow", () => {
  // SUC-73: a row that opens something shows it, so every linked row gets the chevron unless told not to.
  const chevrons = (el: HTMLElement) => el.querySelectorAll("svg.lucide-chevron-right").length;

  it("draws the chevron on a linked row by default", () => {
    render(<List><ListRow href="/trips/t1/settlement/x1" title="จ่ายให้บีม" /></List>);
    expect(chevrons(screen.getByRole("link", { name: "จ่ายให้บีม" }))).toBe(1);
  });

  it("leaves a plain row without one, and chevron={false} turns it off on a link", () => {
    const { container } = render(
      <List>
        <ListRow title="แค่ข้อความ" />
        <ListRow href="/x" title="ไม่ต้องมีลูกศร" chevron={false} />
      </List>,
    );
    expect(chevrons(container)).toBe(0);
  });
});

describe("Banner", () => {
  it("is a status region by default", () => {
    render(<Banner variant="info" title="สลิปรอคนถือเงินตรวจ" body="ไม่ต้องจ่ายซ้ำ" />);
    expect(screen.getByRole("status").textContent).toBe("สลิปรอคนถือเงินตรวจไม่ต้องจ่ายซ้ำ");
  });

  it("with href, the whole Banner is one link and not a live region", () => {
    render(<Banner variant="info" href="/trips/t1/members#holder-request" title="ต้นขอให้คุณเป็นคนถือเงิน" body="ดูคำขอ" />);
    const link = screen.getByRole("link", { name: "ต้นขอให้คุณเป็นคนถือเงินดูคำขอ" });
    expect(link.getAttribute("href")).toBe("/trips/t1/members#holder-request");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("Section", () => {
  it("names its head link by its words, not its icon", () => {
    render(<Section title="รอบเก็บเงิน" link={{ href: "/new", label: "เก็บเงินรอบใหม่", icon: Plus, named: true }} />);
    const link = screen.getByRole("link", { name: "เก็บเงินรอบใหม่" });
    expect(link.getAttribute("href")).toBe("/new");
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("adds its title to the link's name for screen readers, so two ดูทั้งหมด links differ (C-19)", () => {
    render(
      <>
        <Section title="บันทึกกองกลาง" link={{ href: "/pool-log", label: "ดูทั้งหมด" }} />
        <Section title="กำหนดการ" link={{ href: "/itinerary", label: "ดูทั้งหมด" }} />
      </>,
    );
    expect(screen.getByRole("link", { name: "ดูทั้งหมด บันทึกกองกลาง" }).getAttribute("href")).toBe("/pool-log");
    expect(screen.getByRole("link", { name: "ดูทั้งหมด กำหนดการ" }).getAttribute("href")).toBe("/itinerary");
    // On screen it still reads ดูทั้งหมด: the title part is visually hidden.
    expect(screen.getByRole("link", { name: "ดูทั้งหมด กำหนดการ" }).querySelector(".sr-only")?.textContent).toBe("กำหนดการ");
  });

  it("sets its title in the 17px section style", () => {
    render(<Section title="บันทึกกองกลาง" />);
    expect(screen.getByRole("heading", { level: 2 }).className).toContain("text-section");
  });
});

describe("Toast", () => {
  it("aboveTabBar fixes the region clear of the tab bar and the safe area", () => {
    render(<Toast message="ลบเก็บเงินรอบที่ 2 แล้ว" aboveTabBar />);
    const region = screen.getByRole("status");
    expect(region.className).toContain("fixed");
    expect(region.className).toContain("bottom-[calc(var(--tab-bar-gap)*2+var(--tab-bar-height)+env(safe-area-inset-bottom))]");
  });

  it("atBottom sits 24px above the bottom edge and the safe area", () => {
    render(<Toast message="บันทึกแล้ว" atBottom />);
    expect(screen.getByRole("status").className).toContain("bottom-[calc(24px+env(safe-area-inset-bottom))]");
  });

  it("sits at the bottom, clear of the home indicator, by default (A-30)", () => {
    render(<Toast message="บันทึกแล้ว" />);
    const region = screen.getByRole("status");
    expect(region.className).toContain("fixed");
    expect(region.className).toContain("bottom-[calc(24px+env(safe-area-inset-bottom))]");
    expect(region.className).not.toContain("bottom-6");
  });

  it("lets taps through to what is under it: neither the region nor the capsule takes a tap (SUC-75)", () => {
    vi.useFakeTimers();
    try {
      render(<Toast message="ลบทริปแล้ว" />);
      act(() => vi.advanceTimersByTime(TOAST_ANNOUNCE_DELAY));
      const region = screen.getByRole("status");
      expect(region.className).toContain("pointer-events-none");
      // Every element inside inherits none: none of them turns taps back on.
      for (const el of region.querySelectorAll("*")) expect(el.getAttribute("class") ?? "").not.toContain("pointer-events-auto");
      expect(region.textContent).toBe("ลบทริปแล้ว");
    } finally {
      vi.useRealTimers();
    }
  });

  it("atBottom={false} leaves the position to className (inside a sheet)", () => {
    render(<Toast message="บันทึกแล้ว" atBottom={false} className="absolute bottom-full" />);
    const region = screen.getByRole("status");
    expect(region.className).not.toContain("fixed");
    expect(region.className).toContain("absolute bottom-full");
  });

  it("mounts its polite live region empty and puts a message that came with the page in after mount (C-6)", () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      render(<Toast message="ลบเก็บเงินรอบที่ 2 แล้ว" onDismiss={onDismiss} />);
      const region = screen.getByRole("status");
      expect(region.getAttribute("aria-live")).toBe("polite");
      expect(region.getAttribute("aria-atomic")).toBe("true");
      // Present at mount, the words would never be announced.
      expect(region.textContent).toBe("");

      act(() => vi.advanceTimersByTime(TOAST_ANNOUNCE_DELAY));
      expect(region.textContent).toBe("ลบเก็บเงินรอบที่ 2 แล้ว");
      // The same region, so the change is announced; then it leaves after 3 seconds.
      expect(screen.getByRole("status")).toBe(region);
      act(() => vi.advanceTimersByTime(3000));
      expect(onDismiss).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
