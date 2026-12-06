// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { en } from "@/strings/en";
import { StringsProvider } from "@/strings/client";
import { DueHelp } from "./due-help";

afterEach(cleanup);

describe("DueHelp (SUC-30)", () => {
  it("writes the chosen date in Thai, with the Buddhist-era year, by default", () => {
    render(<DueHelp date="2027-04-03" help="help" />);
    expect(screen.getByText("3 เม.ย. 2570")).toBeTruthy();
  });

  it("writes it in English, with the Gregorian year, for an English reader", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <DueHelp date="2027-04-03" help="help" />
      </StringsProvider>,
    );
    expect(screen.getByText("3 Apr 2027")).toBeTruthy();
  });
});
