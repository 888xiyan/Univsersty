import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  FogExp2,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  SphereGeometry,
} from 'three'
import type { SpaceContainer } from '../../core/container/SpaceContainer'
import { updateTransforms } from '../../core/container/TransformTree'
import { Quat, Vec3 } from '../../core/math64'
import { CelestialRenderer } from '../../render/CelestialRenderer'
import { createWhiteboxMesh } from '../../render/WhiteboxMesh'
import { CelestialBody } from '../../world/celestial/CelestialBody'
import { IO_DEFAULTS, createIoBody } from '../../world/io/createIo'
import { generateOre, type OreDeposit } from '../../world/io/ores'
import { outlineBlocks, outlineBounds, parseBlueprint, type Blueprint } from '../../voxel/Blueprint'
import { ESCAPE_POD_BLUEPRINT, MOTHERSHIP_BLUEPRINT, SCOUT_BLUEPRINT } from '../../voxel/blueprints/ioShips'
import { createView } from '../../demos/shared/view'
import { banner, mountDemo } from '../../demos/shared/mount'
import { fmt, fmtVec } from '../../demos/shared/format'
import { PointerInput } from '../../demos/shared/input'
import { startLoop } from '../../demos/shared/loop'
import { orientationFromUpForward } from '../../demos/shared/orientation'
import { IoBuilding } from './building'
import { OnFoot } from './onFoot'
import { plotVolume, shipVolume } from './volumes'
import { FeedbackPanel, installConsoleTrace } from '../../app/feedback/FeedbackPanel'
import { VisualTelemetryHUD } from '../../app/feedback/VisualTelemetryHUD'
import { ProtagonistLogPanel } from '../../app/feedback/ProtagonistLogPanel'
import {
  downloadProtagonistSession,
  loadProtagonistSession,
  ProtagonistSessionLog,
  saveProtagonistSession,
  type ProtagonistMeta,
  type ProtagonistSample,
} from '../../app/feedback/ProtagonistSessionLog'
import { parseProtagonistQuery } from '../../app/feedback/protagonistQuery'
import { applyReplayPose, poseAt } from './replayProtagonist'
import { parseVisualBenchConfig } from '../../visual/visualBenchConfig'
import { VisualBenchRunner } from '../../visual/VisualBenchRunner'
import { downloadBenchArtifacts } from '../../visual/exportBenchReport'
import { readMaterialStrategy } from '../../visual/materialStrategy'
import { StoryEngine, type StoryLine } from '../../narrative/StoryEngine'
import { StoryModePanel } from '../../narrative/StoryModePanel'
import { restoreRegistry } from '../../narrative/storyBindings'
import { SANDBOX_KEY, unpackSandbox } from '../../voxel/sandboxPackage'
import { AudioBus } from '../../audio/AudioBus'
import { mountAudioSettings } from '../../audio/AudioSettings'
import { OPENING_KEY, readStageSettings } from '../../app/stageSettings'
import { createJupiterDisc, JUPITER_DIR } from './sky'
import { clearIoSave, loadProgress, manifestKey, readManifest, repairFromCollected, saveProgress, writeManifest } from '../../app/SaveManager'
import { normalizeLoadout } from '../../app/boot/LoadoutState'
import { lookRotation, orientOnSurface } from '../../game/camera/look'
import { EYE_HEIGHT, facing, hollowInterior, radialUp, yawToward } from '../../world/entity/Walker'
import type { BlockVolume } from '../../world/entity/Walker'

const PLANET_OFFSET = new Vec3(1e8, 0, 0)
const LANDING = new Vec3(0, 0, 1)

interface ShipAnchor {
  id: string
  body: CelestialBody
  mesh: Mesh
  blocks: ReadonlySet<string>
  center: Vec3
  bounds: { min: [number, number, number]; max: [number, number, number] }
  direction: Vec3
  halfY: number
  hover: number
  blueprint: Blueprint
}

interface OreAnchor {
  mesh: Mesh
  deposit: OreDeposit
  direction: Vec3
  world: Vec3
  key: string
}

