// Finds why the Lens stops. Draws nothing. Logs [DIAG] lines.
// Set COND, then push. One condition per push.
// Needs the two bundles: `npm run build:bundle` in vgc-helper.

type Cond = 'R3' | 'R3s' | 'C0' | 'C1' | 'C2' | 'C3' | 'C4' | 'C5'

// R3 repeat of run 3 | R3s same timing, CPU spin | C0 idle, worn | C1 idle, on the table
// C2 spin 10 s blocks | C3 spin 20 ms per frame | C4 memory growth | C5 device advise back to back
const COND: Cond = 'C0'

// The editor Preview stops the work after this time, so it does not load the Mac for ever.
const EDITOR_LIMIT_MS = 60000

// Run 3 order: tiers, then cases 0, 4 and 5.
const CASES = [0, 4, 5]
const TIERS: [string, number, number][] = [['t10x4', 10, 4], ['t20x4', 20, 4], ['t40x4', 40, 4], ['t40x6', 40, 6]]
// Cold + warm device times of run 3 in ms, [tier][case]. The last value was not measured; it is an estimate.
const R3S_BLOCKS = [[1429, 1235, 1137], [2008, 2057, 1863], [3479, 3801, 3475], [5043, 5451, 5000]]

const GAP_FRAMES = 10
const C4_CHUNK = 2048
const C4_CHUNK_MB = C4_CHUNK * 8 / 1048576

const nowMs = (): number => getRealTimeNanos() / 1e6

@component
export class VgcDiag extends BaseScriptComponent {
  private core: any = null
  private cases: any = null
  private startMs: number = 0
  private hbMs: number = 0
  private hbSeq: number = 0
  private maxDt: number = 0
  private blocks: number = 0
  private job: number = 0
  private wait: number = GAP_FRAMES
  private chunks: number[][] = []
  private stopped: boolean = false

  onAwake(): void {
    this.createEvent('OnStartEvent').bind(() => this.onStart())
    this.createEvent('UpdateEvent').bind(() => this.onUpdate())
    this.createEvent('OnPauseEvent').bind(() => this.log('OnPauseEvent'))
    this.createEvent('OnResumeEvent').bind(() => this.log('OnResumeEvent'))
    this.createEvent('TurnOffEvent').bind(() => this.log('TurnOffEvent'))
  }

  private log(text: string): void {
    console.log(`[DIAG] ${text} cond=${COND} t=${nowMs().toFixed(0)}`)
  }

  private onStart(): void {
    this.startMs = nowMs()
    this.hbMs = this.startMs
    this.log('run start')
    this.watchDevice()
    try {
      const t = nowMs()
      this.core = require('./vgc-core.bundle.js')
      this.cases = require('./vgc-cases.bundle.js')
      this.log(`bundles loaded ms=${(nowMs() - t).toFixed(0)}`)
    } catch (e) {
      console.error(`[DIAG] load failed: ${e} ${(e as Error).stack}`)
    }
  }

  private watchDevice(): void {
    try {
      SnapOS.onThrottleStateChanged.add((s) => this.log(`throttle mode=${s.mode} frameFactor=${s.frameFactor}`))
    } catch (e) {
      this.log(`throttle unavailable: ${e}`)
    }
    const battery = (when: string, s: BatteryStateArgs) =>
      this.log(`battery ${when} level=${s.batteryLevel} charging=${s.isCharging}`)
    try {
      battery('start', global.deviceInfoSystem.getBatteryState())
      global.deviceInfoSystem.onBatteryStateChanged.add((s) => battery('change', s))
    } catch (e) {
      this.log(`battery unavailable: ${e}`)
    }
  }

  private onUpdate(): void {
    const dt = getDeltaTime() * 1000
    if (dt > this.maxDt) this.maxDt = dt
    const now = nowMs()
    if (now - this.hbMs >= 1000) {
      const mem = (this.chunks.length * C4_CHUNK_MB).toFixed(1)
      console.log(`[DIAG] hb seq=${++this.hbSeq} t=${now.toFixed(0)} dt=${dt.toFixed(0)} maxdt=${this.maxDt.toFixed(0)} cond=${COND} mem=${mem} blocks=${this.blocks}`)
      this.hbMs = now
      this.maxDt = 0
    }
    if (this.stopped) return
    if (global.deviceInfoSystem.isEditor() && now - this.startMs > EDITOR_LIMIT_MS) {
      this.stopped = true
      this.chunks = []
      this.log('editor limit reached, work stopped')
      return
    }
    try {
      this.work(now)
    } catch (e) {
      this.stopped = true
      console.error(`[DIAG] work failed: ${e} ${(e as Error).stack}`)
    }
  }

  private work(now: number): void {
    switch (COND) {
      case 'R3': return this.run3(false)
      case 'R3s': return this.run3(true)
      case 'C0':
      case 'C1': return
      case 'C2': return this.block('spin10s', () => this.spin(10000))
      case 'C3':
        // Not logged per frame: the heartbeat carries the block count.
        this.spin(20)
        this.blocks++
        return
      case 'C4': return this.grow(now)
      case 'C5': {
        const c = this.cases.turns[0]
        return this.block(`advise device ${c.name}`, () => {
          this.core.clearCalcCache()
          this.core.advise(c.state, {profile: 'device', infer: {hpRounding: 'floor'}})
        })
      }
    }
  }

  private run3(spinOnly: boolean): void {
    if (this.wait > 0) {
      this.wait--
      return
    }
    this.wait = GAP_FRAMES
    const i = this.job++ % (TIERS.length * CASES.length)
    const tier = Math.floor(i / CASES.length)
    const [name, mine, opp] = TIERS[tier]
    const c = this.cases.turns[CASES[i % CASES.length]]
    if (spinOnly) {
      this.block(`spin as ${name} | ${c.name}`, () => this.spin(R3S_BLOCKS[tier][i % CASES.length]))
      return
    }
    const opts = {
      profile: 'device',
      config: {search: {maxMyJoints: mine, maxPairs: mine * opp, oppTopK: opp}},
      infer: {hpRounding: 'floor'}
    }
    this.block(`${name} | ${c.name}`, () => {
      this.core.clearCalcCache()
      this.core.advise(c.state, opts)
      this.core.advise(c.state, opts)
    })
  }

  private block(name: string, run: () => void): void {
    const n = ++this.blocks
    const t = nowMs()
    this.log(`start n=${n} ${name}`)
    run()
    this.log(`end n=${n} ms=${(nowMs() - t).toFixed(0)}`)
  }

  private spin(ms: number): void {
    const until = nowMs() + ms
    while (nowMs() < until) {
      // busy wait
    }
  }

  // 5 MB (at 8 bytes per number) more every 10 s, up to 300 MB, in small chunks.
  private grow(now: number): void {
    const targetMb = Math.min(300, 5 * (Math.floor((now - this.startMs) / 10000) + 1))
    for (let k = 0; k < 2 && this.chunks.length * C4_CHUNK_MB < targetMb; k++) {
      const chunk: number[] = []
      for (let j = 0; j < C4_CHUNK; j++) chunk.push(j + 0.5)
      this.chunks.push(chunk)
    }
  }
}
