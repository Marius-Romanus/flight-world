// Variómetro acústico: el pitido que deja al piloto de planeador mirar fuera mientras vira en una
// térmica. Subiendo, pitidos tanto más agudos y seguidos cuanto más se sube; en una descendencia
// fuerte, un tono grave continuo; entre medias, silencio.

/** subida (m/s) a partir de la cual pita, y caída a partir de la cual suena el tono grave */
const CLIMB_ON = 0.15
const SINK_ON = -2.5

export class VarioAudio {
  private ctx: AudioContext | null = null
  private osc: OscillatorNode | null = null
  private gain: GainNode | null = null
  private phase = 0

  private attach(ctx: AudioContext, out: AudioNode): void {
    if (this.ctx === ctx) return
    this.dispose()
    this.ctx = ctx
    this.osc = ctx.createOscillator()
    this.osc.type = 'triangle'
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.osc.connect(this.gain).connect(out)
    this.osc.start()
  }

  /** `vario`: energía total (m/s). `on`: se está volando y el variómetro está encendido. */
  update(dt: number, vario: number, on: boolean, audio: { ctx: AudioContext; node: AudioNode } | null, cockpit: boolean): void {
    if (!audio) return
    this.attach(audio.ctx, audio.node)
    const g = this.gain!
    const o = this.osc!
    const now = this.ctx!.currentTime
    let level = 0
    if (on && vario > CLIMB_ON) {
      const v = Math.min(6, vario)
      o.frequency.setTargetAtTime(520 + 150 * v, now, 0.03)
      // de 2 a 9 pitidos por segundo; cada uno ocupa la mitad de su ciclo
      this.phase = (this.phase + dt * (2 + 1.2 * v)) % 1
      level = this.phase < 0.5 ? 1 : 0
    } else if (on && vario < SINK_ON) {
      o.frequency.setTargetAtTime(Math.max(160, 300 + 30 * (vario - SINK_ON)), now, 0.05)
      level = 0.6
      this.phase = 0
    } else this.phase = 0
    g.gain.setTargetAtTime(level * (cockpit ? 0.05 : 0.02), now, 0.012)
  }

  dispose(): void {
    try {
      this.osc?.stop()
    } catch {
      /* ya parado */
    }
    this.osc?.disconnect()
    this.gain?.disconnect()
    this.ctx = null
    this.osc = null
    this.gain = null
  }
}
