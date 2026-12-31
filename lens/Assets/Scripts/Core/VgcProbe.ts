// Measures vgc-core on the device. Logs [PROBE] lines. Measurement code, not the product driver.
// Set MODE, then push. Needs the two bundles: `npm run build:bundle` in vgc-helper.
import {BackPlate} from 'UIKit.lspkg/Scripts/BackPlate'
import {RoundedRectangle} from 'UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle'

type Mode = 'timing' | 'glassesOff'
const MODE: Mode = 'timing'

// The editor Preview runs short phases to check the script. Its times say nothing about the device.
const EDITOR = global.deviceInfoSystem.isEditor()
const START_S = EDITOR ? 1 : 8
const SETTLE_S = EDITOR ? 0.3 : 2
const FRAME_PHASE_S = EDITOR ? 3 : 30
const RUNS = EDITOR ? 1 : 3
const SEARCH_CASES = [0, 4]
const BUDGETS_MS = [28, 100, 200]
const OTHER_BUDGET_MS = 100
const OBSERVE_CASES = [0, 4, 5]
/** One move from each active opponent's open sheet. */
const OBSERVE_MOVES: Record<number, string> = {0: 'Aqua Jet', 4: 'Flare Blitz', 5: 'Flare Blitz'}

const PANEL_DISTANCE_CM = 110
const FIRST = {maxMyJoints: 60, oppTopK: 2, maxPairs: 120}
const JOB_OPTS = {profile: 'device', infer: {hpRounding: 'floor'}, first: FIRST}
const OBSERVE_OPTS = {profile: 'device', infer: {hpRounding: 'floor'}}

const KEY_COUNTER = 'vgcProbeCounter'
const KEY_TURN_OFF = 'vgcProbeTurnOff'
const KEY_SUSPEND = 'vgcProbeWillSuspend'

const nowMs = (): number => getRealTimeNanos() / 1e6
const f1 = (x: number): string => (x < 0 ? 'none' : x.toFixed(1))

/** Nearest-rank percentile of a list sorted up. -1 when empty. */
const rank = (sorted: number[], p: number): number =>
  sorted.length ? sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] : -1

const stats = (xs: number[]): string => {
  const s = xs.slice().sort((a, b) => a - b)
  return `n=${s.length} p50=${f1(rank(s, 0.5))} p95=${f1(rank(s, 0.95))} p99=${f1(rank(s, 0.99))} max=${f1(rank(s, 1))}`
}

/** Frame samples in ms. A sample is taken at the start of an UpdateEvent and describes the frame before it. */
class Frames {
  dt: number[] = []
  /** From the end of this script's UpdateEvent to the start of its next one. */
  gap: number[] = []
  /** Time inside this script's UpdateEvent. */
  own: number[] = []

  log(label: string): void {
    log(`${label} frame ${stats(this.dt)}`)
    log(`${label} gap ${stats(this.gap)}`)
    log(`${label} own ${stats(this.own)}`)
  }
}

interface SearchRun {
  firstMs: number
  fullMs: number
  firstFrames: number
  frames: number
  /** Sum of the unit times. */
  computeMs: number
  units: number
  longest: Record<string, number>
  firstKey: string
  fullKey: string
  warnings: string
}

function log(text: string): void {
  console.log(`[PROBE] ${text}`)
}

@component
export class VgcProbe extends BaseScriptComponent {
  @input
  cameraObject: SceneObject

  private core: any = null
  private cases: any = null
  private script: Generator<void, void, void> | null = null
  private sink: Frames | null = null
  private lastEndMs: number = -1
  private lastOwnMs: number = 0

  private panel: SceneObject
  private label: Text
  private dot: SceneObject
  private tickText: boolean = false
  private moveDot: boolean = false
  private textAtMs: number = 0
  private ticks: number = 0

  private beat: number = 0
  private beatMs: number = 0
  private beatFrames: number = 0
  private beatMaxDt: number = 0
  private throttles: string[] = []

  onAwake(): void {
    this.createEvent('OnStartEvent').bind(() => this.onStart())
    this.createEvent('UpdateEvent').bind(() => this.onUpdate())
    if (MODE === 'glassesOff') this.watchLifecycle()
  }

