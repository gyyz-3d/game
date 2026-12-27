import assert from "node:assert/strict";
import { CampusTour, tourPath, tourRequest } from "../src/runtime/tour.ts";
import catalog from "../../src/game/tour-v1.json" with { type: "json" };

const address = (suffix) => new URL("https://example.org/game/" + suffix);
Deno.test("home leaves WASM spawn and camera unchanged", () => {
  const tour = new CampusTour(catalog.landmarks, address("?lang=en"));
  tour.start({ action: () => assert.fail("unexpected game action") }, []);
  assert.equal(tour.request.origin, undefined);
  assert.equal(tourPath(tour.request.lang), "/en/tour/");
});
Deno.test("invalid fragments and conflicting languages have no origin", () => {
  for (
    const suffix of [
      "#landmark=0",
      "#zone=study",
      "#landmark=library&next=bad",
      "?lang=fr#landmark=lake",
      "?lang=en&lang=zh#landmark=lake",
    ]
  ) {
    const request = tourRequest(address(suffix), catalog.landmarks);
    assert.ok(request.invalid && !request.origin, suffix);
  }
});
