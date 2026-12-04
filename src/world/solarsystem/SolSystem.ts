import { SpaceContainer } from '../../core/container/SpaceContainer'
import { Vec3 } from '../../core/math64'
import { CelestialBody } from '../celestial/CelestialBody'
import { createIoBody } from '../io/createIo'
import { keplerPosition, type KeplerElements } from './OrbitAnalytic'

/** 白膜太阳系锚在 Sector (0,0,0) 中心，轨道半径是可玩缩比。 */
export const SOL_ANCHOR = new Vec3(5_000_000, 5_000_000, 5_000_000)

export interface SolBody {
  id: string
  body: CelestialBody
  orbit: KeplerElements | null
  color: number
  influence: number
  loadRadius: number
}

export interface SolSystem {
  universe: SpaceContainer
  root: SpaceContainer
  bodies: SolBody[]
  byId: Map<string, SolBody>
}

export function createSolSystem(): SolSystem {
  const universe = new SpaceContainer('宇宙')
  universe.infinite = true
  const root = new SpaceContainer('太阳系')
  root.boundingRadius = 8_000_000
  root.localPos.copy(SOL_ANCHOR)
  universe.addChild(root)

  const sun = body('太阳', 18_000, 40, 1, 'NATURAL')
  const earth = body('地球', 4_500, 90, 2, 'NATURAL')
  const moon = body('月球', 1_600, 50, 3, 'NATURAL')
  const mars = body('火星', 3_000, 140, 4, 'NATURAL')
  const jupiter = body('木星', 16_000, 180, 5, 'NATURAL')
  const io = createIoBody()

  const bodies: SolBody[] = [
    entry('sun', sun, null, 0xf2c14e, 40_000, root),
    entry('earth', earth, orbit(900_000, 0.016, 0.01, 0.2, 0, 0.4, 0.000015), 0x4c7fd0, 28_000, root),
    entry('moon', moon, orbit(36_000, 0.04, 0.09, 0.4, 0.2, 1.1, 0.0002), 0xb7b1a8, 12_000, earth),
    entry('mars', mars, orbit(2_200_000, 0.09, 0.03, 1.2, 0.4, 2.1, 0.000012), 0xc2654a, 22_000, root),
    entry('jupiter', jupiter, orbit(1_500_000, 0.05, 0.02, 2.4, 0.3, 0.8, 0.00001), 0xd4b483, 48_000, root),
    entry('io', io, orbit(72_000, 0.004, 0.008, 0.6, 0.1, 0.3, 0.00018), 0xc9893a, 22_000, jupiter),
  ]
  const byId = new Map(bodies.map((item) => [item.id, item]))
  return { universe, root, bodies, byId }
}

export function placeOrbits(system: SolSystem, time: number): void {
  for (const entry of system.bodies) {
    if (!entry.orbit) entry.body.localPos.set(0, 0, 0)
    else entry.body.localPos.copy(keplerPosition(entry.orbit, time))
  }
}

export function parentChain(node: SpaceContainer | null): string[] {
  const names: string[] = []
  let current = node
  while (current) {
    names.push(current.name)
    current = current.parent
  }
  return names.reverse()
}

function body(name: string, radius: number, heightScale: number, seed: number, bodyKind: 'NATURAL' | 'ARTIFICIAL'): CelestialBody {
  return new CelestialBody({ name, radius, heightScale, seed, bodyKind })
}

function entry(
  id: string,
  celestial: CelestialBody,
  orbit: KeplerElements | null,
  color: number,
  influence: number,
  parent: SpaceContainer,
): SolBody {
  celestial.boundingRadius = influence
  parent.addChild(celestial)
  return { id, body: celestial, orbit, color, influence, loadRadius: 4_000_000 }
}

function orbit(
  semiMajor: number,
  eccentricity: number,
  inclination: number,
  ascendingNode: number,
  argPeriapsis: number,
  meanAnomaly0: number,
  meanMotion: number,
): KeplerElements {
  return {
    semiMajor,
    eccentricity,
    inclination,
    ascendingNode,
    argPeriapsis,
    meanAnomaly0,
    epoch: 0,
    meanMotion,
  }
}
