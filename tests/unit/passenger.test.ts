import { test } from "node:test";
import assert from "node:assert/strict";
import { Passenger } from "../../src/passenger.ts";
import { Elevator } from "../../src/elevator.ts";

test("passengers have distinct UUID v4 identities and retain signed floor fields", () => {
  const passenger = new Passenger(-2, 4);
  assert.match(passenger.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(passenger.id, new Passenger(-2, 4).id);
  assert.equal(passenger.startFloor, -2);
  assert.equal(passenger.targetFloor, 4);
});

test("passengers exit at their targets during waiting while their origins stay fixed", () => {
  const elevator = new Elevator(0, 0, 2);
  const first = new Passenger(0, 1);
  const second = new Passenger(0, 2);
  elevator.enqueuePickup(first);
  elevator.enqueuePickup(second);
  elevator.step(); // Boarding wait at floor 0; neither target is here.
  assert.equal(elevator.snapshot().passengerCount, 2);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().passengerCount, 2);
  elevator.step(); // Exit at floor 1, without moving.
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().passengerCount, 1);
  const transfer = new Elevator(1, 1);
  const nextTrip = new Passenger(1, 3);
  assert.notEqual(nextTrip.id, first.id);
  transfer.enqueuePickup(nextTrip);
  transfer.step();
  assert.equal(transfer.snapshot().passengerCount, 1);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
  assert.equal(first.startFloor, 0);
  assert.equal(second.startFloor, 0);
  elevator.step(); // Exit at floor 2.
  assert.equal(elevator.snapshot().currentFloor, 2);
  assert.equal(elevator.snapshot().passengerCount, 0);
});

test("an assigned passenger boards only after the elevator reaches their start floor", () => {
  const elevator = new Elevator(0, 0);
  elevator.enqueuePickup(new Passenger(1, 3));
  assert.equal(elevator.snapshot().passengerCount, 0);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().passengerCount, 0);
  elevator.step();
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3]);
});

test("boarding and unloading affect only the elevator handling the passenger", () => {
  const first = new Elevator(0, 0);
  const second = new Elevator(1, 0);
  const passenger = new Passenger(0, 2);
  first.enqueuePickup(passenger);
  second.enqueuePickup(passenger);
  second.step();
  first.step(); // Boarding wait.
  first.step();
  first.step(); // Arrive at floor 2.
  first.step(); // Automatic exit.
  assert.equal(first.snapshot().passengerCount, 0);
  assert.equal(second.snapshot().passengerCount, 1);
});

test("an elevator returns passengers left behind when it reaches capacity", () => {
  const elevator = new Elevator(0, 0, 1);
  const first = new Passenger(0, 3);
  const second = new Passenger(0, 4);
  elevator.enqueuePickup(first);
  elevator.enqueuePickup(second);

  const result = elevator.step();
  assert.deepEqual(result, new Map([
    ["0:up", { waiting: [second], retryAfterDeparture: true }],
  ]));
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3]);
});

test("all passengers sharing a destination exit during one waiting step", () => {
  const elevator = new Elevator(0, 0);
  const passengers = Array.from({ length: 7 }, () => new Passenger(0, -1));
  passengers.forEach(passenger => elevator.enqueuePickup(passenger));
  elevator.step(); // Boarding wait.
  elevator.step(); // Arrive at the basement.
  assert.equal(elevator.snapshot().passengerCount, 7);
  elevator.step(); // Everyone exits, with no movement.
  assert.equal(elevator.snapshot().currentFloor, -1);
  assert.equal(elevator.snapshot().passengerCount, 0);
  passengers.forEach(passenger => {
    assert.equal(passenger.startFloor, 0);
    assert.equal(passenger.targetFloor, -1);
  });
});

test("a passenger already at their target needs no pickup", () => {
  const elevator = new Elevator(0, 0);
  const passenger = new Passenger(0, 0);
  elevator.enqueuePickup(passenger);
  assert.equal(elevator.step(), undefined);
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.equal(elevator.snapshot().currentFloor, 0);
  assert.equal(passenger.startFloor, 0);
});

test("passenger trip endpoints stay fixed while the elevator moves and exits them", () => {
  const elevator = new Elevator(0, 0);
  const passenger = new Passenger(0, 2);
  elevator.enqueuePickup(passenger);
  elevator.step(); // Boarding wait.
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(passenger.startFloor, 0);
  assert.equal(passenger.targetFloor, 2);
  elevator.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
  elevator.step(); // Automatic exit.
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.equal(passenger.startFloor, 0);
  assert.equal(passenger.targetFloor, 2);
});
