// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings, type Strings } from ".";
import { StringsProvider } from "./client";
import { keepTogether } from "./keep-together";
import { app as thApp } from "./th/app";
import { poolLog as thPoolLog } from "./th/pool-log";
import { useLocale, useText } from "./text";

afterEach(cleanup);

function AppName() {
  return (
    <p>
      {useLocale()}:{useText("app", thApp).name}
    </p>
  );
}

describe("useText (SUC-108): a component brings its own Thai areas", () => {
  it("without a provider: the Thai area the component imported", () => {
    render(<AppName />);
    expect(screen.getByText(`th:${thApp.name}`)).toBeTruthy();
  });

  it("Thai keeps glossary terms whole, as the full catalogue did (SUC-99)", () => {
    function Probe() {
      return <pre data-testid="read">{JSON.stringify(useText("poolLog", thPoolLog))}</pre>;
    }
    render(
      <StringsProvider locale="th">
        <Probe />
      </StringsProvider>,
    );
    const sample = JSON.stringify(thPoolLog);
    expect(screen.getByTestId("read").textContent).toBe(JSON.stringify(JSON.parse(sample, (_k, v) => (typeof v === "string" ? keepTogether(v) : v))));
  });

  it("another language: the area from the catalogue the layout passed", () => {
    const english = { ...getStrings("en"), app: { ...getStrings("en").app, name: "Trip Puan EN" } } as Strings;
    render(
      <StringsProvider locale="en" strings={english}>
        <AppName />
      </StringsProvider>,
    );
    expect(screen.getByText("en:Trip Puan EN")).toBeTruthy();
  });
});

describe("useStrings in the browser (design preview only, SUC-108)", () => {
  it("Thai under the provider is joined, as useText is", async () => {
    const { useStrings } = await import("./use-strings");
    function Probe() {
      return <pre data-testid="whole">{JSON.stringify(useStrings().poolLog)}</pre>;
    }
    render(
      <StringsProvider locale="th">
        <Probe />
      </StringsProvider>,
    );
    expect(screen.getByTestId("whole").textContent).toBe(JSON.stringify(JSON.parse(JSON.stringify(thPoolLog), (_k, v) => (typeof v === "string" ? keepTogether(v) : v))));
  });
});