export function startIoScene(): () => void {
  const benchConfig = parseVisualBenchConfig()
  const mount = mountDemo('木卫一')
  const view = createView(mount.canvas, { preserveDrawingBuffer: true })
  view.renderer.shadowMap.enabled = true
  view.renderer.shadowMap.type = PCFSoftShadowMap
  view.sun.castShadow = true
  view.sun.shadow.mapSize.set(1024, 1024)
  view.sun.shadow.bias = -0.0006
  view.sun.shadow.normalBias = 0.03
  const shadow = view.sun.shadow.camera
  shadow.near = 1
  shadow.far = 80
  shadow.left = -26
  shadow.right = 26
  shadow.top = 26
  shadow.bottom = -26
  shadow.updateProjectionMatrix()
  const fill = new AmbientLight(0xc4b19a, 0.42)
  view.scene.add(fill)
  const haze = new FogExp2(0x8a5a32, 0.000012)
  const settings = readStageSettings(localStorage)
  view.scene.fog = settings.haze ? haze : null
  const jupiter = createJupiterDisc()
  jupiter.visible = settings.jupiter
  view.scene.add(jupiter)
  const input = new PointerInput(mount.canvas)
  const body = createIoBody()
  body.localPos.copy(PLANET_OFFSET)

  const renderer = new CelestialRenderer(view.scene, { wireframe: false, gridRes: 6, maxDepth: 6 })
  const manifest = readManifest(sessionStorage.getItem(manifestKey()))
  if (manifest?.reset) {
    clearIoSave(localStorage, body.seed)
    writeManifest(sessionStorage, { reset: false, loadout: manifest.loadout })
  }
  const loadout = new Set(manifest?.loadout ?? normalizeLoadout([]))
  const spawned = [
    spawnShip(view.scene, body, '坠毁母舰', MOTHERSHIP_BLUEPRINT, LANDING.clone(), 1.4),
    spawnShip(view.scene, body, '侦查艇', SCOUT_BLUEPRINT, offsetFlat(LANDING, -0.008, 0.001), 1.2),
  ]
  const escapePod = spawnShip(view.scene, body, '逃生舱', ESCAPE_POD_BLUEPRINT, offsetFlat(LANDING, 0.0046, -0.0022), 0.35)
  const ships = spawned.filter((ship) => loadout.has(ship.id))
  for (const ship of spawned) {
    if (ships.includes(ship)) continue
    ship.mesh.removeFromParent()
    body.removeChild(ship.body)
    disposeMesh(ship.mesh)
  }
  if (ships.length === 0) ships.push(spawnShip(view.scene, body, '坠毁母舰', MOTHERSHIP_BLUEPRINT, LANDING.clone(), 1.4))
  ships.push(escapePod)
  const anchor = ships[0]!
  let progress = loadProgress(localStorage, body.seed)
  const collected = new Set(progress.collected)
  let ores = spawnOres(anchor.mesh, body.seed, 0, collected)
  const building = new IoBuilding(view.scene, body.seed, localStorage)
  const onFoot = new OnFoot()
  if (progress.walking && progress.feet) onFoot.enter(new Vec3(progress.feet[0], progress.feet[1], progress.feet[2]), 0)
  const protagonistQuery = parseProtagonistQuery(window.location.search)
  const replaySession = protagonistQuery?.replayId ? loadProtagonistSession(localStorage, protagonistQuery.replayId) : null
  if (protagonistQuery?.record && !replaySession && !onFoot.active) {
    const framed = frameBesideWreck(body, anchor)
    const standUp = radialUp(framed.position, body.worldPos)
    const standRot = orientOnSurface(standUp, framed.yaw, framed.pitch)
    onFoot.enterLooking(framed.position, standRot.rotate(new Vec3(0, 0, -1)), body.worldPos, (dir) => body.getHeightAtDirection(dir))
    onFoot.pitch = framed.pitch
  }
  const rig = new Object3D()
  const suit = new MeshStandardMaterial({ color: 0xb7c0cc, roughness: 0.52, metalness: 0.22 })
  const stripeMat = new MeshStandardMaterial({ color: 0xe0a040, roughness: 0.4, metalness: 0.28 })
  const capsule = new Mesh(new CapsuleGeometry(0.35, 1.1, 4, 8), suit)
  capsule.position.y = 0.9
  capsule.castShadow = true
  capsule.frustumCulled = false
  capsule.raycast = () => {}
  const stripe = new Mesh(new BoxGeometry(0.52, 0.1, 0.36), stripeMat)
  stripe.position.set(0, 1.08, 0.22)
  stripe.castShadow = true
  stripe.raycast = () => {}
  const helmet = new Mesh(new SphereGeometry(0.22, 12, 8), suit)
  helmet.position.y = 1.62
  helmet.castShadow = true
  helmet.raycast = () => {}
  rig.add(capsule, stripe, helmet)
  view.scene.add(rig)
  const trace = installConsoleTrace()
  const novaBox = document.createElement('div')
  novaBox.className = 'nova'
  novaBox.hidden = true
  novaBox.innerHTML = '<i class="nova-mark" aria-hidden="true">N</i><span></span>'
  const novaText = novaBox.querySelector('span')!
  mount.canvas.parentElement?.append(novaBox)
  const repairBar = document.createElement('div')
  repairBar.className = 'repair-bar'
  repairBar.innerHTML = '<span></span>'
  const repairFill = repairBar.querySelector('span')!
  mount.canvas.parentElement?.append(repairBar)
  const audio = new AudioBus(localStorage)
  if (!benchConfig?.skipAudio) void audio.playLoop('/assets/audio/io_surface.wav')
  const audioSettings = mountAudioSettings(mount.canvas.parentElement ?? document.body, audio, {
    jupiter(on) {
      jupiter.visible = on
    },
    haze(on) {
      view.scene.fog = on ? haze : null
    },
  })
  let openingLeft = 0
  const wantOpening = sessionStorage.getItem(OPENING_KEY) === '1'
  if (wantOpening) sessionStorage.removeItem(OPENING_KEY)
  const registry = restoreRegistry(localStorage)
  const story = new StoryEngine(registry)
  let objective = ''
  const showLines = (lines: readonly StoryLine[]) => {
    const narrator = [...lines].reverse().find((line) => line.type === 'narrator')
    if (narrator && narrator.type === 'narrator') {
      novaBox.hidden = false
      novaText.textContent = `${narrator.speaker}：${narrator.text}`
      void audio.playSfx('/assets/audio/sfx_nova.wav')
    }
    const goal = [...lines].reverse().find((line) => line.type === 'objective')
    if (goal && goal.type === 'objective') objective = goal.text
  }
  const say = (trigger: string) => {
    try {
      showLines(story.signal(trigger))
    } catch (error) {
      console.error(error)
    }
  }
  if (!benchConfig?.skipStory) {
    void fetch('/assets/narrative/story/io_awakening.story.html')
      .then((response) => response.text())
      .then((html) => {
        story.load(html)
        if (wantOpening) {
          showLines(story.play('mothership_fall'))
          const dir = offsetFlat(LANDING, 0.0034, -0.0014)
          const stood = body.worldPos.add(dir.scale(body.getHeightAtDirection(dir)))
          onFoot.enter(stood, 0.6)
          onFoot.pitch = 0.82
          openingLeft = 3.5
          void audio.playSfx('/assets/audio/sfx_land.wav')
        } else {
          say('scene_start')
        }
      })
      .catch((error: unknown) => console.error('剧情脚本没有载入', error))
  }
  let terrainStats = { leaves: 0, voxelStage: null as string | null, blockSize: 0 }
  const benchFlags = { autoDive: false, frameOnLanding: false }
  let benchRunner: VisualBenchRunner | null = null
  let benchReadyDelay = benchConfig ? 1.2 : 0
  const telemetry = new VisualTelemetryHUD(mount.canvas.parentElement ?? document.body, mount.canvas, view.renderer, {
    cameraSpeedMps: () => telemetrySpeed,
    blockSizeM: () => terrainStats.blockSize,
    altitudeM: () => telemetryAltitude,
    fovDeg: view.camera.fov,
  })
  const protagonistLog = new ProtagonistSessionLog()
  let logArm = protagonistQuery?.record === true && !replaySession
  let replayTime = 0
  let lastWish = { f: 0, r: 0 }
  const protagonistRound = () => ({
    id: protagonistQuery?.roundId ?? 'manual',
    trial: protagonistQuery?.trial ?? 1,
    label: protagonistQuery?.label ?? 'manual',
  })
  const protagonistMeta = (): ProtagonistMeta => ({
    scene: 'scene/io',
    gitSha: 'unknown',
    branch: 'unknown',
    ioSeed: body.seed,
    radius: body.radius,
    heightScale: body.heightScale,
    materialStrategy: readMaterialStrategy(),
    colBranch: null,
    route: protagonistQuery?.route ?? null,
  })
  const protagonistPanel = new ProtagonistLogPanel(telemetry.root, {
    onStart() {
      if (!onFoot.active || protagonistLog.active) {
        protagonistPanel.setNote(onFoot.active ? '已经在录' : '先落到地面再开始')
        return
      }
      protagonistLog.start(protagonistRound(), protagonistMeta())
      telemetry.toggle(true)
    },
    onStop() {
      const session = protagonistLog.stop()
      if (!session) return
      const saved = saveProtagonistSession(localStorage, session)
      downloadProtagonistSession(session)
      protagonistPanel.setNote(saved ? `已下载。回放 ?protagonistReplay=${session.sessionId}` : '已下载。会话太大，没有留下本地回放')
      protagonistPanel.sync(protagonistLog, null)
    },
    onSegment(name) {
      protagonistLog.mark('route_segment', name)
    },
  })
  if (protagonistQuery?.record || protagonistQuery?.replayId) telemetry.toggle(true)
  if (protagonistQuery?.replayId && !replaySession) protagonistPanel.setNote(`找不到会话 ${protagonistQuery.replayId}`)
  let telemetrySpeed = 0
  let telemetryAltitude = 0
  let prevTelemetryPos: Vec3 | null = null
  const feedback = new FeedbackPanel(mount.canvas.parentElement ?? document.body, () => ({
    renderer: glRenderer(view.renderer.getContext()),
    fps,
    position: [onFoot.active ? onFoot.feet.x : cameraPos.x, onFoot.active ? onFoot.feet.y : cameraPos.y, onFoot.active ? onFoot.feet.z : cameraPos.z],
    parents: parentNames(onFoot.interior ? anchor.body : body),
    consoleLines: trace.lines,
    leaves: terrainStats.leaves,
    voxelStage: terrainStats.voxelStage,
    blockSize: terrainStats.blockSize,
    visual: (telemetry.last() ?? undefined) as Record<string, unknown> | undefined,
    materialStrategy: readMaterialStrategy(),
  }))
  const storyMode = new StoryModePanel(mount.canvas.parentElement ?? document.body, registry, localStorage, () => feedback.toggle())
  let fps = 30
  let saveWait = 0
  const panel = mountPanel(mount, body, () => {
    body.boundingRadius = body.radius + body.heightScale
    renderer.invalidate()
    building.syncSeed(body.seed)
    progress = loadProgress(localStorage, body.seed)
    collected.clear()
    for (const id of progress.collected) collected.add(id)
    replaceOres()
  })
  const scan = document.createElement('div')
  scan.className = 'scan'
  mount.canvas.parentElement?.append(scan)

  const cameraPos = new Vec3().copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.4))
  const cameraRot = new Quat()
  let yaw = 0
  let pitch = 0
  let autoDive = false
  let frameOnLanding = false
  const radial = new Vec3()
  const rotated = new Vec3()
  placeShips(body, ships)
  const landingDir = LANDING.clone().normalize()
  building.adoptSandbox(
    unpackSandbox(localStorage.getItem(SANDBOX_KEY)),
    body.worldPos.add(landingDir.scale(body.getHeightAtDirection(landingDir))),
    landingDir,
    new Vec3(0, 1, 0),
  )

  const replaceOres = () => {
    for (const ore of ores) {
      ore.mesh.removeFromParent()
      ore.mesh.geometry.dispose()
      const material = ore.mesh.material
      if (!Array.isArray(material)) material.dispose()
    }
    ores = spawnOres(anchor.mesh, body.seed, 0, collected)
  }

  const persist = (force = false) => {
    saveWait += force ? 2 : 0
    if (!force && saveWait < 2) return
    saveWait = 0
    saveProgress(localStorage, body.seed, {
      version: 1,
      repair: progress.repair,
      collected: [...collected],
      feet: onFoot.active ? [onFoot.feet.x, onFoot.feet.y, onFoot.feet.z] : null,
      walking: onFoot.active,
    })
  }
  const beginWalk = () => {
    onFoot.enterLooking(cameraPos, cameraRot.rotate(new Vec3(0, 0, -1)), body.worldPos, (dir) => body.getHeightAtDirection(dir))
    say('landed')
  }

  if (benchConfig?.automated) {
    benchRunner = new VisualBenchRunner(mount.canvas, view.renderer, benchConfig, {
      scene: 'scene/io',
      getBlockSizeM: () => terrainStats.blockSize,
      getFovDeg: () => view.camera.fov,
      automation: {
        body,
        anchor,
        planetOffset: PLANET_OFFSET,
        cameraPos,
        cameraRot,
        yaw,
        pitch,
        onFoot,
        building,
        flags: benchFlags,
        beginWalk,
        placeShips: () => placeShips(body, ships),
      },
    })
  }

  const footSample = (): ProtagonistSample => {
    const offset = onFoot.feet.sub(body.worldPos)
    const feetRadius = offset.length()
    const dir = feetRadius === 0 ? new Vec3(0, 0, 1) : offset.scale(1 / feetRadius)
    const shellHeight = body.getHeightAtDirection(dir)
    const column = body.voxelChunks.sample(dir)
    return {
      feet: [onFoot.feet.x, onFoot.feet.y, onFoot.feet.z],
      up: [onFoot.up.x, onFoot.up.y, onFoot.up.z],
      yaw: onFoot.yaw,
      pitch: onFoot.pitch,
      wish: { f: lastWish.f, r: lastWish.r },
      interior: onFoot.interior,
      shellHeight,
      feetRadius,
      gap: feetRadius - shellHeight,
      voxelStage: terrainStats.voxelStage,
      blockSize: terrainStats.blockSize > 0 ? terrainStats.blockSize : null,
      columnDelta: column ? column.height - shellHeight : null,
    }
  }

  const stop = startLoop((dt) => {
    const frameRate = dt > 0 ? 1 / dt : fps
    fps = fps * 0.9 + frameRate * 0.1
    saveWait += dt
    placeShips(body, ships)
    if (benchConfig?.automated && benchRunner?.isRunning) benchRunner.tickBeforeRender(dt)
    if (input.consumePress('Escape')) {
      if (feedback.isOpen) feedback.close()
      else storyMode.toggle()
    }
    const autoBench = benchRunner?.isRunning === true
    const paused = feedback.isOpen || storyMode.isOpen || autoBench
    if (openingLeft > 0) {
      openingLeft = Math.max(0, openingLeft - dt)
      if (openingLeft === 0) {
        say('scene_start')
        say('landed')
      }
    }
    const look = input.consumeLook()
    if (!paused && !onFoot.active) {
      yaw -= look.x * 0.0022
      pitch = clamp(pitch - look.y * 0.0022, -1.35, 1.2)
    } else if (!paused) onFoot.applyLook(look.x, look.y)
    if (input.consumePress('F8')) telemetry.toggle()
    if (input.consumePress('KeyM')) protagonistLog.mark('user_mark')
    if (!paused && input.consumePress('KeyF')) renderer.setWireframe(!renderer.wireframe)
    if (!paused && !onFoot.active && input.consumePress('KeyG')) {
      autoDive = !autoDive
      frameOnLanding = autoDive
    }
    if (!paused && input.consumePress('KeyR')) {
      onFoot.exit()
      cameraPos.copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.4))
      yaw = 0
      pitch = 0
      autoDive = false
      frameOnLanding = false
      say('flight')
      persist(true)
    }

    if (!autoBench && !onFoot.active) {
      radial.copy(cameraPos).subMut(body.worldPos)
      let distance = radial.length()
      if (distance === 0) radial.set(0, 0, 1)
      else radial.scaleMut(1 / distance)
      cameraRot.copy(orientOnSurface(radial, yaw, pitch))
      const surface = body.getHeightAtDirection(radial)
      const altitude = distance - surface

      const diving = autoBench ? benchFlags.autoDive : autoDive
      if (!paused && diving && altitude > 3) {
        const dive = clamp(altitude * 0.55, 40, 2_800) * dt
        const step = Math.min(dive, altitude - 3)
        cameraPos.addMut(radial.scale(-step))
      }

      const moveAltitude = Math.max(0, altitude)
      const cruise = clamp(moveAltitude * 0.45, 18, 4_000)
      const speed = cruise * (input.down('ShiftLeft') || input.down('ShiftRight') ? 3 : 1) * dt
      const forward = cameraRot.rotate(new Vec3(0, 0, -1))
      const right = cameraRot.rotate(new Vec3(1, 0, 0))
      const up = cameraRot.rotate(new Vec3(0, 1, 0))
      const move = new Vec3()
      if (!paused && input.down('KeyW')) move.addMut(forward)
      if (!paused && input.down('KeyS')) move.subMut(forward)
      if (!paused && input.down('KeyD')) move.addMut(right)
      if (!paused && input.down('KeyA')) move.subMut(right)
      if (!paused && input.down('Space')) move.addMut(up)
      if (!paused && (input.down('ControlLeft') || input.down('KeyQ'))) move.subMut(up)
      if (move.lengthSq() > 0 && !autoDive) cameraPos.addMut(move.normalizeMut().scaleMut(speed))

      radial.copy(cameraPos).subMut(body.worldPos)
      distance = radial.length()
      if (distance > 0) radial.scaleMut(1 / distance)
      const landedHeight = body.getHeightAtDirection(radial)
      if (distance <= landedHeight + 3) {
        cameraPos.copy(body.worldPos).addMut(radial.scale(landedHeight + 3))
        autoDive = false
        if (frameOnLanding) {
          frameOnLanding = false
          const framed = frameBesideWreck(body, anchor)
          cameraPos.copy(framed.position)
          yaw = framed.yaw
          pitch = framed.pitch
          radial.copy(cameraPos).subMut(body.worldPos)
          if (radial.lengthSq() === 0) radial.set(0, 0, 1)
          else radial.normalizeMut()
          cameraRot.copy(orientOnSurface(radial, yaw, pitch))
          beginWalk()
        }
      }
      if (!paused && input.consumePress('KeyV') && altitude < 160) beginWalk()
    } else if (!replaySession && !autoBench && !paused && input.consumePress('KeyV')) {
      const forward = onFoot.cameraRot.rotate(new Vec3(0, 0, -1))
      const angles = yawPitchFromForward(forward, onFoot.up)
      yaw = angles.yaw
      pitch = angles.pitch
      cameraPos.copy(onFoot.cameraPos)
      cameraRot.copy(onFoot.cameraRot)
      onFoot.exit()
      say('flight')
      persist(true)
    }
    if (!paused && onFoot.active) input.consumePress('KeyG')

    const volumes = shipVolumes(ships)
    const plot = building.volume()
    if (plot) volumes.push(plot)
    if (replaySession && !autoBench) {
      const pose = poseAt(replaySession, replayTime)
      if (pose) {
        applyReplayPose(onFoot, pose, body.worldPos, (dir) => body.getHeightAtDirection(dir), volumes, body.radius)
        cameraPos.copy(onFoot.cameraPos)
        cameraRot.copy(onFoot.cameraRot)
      }
      replayTime += dt
    } else if (!autoBench && onFoot.active) {
      const eye = onFoot.feet.add(onFoot.up.scale(EYE_HEIGHT))
      const interior = ships.some((ship) => {
        const volume = shipVolume(ship.body.worldPos, ship.body.worldRot, ship.center, ship.blocks)
        return hollowInterior(volume.worldToLocal(eye), ship.bounds, (x, y, z) => ship.blocks.has(`${x},${y},${z}`))
      })
      const wish = paused || openingLeft > 0 ? { right: 0, forward: 0 } : wishAxes(input)
      lastWish = { f: wish.forward, r: wish.right }
      onFoot.step(dt, wish.right, wish.forward, body.worldPos, (dir) => body.getHeightAtDirection(dir), volumes, interior, body.radius)
      cameraPos.copy(onFoot.cameraPos)
      cameraRot.copy(onFoot.cameraRot)
      if (interior) say('inside_ship')
      if (onFoot.feet.distance(anchor.body.worldPos) < 30) say('near_wreck')
    }

    view.floating.setCamera(cameraPos, cameraRot)
    view.floating.pinCamera(view.camera)
    view.stars.update(cameraRot)
    view.updateSun(cameraRot)
    const stats = renderer.update(body, cameraPos, view.floating)
    terrainStats = { leaves: stats.leaves, voxelStage: stats.voxelStage, blockSize: stats.blockSize }
    if (logArm && onFoot.active && !replaySession) {
      protagonistLog.start(protagonistRound(), protagonistMeta())
      logArm = false
    }
    if (protagonistLog.active && onFoot.active && !replaySession) protagonistLog.observe(dt, footSample())
    protagonistPanel.sync(protagonistLog, replaySession?.sessionId ?? null)

    for (const ship of ships) view.floating.sync(ship.mesh, ship.body.worldPos, ship.body.worldRot)
    view.floating.sync(jupiter, body.worldPos.add(JUPITER_DIR.scale(body.radius + 16000)), new Quat())
    const shipRotInv = anchor.body.worldRot.invert()
    let nearest = 0
    let nearestDistance = Infinity
    for (let i = 0; i < ores.length; i++) {
      const ore = ores[i]!
      const height = body.getHeightAtDirection(ore.direction)
      const local = ore.direction.clone().normalize().scaleMut(height + 8)
      body.worldRot.rotateInto(local, rotated)
      ore.world.copy(body.worldPos).addMut(rotated)
      const delta = ore.world.sub(anchor.body.worldPos)
      shipRotInv.rotateInto(delta, rotated)
      ore.mesh.position.set(rotated.x, rotated.y, rotated.z)
      const away = ore.world.distance(onFoot.active ? onFoot.feet : cameraPos)
      if (away < nearestDistance) {
        nearestDistance = away
        nearest = i
      }
    }
    anchor.mesh.updateMatrixWorld(true)

    if (!paused && input.consumePress('KeyB')) {
      building.toggle()
      if (building.enabled) say('build_on')
    }
    if (!paused && input.consumePress('Digit1')) building.select(1)
    if (!paused && input.consumePress('Digit2')) building.select(2)
    if (!paused && input.consumePress('Digit3')) building.select(3)
    if (!paused && input.consumePress('Digit4')) building.select(4)
    if (!paused && input.consumePress('KeyC')) {
      onFoot.firstPerson = !onFoot.firstPerson
      if (!onFoot.firstPerson) say('third_person')
    }
    const nearOre = ores[nearest]
    if (!paused && onFoot.active && nearOre && nearestDistance < 12) say('near_ore')
    if (!paused && onFoot.active && input.consumePress('KeyE') && nearOre && nearestDistance < 8 && !collected.has(nearOre.key)) {
      collected.add(nearOre.key)
      nearOre.mesh.visible = false
      progress.repair = repairFromCollected(collected.size)
      say('mined')
      void audio.playSfx('/assets/audio/sfx_mine.wav')
      if (progress.repair >= 10) say('repair_10')
      if (progress.repair >= 30) say('repair_30')
      persist(true)
    } else if (!paused) input.consumePress('KeyE')
    const placeClick = input.consumeClick(0)
    const removeClick = input.consumeClick(2)
    if (!paused && building.enabled && placeClick && building.place(view.camera, cameraPos, cameraRot, body.worldPos)) {
      say('placed')
      void audio.playSfx('/assets/audio/sfx_place.wav')
      if (building.blockCount() >= 5) say('placed_5')
      persist(true)
    }
    if (!paused && building.enabled && removeClick) building.remove(view.camera, cameraPos, cameraRot)
    building.aim(view.camera, cameraPos, cameraRot, body.worldPos)
    building.sync(view.floating)
    const showBody = onFoot.active && !onFoot.firstPerson && !onFoot.interior
    capsule.visible = showBody
    stripe.visible = showBody
    helmet.visible = showBody
    if (showBody) {
      const face = facing(onFoot.up, onFoot.yaw)
      view.floating.sync(rig, onFoot.feet, lookRotation(onFoot.up, face.forward))
    }
    persist(false)

    telemetrySpeed = prevTelemetryPos ? prevTelemetryPos.distance(cameraPos) / Math.max(dt, 1e-4) : 0
    if (!prevTelemetryPos) prevTelemetryPos = cameraPos.clone()
    else prevTelemetryPos.copy(cameraPos)

    const finalOffset = cameraPos.sub(body.worldPos)
    const finalDistance = finalOffset.length() || 1
    const finalDir = finalOffset.scale(1 / finalDistance)
    const finalHeight = body.getHeightAtDirection(finalDir)
    const finalAltitude = finalDistance - finalHeight
    const near = ores[nearest]
    repairFill.style.width = `${progress.repair}%`
    mount.setHud(
      [
        banner(),
        'Alpha-8 · 木卫一',
        `天体 ${body.name} · ${body.bodyKind} · ${body.scaleClass} · 半径 ${fmt(body.radius, 0)} m（白膜缩比）`,
        onFoot.active
          ? '步行 · WASD 行走 · E 采集 · B 建造 · C 人称 · V 起飞 · Esc 剧情'
          : '飞行 · G 俯冲着陆后步行 · WASD · V 近地步行 · R 高空 · Esc 剧情',
        ...(replaySession
          ? [`步行回放 ${replaySession.sessionId}`]
          : protagonistLog.active || protagonistLog.finished
            ? [
                `步行日志 ${protagonistLog.current()?.round.id ?? 'manual'} · ${protagonistLog.frameCount} 帧 · gap ${(protagonistLog.lastGap ?? 0).toFixed(3)} m`,
              ]
            : []),
        `母舰修复 ${progress.repair}%`,
        objective ? `目标 ${objective}` : '目标 —',
        building.hud(),
        `体素 ${stats.voxelStage ?? '—'} · 水平块 ${fmt(stats.blockSize, 0)} m`,
        `海拔 ${fmt(finalAltitude, 1)} m · 高度函数 ${fmt(finalHeight, 1)} m · ioSeed ${body.seed}`,
        `叶子 ${stats.leaves} · 待生成 ${stats.pending} · 最深 ${stats.maxDepth}`,
        `相机全局 ${fmtVec(cameraPos, 1)}`,
        `Three.js 相机 (${view.camera.position.x.toFixed(3)}, ${view.camera.position.y.toFixed(3)}, ${view.camera.position.z.toFixed(3)})`,
        `残骸 ${ships.map((ship) => `${ship.body.name} ${ship.blueprint.scaleClass}`).join(' · ')}`,
        near ? `最近矿石 ${near.deposit.name} · ${fmt(nearestDistance, 0)} m` : '最近矿石 —',
        onFoot.interior ? '舱内 · 第一人称' : '舱门是顶面矩形缺口',
      ].join('\n'),
    )
    renderScan(scan, ores, nearest, nearestDistance)
    view.renderer.render(view.scene, view.camera)

    telemetryAltitude = finalAltitude
    telemetry.onFrame(dt * 1000)

    if (benchConfig?.automated && benchRunner) {
      if (benchReadyDelay > 0) {
        benchReadyDelay -= dt
        if (benchReadyDelay <= 0) benchRunner.start()
      } else {
        const finished = benchRunner.sampleAfterRender(dt)
        if (finished) downloadBenchArtifacts(finished, `visual-benchmark-${benchConfig.strategy}`)
      }
    }
  })

  return () => {
    stop()
    input.dispose()
    renderer.dispose()
    building.dispose()
    trace.dispose()
    feedback.dispose()
    protagonistPanel.dispose()
    telemetry.dispose()
    storyMode.dispose()
    audioSettings.dispose()
    audio.dispose()
    novaBox.remove()
    repairBar.remove()
    jupiter.geometry.dispose()
    const jupiterMaterial = jupiter.material
    if (jupiterMaterial instanceof MeshStandardMaterial) {
      jupiterMaterial.map?.dispose()
      jupiterMaterial.dispose()
    }
    capsule.geometry.dispose()
    stripe.geometry.dispose()
    helmet.geometry.dispose()
    suit.dispose()
    stripeMat.dispose()
    panel.remove()
    scan.remove()
    for (const ship of ships) disposeMesh(ship.mesh)
    for (const ore of ores) disposeMesh(ore.mesh)
    view.dispose()
    mount.dispose()
  }
}

