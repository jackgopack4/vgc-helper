// Voice reading test: shows one prompt at a time and logs what AsrModule hears. A test tool, not product UI.
// Logs [VRT] lines, one JSON object each. No audio and no camera. Format: .claude/handoffs/reading-test-lens.md
import {BackPlate} from 'UIKit.lspkg/Scripts/BackPlate'
import {Button} from 'UIKit.lspkg/Scripts/Components/Button/Button'
import {LIST_VERSION, NAME_PROMPTS, PHRASE_PROMPTS, Prompt, namePrompt} from './reading-list'

// Editor Preview only, to test the flow without speech. Both must be off in a commit.
/** Made-up results in place of AsrModule. */
const SIMULATE = false
/** 1 to 3: start that block without a pinch. 0: wait on the start screen. */
const AUTOSTART = 0

const EDITOR = global.deviceInfoSystem.isEditor()
const QUIET_MS = 1500
const GUARD_MS = 700
const RETRY_MS = 2000
const PANEL_DISTANCE_CM = 110
const PANEL_DROP_CM = 10
const STATE_KEY = 'vrtState'
const LOG_KEY = 'vrtLog.'
const DUMP_PER_FRAME = 4

interface Settings {
  setting: 'base' | 'silence500' | 'highspeed' | 'hint'
  mode: 'HighAccuracy' | 'HighSpeed'
  silenceMs: number
  language: string
  /** The candidate names go in `textBefore`. */
  hint: boolean
}
const BASE: Settings = {setting: 'base', mode: 'HighAccuracy', silenceMs: 750, language: 'en', hint: false}
const VARIANTS: Settings[] = [
  {setting: 'silence500', mode: 'HighAccuracy', silenceMs: 500, language: 'en', hint: false},
  {setting: 'highspeed', mode: 'HighSpeed', silenceMs: 750, language: 'en', hint: false},
  {setting: 'hint', mode: 'HighAccuracy', silenceMs: 750, language: 'en', hint: true},
]

interface Item {
  prompt: Prompt
  settings: Settings
}
type BlockId = 1 | 2 | 3
const BLOCKS: BlockId[] = [1, 2, 3]
const TITLE: Record<number, string> = {1: 'Block 1: muted', 2: 'Block 2: game sound', 3: 'Block 3: settings'}
const INTRO: Record<number, string> = {
  1: 'Mute the game.\nRead each line once, in your normal voice.',
  2: 'Turn the game sound on, at your usual volume.\nRead each line once.',
  3: 'Keep the game sound on.\nThe same phrases, with other settings.',
}

interface Progress {
  run: number
  index: number
  attempt: number
}
interface State {
  /** Changes when the prompts change, so a saved index never points at another prompt. */
  key: string
  blocks: Record<string, Progress>
  /** The prompt on screen. Still set at launch: the Lens closed while it was open. */
  open: {sid: number; block: BlockId; run: number; index: number; attempt: number; id: string; setting: string} | null
  logCount: number
}

interface Reading {
  item: Item
  shownMs: number
  asrStartMs: number | null
  results: {ms: number; isFinal: boolean; text: string}[]
  errors: {ms: number; code: string}[]
}
type End = 'auto' | 'next' | 'skip' | 'redo' | 'menu'

const nowMs = (): number => getRealTimeNanos() / 1e6

const hash = (s: string): number => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}

/** The user's own names, from the git-ignored own-team.js: `module.exports = {species: [...], moves: [...]}`. */
function ownTeam(): {species: string[]; moves: string[]} {
  try {
    const own = require('./own-team')
    return {species: own.species || [], moves: own.moves || []}
  } catch (e) {
    return {species: [], moves: []}
  }
}

@component
export class VgcReadingTest extends BaseScriptComponent {
  @input
  cameraObject: SceneObject

  private asr: AsrModule = require('LensStudio:AsrModule')

  private lists: Record<number, Item[]> = {}
  private state: State
  private sid: number = 0
  private block: BlockId = 1
  private reading: Reading | null = null
  private last: string = ''
  /** The attempt number of the prompt before this one, so that Redo can go back to it. */
  private prevAttempt: number = 0

