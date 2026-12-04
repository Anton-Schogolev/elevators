import { test } from "node:test";
import assert from "node:assert/strict";
import type { TravelDirection } from "../../src/hall-call.ts";
import { Elevator } from "../../src/elevator.ts";
import { Passenger } from "../../src/passenger.ts";
import { firstRequestedFirst, nearestStopFirst, type StopRequest } from "../../src/stop-strategies.ts";

class TestElevator extends Elevator {
  public override schedule(request: StopRequest, boardingDirection?: TravelDirection): void {
    super.schedule(request, boardingDirection);
  }
}

const movementCases = [
  { name: "an elevator moves one floor per step and serves floor 3 on arrival",
    start: 0, target: 3, floors: [1, 2, 3], direction: "up" },
  { name: "an elevator travels down from floor 4 to floor 1",
    start: 4, target: 1, floors: [3, 2, 1], direction: "down" },
] as const;

movementCases.forEach(({ name, start, target, floors, direction }) => {
  test(name, () => {
    const elevator = new TestElevator(0, start);
    elevator.schedule({ kind: "destination", floor: target });
    floors.forEach(floor => {
      elevator.step();
      const state = elevator.snapshot();
      assert.equal(state.currentFloor, floor);
      assert.equal(state.isWaiting, floor === target);
      assert.equal(state.direction, floor === target ? "idle" : direction);
    });
    assert.deepEqual(elevator.snapshot().pendingRequests, []);
  });
});

test("repeated button presses create only one pending stop", () => {
  const elevator = new TestElevator(0, 0);
  elevator.schedule({ kind: "destination", floor: 3 });
  elevator.schedule({ kind: "destination", floor: 3 });
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3]);
  elevator.step();
  elevator.step();
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 3);
  assert.equal(elevator.snapshot().isWaiting, true);
  elevator.step();
  assert.equal(elevator.snapshot().isWaiting, false);
  assert.deepEqual(elevator.snapshot().pendingRequests, []);
});

test("a current-floor request clears its pending stop, preserves the route, and starts waiting", () => {
  const elevator = new TestElevator(0, 0, 7, firstRequestedFirst);
  elevator.schedule({ kind: "destination", floor: 4 });
  elevator.schedule({ kind: "destination", floor: 1 });
  elevator.step();
  elevator.schedule({ kind: "destination", floor: 1 });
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

test("an elevator follows a custom strategy's insertion index", () => {
  const elevator = new TestElevator(0, 0, 7, {
    insertionIndex: () => 0,
  });
  elevator.schedule({ kind: "destination", floor: 4 });
  elevator.schedule({ kind: "destination", floor: 1 });
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().isWaiting, true);
  assert.equal(elevator.snapshot().direction, "up");
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [4]);
});

const stopStrategies = [firstRequestedFirst, nearestStopFirst];
stopStrategies.forEach(strategy => {
  test(`an elevator waits one full step at each stop with ${strategy === firstRequestedFirst ? "FIFO" : "nearest-stop"} routing`, () => {
    const elevator = new TestElevator(0, 0, 7, strategy);
    elevator.schedule({ kind: "destination", floor: 1 });
    elevator.schedule({ kind: "destination", floor: 3 });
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
    elevator.schedule({ kind: "destination", floor: 0 });
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 3);
    elevator.step();
    assert.equal(elevator.snapshot().currentFloor, 2);
  });
});

test("duplicate requests during a stop do not add another waiting step", () => {
  const elevator = new TestElevator(0, 0);
  elevator.schedule({ kind: "destination", floor: 1 });
  elevator.step();
  elevator.schedule({ kind: "destination", floor: 1 });
  elevator.schedule({ kind: "destination", floor: 1 });
  elevator.schedule({ kind: "destination", floor: 3 });
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
});

test("an elevator travels down through ground level to a bunker", () => {
  const elevator = new TestElevator(0, 1);
  elevator.schedule({ kind: "destination", floor: -2 });
  const floors = [0, -1, -2];
  floors.forEach(floor => {
    elevator.step();
    const state = elevator.snapshot();
    assert.equal(state.currentFloor, floor);
    assert.equal(state.isWaiting, floor === -2);
    assert.equal(state.direction, floor === -2 ? "idle" : "down");
  });
  assert.deepEqual(elevator.snapshot().pendingRequests, []);
});

test("opposite hall requests remain separate while repeated presses deduplicate", () => {
  const elevator = new TestElevator(0, -4);
  elevator.schedule({ kind: "pickup", floor: -2, direction: "up" });
  elevator.schedule({ kind: "pickup", floor: -2, direction: "down" });
  elevator.schedule({ kind: "pickup", floor: -2, direction: "up" });
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: -2, direction: "up" },
    { kind: "pickup", floor: -2, direction: "down" },
  ]);
});

