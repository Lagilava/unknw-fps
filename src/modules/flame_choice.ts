/** The end-of-blackout decision: hold one key to keep the flamethrower, another to leave it.
 *  Purely a DOM prompt plus its hold timers; what each answer means lives in three_fps_game.ts. */
export type FlameChoice = 'keep' | 'leave';

export interface FlameChoiceOptions {
  keepKey: string;
  leaveKey: string;
  /** True while the player holds that option's key. */
  held: (choice: FlameChoice) => boolean;
  /** 'run' counts, 'wait' freezes the prompt (paused), 'stop' closes it unanswered. */
  status: () => 'run' | 'wait' | 'stop';
  /** Co-op: seconds until the grid restarts with or without an answer. Solo waits forever. */
  seconds?: number;
  /** Strongest hold this frame, 0..1 (drives the camera rumble). */
  onHold?: (progress: number) => void;
}

const HOLD_SECONDS = 0.9;

const STYLE = `
  #rb-flame-choice { position:fixed; left:50%; bottom:21vh; transform:translateX(-50%); z-index:55; display:none; width:min(560px,92vw); text-align:center; pointer-events:none;
    font:600 14px/1.35 "Share Tech Mono",ui-monospace,monospace; color:#ffd9ad; text-shadow:0 1px 4px #000; }
  #rb-flame-choice.open { display:block; }
  #rb-flame-choice h3 { margin:0; font:inherit; font-size:18px; letter-spacing:.16em; color:#ffb266; }
  #rb-flame-choice .lead { margin:3px 0 12px; font-size:12px; letter-spacing:.06em; opacity:.85; }
  #rb-flame-choice .options { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  #rb-flame-choice .option { position:relative; overflow:hidden; display:grid; grid-template-columns:auto 1fr; gap:2px 12px; align-items:center; padding:11px 13px; text-align:left;
    background:rgba(14,9,5,.78); border:1px solid rgba(255,170,95,.38); touch-action:none; user-select:none; }
  #rb-flame-choice .option > * { position:relative; }
  #rb-flame-choice .fill { position:absolute; inset:0; transform:scaleX(0); transform-origin:left; background:rgba(255,120,30,.42); }
  #rb-flame-choice .option[data-choice="leave"] .fill { background:rgba(150,180,195,.34); }
  #rb-flame-choice kbd { grid-row:span 2; display:grid; place-items:center; min-width:34px; height:34px; font:inherit; font-size:17px; color:#180d04; background:#ffb266; text-shadow:none; }
  #rb-flame-choice .option[data-choice="leave"] kbd { background:#b9c8ce; }
  #rb-flame-choice b { font-weight:600; font-size:15px; color:#fff1e0; }
  #rb-flame-choice small { font-size:11px; opacity:.85; }
  #rb-flame-choice.answered .option:not(.picked) { opacity:.3; }
  body.touch-device #rb-flame-choice { bottom:auto; top:26vh; }
  body.touch-device #rb-flame-choice .option { pointer-events:auto; }
  body.touch-device #rb-flame-choice kbd { display:none; }
  @media(max-width:480px) { #rb-flame-choice .options { grid-template-columns:1fr; } }
`;

let root: HTMLElement | null = null;
let touchHeld: FlameChoice | null = null;
let run = 0;

function ensureDom() {
  if (root) return root;
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  root = document.createElement('div');
  root.id = 'rb-flame-choice';
  root.setAttribute('role', 'status');
  root.innerHTML = `<h3>BLACKOUT CLEARED</h3><p class="lead"></p><div class="options">
    <div class="option" data-choice="keep"><span class="fill"></span><kbd></kbd><b>Keep the flamethrower</b><small>One tank of fuel, refilled every wave</small></div>
    <div class="option" data-choice="leave"><span class="fill"></span><kbd></kbd><b>Leave it behind</b><small>Go back to your own weapons</small></div></div>`;
  for (const option of root.querySelectorAll<HTMLElement>('.option')) {
    option.addEventListener('pointerdown', event => { event.preventDefault(); touchHeld = option.dataset.choice as FlameChoice; });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) option.addEventListener(type, () => { touchHeld = null; });
  }
  document.body.append(root);
  return root;
}

export function flameChoiceOpen() { return !!root?.classList.contains('open'); }

/** Resolves with the answer, or null if the prompt closed without one. */
export function askFlameChoice(options: FlameChoiceOptions): Promise<FlameChoice | null> {
  const el = ensureDom();
  const id = ++run;
  const lead = el.querySelector<HTMLElement>('.lead')!;
  const cards = (['keep', 'leave'] as FlameChoice[]).map(choice => {
    const card = el.querySelector<HTMLElement>(`[data-choice="${choice}"]`)!;
    card.classList.remove('picked');
    card.querySelector('kbd')!.textContent = choice === 'keep' ? options.keepKey : options.leaveKey;
    return { choice, card, fill: card.querySelector<HTMLElement>('.fill')!, hold: 0 };
  });
  touchHeld = null;
  el.classList.remove('answered');
  el.classList.add('open');

  let answer: FlameChoice | null = null;
  let left = options.seconds ?? Infinity;
  let last = performance.now();
  return new Promise(resolve => {
    const finish = () => { if (id === run) el.classList.remove('open'); resolve(answer); };
    const tick = () => {
      const now = performance.now();
      const elapsed = (now - last) / 1000; // the team countdown is real time, however slow the frame
      const dt = Math.min(0.25, elapsed);
      last = now;
      const status = id === run ? options.status() : 'stop';
      if (status === 'stop') return finish();
      if (status === 'run') {
        left -= elapsed;
        for (const c of cards) {
          if (!answer) {
            const held = touchHeld === c.choice || options.held(c.choice);
            c.hold = held ? c.hold + dt : Math.max(0, c.hold - dt * 1.5);
            if (c.hold >= HOLD_SECONDS) {
              answer = c.choice;
              c.card.classList.add('picked');
              el.classList.add('answered');
            }
          }
          c.fill.style.transform = `scaleX(${answer ? Number(answer === c.choice) : Math.min(1, c.hold / HOLD_SECONDS)})`;
        }
        options.onHold?.(answer ? 0 : Math.min(1, Math.max(...cards.map(c => c.hold)) / HOLD_SECONDS));
        if (Number.isFinite(left)) {
          // Everyone in a co-op team gets the whole window, so an early answer still waits it out.
          lead.textContent = `The power comes back in ${Math.max(0, Math.ceil(left))}s`;
          if (left <= 0) return finish();
        } else {
          lead.textContent = 'Hold a key to choose. The power comes back when you do.';
          if (answer) return finish();
        }
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}
