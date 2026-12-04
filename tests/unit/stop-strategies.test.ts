import { test } from "node:test";
import assert from "node:assert/strict";
import { Elevator } from "../../src/elevator.ts";
import { firstRequestedFirst, nearestStopFirst, type StopRequest, type StopStrategy } from "../../src/stop-strategies.ts";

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
  }
];

cases.forEach(({ name, strategy, currentFloor, requests, expected }) => {
  test(name, () => {
    const route: StopRequest[] = [];
    for (const request of requests) {
      const index = strategy.insertionIndex?.(currentFloor, route, request) ?? route.length;
      route.splice(index, 0, request);
    }
    assert.deepEqual(route[0], expected);
  });
});

const idleCases = [["FIFO", firstRequestedFirst], ["nearest-stop", nearestStopFirst]] as const;
idleCases.forEach(([name, strategy]) => {
  test(`${name} has no next request when idle`, () => {
    const elevator = new Elevator(0, 0, 7, strategy);
    assert.equal(elevator.step(), undefined);
    assert.deepEqual(elevator.snapshot().pendingRequests, []);
  });
});

const nearestInsertionCases = [
  { floor: 1, index: 0 },
  { floor: 4, index: 1 },
  { floor: -4, index: 2 },
  { floor: 9, index: 2 },
];

for (const { floor, index } of nearestInsertionCases) {
  test(`nearest-stop inserts floor ${floor} at index ${index} on the route from 0 to 2 to 8`, () => {
    const pending: StopRequest[] = [{ kind: "destination", floor: 2 }, { kind: "destination", floor: 8 }];
    assert.equal(nearestStopFirst.insertionIndex?.(0, pending, { kind: "destination", floor }), index);
  });
}