  private onStart(): void {
    log(`start mode=${MODE} editor=${EDITOR} at=${Date.now()}`)
    this.watchDevice()
    this.buildPanel()
    if (MODE === 'glassesOff') {
      // Shown on the panel too: the wireless log link drops when the glasses sleep.
      const saved = this.readStore('at start')
      this.clearStore()
      this.show(`PROBE glasses-off\nstarted ${new Date().toTimeString().slice(0, 8)}\n${saved}`)
      this.beatMs = nowMs()
      return
    }
    try {
      const t = nowMs()
      this.core = require('./vgc-core.bundle.js')
      this.cases = require('./vgc-cases.bundle.js')
      log(`load bundles ms=${f1(nowMs() - t)}`)
    } catch (e) {
      console.error(`[PROBE] load failed: ${e} ${(e as Error).stack}`)
      return
    }
    this.script = this.timing()
  }

  private onUpdate(): void {
    const start = nowMs()
    const dt = getDeltaTime() * 1000
    if (this.sink && this.lastEndMs >= 0) {
      this.sink.dt.push(dt)
      this.sink.gap.push(start - this.lastEndMs)
      this.sink.own.push(this.lastOwnMs)
    }
    this.animate(start)
    if (MODE === 'glassesOff') this.heartbeat(start, dt)
    if (this.script) {
      try {
        if (this.script.next().done) this.script = null
      } catch (e) {
        this.script = null
        this.sink = null
        console.error(`[PROBE] failed: ${e} ${(e as Error).stack}`)
      }
    }
    this.lastEndMs = nowMs()
    this.lastOwnMs = this.lastEndMs - start
  }

  // Panel

  private buildPanel(): void {
    this.panel = global.scene.createSceneObject('VgcProbePanel')
    this.panel.setParent(this.cameraObject)
    this.panel.getTransform().setLocalPosition(new vec3(0, 0, -PANEL_DISTANCE_CM))

    const plate = this.child('Plate', new vec3(0, 0, 0))
    const back = plate.createComponent(BackPlate.getTypeName()) as BackPlate
    back.size = new vec2(32, 18)
    back.style = 'dark'

    this.label = this.child('Label', new vec3(0, 2, 1)).createComponent('Component.Text') as Text
    this.label.size = 80
    this.label.textFill.color = new vec4(1, 1, 1, 1)
    this.label.text = 'PROBE'

    this.dot = this.child('Dot', new vec3(0, -5, 1))
    const square = this.dot.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
    square.initialize()
    square.size = new vec2(2, 2)
    square.backgroundColor = new vec4(1, 0.8, 0, 1)
    square.renderOrder = 1
  }