function shipVolumes(ships: readonly ShipAnchor[]): BlockVolume[] {
  return ships.map((ship) => shipVolume(ship.body.worldPos, ship.body.worldRot, ship.center, ship.blocks))
}

function wishAxes(input: PointerInput): { right: number; forward: number } {
  let right = 0
  let forward = 0
  if (input.down('KeyW')) forward += 1
  if (input.down('KeyS')) forward -= 1
  if (input.down('KeyD')) right += 1
  if (input.down('KeyA')) right -= 1
  return { right, forward }
}

function parentNames(node: SpaceContainer | null): string[] {
  const names: string[] = []
  let current = node
  while (current) {
    names.push(current.name)
    current = current.parent
  }
  return names.reverse()
}

function glRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  if (!debug) return String(gl.getParameter(gl.RENDERER))
  return String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
}

function spawnShip(
  scene: ReturnType<typeof createView>['scene'],
  planet: CelestialBody,
  name: string,
  source: unknown,
  direction: Vec3,
  hover: number,
): ShipAnchor {
  const blueprint = parseBlueprint(source)
  const blocks = outlineBlocks(blueprint.rootBox)
  const bounds = outlineBounds(blocks)
  const halfX = (bounds.max[0] - bounds.min[0]) / 2
  const halfY = (bounds.max[1] - bounds.min[1]) / 2
  const halfZ = (bounds.max[2] - bounds.min[2]) / 2
  const ship = new CelestialBody({
    name,
    radius: Math.max(halfX, halfY, halfZ, 1),
    heightScale: 0,
    seed: blueprint.seed,
    bodyKind: 'ARTIFICIAL',
  })
  ship.shape = 'box'
  ship.halfExtents.set(halfX, halfY, halfZ)
  ship.boundingRadius = Math.hypot(halfX, halfY, halfZ)
  planet.addChild(ship)
  const mesh = createWhiteboxMesh(blocks, 1, true)
  mesh.userData.kind = 'ship'
  scene.add(mesh)
  const center = new Vec3(
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
    (bounds.min[2] + bounds.max[2]) / 2,
  )
  return {
    id: blueprint.blueprintId,
    body: ship,
    mesh,
    blocks: new Set(blocks.map((block) => `${block.x},${block.y},${block.z}`)),
    center,
    bounds,
    direction,
    halfY,
    hover,
    blueprint,
  }
}

