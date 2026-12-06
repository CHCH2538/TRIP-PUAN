// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Home, Users } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabBar } from "./tab-bar";

vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));

afterEach(cleanup);

describe("TabBar badges", () => {
  it("reads a badge out with its own countLabel", () => {
    render(<TabBar items={[{ href: "/a", label: "A", icon: Home, count: 2, countLabel: "2 things for you" }]} />);
    expect(screen.getByRole("link", { name: /A.*2 things for you/ })).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("falls back to the approvals wording without a countLabel", () => {
    render(<TabBar items={[{ href: "/a", label: "A", icon: Home, count: 2 }]} />);
    expect(screen.getByRole("link", { name: /A.*2 รายการรออนุมัติ/ })).toBeTruthy();
  });

  it("shows no badge for a count of zero", () => {
    render(<TabBar items={[{ href: "/a", label: "A", icon: Users, count: 0, countLabel: "x" }]} />);
    expect(screen.getByRole("link", { name: "A" })).toBeTruthy();
  });
});