  /** Every session start and stop takes a new generation. Events of an older one are dropped. */
  private generation: number = 0
  private listening: string | null = null
  private dirty: boolean = false
  private advanceAt: number = -1
  private retryAt: number = -1
  private screenAtMs: number = 0
  private simulated: {at: number; text: string; isFinal: boolean}[] = []
  private dumpAt: number = -1

  private panel: SceneObject
  private big: Text
  private small: Text
  private buttons: Record<string, SceneObject> = {}

  onAwake(): void {
    this.createEvent('OnStartEvent').bind(() => this.onStart())
    this.createEvent('UpdateEvent').bind(() => this.onUpdate())
  }

  private onStart(): void {
    this.sid = Date.now()
    const own = ownTeam()
    const ownPrompts: Prompt[] = []
    const have = (p: Prompt): boolean => NAME_PROMPTS.concat(ownPrompts).some(x => x.id === p.id)
    for (const p of own.species.map(x => namePrompt('species', x)).concat(own.moves.map(x => namePrompt('move', x)))) {
      if (!have(p)) ownPrompts.push(p)
    }
    const all: Item[] = NAME_PROMPTS.concat(ownPrompts, PHRASE_PROMPTS).map(prompt => ({prompt, settings: BASE}))
    this.lists = {1: all, 2: all, 3: this.settingsBlock()}
    this.state = this.loadState(`v${LIST_VERSION}:${all.length}:${hash(all.map(i => i.prompt.id).join(','))}`)
    this.emit({type: 'session', editor: EDITOR, simulated: this.simulate(), list: LIST_VERSION, ownPrompts: ownPrompts.length})
    this.closeLost()
    this.buildPanel()
    this.place()
    this.showStart()
    if (EDITOR && AUTOSTART > 0) {
      this.block = AUTOSTART as BlockId
      this.startBlock()
    }
  }

  /** Ten phrases per setting in turn, so that practice and tiredness fall on all three alike. */
  private settingsBlock(): Item[] {
    const out: Item[] = []
    for (let from = 0; from < PHRASE_PROMPTS.length; from += 10) {
      for (const settings of VARIANTS) {
        for (const prompt of PHRASE_PROMPTS.slice(from, from + 10)) out.push({prompt, settings})
      }
    }
    return out
  }

  private simulate(): boolean {
    return EDITOR && SIMULATE
  }

  // Screens

  private showStart(): void {
    this.setScreen(['b1', 'b2', 'b3', 'dump'])
    const progress = BLOCKS.map(b => {
      const p = this.state.blocks[b]
      const n = this.lists[b].length
      return `${TITLE[b]}  ${p.index >= n ? 'done' : `${p.index}/${n}`}`
    })
    this.big.text = 'Voice reading test'
    this.small.text = progress.join('\n')
  }

  private showReady(block: BlockId): void {
    this.block = block
    this.setScreen(['start', 'back'])
    const p = this.state.blocks[block]
    const n = this.lists[block].length
    const where = p.index >= n ? 'Done. Start runs it again.' : p.index > 0 ? `Goes on at ${p.index + 1} of ${n}.` : `${n} lines.`
    this.big.text = TITLE[block]
    this.small.text = `${INTRO[block]}\n${where}`
  }

  private startBlock(): void {
    const p = this.state.blocks[this.block]
    if (p.index >= this.lists[this.block].length) {
      p.run++
      p.index = 0
      p.attempt = 1
    }
    this.last = ''
    this.prevAttempt = 0
    this.dirty = true
    this.place()
    this.showPrompt()
  }

  private showPrompt(): void {
    const p = this.state.blocks[this.block]
    const list = this.lists[this.block]
    if (p.index >= list.length) {
      this.stopListening()
      this.save()
      this.setScreen(['back'])
      this.big.text = `${TITLE[this.block]} done`
      this.small.text = this.last
      return
    }
    const item = list[p.index]
    this.setScreen(['next', 'redo', 'skip', 'menu'])
    this.reading = {item, shownMs: nowMs(), asrStartMs: null, results: [], errors: []}
    this.state.open = {
      sid: this.sid, block: this.block, run: p.run, index: p.index, attempt: p.attempt,
      id: item.prompt.id, setting: item.settings.setting,
    }
    this.save()
    this.big.text = item.prompt.text
    this.small.text = `${p.index + 1} / ${list.length}\n${this.last}`
    this.advanceAt = -1
    this.retryAt = -1
    this.listen()
    if (this.simulate()) this.queueSimulated(item.prompt.text)
  }