function spawnOres(parent: Mesh, seed: number, layer: number, taken: ReadonlySet<string>): OreAnchor[] {
  return generateOre(seed, layer).map((deposit) => {
    const mesh = new Mesh(
      new BoxGeometry(6, 6, 6),
      new MeshStandardMaterial({ color: packColor(deposit.color), roughness: 0.48, metalness: 0.22 }),
    )
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    const key = deposit.direction.map((value) => value.toFixed(6)).join(',')
    mesh.visible = !taken.has(key)
    parent.add(mesh)
    return {
      mesh,
      deposit,
      direction: new Vec3(deposit.direction[0], deposit.direction[1], deposit.direction[2]),
      world: new Vec3(),
      key,
    }
  })
}

function placeShips(planet: CelestialBody, ships: readonly ShipAnchor[]): void {
  for (const ship of ships) {
    const up = ship.direction.clone().normalize()
    const height = planet.getHeightAtDirection(up)
    ship.body.localPos.copy(up.scale(height + ship.hover + ship.halfY))
    ship.body.localRot.copy(orientationFromUpForward(up, new Vec3(0, 1, 0), Quat.identity()))
  }
  updateTransforms(planet)
}

function frameBesideWreck(planet: CelestialBody, ship: ShipAnchor): { position: Vec3; yaw: number; pitch: number } {
  placeShips(planet, [ship])
  const eye = ship.body.worldPos
    .clone()
    .addMut(new Vec3(0, 0, 18))
    .addMut(new Vec3(-30, 6, 0))
  const look = ship.body.worldPos.clone().subMut(eye)
  const angles = yawPitchFromForward(look, radialUp(eye, planet.worldPos))
  return { position: eye, yaw: angles.yaw, pitch: angles.pitch }
}

