import { Vector3 } from 'three';
import { steerToward } from '../../game/ai';
import { forwardOf, type FlightState } from '../../game/flight';

const RAD_PER_PX = 0.0025;
const MAX_PITCH = Math.PI / 3;

/**
 * PC mouse flight: mouse movement moves a virtual aim direction and the aircraft steers toward it.
 * Losing the pointer lock zeroes the input and recentres the aim on the nose (Review Focus 4).
 */
export class MouseFlight {
  private yaw = 0;
  private pitch = 0;
  private pendingYaw = 0;
  private pendingPitch = 0;
  private needsReset = true;
  private locked = false;

  get aimPitch(): number {
    return this.pitch;
  }

  onMove(dx: number, dy: number): void {
    if (!this.locked) return;
    this.pendingYaw -= dx * RAD_PER_PX;
    this.pendingPitch -= dy * RAD_PER_PX;
  }

  reset(): void {
    this.needsReset = true;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
  }

  setLocked(locked: boolean): void {
    if (!locked || !this.locked) this.reset();
    this.locked = locked;
  }

  steer(state: FlightState): { pitch: number; turn: number } {
    if (!this.locked) return { pitch: 0, turn: 0 };
    const fwd = forwardOf(state);
    if (this.needsReset) {
      this.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
      this.needsReset = false;
    }
    this.yaw += this.pendingYaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + this.pendingPitch));
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    const cp = Math.cos(this.pitch);
    const aim = new Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    const body = { id: 0, pos: state.position, forward: fwd, speed: state.speed };
    return steerToward(body, state.position.clone().addScaledVector(aim, 1000));
  }
}