  private finish(end: End): void {
    const r = this.reading
    if (!r) return
    const p = this.state.blocks[this.block]
    this.reading = null
    this.advanceAt = -1
    this.retryAt = -1
    this.simulated = []
    // An utterance still open, or an error, would leak into the next prompt: start a new session.
    const open = r.results.length > 0 && !r.results[r.results.length - 1].isFinal
    if (open || r.errors.length > 0 || end === 'redo' || end === 'skip') this.dirty = true
    this.emit({
      type: 'reading', block: this.block, run: p.run, index: p.index, attempt: p.attempt,
      id: r.item.prompt.id, kind: r.item.prompt.kind, text: r.item.prompt.text, ...r.item.settings,
      end, asrStartMs: r.asrStartMs, totalMs: Math.round(nowMs() - r.shownMs), results: r.results, errors: r.errors,
    })
    const finals = r.results.filter(x => x.isFinal).map(x => x.text)
    this.last = `last: ${r.item.prompt.text}\nheard: ${finals.length ? finals.join(' / ') : '(nothing final)'}`
    this.state.open = null
    if (end === 'redo') {
      p.attempt++
    } else if (end !== 'menu') {
      this.prevAttempt = p.attempt
      p.index++
      p.attempt = 1
    }
    this.save()
  }

  // Buttons. A pinch just after the screen changed is ignored: it was meant for the screen before.

  private press(key: string): void {
    if (nowMs() - this.screenAtMs < GUARD_MS) return
    if (key === 'b1' || key === 'b2' || key === 'b3') this.showReady(Number(key.charAt(1)) as BlockId)
    else if (key === 'back') this.showStart()
    else if (key === 'start') this.startBlock()
    else if (key === 'dump') this.startDump()
    else if (key === 'next') this.advance('next')
    else if (key === 'skip') this.advance('skip')
    else if (key === 'redo') this.redo()
    else if (key === 'menu') this.menu()
  }

  private advance(end: End): void {
    this.finish(end)
    this.showPrompt()
  }

  /** With nothing heard for this prompt yet, Redo goes back to the one before. */
  private redo(): void {
    const r = this.reading
    if (!r) return
    const p = this.state.blocks[this.block]
    if (r.results.length === 0 && r.errors.length === 0 && this.prevAttempt > 0 && p.index > 0) {
      p.index--
      p.attempt = this.prevAttempt + 1
      this.prevAttempt = 0
      this.dirty = true
      this.last = ''
    } else {
      this.finish('redo')
    }
    this.showPrompt()
  }

  private menu(): void {
    this.finish('menu')
    this.stopListening()
    this.showStart()
  }

  // Speech

  private listen(): void {
    const r = this.reading
    if (!r) return
    const settings = r.item.settings
    const hint = settings.hint ? (r.item.prompt.species || []).concat(r.item.prompt.moves || []).join(', ') : ''
    const key = `${settings.mode}|${settings.silenceMs}|${settings.language}|${hint}`
    if (this.listening === key && !this.dirty) return
    this.dirty = false
    this.listening = key
    const generation = ++this.generation
    if (this.simulate()) {
      r.asrStartMs = Math.round(nowMs() - r.shownMs)
      return
    }
    const start = (): void => {
      if (generation !== this.generation) return
      try {
        const options = AsrModule.AsrTranscriptionOptions.create()
        options.mode = settings.mode === 'HighSpeed' ? AsrModule.AsrMode.HighSpeed : AsrModule.AsrMode.HighAccuracy
        options.silenceUntilTerminationMs = settings.silenceMs
        options.language = settings.language
        if (hint) options.textBefore = hint
        options.onTranscriptionUpdateEvent.add(e => this.onResult(generation, e.text, e.isFinal))
        options.onTranscriptionErrorEvent.add(code => this.onError(generation, this.codeName(code)))
        this.asr.startTranscribing(options)
        if (this.reading) this.reading.asrStartMs = Math.round(nowMs() - this.reading.shownMs)
      } catch (e) {
        this.onError(generation, `start failed: ${e}`)
      }
    }
    this.asr.stopTranscribing().then(start, start)
  }

