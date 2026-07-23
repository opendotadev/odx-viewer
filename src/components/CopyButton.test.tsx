import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./CopyButton";

// One light component test: CopyButton renders its label, writes the value to the clipboard on click,
// and flips to a transient "copied" state. The clipboard API is stubbed (jsdom has none by default).
describe("CopyButton", () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("renders the given label", () => {
    render(<CopyButton value="BA 12 03" label="copy hex" />);
    expect(screen.getByRole("button", { name: /copy/i })).toHaveTextContent("copy hex");
  });

  it("writes the value to the clipboard and shows a copied state on click", async () => {
    render(<CopyButton value="BA 12 03" />);
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("BA 12 03");
    await waitFor(() => expect(btn).toHaveTextContent("copied"));
  });
});
