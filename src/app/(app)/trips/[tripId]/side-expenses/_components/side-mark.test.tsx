// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SideNote } from "./side-mark";

afterEach(cleanup);

describe("SideNote", () => {
  it("is a note with a left rule, not a boxed outline (SUC-74)", () => {
    const { container } = render(<SideNote />);
    const note = container.firstElementChild as HTMLElement;
    expect(note.className).toContain("border-l-4");
    expect(note.className).not.toMatch(/border-2|border-dashed/);
  });
});
