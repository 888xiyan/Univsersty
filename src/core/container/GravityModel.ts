export type GravityModel =
  | { type: 'zero' }
  | { type: 'planar' }
  | { type: 'spherical' }

export const GRAVITY_ZERO: GravityModel = { type: 'zero' }
export const GRAVITY_PLANAR: GravityModel = { type: 'planar' }
export const GRAVITY_SPHERICAL: GravityModel = { type: 'spherical' }