function mountPanel(mount: { canvas: HTMLCanvasElement }, body: CelestialBody, onChange: () => void): HTMLElement {
  const panel = document.createElement('form')
  panel.className = 'debug-panel'
  panel.innerHTML = `
    <h2>地形参数</h2>
    <label>ioSeed <output data-for="seed"></output><input name="seed" type="number" step="1" /></label>
    <label>大陆频率 <output data-for="continent"></output><input name="continent" type="range" min="0.4" max="4" step="0.05" /></label>
    <label>火山频率 <output data-for="volcano"></output><input name="volcano" type="range" min="3" max="28" step="0.1" /></label>
    <label>火山混合 <output data-for="mix"></output><input name="mix" type="range" min="0" max="1.6" step="0.05" /></label>
    <label>高度幅度 <output data-for="height"></output><input name="height" type="range" min="40" max="900" step="10" /></label>
    <button type="button" data-reset>恢复默认</button>
  `
  const seed = panel.querySelector<HTMLInputElement>('input[name="seed"]')!
  const continent = panel.querySelector<HTMLInputElement>('input[name="continent"]')!
  const volcano = panel.querySelector<HTMLInputElement>('input[name="volcano"]')!
  const mix = panel.querySelector<HTMLInputElement>('input[name="mix"]')!
  const height = panel.querySelector<HTMLInputElement>('input[name="height"]')!
  const outputs = new Map<string, HTMLOutputElement>()
  panel.querySelectorAll('output').forEach((node) => outputs.set(node.dataset.for ?? '', node))

  const writeInputs = () => {
    seed.value = String(body.seed)
    continent.value = String(body.continentFrequency)
    volcano.value = String(body.volcanoFrequency)
    mix.value = String(body.volcanoMix)
    height.value = String(body.heightScale)
    outputs.get('seed')!.textContent = String(body.seed)
    outputs.get('continent')!.textContent = body.continentFrequency.toFixed(2)
    outputs.get('volcano')!.textContent = body.volcanoFrequency.toFixed(1)
    outputs.get('mix')!.textContent = body.volcanoMix.toFixed(2)
    outputs.get('height')!.textContent = `${Math.round(body.heightScale)} m`
  }
  writeInputs()

  let timer = 0
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      body.seed = Number(seed.value) || IO_DEFAULTS.seed
      body.continentFrequency = Number(continent.value)
      body.volcanoFrequency = Number(volcano.value)
      body.volcanoMix = Number(mix.value)
      body.setHeightScale(Number(height.value))
      writeInputs()
      onChange()
    }, 140)
  }
  panel.addEventListener('input', schedule)
  panel.querySelector('[data-reset]')?.addEventListener('click', () => {
    body.seed = IO_DEFAULTS.seed
    body.continentFrequency = IO_DEFAULTS.continentFrequency
    body.volcanoFrequency = IO_DEFAULTS.volcanoFrequency
    body.volcanoMix = IO_DEFAULTS.volcanoMix
    body.setHeightScale(IO_DEFAULTS.heightScale)
    writeInputs()
    onChange()
  })
  mount.canvas.parentElement?.append(panel)
  return panel
}