  private stopListening(): void {
    this.generation++
    this.listening = null
    if (this.simulate()) return
    this.asr.stopTranscribing().catch((e: unknown) => console.log(`[VRT-DIAG] stop failed: ${e}`))
  }

  private codeName(code: AsrModule.AsrStatusCode): string {
    if (code === AsrModule.AsrStatusCode.InternalError) return 'InternalError'
    if (code === AsrModule.AsrStatusCode.Unauthenticated) return 'Unauthenticated'
    if (code === AsrModule.AsrStatusCode.NoInternet) return 'NoInternet'
    return `code ${code}`
  }

  private onResult(generation: number, text: string, isFinal: boolean): void {
    const r = this.reading
    if (generation !== this.generation || !r) return
    r.results.push({ms: Math.round(nowMs() - r.shownMs), isFinal, text})
    // A final with no text at all (silence) does not move on.
    const heard = r.results.some(x => x.text.trim() !== '')
    this.advanceAt = isFinal && heard ? nowMs() + QUIET_MS : -1
    this.small.text = `${this.state.blocks[this.block].index + 1} / ${this.lists[this.block].length}\nhearing: ${text}`
  }

  private onError(generation: number, code: string): void {
    const r = this.reading
    if (generation !== this.generation || !r) return
    r.errors.push({ms: Math.round(nowMs() - r.shownMs), code})
    this.listening = null
    this.advanceAt = -1
    this.retryAt = nowMs() + RETRY_MS
    this.small.text = `speech error: ${code}\ntrying again`
  }

  private queueSimulated(text: string): void {
    const t = nowMs()
    this.simulated = [
      {at: t + 900, text: text.split(' ')[0], isFinal: false},
      {at: t + 1200, text, isFinal: true},
    ]
  }

  private onUpdate(): void {
    const now = nowMs()
    if (this.simulated.length && now >= this.simulated[0].at) {
      const s = this.simulated.shift() as {text: string; isFinal: boolean}
      this.onResult(this.generation, s.text, s.isFinal)
    }
    if (this.retryAt >= 0 && now >= this.retryAt) {
      this.retryAt = -1
      this.listen()
    }
    if (this.advanceAt >= 0 && now >= this.advanceAt) this.advance('auto')
    if (this.dumpAt >= 0) this.dumpStep()
  }

  // Progress and log

  private loadState(key: string): State {
    const blank = (): Progress => ({run: 1, index: 0, attempt: 1})
    const fresh: State = {key, blocks: {1: blank(), 2: blank(), 3: blank()}, open: null, logCount: 0}
    try {
      const store = global.persistentStorageSystem.store
      if (!store.has(STATE_KEY)) return fresh
      const saved = JSON.parse(store.getString(STATE_KEY)) as State
      if (saved.key === key) return saved
      // Other prompts: keep the log, start new runs.
      for (const b of BLOCKS) fresh.blocks[b].run = saved.blocks[b].run + 1
      fresh.logCount = saved.logCount
    } catch (e) {
      console.log(`[VRT-DIAG] state not read: ${e}`)
    }
    return fresh
  }

  private save(): void {
    try {
      global.persistentStorageSystem.store.putString(STATE_KEY, JSON.stringify(this.state))
    } catch (e) {
      console.log(`[VRT-DIAG] state not saved: ${e}`)
    }
  }

  /** A prompt that was open when the Lens closed counts as a failure. Its results are gone; it is asked again. */
  private closeLost(): void {
    const o = this.state.open
    if (!o) return
    this.emit({
      type: 'reading', block: o.block, run: o.run, index: o.index, attempt: o.attempt, id: o.id, setting: o.setting,
      end: 'lost', lostSid: o.sid, results: [], errors: [],
    })
    const p = this.state.blocks[o.block]
    if (p.run === o.run && p.index === o.index) p.attempt = o.attempt + 1
    this.state.open = null
    this.save()
  }