  private child(name: string, at: vec3): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.panel)
    o.getTransform().setLocalPosition(at)
    return o
  }

  private show(text: string): void {
    this.panel.enabled = true
    this.label.text = text
  }

  private animate(now: number): void {
    if (this.tickText && now - this.textAtMs >= 1000) {
      this.textAtMs = now
      this.label.text = `count ${++this.ticks}`
    }
    if (this.moveDot) this.dot.getTransform().setLocalPosition(new vec3(12 * Math.sin(now / 500), -5, 1))
  }

  // Device and lifecycle

  private watchDevice(): void {
    try {
      SnapOS.onThrottleStateChanged.add((s) => {
        const line = `throttle mode=${s.mode} frameFactor=${s.frameFactor} at=${Date.now()}`
        this.throttles.push(line)
        if (MODE === 'glassesOff') log(line)
      })
    } catch (e) {
      log(`throttle unavailable: ${e}`)
    }
    this.battery('at start')
    try {
      global.deviceInfoSystem.onBatteryStateChanged.add((s) => {
        if (MODE === 'glassesOff') log(`battery change level=${s.batteryLevel} charging=${s.isCharging}`)
      })
    } catch (e) {
      log(`battery events unavailable: ${e}`)
    }
  }

  private battery(when: string): void {
    try {
      const s = global.deviceInfoSystem.getBatteryState()
      log(`battery ${when} level=${s.batteryLevel} charging=${s.isCharging}`)
    } catch (e) {
      log(`battery unavailable: ${e}`)
    }
  }

  private phaseName(): string {
    try {
      const p = global.scene.getActivityPhase()
      const names: [SceneActivityPhase, string][] = [
        [SceneActivityPhase.Foregrounding, 'Foregrounding'], [SceneActivityPhase.Foreground, 'Foreground'],
        [SceneActivityPhase.Backgrounding, 'Backgrounding'], [SceneActivityPhase.Background, 'Background'],
        [SceneActivityPhase.Suspending, 'Suspending'], [SceneActivityPhase.Suspended, 'Suspended'],
        [SceneActivityPhase.Paused, 'Paused'],
      ]
      const hit = names.filter(([v]) => v === p)[0]
      return hit ? hit[1] : `unknown(${p})`
    } catch (e) {
      return `unavailable(${e})`
    }
  }

  private watchLifecycle(): void {
    const names = [
      'OnPauseEvent', 'OnResumeEvent', 'TurnOffEvent', 'OnWillEnterSuspendedEvent', 'OnDidEnterSuspendedEvent',
      'OnWillEnterForegroundEvent', 'OnDidEnterForegroundEvent',
    ]
    for (const name of names) {
      try {
        this.createEvent(name as any).bind(() => {
          if (name === 'TurnOffEvent') this.writeMark(KEY_TURN_OFF)
          if (name === 'OnWillEnterSuspendedEvent') this.writeMark(KEY_SUSPEND)
          log(`event ${name} beat=${this.beat} phase=${this.phaseName()} at=${Date.now()}`)
          if (name === 'OnDidEnterForegroundEvent') this.readStore('at foreground')
        })
      } catch (e) {
        log(`event ${name} unavailable: ${e}`)
      }
    }
  }

  private heartbeat(now: number, dt: number): void {
    this.beatFrames++
    if (dt > this.beatMaxDt) this.beatMaxDt = dt
    if (now - this.beatMs < 1000) return
    this.beat++
    try {
      global.persistentStorageSystem.store.putInt(KEY_COUNTER, this.beat)
    } catch (e) {
      log(`store write failed: ${e}`)
    }
    log(`glassesOff beat=${this.beat} phase=${this.phaseName()} frames=${this.beatFrames} maxdt=${f1(this.beatMaxDt)} sinceBeat=${f1(now - this.beatMs)} at=${Date.now()}`)
    this.beatMs = now
    this.beatFrames = 0
    this.beatMaxDt = 0
  }

  private writeMark(key: string): void {
    try {
      global.persistentStorageSystem.store.putString(key, `beat=${this.beat} at=${Date.now()}`)
    } catch (e) {
      log(`store write failed: ${e}`)
    }
  }

  /** Logs what the store holds. Returns a short form for the panel. */
  private readStore(when: string): string {
    try {
      const s = global.persistentStorageSystem.store
      const get = (k: string): string => (s.has(k) ? String(k === KEY_COUNTER ? s.getInt(k) : s.getString(k)) : 'absent')
      log(`store ${when}: counter=${get(KEY_COUNTER)} turnOff=[${get(KEY_TURN_OFF)}] willSuspend=[${get(KEY_SUSPEND)}]`)
      const beatOf = (k: string): string => get(k).split(' ')[0].replace('beat=', '')
      return `saved ${beatOf(KEY_COUNTER)} off ${beatOf(KEY_TURN_OFF)} susp ${beatOf(KEY_SUSPEND)}`
    } catch (e) {
      log(`store read failed: ${e}`)
      return 'store read failed'
    }
  }

  private clearStore(): void {
    try {
      const s = global.persistentStorageSystem.store
      for (const k of [KEY_COUNTER, KEY_TURN_OFF, KEY_SUSPEND]) s.remove(k)
    } catch (e) {
      log(`store clear failed: ${e}`)
    }
  }

  // Timing mode: one generator, one step per UpdateEvent.

  private *timing(): Generator<void, void, void> {
    this.show('PROBE\nlook ahead, hands down')
    yield* this.wait(START_S)
    yield* this.framePhases()
    yield* this.searchPhase()
    yield* this.answersPhase()
    yield* this.observePhase()
    yield* this.previewPhase()
    this.battery('at end')
    for (const t of this.throttles) log(t)
    log(`done throttleEvents=${this.throttles.length}`)
    this.show('PROBE done\nyou can take them off')
  }

  private *wait(seconds: number): Generator<void, void, void> {
    const until = nowMs() + seconds * 1000
    while (nowMs() < until) yield
  }

  private *idle(frames: number): Generator<void, void, void> {
    for (let i = 0; i < frames; i++) yield
  }

  private *framePhases(): Generator<void, void, void> {
    const phases: [string, () => void][] = [
      ['F0 nothing', () => { this.panel.enabled = false }],
      ['F1 static', () => this.show('PROBE F1\nstatic panel')],
      ['F2 text', () => { this.show('count 0'); this.tickText = true; this.textAtMs = nowMs(); this.ticks = 0 }],
      ['F3 motion', () => { this.show('PROBE F3\nmoving square'); this.moveDot = true }],
    ]
    // The square is part of the panel in F1 to F3; it moves only in F3 and in the search phases.
    for (const [name, enter] of phases) {
      this.tickText = false
      this.moveDot = false
      enter()
      log(`${name} begin`)
      yield* this.wait(SETTLE_S)
      const frames = new Frames()
      this.sink = frames
      yield* this.wait(FRAME_PHASE_S)
      this.sink = null
      frames.log(name)
    }
  }

  /**
   * One cold search in steps. The loop in a frame stops at the budget, when the first answer turns ready, or when
   * the job is done. Nothing is logged in here.
   */
  private *search(index: number, budgetMs: number, frames: Frames | null): Generator<void, SearchRun, void> {
    this.core.clearCalcCache()
    yield* this.idle(5)
    const c = this.cases.turns[index]
    const run: SearchRun = {
      firstMs: -1, fullMs: -1, firstFrames: 0, frames: 0, computeMs: 0, units: 0, longest: {},
      firstKey: '', fullKey: '', warnings: '',
    }
    this.sink = frames
    const start = nowMs()
    const job = this.core.createTurnJob(c.state, JOB_OPTS)
    let phase: string = 'setup'
    let done = false
    while (!done) {
      const t0 = nowMs()
      let t = t0
      run.frames++
      do {
        const p = job.step(1)
        const after = nowMs()
        const unit = after - t
        run.computeMs += unit
        if (!(run.longest[phase] >= unit)) run.longest[phase] = unit
        phase = p.phase
        run.units = p.units
        done = p.done
        t = after
        if (p.provisionalReady && run.firstMs < 0) {
          run.firstMs = after - start
          run.firstFrames = run.frames
          break
        }
      } while (!done && t - t0 < budgetMs)
      if (done) run.fullMs = nowMs() - start
      yield
    }
    this.sink = null
    const first = job.provisional()
    const full = job.result()
    run.firstKey = first && first.ranked.length ? first.ranked[0].key : 'none'
    run.fullKey = full && full.ranked.length ? full.ranked[0].key : 'none'
    const codes = (r: any): string => (r ? r.warnings.map((w: any) => w.code).join(',') : '')
    run.warnings = `first[${codes(first)}] full[${codes(full)}]`
    return run
  }

  private longest(run: SearchRun): string {
    return Object.keys(run.longest).map(k => `${k}=${f1(run.longest[k])}`).join(' ')
  }

  private *searchPhase(): Generator<void, void, void> {
    this.show('PROBE search\nin steps')
    this.moveDot = true
    log('S search begin')
    yield* this.wait(SETTLE_S)
    for (const budget of BUDGETS_MS) {
      for (const index of SEARCH_CASES) {
        const label = `S case=${index} budget=${budget}`
        const frames = new Frames()
        const runs: SearchRun[] = []
        for (let r = 0; r < RUNS; r++) {
          const run: SearchRun = yield* this.search(index, budget, frames)
          runs.push(run)
          log(`${label} run=${r + 1} first=${f1(run.firstMs)} full=${f1(run.fullMs)} compute=${f1(run.computeMs)} firstFrames=${run.firstFrames} frames=${run.frames} units=${run.units}`)
          log(`${label} run=${r + 1} longest ${this.longest(run)}`)
        }
        log(`${label} summary first=${runs.map(x => f1(x.firstMs)).join('/')} full=${runs.map(x => f1(x.fullMs)).join('/')}`)
        frames.log(label)
      }
    }
    log('S search end')
  }

  private *answersPhase(): Generator<void, void, void> {
    log('A answers begin')
    let passed = 0
    const total = this.cases.turns.length
    for (let i = 0; i < total; i++) {
      const c = this.cases.turns[i]
      const run: SearchRun = yield* this.search(i, OTHER_BUDGET_MS, null)
      const firstOk = run.firstKey === c.expect.first
      const fullOk = run.fullKey === c.expect.device
      if (firstOk) passed++
      if (fullOk) passed++
      log(`A case=${i} ${c.name} first ${firstOk ? 'PASS' : 'FAIL'} got=${run.firstKey} want=${c.expect.first}`)
      log(`A case=${i} ${c.name} full ${fullOk ? 'PASS' : 'FAIL'} got=${run.fullKey} want=${c.expect.device}`)
      log(`A case=${i} firstMs=${f1(run.firstMs)} fullMs=${f1(run.fullMs)} compute=${f1(run.computeMs)} ${run.warnings} longest ${this.longest(run)}`)
    }
    log(`A answers end passed=${passed} of ${total * 2}`)
  }

  private moveEvent(index: number): any {
    const state = this.cases.turns[index].state
    const opp = state.sides.opp
    const me = state.sides.me
    return {
      type: 'MoveUsed', side: 'opp', species: opp.team[opp.actives[0]].species, move: OBSERVE_MOVES[index],
      target: me.team[me.actives[0]].species, source: 'tap', confidence: 1,
    }
  }

  private timeObserve(index: number): {ms: number; ok: boolean; why: string} {
    const state = this.cases.turns[index].state
    const ev = this.moveEvent(index)
    const t = nowMs()
    const r = this.core.observe(state, ev, OBSERVE_OPTS)
    const ms = nowMs() - t
    return {ms, ok: r.ok, why: r.ok ? '' : JSON.stringify(r.error)}
  }

  private *observePhase(): Generator<void, void, void> {
    this.show('PROBE observe')
    log('O observe begin')
    for (const index of OBSERVE_CASES) {
      const ev = this.moveEvent(index)
      log(`O case=${index} event ${ev.species} ${ev.move} -> ${ev.target}`)
      const cold: number[] = []
      const warm: number[] = []
      let ok = true
      let why = ''
      for (let r = 0; r < RUNS; r++) {
        this.core.clearCalcCache()
        yield* this.idle(5)
        const x = this.timeObserve(index)
        cold.push(x.ms)
        ok = ok && x.ok
        why = why || x.why
        yield* this.idle(2)
      }
      for (let r = 0; r < RUNS; r++) {
        yield* this.search(index, OTHER_BUDGET_MS, null)
        const x = this.timeObserve(index)
        warm.push(x.ms)
        ok = ok && x.ok
        why = why || x.why
        yield* this.idle(2)
      }
      log(`O case=${index} ok=${ok} ${why} cold=${cold.map(f1).join('/')} warm=${warm.map(f1).join('/')}`)
    }
    log('O observe end')
  }

  private *previewPhase(): Generator<void, void, void> {
    this.show('PROBE preview')
    this.moveDot = true
    log('P preview begin')
    for (let r = 0; r < RUNS; r++) {
      this.core.clearCalcCache()
      yield* this.idle(5)
      const units: number[] = []
      const frames = new Frames()
      this.sink = frames
      const start = nowMs()
      const job = this.core.createSelectJob(this.cases.preview, {profile: 'device'})
      const setupMs = nowMs() - start
      let done = false
      let cells = 0
      while (!done) {
        const t0 = nowMs()
        let t = t0
        do {
          const p = job.step(1)
          const after = nowMs()
          units.push(after - t)
          t = after
          done = p.done
          cells = p.cellsTotal
        } while (!done && t - t0 < OTHER_BUDGET_MS)
        yield
      }
      const wallMs = nowMs() - start
      this.sink = null
      const result = job.result()
      const label = `P run=${r + 1}`
      const compute = units.reduce((a, b) => a + b, setupMs)
      const top = units.map((ms, i) => [ms, i]).sort((a, b) => b[0] - a[0]).slice(0, 10)
      log(`${label} cells=${cells} options=${result ? result.options.length : 'none'} setup=${f1(setupMs)} compute=${f1(compute)} wall=${f1(wallMs)}`)
      log(`${label} units ${stats(units)} rankUnit=${f1(units[units.length - 1])}`)
      log(`${label} longest ms@index ${top.map(([ms, i]) => `${f1(ms)}@${i}`).join(' ')}`)
      frames.log(label)
    }
    log('P preview end')
  }
}