function renderScan(scan: HTMLElement, ores: readonly OreAnchor[], nearest: number, nearestDistance: number): void {
  scan.replaceChildren()
  const title = document.createElement('div')
  title.textContent = nearestDistance < 160 ? '扫描命中' : '扫描目录'
  scan.append(title)
  ores.forEach((ore, index) => {
    const row = document.createElement('div')
    if (index === nearest && nearestDistance < 160) row.className = 'active'
    const swatch = document.createElement('i')
    swatch.style.background = cssColor(ore.deposit.color)
    const label = document.createElement('span')
    label.textContent = `${ore.deposit.name} ${cssColor(ore.deposit.color)}`
    row.append(swatch, label)
    scan.append(row)
  })
}

function yawPitchFromForward(forward: Vec3, up: Vec3): { yaw: number; pitch: number } {
  const y = up.lengthSq() === 0 ? new Vec3(0, 1, 0) : up.normalize()
  const dir = forward.lengthSq() === 0 ? new Vec3(0, 0, -1) : forward.normalize()
  const pitch = Math.asin(Math.min(1, Math.max(-1, dir.dot(y))))
  return { yaw: yawToward(y, dir), pitch }
}

function offsetFlat(base: Vec3, east: number, north: number): Vec3 {
  const up = base.normalize()
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const eastAxis = up.cross(ref).normalize()
  const northAxis = eastAxis.cross(up).normalize()
  return up.add(eastAxis.scale(east)).add(northAxis.scale(north)).normalize()
}

function packColor(color: [number, number, number]): number {
  return (Math.round(color[0] * 255) << 16) + (Math.round(color[1] * 255) << 8) + Math.round(color[2] * 255)
}

function cssColor(color: [number, number, number]): string {
  const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')
  return `#${channel(color[0])}${channel(color[1])}${channel(color[2])}`
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose()
  const material = mesh.material
  if (!Array.isArray(material)) material.dispose()
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
