import { Quat, Vec3 } from '../../core/math64'
import { lookRotation } from '../../game/camera/look'
import { clampSpringArm, desiredThirdPerson } from '../../world/entity/SpringArm'
import {
  EYE_HEIGHT,
  facing,
  plantOnSurface,
  pointBlocked,
  radialUp,
  stepWalk,
  yawToward,
  type BlockVolume,
} from '../../world/entity/Walker'

/** 着陆后的步行。松开按键就停，相机跟着脚，不跟着自由飞行。 */
export class OnFoot {
  active = false
  firstPerson = true
  feet = new Vec3()
  yaw = 0
  pitch = 0
  up = new Vec3(0, 1, 0)
  interior = false
  cameraPos = new Vec3()
  cameraRot = new Quat()

  enter(feet: Vec3, yaw: number): void {
    this.active = true
    this.feet = feet.clone()
    this.yaw = yaw
    this.pitch = Math.min(0.4, Math.max(-0.6, this.pitch))
  }

  enterLooking(eye: Vec3, forward: Vec3, planet: Vec3, heightAt: (dir: Vec3) => number): void {
    const planted = plantOnSurface(eye, planet, heightAt)
    const up = radialUp(planted, planet)
    this.enter(planted, yawToward(up, forward))
    this.up = up
  }

  exit(): void {
    this.active = false
  }

  applyLook(dx: number, dy: number): void {
    this.yaw -= dx * 0.0022
    this.pitch = Math.min(1.15, Math.max(-1.15, this.pitch - dy * 0.0022))
  }

  step(
    dt: number,
    wishRight: number,
    wishForward: number,
    planet: Vec3,
    heightAt: (dir: Vec3) => number,
    volumes: readonly BlockVolume[],
    interior: boolean,
    surfaceRadius = 0,
  ): void {
    this.feet = stepWalk(this.feet, this.yaw, wishRight, wishForward, dt, planet, heightAt, volumes, surfaceRadius)
    this.up = radialUp(this.feet, planet)
    this.interior = interior
    this.frameCamera(planet, heightAt, volumes, surfaceRadius)
  }

  /** 只按当前脚和朝向摆相机，不改脚的位置。回放用这条，避免再被贴地抬出来。 */
  frameCamera(
    planet: Vec3,
    heightAt: (dir: Vec3) => number,
    volumes: readonly BlockVolume[],
    surfaceRadius = 0,
  ): void {
    const face = facing(this.up, this.yaw)
    const head = this.feet.add(this.up.scale(EYE_HEIGHT))
    const look = face.forward.scale(Math.cos(this.pitch)).add(this.up.scale(Math.sin(this.pitch)))
    if (this.firstPerson || this.interior) {
      this.cameraPos = head
      this.cameraRot = lookRotation(this.up, look)
      return
    }
    const desired = desiredThirdPerson(this.feet, this.up, look.scale(-1))
    this.cameraPos = clampSpringArm(head, desired, planet, heightAt, (point) => pointBlocked(point, volumes), 0.25, surfaceRadius)
    this.cameraRot = lookRotation(this.up, head.add(look.scale(6)).sub(this.cameraPos))
  }
}
