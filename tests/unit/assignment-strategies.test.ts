import { test } from "node:test";
import assert from "node:assert/strict";
import type { ElevatorSnapshot } from "../../src/elevator.ts";
import type { HallCall } from "../../src/hall-call.ts";
import { directionAware, nearestIdleFirst, type AssignmentStrategy } from "../../src/assignment-strategies.ts";
import { policySnapshot } from "./helpers.ts";

const cases: {
  name: string;
  strategy: AssignmentStrategy;
  elevators: readonly ElevatorSnapshot[];
  call: HallCall;
  expected: number;
}[] = [
  {
    name: "an up call ahead prefers an up-moving car over a nearer idle car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 0, [{ kind: "destination", floor: 6 }], { direction: "up" }),
      policySnapshot(1, 2, []),
    ],
    call: { floor: 3, direction: "up" }, expected: 0,
  },
  {
    name: "a down call does not prefer an up-moving car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 0, [{ kind: "destination", floor: 6 }], { direction: "up" }),
      policySnapshot(1, 2, []),
    ],
    call: { floor: 3, direction: "down" }, expected: 1,
  },
  {
    name: "an up call behind an up-moving car prefers the idle car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 4, [{ kind: "destination", floor: 6 }], { direction: "up" }),
      policySnapshot(1, 2, []),
    ],
    call: { floor: 3, direction: "up" }, expected: 1,
  },
  {
    name: "a down call ahead at a basement prefers the down-moving car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 0, [{ kind: "destination", floor: -6 }], { direction: "down" }),
      policySnapshot(1, -2, []),
    ],
    call: { floor: -3, direction: "down" }, expected: 0,
  },
  {
    name: "an up call does not prefer a down-moving car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 0, [{ kind: "destination", floor: -6 }], { direction: "down" }),
      policySnapshot(1, -2, []),
    ],
    call: { floor: -3, direction: "up" }, expected: 1,
  },
  {
    name: "a down call behind a down-moving car prefers the idle car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, -4, [{ kind: "destination", floor: -6 }], { direction: "down" }),
      policySnapshot(1, -2, []),
    ],
    call: { floor: -3, direction: "down" }, expected: 1,
  },
  {
    name: "a waiting car is not a compatible moving car",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 2, [{ kind: "destination", floor: 6 }], { direction: "up", isWaiting: true }),
      policySnapshot(1, 0, []),
    ],
    call: { floor: 3, direction: "up" }, expected: 1,
  },
  {
    name: "a waiting car with no work is not ready idle",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, 2, [], { isWaiting: true }),
      policySnapshot(1, 0, []),
    ],
    call: { floor: 3, direction: "up" }, expected: 1,
  },
  {
    name: "all-busy fallback breaks equal distances by ID regardless of input order",
    strategy: directionAware,
    elevators: [
      policySnapshot(2, 4, [{ kind: "destination", floor: 0 }], { direction: "down" }),
      policySnapshot(0, 2, [{ kind: "destination", floor: 6 }], { direction: "up", isWaiting: true }),
    ],
    call: { floor: 3, direction: "up" }, expected: 0,
  },
  {
    name: "ready idle ties use the lowest ID regardless of input order",
    strategy: directionAware,
    elevators: [policySnapshot(1, 0, []), policySnapshot(0, 0, [])],
    call: { floor: 3, direction: "up" }, expected: 0,
  },
  {
    name: "nearest-idle-first prefers idle even when a moving car is compatible",
    strategy: nearestIdleFirst,
    elevators: [
      policySnapshot(0, 1, [{ kind: "destination", floor: 6 }], { direction: "up" }),
      policySnapshot(1, 0, []),
    ],
    call: { floor: 3, direction: "up" }, expected: 1,
  },
  {
    name: "nearest-idle-first breaks idle ties by ID regardless of input order",
    strategy: nearestIdleFirst,
    elevators: [policySnapshot(1, 4, []), policySnapshot(0, 0, [])],
    call: { floor: 2, direction: "up" }, expected: 0,
  },
  {
    name: "compatible moving cars use exact distance across large signed spans",
    strategy: directionAware,
    elevators: [
      policySnapshot(0, -2, [{ kind: "destination", floor: Number.MAX_SAFE_INTEGER }], { direction: "up" }),
      policySnapshot(1, -1, [{ kind: "destination", floor: Number.MAX_SAFE_INTEGER }], { direction: "up" }),
    ],
    call: { floor: Number.MAX_SAFE_INTEGER, direction: "up" }, expected: 1,
  },
];

cases.forEach(({ name, strategy, elevators, call, expected }) => {
  test(name, () => assert.equal(strategy.choose(elevators, call), expected));
});