  /** Prints one log line and keeps a copy, in case the log link drops. */
  private emit(record: object): void {
    const line = JSON.stringify({v: 1, sid: this.sid, at: Date.now(), ...record})
    console.log(`[VRT] ${line}`)
    try {
      global.persistentStorageSystem.store.putString(`${LOG_KEY}${this.state.logCount}`, line)
      this.state.logCount++
      this.save()
    } catch (e) {
      console.log(`[VRT-DIAG] log copy not saved: ${e}`)
    }
  }

  private startDump(): void {
    this.setScreen([])
    this.big.text = 'Sending the log'
    this.dumpAt = 0
  }

  private dumpStep(): void {
    const store = global.persistentStorageSystem.store
    for (let i = 0; i < DUMP_PER_FRAME && this.dumpAt < this.state.logCount; i++, this.dumpAt++) {
      console.log(`[VRT] ${store.getString(`${LOG_KEY}${this.dumpAt}`)}`)
    }
    this.small.text = `${this.dumpAt} / ${this.state.logCount}`
    if (this.dumpAt >= this.state.logCount) {
      this.dumpAt = -1
      this.setScreen(['back'])
      this.big.text = 'Log sent'
    }
  }

  // Panel

  private setScreen(show: string[]): void {
    this.screenAtMs = nowMs()
    for (const key of Object.keys(this.buttons)) this.buttons[key].enabled = show.indexOf(key) >= 0
  }

  /** In front of where the wearer looks now, a little low, then fixed in the world. */
  private place(): void {
    const camera = this.cameraObject.getTransform()
    const look = camera.getWorldRotation().multiplyVec3(new vec3(0, 0, -1))
    const level = new vec3(look.x, 0, look.z)
    const ahead = level.length < 0.01 ? new vec3(0, 0, -1) : level.normalize()
    const at = camera.getWorldPosition().add(ahead.uniformScale(PANEL_DISTANCE_CM)).add(new vec3(0, -PANEL_DROP_CM, 0))
    const t = this.panel.getTransform()
    t.setWorldPosition(at)
    t.setWorldRotation(quat.lookAt(ahead.uniformScale(-1), vec3.up()))
  }

  private buildPanel(): void {
    this.panel = global.scene.createSceneObject('VgcReadingPanel')

    const plate = this.child(this.panel, 'Plate', new vec3(0, 0, 0))
    const back = plate.createComponent(BackPlate.getTypeName()) as BackPlate
    back.size = new vec2(36, 22)
    back.style = 'dark'

    this.big = this.text(this.panel, new vec3(0, 5.5, 1), 90, 34, 7)
    this.small = this.text(this.panel, new vec3(0, -1.5, 1), 46, 34, 7)

    // Each screen shows its own row. One pinch of either hand presses a button.
    this.button('b1', 'Muted', -12, 7)
    this.button('b2', 'Sound', -4, 7)
    this.button('b3', 'Settings', 4, 7)
    this.button('dump', 'Send log', 12, 7)
    this.button('start', 'Start', -5, 9)
    this.button('back', 'Back', 5, 9)
    this.button('next', 'Next', -12, 7)
    this.button('redo', 'Redo', -4, 7)
    this.button('skip', 'Skip', 4, 7)
    this.button('menu', 'Menu', 12, 7)
  }

  private button(key: string, title: string, x: number, width: number): void {
    const object = this.child(this.panel, `Button ${key}`, new vec3(x, -8, 1))
    const label = this.text(object, new vec3(0, 0, 1.2), 42, width, 3)
    label.text = title
    const button = object.createComponent(Button.getTypeName()) as Button
    button.size = new vec3(width, 4.5, 1)
    button.initialize()
    button.onTriggerUp.add(() => this.press(key))
    this.buttons[key] = object
  }

  private text(parent: SceneObject, at: vec3, size: number, width: number, height: number): Text {
    const text = this.child(parent, 'Text', at).createComponent('Component.Text') as Text
    text.size = size
    text.textFill.color = new vec4(1, 1, 1, 1)
    text.horizontalOverflow = HorizontalOverflow.Wrap
    text.worldSpaceRect = Rect.create(-width / 2, width / 2, -height / 2, height / 2)
    text.renderOrder = 100
    text.text = ''
    return text
  }

  private child(parent: SceneObject, name: string, at: vec3): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(parent)
    o.getTransform().setLocalPosition(at)
    return o
  }
}
