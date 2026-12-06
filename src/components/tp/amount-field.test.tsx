// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AmountField } from "./amount-field";

afterEach(cleanup);

function Harness({ start = "" }: { start?: string }) {
  const [amount, setAmount] = useState(start);
  return <AmountField label="Amount" name="amount" value={amount} onValueChange={setAmount} />;
}

const box = () => screen.getByLabelText<HTMLInputElement>("Amount");
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });

describe("AmountField", () => {
  it("is a baht box with the decimal keypad", () => {
    render(<Harness />);
    expect(box().inputMode).toBe("decimal");
    expect(screen.getByText("฿")).toBeTruthy();
  });

  it("refuses letters from a hardware keyboard", () => {
    render(<Harness />);
    type("aaa");
    expect(box().value).toBe("");
    type("12a");
    expect(box().value).toBe("12");
  });

  it("keeps thousands commas, as people type them and the server reads them", () => {
    render(<Harness />);
    type("1,250");
    expect(box().value).toBe("1,250");
  });

  it("keeps only the amount from pasted text", () => {
    render(<Harness />);
    type("฿ 1,250.50 บาท");
    expect(box().value).toBe("1,250.50");
    type("1,250.5,0");
    expect(box().value).toBe("1,250.50");
  });

  it("keeps one point and at most two decimals", () => {
    render(<Harness start="12.3" />);
    type("12.345");
    expect(box().value).toBe("12.34");
    type("12.3.");
    expect(box().value).toBe("12.3");
  });

  it("puts a 0 before a leading point", () => {
    render(<Harness />);
    type(".5");
    expect(box().value).toBe("0.5");
  });

  it("accepts Thai digits, as the server does", () => {
    render(<Harness />);
    type("๑๒๕๐");
    expect(box().value).toBe("๑๒๕๐");
  });

  it("leaves text being composed by an input method alone, and cleans it when composition ends", () => {
    render(<Harness />);
    fireEvent.compositionStart(box());
    fireEvent.input(box(), { target: { value: "1あ" }, isComposing: true });
    expect(box().value).toBe("1あ");
    fireEvent.compositionEnd(box());
    expect(box().value).toBe("1");
  });
});
