/** One frame of player (or AI) control intent, normalised to -1..1. */
export interface FlightInput {
  /** -1..1, positive climbs. */
  pitch: number;
  /** -1..1, positive turns right. */
  turn: number;
  throttle: -1 | 0 | 1;
  lookX: number;
  lookY: number;
  gun: boolean;
  /** True only on the frame the button is pressed. */
  missile: boolean;
  /** True only on the frame the button is pressed. */
  flare: boolean;
}

export const NEUTRAL_INPUT: FlightInput = Object.freeze({
  pitch: 0,
  turn: 0,
  throttle: 0,
  lookX: 0,
  lookY: 0,
  gun: false,
  missile: false,
  flare: false,
}) as FlightInput;
