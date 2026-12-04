import { test } from "node:test";
import assert from "node:assert/strict";
import type { TravelDirection } from "../../src/hall-call.ts";
import { Elevator } from "../../src/elevator.ts";
import { firstRequestedFirst, nearestStopFirst } from "../../src/stop-strategies.ts";

const movementCases = [
  { name: "an elevator moves one floor per step and serves floor 3 on arrival",
    start: 0, target: 3, floors: [1, 2, 3], direction: "up" },
  { name: "an elevator travels down from floor 4 to floor 1",
    start: 4, target: 1, floors: [3, 2, 1], direction: "down" },
] as const;

movementCases.forEach(({ name, start, target, floors, direction }) => {
  test(name, () => {
    const elevator = new Elevator(0, start);
    elevator.requestStop(target);
    floors.forEach(floor => {
      elevator.step();
      const state = elevator.snapshot();
      assert.equal(state.currentFloor, floor);
      assert.equal(state.isWaiting, floor === target);
      assert.equal(state.direction, floor === target ? "idle" : direction);
    });
    assert.deepEqual(elevator.snapshot().pendingStops, []);
  });
});

test("repeated button presses create only one pending stop", () => {
  const elevator = new Elevator(0, 0);
  elevator.requestStop(3);
  elevator.requestStop(3);
  assert.deepEqual(elevator.snapshot().pendingStops, [3]);
  elevator.step();
  elevator.step();
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 3);
  assert.equal(elevator.snapshot().isWaiting, true);
  elevator.step();
  assert.equal(elevator.snapshot().isWaiting, false);
  assert.deepEqual(elevator.snapshot().pendingStops, []);
});

test("a current-floor request clears its pending stop, preserves the route, and starts waiting", () => {
  const elevator = new Elevator(0, 0, 7, firstRequestedFirst);
  elevator.requestStop(4);
  elevator.requestStop(1);
  elevator.step();
  elevator.requestStop(1);
  const snapshot = elevator.snapshot();
  assert.equal(snapshot.currentFloor, 1);
  assert.equal(snapshot.direction, "up");
  assert.equal(snapshot.isWaiting, true);
  assert.deepEqual(snapshot.pendingRequests, [{ kind: "destination", floor: 4 }]);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
});

test("serving a current-floor stop through a custom strategy preserves the last movement direction", () => {
  const elevator = new Elevator(0, 0, 7, {
    choose: state => state.pendingRequests.find(request => request.floor === state.currentFloor)
      ?? state.pendingRequests[0],
  });
  elevator.requestStop(4);
  elevator.requestStop(1);
  elevator.step();
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().isWaiting, true);
  assert.equal(elevator.snapshot().direction, "up");
  assert.deepEqual(elevator.snapshot().pendingStops, [4]);
});

const stopStrategies = [firstRequestedFirst, nearestStopFirst];
stopStrategies.forEach(strategy => {
  test(`an elevator waits one full step at each stop with ${strategy === firstRequestedFirst ? "FIFO" : "nearest-stop"} routing`, () => {
    const elevator = new Elevator(0, 0, 7, strategy);
    elevator.requestStop(1);
    elevator.requestStop(3);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 1);
    assert.equal(elevator.snapshot().isWaiting, true);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 1);
    assert.equal(elevator.snapshot().isWaiting, false);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 2);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 3);
    assert.equal(elevator.snapshot().isWaiting, true);
    elevator.requestStop(0);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 3);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 2);
  });
});

test("duplicate requests during a stop do not add another waiting step", () => {
  const elevator = new Elevator(0, 0);
  elevator.requestStop(1);
  elevator.step();
  elevator.requestStop(1);
  elevator.requestStop(1);
  elevator.requestStop(3);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
});

test("an elevator travels down through ground level to a bunker", () => {
  const elevator = new Elevator(0, 1);
  elevator.requestStop(-2);
  const floors = [0, -1, -2];
  floors.forEach(floor => {
    elevator.step();
    const state = elevator.snapshot();
    assert.equal(state.currentFloor, floor);
    assert.equal(state.isWaiting, floor === -2);
    assert.equal(state.direction, floor === -2 ? "idle" : "down");
  });
  assert.deepEqual(elevator.snapshot().pendingStops, []);
});

