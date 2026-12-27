// Downloads that cannot hang. On a slow or broken connection a request can go quiet for good, and one of those used to hold
// the whole start: the menu came up over a half-built world and its buttons did nothing. Here every game file that goes
// quiet, or breaks off half way, is asked for again; after TRIES it fails, and the game's stand-ins take over.
import type * as ThreeTypes from "three";

/** Seconds, counted only while the tab is in front: a hidden tab holds its requests back, and that is not a fault. */
export const QUIET = { everything: 10, started: 20, waiting: 40 };
export const TRIES = 5;

/** Whether to give up on a request. While other files still arrive it gets longer, and more with every go: it may only be in the queue. */
export function hangs(own: number, all: number, started: boolean, go = 1) {
  return (all >= QUIET.everything && own >= QUIET.everything) || own >= (started ? QUIET.started : QUIET.waiting) * go;
}

interface Going { go: number; quiet: number; started: boolean; restart(): void }
const going = new Set<Going>();
let allQuiet = 0, clock = 0;
function tick() {
  if (typeof document !== "undefined" && document.hidden) return;
  allQuiet++;
  for (const one of [...going]) if (hangs(++one.quiet, allQuiet, one.started, one.go)) one.restart();
}
function watch(one: Going) {
  if (!going.size) allQuiet = 0;
  going.add(one);
  clock ||= setInterval(tick, 1000) as unknown as number;
}
function leave(one: Going) {
  going.delete(one);
  if (!going.size) { clearInterval(clock); clock = 0; }
}

/** One go at a file, read to its end, so that a break half way is noticed here and not in a loader. */
async function whole(plain: typeof fetch, input: Request, outer: AbortSignal, go: number): Promise<Response> {
  const stopper = new AbortController(), stop = () => stopper.abort();
  const one: Going = { go, quiet: 0, started: false, restart: stop };
  const heard = () => { one.quiet = 0; one.started = true; allQuiet = 0; };
  if (outer.aborted) stop(); else outer.addEventListener("abort", stop, { once: true });
  watch(one);
  try {
    const answer = await plain(input, { signal: stopper.signal });
    heard();
    if (answer.status >= 500) throw new TypeError(`${answer.status} ${answer.statusText}`);
    if (!answer.ok || !answer.body) return answer;
    const parts: Uint8Array<ArrayBuffer>[] = [], reader = answer.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      heard(); parts.push(value);
    }
    return new Response(new Blob(parts, { type: answer.headers.get("content-type") ?? "" }), { status: answer.status, statusText: answer.statusText, headers: answer.headers });
  } finally { leave(one); outer.removeEventListener("abort", stop); }
}

const ours = (url: URL, page: URL) => url.host === page.host && url.protocol === page.protocol && url.protocol !== "file:" && /\/(assets|bundle)\//.test(url.pathname);

export function steadyFetch(plain: typeof fetch, page: () => string, rest = (ms: number) => new Promise<void>(go => setTimeout(go, ms))): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), page());
    if (!ours(url, new URL(page())) || (init?.method ?? (input instanceof Request ? input.method : "GET")) !== "GET") return plain(input, init);
    const request = new Request(input instanceof Request ? input : url.href, init);
    for (let go = 1; ; go++) {
      try { return await whole(plain, request.clone(), request.signal, go); }
      catch (error) {
        if (request.signal.aborted || go >= TRIES) throw error;
        console.info(`[download] asking again for ${url.pathname.split("/").pop()} (${go})`);
        await rest(400 * 2 ** go);
      }
    }
  };
}

/** Call before anything is fetched. */
export function installSteadyFetch() {
  window.fetch = steadyFetch(window.fetch.bind(window), () => location.href);
}

/** three loads pictures through <img>, which never asks twice: fetch them the steady way and hand the <img> the result. */
export function installSteadyPictures(THREE: typeof ThreeTypes) {
  const image = THREE.ImageLoader.prototype as any, load = image.load;
  image.load = function (url: string, done?: any, progress?: any, failed?: any) {
    const full = new URL(this.manager.resolveURL((this.path ?? "") + url), location.href);
    if (!ours(full, new URL(location.href))) return load.call(this, url, done, progress, failed);
    this.manager.itemStart(url);
    const broken = (error: unknown) => { failed?.(error); this.manager.itemError(url); this.manager.itemEnd(url); };
    fetch(full.href).then(async answer => {
      if (!answer.ok) throw new Error(`${answer.status} ${full.pathname}`);
      const held = URL.createObjectURL(await answer.blob()), picture = new Image();
      picture.onload = () => { URL.revokeObjectURL(held); done?.(picture); this.manager.itemEnd(url); };
      picture.onerror = error => { URL.revokeObjectURL(held); broken(error); };
      picture.src = held;
    }).catch(broken);
  };
}
