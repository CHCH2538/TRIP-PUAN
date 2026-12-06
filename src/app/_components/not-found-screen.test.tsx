// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import NotFound from "@/app/not-found";
import TripNotFound from "@/app/(app)/trips/[tripId]/not-found";

const t = getStrings().errors;

afterEach(cleanup);

describe("not found (S19)", () => {
  it("a bad link: Thai title and body, one way out to ทริปของฉัน", async () => {
    render(await NotFound());
    expect(screen.getByRole("heading", { level: 1, name: t.notFound.title })).toBeTruthy();
    expect(screen.getByText(t.notFound.body)).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe(t.toMyTrips);
    expect(links[0]!.getAttribute("href")).toBe("/");
  });

  it("inside a Trip: covers a non-Member and a deleted page, and names no Trip", async () => {
    render(await TripNotFound());
    expect(screen.getByRole("heading", { level: 1, name: t.tripNotFound.title })).toBeTruthy();
    expect(screen.getByText(t.tripNotFound.body)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.toMyTrips }).getAttribute("href")).toBe("/");
  });

  it("has no English the user can see", async () => {
    const { container } = render(
      <>
        {await NotFound()}
        {await TripNotFound()}
      </>,
    );
    expect(container.textContent).not.toMatch(/[A-Za-z]{3,}/);
  });
});
