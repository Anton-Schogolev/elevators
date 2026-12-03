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
  elevator.board(first);
  elevator.board(second);
  elevator.step(); // Boarding wait at floor 0; neither target is here.
  assert.equal(elevator.snapshot().passengerCount, 2);
  assert.equal(elevator.step()?.floor, 1);
  assert.equal(elevator.snapshot().passengerCount, 2);
  elevator.step(); // Exit at floor 1, without moving.
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().passengerCount, 1);
  const transfer = new Elevator(1, 1);
  assert.throws(() => transfer.board(first), RangeError); // Its origin is still 0.
  const nextTrip = new Passenger(1, 3);
  assert.notEqual(nextTrip.id, first.id);
  assert.equal(transfer.board(nextTrip), true);
  const atOrigin = new Elevator(2, 0);
  assert.equal(atOrigin.board(first), true); // Automatic exit released membership.
  assert.equal(elevator.step()?.floor, 2);
  assert.equal(first.startFloor, 0);
  assert.equal(second.startFloor, 0);
  elevator.step(); // Exit at floor 2.
  assert.equal(elevator.snapshot().currentFloor, 2);
  assert.equal(elevator.snapshot().passengerCount, 0);
});

test("boarding requires the passenger's start floor", () => {
  const elevator = new Elevator(0, 0);
  const elsewhere = new Passenger(1, 3);
  const before = elevator.snapshot();
  assert.throws(() => elevator.board(elsewhere), RangeError);
  assert.deepEqual(elevator.snapshot(), before);
  assert.equal(elsewhere.startFloor, 1);
});

test("automatic exit releases exclusive boarding for another car at the same origin", () => {
  const first = new Elevator(0, 0);
  const second = new Elevator(1, 0);
  const passenger = new Passenger(0, 2);
  assert.equal(first.board(passenger), true);
  const aboard = first.snapshot();
  assert.equal(first.board(passenger), false);
  assert.deepEqual(first.snapshot(), aboard);
  const before = second.snapshot();
  assert.equal(second.board(passenger), false);
  assert.deepEqual(second.snapshot(), before);
  first.step(); // Boarding wait.
  first.step();
  first.step(); // Arrive at floor 2.
  first.step(); // Automatic exit.
  assert.equal(passenger.startFloor, 0);
  assert.equal(passenger.targetFloor, 2);
  assert.equal(second.board(passenger), true);
  assert.equal(first.snapshot().passengerCount, 0);
  assert.equal(second.snapshot().passengerCount, 1);
});

test("all passengers sharing a destination exit during one waiting step", () => {
  const elevator = new Elevator(0, 0);
  const passengers = Array.from({ length: 7 }, () => new Passenger(0, -1));
  for (const passenger of passengers) elevator.board(passenger);
  elevator.step(); // Boarding wait.
  elevator.step(); // Arrive at the basement.
  assert.equal(elevator.snapshot().passengerCount, 7);
  elevator.step(); // Everyone exits, with no movement.
  assert.equal(elevator.snapshot().currentFloor, -1);
  assert.equal(elevator.snapshot().passengerCount, 0);
  const atOrigin = new Elevator(1, 0);
  for (const passenger of passengers) {
    assert.equal(passenger.startFloor, 0);
    assert.equal(passenger.targetFloor, -1);
    assert.equal(atOrigin.board(passenger), true); // Every membership was released.
  }
  assert.equal(atOrigin.snapshot().passengerCount, 7);
});

test("a passenger already at their target exits on the boarding wait", () => {
  const elevator = new Elevator(0, 0);
  const passenger = new Passenger(0, 0);
  assert.equal(elevator.board(passenger), true);
  elevator.step();
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.equal(elevator.snapshot().currentFloor, 0);
  assert.equal(passenger.startFloor, 0);
});

test("passenger trip endpoints stay fixed while the elevator moves and exits them", () => {
  const elevator = new Elevator(0, 0);
  const passenger = new Passenger(0, 2);
  assert.equal(elevator.board(passenger), true);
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
