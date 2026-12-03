import { randomUUID } from "node:crypto";

export class Passenger {
  readonly id: string;
  readonly startFloor: number;
  readonly targetFloor: number;

  constructor(startFloor: number, targetFloor: number) {
    this.id = randomUUID();
    this.startFloor = startFloor;
    this.targetFloor = targetFloor;
  }
}
