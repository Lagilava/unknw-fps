// The street's baked light: soft sky shade, sunlight coming back off the walls, and the glow of
// shop windows at night. The volumes are made by src/scripts/bake-street-light.py; the shader that
// reads them is useStreet() in environment.js. No real lights, no draws, three texture slots.
import type * as ThreeTypes from "three";

const URL_ = "../assets/world/street-light.bin";
type Size = [number, number, number];

export interface StreetLight {
  /** `from` and `to` are WEATHER indexes, `k` how far the change has come. */
  set(from: number, to: number, k: number, sun: { r: number; g: number; b: number }, sunPower: number, night: number, dark: boolean): void;
}

/** Null when the file is missing or the browser cannot unpack it: the street then keeps its plain light. */
export async function loadStreetLight(THREE: typeof ThreeTypes, atmo: any): Promise<StreetLight | null> {
  if (typeof DecompressionStream === "undefined") return null;
  const reply = await fetch(URL_).catch(() => null);
  if (!reply?.ok || !reply.body) return null;
  const bytes: any = new Uint8Array(await new Response(reply.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const headLength = new DataView(bytes.buffer).getUint32(0, true);
  const head: { sky: Size; lamp: Size; sun: Size; waves: number; lampGain: number; sunGain: number } =
    JSON.parse(new TextDecoder().decode(bytes.slice(4, 4 + headLength)));

  let at = 4 + headLength;
  // Stored channel by channel as differences along x, which is what makes the file small.
  const read = ([w, h, d]: Size) => {
    const out = new Uint8Array(w * h * d * 4);
    for (let c = 0; c < 4; c++) for (let row = 0; row < h * d; row++) {
      let v = 0;
      for (let x = 0, o = row * w * 4 + c; x < w; x++, o += 4) out[o] = v = (v + bytes[at++]) & 255;
    }
    return out;
  };
  const volume = (data: any, [w, h, d]: Size) => {
    const t = new THREE.Data3DTexture(data, w, h, d);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 4; t.needsUpdate = true;
    return t;
  };
  const twice = ([w, h, d]: Size): Size => [w, h, d * 2]; // colour below, direction above
  const sky = volume(read(head.sky), head.sky), lamp = volume(read(twice(head.lamp)), twice(head.lamp));
  const suns = Array.from({ length: head.waves }, () => read(twice(head.sun)));
  const mixed = new Uint8Array(suns[0]), sun = volume(mixed, twice(head.sun));
  const street = atmo.street;
  street.sky.value = sky; street.lamp.value = lamp; street.sun.value = sun;

  let shown = "";
  return {
    set(from, to, k, color, power, night, dark) {
      const step = Math.round(k * 12), key = `${from}>${to}@${step}`;
      if (key !== shown) {
        shown = key;
        const a = suns[from], b = suns[to], t = step / 12;
        for (let i = 0; i < mixed.length; i++) mixed[i] = a[i] + (b[i] - a[i]) * t;
        sun.needsUpdate = true;
      }
      // Above the true value on purpose: it has to be seen through the colour grade.
      const gain = dark ? 0 : power * head.sunGain / Math.PI * 5;
      street.sunColor.value.x = color.r * gain; street.sunColor.value.y = color.g * gain; street.sunColor.value.z = color.b * gain;
      // The blackout has only its thin fill light: keep more of it.
      street.amount.value.x = dark ? .5 : 1;
      street.amount.value.y = dark ? 0 : head.lampGain * Math.max(0, night - .2) * (atmo.soft ? 5.5 : 11);
    },
  };
}