test("a pickup fits into a later compatible route segment without changing earlier queued stops", () => {
  const elevator = new TestElevator(0, 1);
  elevator.schedule({ kind: "destination", floor: 6 });
  elevator.schedule({ kind: "destination", floor: 8 });
  elevator.schedule({ kind: "destination", floor: 0 });

  elevator.schedule({ kind: "pickup", floor: 3, direction: "down" });

  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "destination", floor: 6 },
    { kind: "destination", floor: 8 },
    { kind: "pickup", floor: 3, direction: "down" },
    { kind: "destination", floor: 0 },
  ]);
});

test("pickup service satisfies its cabin destination while cabin-only service preserves the pickup", () => {
  const pickupFirst = new TestElevator(0, 0);
  pickupFirst.schedule({ kind: "pickup", floor: 3, direction: "up" });
  pickupFirst.schedule({ kind: "destination", floor: 3 });
  pickupFirst.step();
  pickupFirst.step();
  pickupFirst.step();
  assert.equal(pickupFirst.snapshot().currentFloor, 3);
  assert.equal(pickupFirst.snapshot().pickupDirection, "up");
  assert.deepEqual(pickupFirst.snapshot().pendingRequests, []);

  const destinationFirst = new TestElevator(0, 0);
  destinationFirst.schedule({ kind: "destination", floor: 3 });
  destinationFirst.schedule({ kind: "pickup", floor: 3, direction: "up" });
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

test("the pickup is derived from the passenger's trip fields", () => {
  const elevator = new Elevator(0, 0);
  const passenger = Object.assign(new Passenger(1, 0), {
    kind: "destination",
    floor: 8,
    direction: "up" as const,
    metadata: { label: "caller-owned" },
  });
  elevator.enqueuePickup(passenger);
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: 1, direction: "down" },
  ]);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().pickupDirection, "down");
});

test("nearest-stop routing can serve floor zero and become idle", () => {
  const elevator = new TestElevator(0, 1, 7, nearestStopFirst);
  elevator.schedule({ kind: "destination", floor: 0 });
  elevator.schedule({ kind: "destination", floor: 4 });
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
  const elevator = new TestElevator(0, -3);
  elevator.schedule({ kind: "pickup", floor: -1, direction: "up" });
  const snapshot = elevator.snapshot();
  (snapshot.pendingRequests[0] as { floor: number }).floor = 8;
  (snapshot.pendingRequests[0] as { direction: TravelDirection }).direction = "down";
  (snapshot.pendingRequests as unknown[]).pop();
  assert.deepEqual(elevator.snapshot().pendingRequests, [
    { kind: "pickup", floor: -1, direction: "up" },
  ]);
});

test("pickup ETA accounts for the configured stop strategy without advancing the car", () => {
  const fifo = new Elevator(0, 0, 7, firstRequestedFirst);
  const nearest = new Elevator(0, 0, 7, nearestStopFirst);
  for (const elevator of [fifo, nearest]) elevator.enqueuePickup(new Passenger(3, 5));

  const before = fifo.snapshot();
  assert.equal(fifo.howLongToReach({ floor: 1, direction: "up" }), 7);
  assert.equal(nearest.howLongToReach({ floor: 1, direction: "up" }), 2);
  assert.deepEqual(fifo.snapshot(), before);
});

test("pickup ETA counts only the stops before a new on-route pickup", () => {
  const elevator = new Elevator(0, 0);
  elevator.enqueuePickup(new Passenger(2, 8));
  elevator.enqueuePickup(new Passenger(6, 8));

  assert.equal(elevator.howLongToReach({ floor: 4, direction: "up" }), 6);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [2, 6]);
});

test("pickup ETA combines an earlier pickup with a later cabin stop at the same floor", () => {
  const elevator = new TestElevator(0, 0, 7, firstRequestedFirst);
  elevator.enqueuePickup(new Passenger(2, 8));
  elevator.schedule({ kind: "destination", floor: 3 });
  elevator.schedule({ kind: "destination", floor: 2 });

  assert.equal(elevator.howLongToReach({ floor: 4, direction: "up" }), 7);
});

test("nearest-stop inserts a closer pickup without reordering earlier requests", () => {
  const elevator = new Elevator(0, 0, 7, nearestStopFirst);
  for (const floor of [-2, 3, 1]) elevator.enqueuePickup(new Passenger(floor, floor + 1));

  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [1, -2, 3]);
  assert.equal(elevator.howLongToReach({ floor: -2, direction: "up" }), 6);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().pickupDirection, "up");
});

test("pickup ETA counts the current wait and a separate stop for the opposite direction", () => {
  const elevator = new Elevator(0, 0);
  elevator.enqueuePickup(new Passenger(0, 2));
  assert.equal(elevator.howLongToReach({ floor: 0, direction: "up" }), 1);
  assert.equal(elevator.howLongToReach({ floor: 0, direction: "down" }), 3);
});

test("an idle car on the pickup floor estimates one boarding tick", () => {
  const elevator = new Elevator(0, 0);
  assert.equal(elevator.howLongToReach({ floor: 0, direction: "up" }), 1);
});
