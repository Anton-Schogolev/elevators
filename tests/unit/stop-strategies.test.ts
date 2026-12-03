import { test } from "node:test";
import assert from "node:assert/strict";
import { firstRequestedFirst, nearestStopFirst, type StopRequest, type StopStrategy } from "../../src/stop-strategies.ts";
import { policySnapshot } from "./helpers.ts";

const cases: {
  name: string;
  strategy: StopStrategy;
  currentFloor: number;
  requests: readonly StopRequest[];
  expected: StopRequest | undefined;
}[] = [
  {
    name: "FIFO selects the first cabin destination rather than the nearest",
    strategy: firstRequestedFirst, currentFloor: 0,
    requests: [{ kind: "destination", floor: 4 }, { kind: "destination", floor: 1 }],
    expected: { kind: "destination", floor: 4 },
  },
  {
    name: "nearest-stop selects the nearest cabin destination",
    strategy: nearestStopFirst, currentFloor: 0,
    requests: [{ kind: "destination", floor: 4 }, { kind: "destination", floor: 1 }],
    expected: { kind: "destination", floor: 1 },
  },
  {
    name: "FIFO preserves pickup direction while selecting the first request",
    strategy: firstRequestedFirst, currentFloor: 0,
    requests: [
      { kind: "pickup", floor: 3, direction: "up" },
      { kind: "pickup", floor: 1, direction: "down" },
    ],
    expected: { kind: "pickup", floor: 3, direction: "up" },
  },
  {
    name: "nearest-stop preserves pickup direction while selecting the nearest request",
    strategy: nearestStopFirst, currentFloor: 0,
    requests: [
      { kind: "pickup", floor: 3, direction: "up" },
      { kind: "pickup", floor: 1, direction: "down" },
    ],
    expected: { kind: "pickup", floor: 1, direction: "down" },
  },
  {
    name: "nearest-stop resolves equal distances in insertion order",
    strategy: nearestStopFirst, currentFloor: 2,
    requests: [{ kind: "destination", floor: 4 }, { kind: "destination", floor: 0 }],
    expected: { kind: "destination", floor: 4 },
  },
  {
    name: "floor zero is a valid nearest stop",
    strategy: nearestStopFirst, currentFloor: 1,
    requests: [{ kind: "destination", floor: 0 }, { kind: "destination", floor: 4 }],
    expected: { kind: "destination", floor: 0 },
  },
  {
    name: "nearest-stop compares large signed floor spans exactly",
    strategy: nearestStopFirst, currentFloor: Number.MAX_SAFE_INTEGER,
    requests: [{ kind: "destination", floor: -2 }, { kind: "destination", floor: -1 }],
    expected: { kind: "destination", floor: -1 },
  },
];

cases.forEach(({ name, strategy, currentFloor, requests, expected }) => {
  test(name, () => {
    const snapshot = policySnapshot(0, currentFloor, requests);
    assert.deepEqual(strategy.choose(snapshot), expected);
  });
});

const idleCases = [["FIFO", firstRequestedFirst], ["nearest-stop", nearestStopFirst]] as const;
idleCases.forEach(([name, strategy]) => {
  test(`${name} has no next request when idle`, () => {
    assert.equal(strategy.choose(policySnapshot(0, 0, [])), undefined);
  });
});
