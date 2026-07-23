import { describe, expect, it } from "vitest";
import { matches, owningLayer } from "./SearchPanel";

// owningLayer derives a node's ECU/layer name from its path-like id so cross-variant duplicate hits
// can be told apart. matches is the case-insensitive "did the query hit this text" predicate that
// decides whether a hit's label is shown.
describe("owningLayer", () => {
  it("extracts the layer name from a layer-rooted id", () => {
    expect(owningLayer("layer:somersault_lazy/svc:do_flip/request")).toBe("somersault_lazy");
  });

  it("handles an id that is only the layer segment", () => {
    expect(owningLayer("layer:somersault_assiduous")).toBe("somersault_assiduous");
  });

  it("returns null when the id has no layer segment (e.g. the database root)", () => {
    expect(owningLayer("db:somersault_database")).toBeNull();
    expect(owningLayer("")).toBeNull();
  });
});

describe("matches", () => {
  it("is true for a case-insensitive substring hit", () => {
    expect(matches("do_forward_flips", "FLIP")).toBe(true);
    expect(matches("Session Control", "session")).toBe(true);
  });

  it("trims the query before comparing", () => {
    expect(matches("do_flip", "  flip  ")).toBe(true);
  });

  it("is false when the text does not contain the query", () => {
    expect(matches("do_flip", "headstand")).toBe(false);
  });

  it("is false for null/undefined/empty text", () => {
    expect(matches(null, "flip")).toBe(false);
    expect(matches(undefined, "flip")).toBe(false);
    expect(matches("", "flip")).toBe(false);
  });
});
