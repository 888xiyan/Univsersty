import { mkdirSync, writeFileSync } from 'node:fs'

const rate = 22050
mkdirSync('public/assets/audio', { recursive: true })

writeFileSync('public/assets/audio/io_surface.wav', wav(loop(5, (t) => {
  return Math.sin(2 * Math.PI * 55 * t) * 0.16 + Math.sin(2 * Math.PI * 82 * t) * 0.07 + Math.sin(2 * Math.PI * 110 * t) * 0.03
})))

writeFileSync('public/assets/audio/boot_menu.wav', wav(loop(4, (t) => {
  return Math.sin(2 * Math.PI * 196 * t) * 0.07 + Math.sin(2 * Math.PI * 247 * t) * 0.045 + Math.sin(2 * Math.PI * 392 * t) * 0.02
})))

writeFileSync('public/assets/audio/sfx_land.wav', wav(burst(0.42, (t, n) => {
  const thud = Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 8)
  const grit = (hash(n) * 2 - 1) * Math.exp(-t * 10) * 0.35
  return (thud + grit) * 0.7
})))

writeFileSync('public/assets/audio/sfx_mine.wav', wav(burst(0.16, (t) => {
  return Math.sin(2 * Math.PI * 520 * t) * Math.exp(-t * 18) * 0.45
})))

writeFileSync('public/assets/audio/sfx_place.wav', wav(burst(0.12, (t) => {
  return Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 22) * 0.5
})))

writeFileSync('public/assets/audio/sfx_nova.wav', wav(burst(0.28, (t) => {
  const a = t < 0.12 ? Math.sin(2 * Math.PI * 660 * t) * Math.exp(-t * 12) : 0
  const b = t >= 0.1 ? Math.sin(2 * Math.PI * 880 * (t - 0.1)) * Math.exp(-(t - 0.1) * 10) : 0
  return (a + b) * 0.35
})))

function loop(seconds, sample) {
  const count = Math.floor(rate * seconds)
  const fade = Math.floor(rate * 0.08)
  const data = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const edge = Math.min(1, i / fade, (count - 1 - i) / fade)
    data[i] = sample(i / rate) * edge
  }
  return data
}

function burst(seconds, sample) {
  const count = Math.floor(rate * seconds)
  const data = new Float32Array(count)
  for (let i = 0; i < count; i++) data[i] = sample(i / rate, i)
  return data
}

function hash(n) {
  const x = Math.sin(n * 127.1) * 43758.5453
  return x - Math.floor(x)
}

function wav(samples) {
  const header = 44
  const buffer = Buffer.alloc(header + samples.length * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length * 2, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    buffer.writeInt16LE((clamped * 32767) | 0, header + i * 2)
  }
  return buffer
}
