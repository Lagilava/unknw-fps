// What a phone or a very weak computer needs beyond a graphics level: smaller pictures in memory, a check that the light
// drawing method really draws there, and the whole screen.
import type * as ThreeTypes from "three";

/** The size a picture is kept at. Halved where every picture is halved, and never above `longest`. */
export function keptSize(w: number, h: number, longest: number, halve: boolean): [number, number] {
  const side = Math.max(w, h);
  const want = Math.min(side, longest, halve ? Math.max(512, side / 2) : side);
  return [Math.max(1, Math.round(w * want / side)), Math.max(1, Math.round(h * want / side))];
}

/** Pictures are shrunk as they arrive, before they reach the graphics chip. Call before anything is loaded. */
export function installPictureBudget(THREE: typeof ThreeTypes, longest: number, halve: boolean) {
  const image = THREE.ImageLoader.prototype as any, bitmap = THREE.ImageBitmapLoader.prototype as any;
  const loadImage = image.load, loadBitmap = bitmap.load;
  image.load = function (url: string, done: any, ...rest: any[]) {
    return loadImage.call(this, url, done && ((img: HTMLImageElement) => {
      const [w, h] = keptSize(img.width, img.height, longest, halve);
      if (w === img.width || !(img.width > 0)) return done(img);
      const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      const pen = canvas.getContext("2d");
      if (!pen) return done(img);
      pen.imageSmoothingQuality = "high"; pen.drawImage(img, 0, 0, w, h);
      done(canvas);
    }), ...rest);
  };
  bitmap.load = function (url: string, done: any, ...rest: any[]) {
    return loadBitmap.call(this, url, done && ((img: ImageBitmap) => {
      const [w, h] = keptSize(img.width, img.height, longest, halve);
      if (w === img.width || !(img.width > 0)) return done(img);
      createImageBitmap(img, { premultiplyAlpha: "none", colorSpaceConversion: "none", resizeWidth: w, resizeHeight: h, resizeQuality: "medium" })
        .then((small) => { done(small); }, () => done(img)); // an old browser that cannot resize keeps the big one
    }), ...rest);
  };
}

const TRIED = "rb_phone_fb";
/** A phone whose WebGL cannot take the game's shaders starts again, once, with the other drawing method. */
export function leaveWebGL(why: string): boolean {
  console.warn("[graphics] WebGL does not work on this phone:", why);
  if (!("gpu" in navigator)) return false;
  try {
    if (sessionStorage.getItem(TRIED)) return false;
    sessionStorage.setItem(TRIED, "1");
    localStorage.setItem("rb_renderer", "webgpu");
  } catch (_) { return false; }
  location.reload();
  return true;
}

/** Nine spots of the picture that was just drawn; false when every one is black. Call in the task that drew it. */
export function pictureShows(gl: WebGL2RenderingContext): boolean {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, spot = new Uint8Array(4);
  for (const x of [.2, .5, .8]) for (const y of [.2, .5, .8]) {
    gl.readPixels(Math.floor(w * x), Math.floor(h * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, spot);
    if (spot[0] + spot[1] + spot[2] > 12) return true;
  }
  return false;
}

/** The browser's bars take a fifth of a phone held sideways. Only works from a tap; iPhones refuse, which is fine. */
export async function takeWholeScreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
    await (screen.orientation as any)?.lock?.("landscape");
  } catch (_) { /* played in the page instead */ }
}
