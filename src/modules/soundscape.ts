/** Quiet wind/hum and an original looping synth score, using the existing audio
 * context and world/music buses. Permanent sources avoid per-frame voice churn. */
export function createSoundscape(ctx: AudioContext, world: AudioNode, music: AudioNode) {
  const wind = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const noise = wind.getChannelData(0);
  let last = 0;
  for (let i = 0; i < noise.length; i++) noise[i] = last = (last + (Math.random() * 2 - 1) * .015) / 1.015;
  const source = ctx.createBufferSource(); source.buffer = wind; source.loop = true;
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 450;
  const ambientGain = ctx.createGain(); ambientGain.gain.value = 0;
  source.connect(filter).connect(ambientGain).connect(world); source.start();
  const score = ctx.createBuffer(2, ctx.sampleRate * 16, ctx.sampleRate);
  const notes = [110, 130.81, 164.81, 146.83, 110, 196, 164.81, 130.81];
  for (let channel = 0; channel < 2; channel++) {
    const data = score.getChannelData(channel);
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      const beat = (t % 2) / 2;
      const envelope = Math.sin(Math.PI * beat) ** 2;
      const freq = notes[Math.floor(t / 2) % notes.length];
      const pad = Math.sin(2 * Math.PI * 55 * t) * .018 + Math.sin(2 * Math.PI * 82.40625 * t) * .009;
      data[i] = (pad + Math.sin(2 * Math.PI * freq * t + channel * .12) * .024 * envelope)
        * Math.min(1, t * 4, (16 - t) * 4);
    }
  }
  const track = ctx.createBufferSource(); track.buffer = score; track.loop = true;
  const musicGain = ctx.createGain(); musicGain.gain.value = 0;
  track.connect(musicGain).connect(music); track.start();
  return {
    update(active: boolean, intensity: number) {
      ambientGain.gain.setTargetAtTime(active ? .24 : 0, ctx.currentTime, .25);
      musicGain.gain.setTargetAtTime(active ? .45 + Math.min(1, intensity) * .55 : 0, ctx.currentTime, .4);
    },
    dispose() { source.stop(); track.stop(); source.disconnect(); track.disconnect(); filter.disconnect(); ambientGain.disconnect(); musicGain.disconnect(); },
  };
}
