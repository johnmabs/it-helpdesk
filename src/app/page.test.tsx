import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import HomePage from "./page";

describe("HomePage", () => {
  it("displays the application title", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "IT Helpdesk",
      }),
    ).toBeInTheDocument();
  });

  it("displays the application description", () => {
    render(<HomePage />);

    expect(
      screen.getByText(
        "Plateforme de gestion des demandes de support informatique.",
      ),
    ).toBeInTheDocument();
  });
});
