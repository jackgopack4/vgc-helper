// Runs the bundled vgc-core on fixed positions and logs [VGC] lines with timings. It draws nothing.
// Build the two bundles first: `npm run build:bundle` in vgc-helper.

interface Job { run: () => void }

@component
export class VgcCoreSmoke extends BaseScriptComponent {
  private jobs: Job[] = []
  private next: number = 0
  private frames: number = 0
  private failures: number = 0

  onAwake(): void {
    this.createEvent('OnStartEvent').bind(() => this.onStart())
    this.createEvent('UpdateEvent').bind(() => this.onUpdate())
  }

  private onStart(): void {
    try {
      let t = Date.now()
      const core = require('./vgc-core.bundle.js')
      console.log(`[VGC] load core ${Date.now() - t} ms`)
      t = Date.now()
      const cases = require('./vgc-cases.bundle.js')
      console.log(`[VGC] load cases ${Date.now() - t} ms`)
      this.queue(core, cases)
    } catch (e) {
      console.error(`[VGC] load failed: ${e} ${(e as Error).stack}`)
    }
  }

  private queue(core: any, cases: any): void {
    // One slow turn-1 position and two typical ones, each at several search sizes, smallest first.
    const picked = cases.turns.filter((c: any, i: number) => i === 0 || i === 4 || i === 5)
    const small = (mine: number, opp: number, extra: any = {}) =>
      ({profile: 'device', config: {search: {maxMyJoints: mine, maxPairs: mine * opp, oppTopK: opp, ...extra}}})
    const lean = {maxCandidates: 2, maxOppMoves: 3, maxUnknownBench: 1}
    const tiers: [string, any][] = [
      ['t10x4', small(10, 4)], ['t20x4', small(20, 4)], ['t40x4', small(40, 4)],
      ['t40x6', small(40, 6)], ['t40x6lean', small(40, 6, lean)], ['device', {profile: 'device'}]
    ]
    for (const [name, opts] of tiers) {
      for (const c of picked) {
        this.jobs.push({
          run: () => {
            core.clearCalcCache()
            const o = {...opts, infer: {hpRounding: 'floor'}}
            let t = Date.now()
            const r = core.advise(c.state, o)
            const cold = Date.now() - t
            t = Date.now()
            core.advise(c.state, o)
            console.log(`[VGC] ${name} | ${c.name} | cold ${cold} ms | warm ${Date.now() - t} ms | pairs ${r.stats.pairs} | calcs ${r.stats.calcComputed} | mine ${r.stats.myJoints} opp ${r.stats.oppJoints}`)
          }
        })
      }
    }
  }

  private onUpdate(): void {
    // One job per 10 frames, so the preview and the device stay responsive between calls.
    if (this.next >= this.jobs.length || ++this.frames % 10 !== 0) return
    try {
      this.jobs[this.next].run()
    } catch (e) {
      this.failures++
      console.error(`[VGC] job ${this.next} failed: ${e} ${(e as Error).stack}`)
    }
    if (++this.next === this.jobs.length) console.log(`[VGC] done, ${this.failures} failures`)
  }
}
