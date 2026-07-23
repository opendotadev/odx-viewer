import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TreeView } from "./TreeView";
import type { TreeNode } from "../api";

/** A childless leaf TreeNode (children are inlined here, so no fetch is needed). */
function leaf(i: number): TreeNode {
  return {
    id: `layer:ecu/svc:s${i}`,
    type: "SERVICE",
    name: `service_${i}`,
    label: null,
    attributes: {},
    children: [],
    hasChildren: false,
    truncated: false,
  };
}

/** A root whose children are all inlined, so the tree renders them without a network fetch. */
function rootWith(childCount: number): TreeNode {
  return {
    id: "db:root",
    type: "DATABASE",
    name: "root",
    label: null,
    attributes: {},
    children: Array.from({ length: childCount }, (_, i) => leaf(i)),
    hasChildren: true,
    truncated: false,
  };
}

const noop = () => {};

describe("TreeView pagination of very large levels", () => {
  it("renders every child when the level is below the threshold", () => {
    render(
      <TreeView node={rootWith(50)} selectedId={null} onSelect={noop} />,
    );
    // The root auto-expands (depth < 1); all 50 children show, no "Show more".
    expect(screen.getAllByText(/^service_\d+$/)).toHaveLength(50);
    expect(screen.queryByRole("button", { name: /show .* more/i })).toBeNull();
  });

  it("windows a level past the threshold and grows it on 'Show more'", () => {
    const total = 450; // > PAGE_THRESHOLD (200), so it paginates in WINDOW(=200) chunks.
    render(
      <TreeView node={rootWith(total)} selectedId={null} onSelect={noop} />,
    );
    // First page: 200 rows + a "Show more" control reporting the remainder.
    expect(screen.getAllByText(/^service_\d+$/)).toHaveLength(200);
    const more = screen.getByRole("button", { name: /show .* more/i });
    expect(more).toHaveTextContent("250 hidden");

    fireEvent.click(more);
    // Second page: 400 rows now shown, 50 still hidden.
    expect(screen.getAllByText(/^service_\d+$/)).toHaveLength(400);
    expect(screen.getByRole("button", { name: /show .* more/i })).toHaveTextContent("50 hidden");

    fireEvent.click(screen.getByRole("button", { name: /show .* more/i }));
    // All shown; the control is gone.
    expect(screen.getAllByText(/^service_\d+$/)).toHaveLength(total);
    expect(screen.queryByRole("button", { name: /show .* more/i })).toBeNull();
  });

  it("reveals a target hidden past the first window by growing it", () => {
    // Reveal child #420, which lives well past the first 200-row page.
    render(
      <TreeView
        node={rootWith(450)}
        selectedId={null}
        onSelect={noop}
        revealId="layer:ecu/svc:s420"
      />,
    );
    // The auto-grow effect expands the window so the target row is in the DOM.
    const group = screen.getByRole("tree");
    expect(within(group).getByText("service_420")).toBeInTheDocument();
  });
});
