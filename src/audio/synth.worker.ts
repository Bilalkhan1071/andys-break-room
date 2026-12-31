import { bladeHum, generate, impulseResponse, roomTone, VARIANTS, type SoundId } from "./synth";

declare const self: DedicatedWorkerGlobalScope;
export interface SynthOutput { bank: Record<SoundId, Float32Array[]>; tone: Float32Array; hum: Float32Array; impulse: [Float32Array, Float32Array] }

self.onmessage = (e: MessageEvent<number>) => {
  const sr = e.data;
  const bank = Object.fromEntries((Object.keys(VARIANTS) as SoundId[]).map((id) => [id, Array.from({ length: VARIANTS[id] }, (_, i) => generate(id, i + 1, sr))])) as SynthOutput["bank"];
  self.postMessage({ bank, tone: roomTone(sr), hum: bladeHum(sr), impulse: impulseResponse(sr) } satisfies SynthOutput);
};