test("opposite hall requests remain separate while repeated presses deduplicate", () => {
  const elevator = new Elevator(0, -4);
  elevator.requestPickup({ floor: -2, direction: "up" });
  elevator.requestPickup({ floor: -2, direction: "down" });
  elevator.requestPickup({ floor: -2, direction: "up" });
  assert.deepEqual(elevator.snapshot().pendingStops, [-2]);
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: -2, direction: "up" },
    { kind: "pickup", floor: -2, direction: "down" },
  ]);
});

test("a pickup fits into a later compatible route segment without changing earlier queued stops", () => {
  const elevator = new Elevator(0, 1);
  elevator.requestStop(6);
  elevator.requestStop(8);
  elevator.requestStop(0);

  elevator.requestPickup({ floor: 3, direction: "down" });

  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "destination", floor: 6 },
    { kind: "destination", floor: 8 },
    { kind: "pickup", floor: 3, direction: "down" },
    { kind: "destination", floor: 0 },
  ]);
});

test("pickup service satisfies its cabin destination while cabin-only service preserves the pickup", () => {
  const pickupFirst = new Elevator(0, 0);
  pickupFirst.requestPickup({ floor: 3, direction: "up" });
  pickupFirst.requestStop(3);
  pickupFirst.step();
  pickupFirst.step();
  pickupFirst.step();
  assert.equal(pickupFirst.snapshot().currentFloor, 3);
  assert.equal(pickupFirst.snapshot().pickupDirection, "up");
  assert.deepEqual(pickupFirst.snapshot().pendingRequests, []);

  const destinationFirst = new Elevator(0, 0);
  destinationFirst.requestStop(3);
  destinationFirst.requestPickup({ floor: 3, direction: "up" });
  destinationFirst.step();
  destinationFirst.step();
  destinationFirst.step();
  assert.equal(destinationFirst.snapshot().currentFloor, 3);
  assert.equal(destinationFirst.snapshot().isWaiting, true);
  assert.equal(destinationFirst.snapshot().pickupDirection, undefined);
  assert.deepEqual(destinationFirst.snapshot().pendingRequests, [
    { kind: "pickup", floor: 3, direction: "up" },
  ]);
});

test("extra hall-call fields cannot override the internal pickup request or leak into snapshots", () => {
  const elevator = new Elevator(0, 0);
  const call = {
    kind: "destination",
    floor: 1,
    direction: "down" as const,
    metadata: { label: "caller-owned" },
  };
  elevator.requestPickup(call);
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: 1, direction: "down" },
  ]);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().pickupDirection, "down");
});

test("nearest-stop routing can serve floor zero and become idle", () => {
  const elevator = new Elevator(0, 1, 7, nearestStopFirst);
  elevator.requestStop(0);
  elevator.requestStop(4);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 0);
  assert.equal(elevator.snapshot().isWaiting, true);
  for (let step = 0; step < 5; step++) elevator.step();
  assert.equal(elevator.snapshot().direction, "idle");
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 4);
  assert.equal(elevator.snapshot().isWaiting, false);
});

test("request snapshots cannot mutate pending pickup floors, directions, or membership", () => {
  const elevator = new Elevator(0, -3);
  elevator.requestPickup({ floor: -1, direction: "up" });
  const snapshot = elevator.snapshot();
  (snapshot.pendingRequests[0] as { floor: number }).floor = 8;
  (snapshot.pendingRequests[0] as { direction: TravelDirection }).direction = "down";
  (snapshot.pendingRequests as unknown[]).pop();
  (snapshot.pendingStops as number[]).push(7);
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: -1, direction: "up" },
  ]);
  assert.deepEqual(elevator.snapshot().pendingStops, [-1]);
});

test("changing a supplied hall call cannot change the queued pickup", () => {
  const elevator = new Elevator(0, -3);
  const call: { floor: number; direction: TravelDirection } = { floor: -1, direction: "down" };
  elevator.requestPickup(call);
  call.floor = 9;
  call.direction = "up";
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: -1, direction: "down" },
  ]);
});
