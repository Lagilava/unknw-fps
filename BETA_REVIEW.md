# UNKNW — Beta Review

**Reviewer stance:** demanding player / beta tester. Nothing is graded on a curve.
**Build reviewed:** working tree at HEAD `837e415` plus uncommitted changes (latest source edit 2026-10-04 22:22; `dist/` built 22:22:45 and byte-identical to `release/win-unpacked/resources/app/dist`; main bundle SHA-256 `7FD608D6…`).
**Review date:** 2026-10-04 → 05. No production code, assets or defaults were modified. The only things I wrote into the repo are this file and `test-artifacts/beta-review/` (screenshots + raw JSON, git-ignored).

---

## 0. How this was tested (read this before trusting any number)

| Item | Detail |
|---|---|
| Hardware | AMD Ryzen 5 4500U (6 logical cores), integrated Radeon Vega, ~7.4 GB RAM, 1366×768 panel, Windows 11. **This is a low-end laptop.** All FPS figures are "low-spec reference", not representative of a gaming PC. |
| Browser build | Real installed **Chrome 154** (headed, WebGL), launched through Playwright, loading `http://localhost:8000/src/first_person_shooter_room_game (1).html` — the exact page `run_http.bat` opens. I did **not** run `run_http.bat` itself: it adds Windows firewall rules (`netsh`) and downloads `peer` via `npx`. I ran the same server command it runs (`node src/tests/static-server.cjs`). Viewport 1280×681 (also 1920×1080, 2560×1080, 1024×768, 800×600, 390×844 for HUD checks). |
| Electron build | **Electron 44.4.5 / Chromium 152** loading `dist/` over `app://`, driven by Playwright; and the **standalone packaged `UNKNW.exe`** driven only by real OS mouse/keyboard input. I did not rebuild `dist/` or the installer (not necessary: dist was already newer than the last source edit). |
| What "played" means | I cannot see motion or hear audio. I played with (a) real mouse/keyboard events (CDP and real OS input), (b) a **bot** that steers with real key presses and mouse-move events at a capped 5–6 rad/s turn rate, and (c) `?test=1` hooks for setup (jump to wave N, give XP/weapon, teleport, god mode). Where a result depends on hooks or the bot, it is labelled. **The bot aims perfectly at the nearest enemy (turn-rate-limited) and does not kite, use grenades or take cover, so it is neither a beginner nor an expert.** |
| What I could not judge | Gun *feel* (recoil, haptics, sound as heard), music/mix by ear, anything on a 144 Hz / discrete GPU, WebGPU backend, mobile/touch, PvP, multiplayer across a real WAN. |
| Evidence | Screenshots and raw data: `test-artifacts/beta-review/` (34 JPGs, `matrix1.json`, `perf_*.json`, `NOTES.md`). Labels below: **[PLAYED]** (observed in the running game), **[AUTO]** (automation/instrumented measurement), **[CODE]** (read from source), **[HOOK]** (needs a test hook to reach). |

---

## A. Overall verdict

# ★★½ — 2.5 / 5

UNKNW has a strong identity — a coherent teal/gold-hour look, a Halo-style menu over the live scene, a cinematic intro, fire-sky blackout waves, nine distinct guns and a surprisingly rich enemy AI/ability layer. It is a real, working, stable game: **zero script errors, zero HTTP failures, no crashes across several hours of automated and manual sessions**, and the Electron build renders pixel-for-pixel like the browser build.

But the current build loses stars on things a player feels in the first ten minutes:

1. **The first wave is a coin-flip.** You spawn ~6 m from three Siege Drones; with the starter pistol my aim-perfect bot lost 45–80 % of its HP and died in 2 of 6 attempts. Idle, the player dies in ~20–50 s.
2. **In Chrome, the first Esc press does not pause the game** — it just frees the cursor while enemies keep killing you. (Electron is fine.)
3. **The arena is a 128 × 152 m concrete slab with 12 cover pieces (7.6 % of the area)** and a 60–95 m walk to every objective; the exterior street is a shop, not a battlefield.
4. **Silence.** Instrumented audio metering shows true digital silence (−120 dBFS) in the arena, while walking, sprinting and jumping. No music, no ambience, no footsteps (the files exist; nothing plays them).
5. **Economy tuning is lopsided**: seven Pack-a-Punch tiers (+224 % damage, −32 % fire interval) cost 462 XP *total*; a single mystery-box roll costs 475.
6. **Co-op breaks if the host pauses for 8 seconds** (guest is thrown to the menu).
7. **Technical weight**: 351 MB of assets (282 MB of FBX) on first browser load; 22–33 FPS on integrated graphics with a CPU/draw-call-bound renderer — and "Performance Mode" didn't help.

**Recommendation.** I would **not** recommend this build to a general public beta. I **would** recommend it to (a) invited testers who like Zombies-style wave survival and Halo-flavoured sci-fi atmosphere, (b) on a desktop with a discrete GPU, (c) via the Electron app until the Chrome Esc bug is fixed. The foundations are good enough that 3–4 targeted fixes (§G) would move it to ~3.5 stars.

**How I arrived at 2.5.** Straight average of the eight scored categories below = 2.56, rounded down to the nearest half star because the two highest-severity usability faults (Chrome Esc, first-wave spike) hit every new player, while the best features (presentation, enemy variety) are gated behind them. Audio is unscored (not auditioned) and excluded from the average.

---

## B. Category ratings

| Category | Score | Why |
|---|---|---|
| Combat & weapon feel | **3.0** (provisional — feel not hand-tested) | 9 weapons with distinct cadence/damage/mag/reload, readable hit markers and damage numbers, attack tells of 0.28–0.85 s, weapons-by-mystery-box is a good hook. Minus: damage numbers stack into an unreadable smear on shotguns/flame; close-range flame whiteouts the screen; semi-auto starter pistol vs. point-blank drones is a rough opener; weapon DPS is reasonably balanced (≈200–570 raw) but PAP makes the choice of gun almost irrelevant. |
| Movement & camera | **3.0** | Over-shoulder camera is stable; collision verified solid on all walls/gates/exterior bounds (no stuck, no escape: N wall stops at z=−35.7, E/W at ±63.7, street at z=228.6); sprint is unlimited (6.3 m/s) so kiting angels (1.7–2.4 m/s) is trivial; Space-jump is flavourful but there is no crouch/cover/slide. Silent movement (no footsteps/jump/land audio) hurts feel. Restart/respawn friction is high (see UI). |
| Enemy design & difficulty | **2.5** | Five enemy types, each with its own brain and telegraphed abilities (Judgment Lance rings, blink flank, EMP, zombie wind-up). Squads are **deterministic per wave** (`pickEnemyTypeForWave`), so variety is shallow after two sessions. Wave 1–2 spike (point-blank spawns); waves 12+ send 5–7 zombies at 5 m/s that kill a 100 HP player in ~3 s with **no mid-wave healing** (HP only resets at wave start). |
| Map design | **2.0** | Interior: 34×40-cell open slab, 12 blocks (6 × 12 m cubes, two 8×28 m walls, three tiny pieces); longest unobstructed line 152 m vs. enemy ranges 18–29 m, so sightlines are irrelevant and positioning means "stay near a cube". Relay sites 60–95 m away → long empty walks. Exterior is a ~70 m-wide enclosed street with cars/statue/box — a good, tidy "shop", but no combat happens there. Art coherence is good (construction-site concrete, plywood hoarding, site signs). |
| Visual presentation | **3.5** | Cohesive HDR golden-hour sky, strong blackout fire-sky and haze, good menu, wireframe-city intro, readable HUD that scales from 390 px to 2560 px wide. Minus: distant skyline is flat beige slabs; exterior grade is a murky green; Pack-a-Punch station reads as a plain black box; HUD text is tiny at ultrawide; the "improve frame rate?" modal is unstyled system UI. |
| Audio | **Unscored** (not auditioned) | Measured only: levels are sane (guns peak −7…−1.6 dBFS, enemy beds −17…−27 dBFS RMS) but arena idle/walk/sprint/jump = **−120 dBFS (silence)**; no music asset or code path exists; announcer is Windows-SAPI TTS. This would score ≤2 if my measurements are confirmed by ear. |
| UI & onboarding | **2.0** | HUD itself is clean and legible; relay waypoint and interaction prompts are good. But: no tutorial; Briefing lists *no controls*; the in-settings control list is wrong/incomplete (F9 vs real F3; no G, 4-9, C-look-back); Chrome's Esc bug; a 14–18 s **unskippable** cutscene on every New Mission *and* every restart; modal perf prompt appears ~30 s into play and pauses; Multiplayer panel ignores Esc; mojibake in lobby text; no remapping, subtitles, colour-blind or reduce-shake options. |
| Progression & replayability | **2.5** | XP → box / perks / PAP loop is the right shape and the statue/box/car-alarm interactions all work. But PAP is ~1/25 the price of anything else, the Vitality perk is partly nullified (see bug), waves are authored-deterministic and there is no meta-progression (only a best-score number). |
| Technical stability & performance | **2.0** | Stability is excellent (0 errors, 0 failed requests, 2 h+ sessions, reconnect messages). Performance is poor on the reference laptop (22–33 FPS; flamethrower blackout 11.5 FPS avg with 533 ms worst frame), first-load is 351 MB, JS heap ~460 MB, Performance Mode (65 % render scale, no cinematic/AA) did **not** improve FPS. |

---

## C. Strongest features (preserve these)

1. **A recognisable look.** The golden-hour HDR dome, hard-edged low-poly city, teal grade and cyan HUD feel intentional; blackout waves (fire sky, haze, flame-lit zombies, dedicated cutscene) are the single best moment in the game.
2. **The shell.** Halo-style menu rendered over the live orbiting scene, quick reveal, settings that persist (verified: resolution, FOV, sensitivity survive reload).
3. **Enemy ability kits and tells.** Drone lightning rings (0.5–0.85 s), zombie wind-up (0.28 s), Cherub Null Field (0.6 s), Blink Seraph flank — fair, readable, dodgeable. Hit-feedback (armour flares, damage numbers at hit point) is thoughtful.
4. **The relay objective** (hold a zone 7 s) with a screen-edge waypoint and bearing caret turns "kill everything" into movement decisions. Prompts for box/perk/PAP/car alarm are clear.
5. **Weapon roster and the mystery-box hook** — nine guns with distinct stats; PAP colour progression; ammo and HP top-up on wave start keeps pacing brisk.
6. **Co-op plumbing works**: PeerJS lobby code, join in ~4 s, enemy state and kill counters in sync, guest damage reflected on host, position sync lag ≈ 0.2–0.3 m while walking, and a graceful "HOST STOPPED RESPONDING" message instead of a hang.
7. **Browser/Electron parity of rendering** (see §D-parity): same frames, same performance.
8. **Robust collision** — no way to walk out of the map or into geometry in ~40 probes.

---

## D. Biggest weaknesses

### D1. Bugs (confirmed)
See §E for repro. Summary: Chrome Esc doesn't pause; co-op host pause kicks guest; Vitality max-HP capped by wave-start heal; remote avatar freezes after a >15 m jump; mojibake in lobby/PvP UI; wrong/incomplete controls text; shotgun labelled "per pellet".

### D2. Balance problems
- **Wave 1/2 spawn and lethality** (drones 5–7 m away; ghosts 10 m). Idle player dies in ~20–50 s; bot with starter pistol: 4/6 survive wave 1 with 23–100 HP, 2/6 die.
- **Pack-a-Punch price** `18 + 16·level` (levels 1–7 = 18, 34, 50, 66, 82, 98, 114 XP) vs. mystery box 475, perks 350/550/850/1150/1500. By the end of wave 2 (~157 XP) you can buy 4 tiers. Each tier = +32 % damage, −5.5 % fire interval, −4.5 % reload, −6.5 % spread, +18 % mag.
- **No in-wave healing** and HP cap 100 (Vitality bug) means late waves are rush-or-die: wave-12 zombie swarm (7 Z + 4 Cherub + ghosts + seraphs, 18 total) killed an MK8 rifle bot in ≈7 s of contact.
- **Cover vs. enemies**: with 7.6 % cover and unlimited sprint, kiting beats everything except zombies and ghosts.
- **XP per enemy** (drone 16, seraph 22, cherub 25, zombie 19, ghost 31 XP) means ~100–170 XP per early wave → the first box roll arrives around wave 4–5; first perk (350) around wave 5–6.

### D3. Usability problems
Esc/pause, unskippable 14–18 s cutscene on each retry, perf modal mid-wave, no tutorial or controls in Briefing, Multiplayer panel ignores Esc, mislabelled keybind list, feed messages overlap the minimap, stacked damage numbers, interaction radii (car 3.4 m centre-to-centre, PAP 2.75 m) tighter than the props' visible footprints, no accessibility options.

### D4. Subjective / taste
Murky green exterior grade; flat-beige skyline; TTS announcer; lack of music; black "cube" PAP station; Halo-homage typography. (The car, statue and box *placements* are intentional per the brief and are not criticised.)

---

## E. Reproducible bugs

Runtime key: **C** = Chrome via `run_http.bat` page, **E** = Electron/exe.

### E1. First Esc doesn't pause in Chrome — **High** — C only
- **Steps:** New Mission → dismiss any modal → click canvas (pointer locks) → press **Esc** once (real OS keypress).
- **Expected:** pause menu, simulation frozen (Settings lists "Esc – Pause").
- **Actual:** Chrome consumes the Esc to release pointer-lock and **never delivers a `keydown`** to the page; `pointerlockchange` only shows "CLICK TO ENGAGE". `game.state` stays `playing`, no overlay, enemies keep attacking. In my run the player died 13 s into the mission. The *second* Esc pauses.
- **Evidence:** `test-artifacts/beta-review/c_esc1_state.jpg` (death screen, 0:13); page key log empty after OS Esc. [PLAYED, real OS input]
- **Cause [CODE]:** pause is only bound to `keydown` Escape/Backspace (`three_fps_game.ts:~25049`); the `pointerlockchange` handler (`~25191`) only clears `mouse.locked`/down/aiming.
- **Electron:** same test with the standalone exe — first Esc opens the pause menu and freezes the scene (`exe4_esc_c.jpg`). So this is also a **browser/Electron behavioural difference**.
- **Fix:** in `pointerlockchange`, if lock was lost while `game.state==="playing"` and no modal is open → `pauseGame()`.

### E2. Co-op host pausing ends the guest's session — **High** — C (code path is runtime-independent)
- **Steps:** host + join over the PeerJS cloud, launch co-op; host presses Esc (unlock first) and stays paused ≥ 8 s.
- **Expected:** guest keeps playing or sees "host paused".
- **Actual:** guest status flips to `HOST STOPPED RESPONDING — SESSION ENDED` and the guest is dumped to the main menu (reproduced; also reproduced when the perf modal paused both clients for ~1 min).
- **Cause [CODE]:** host simulation + snapshot broadcast live inside `if (game.state==="playing")`; guest declares host dead after `HOST_DOWN_TIMEOUT_MS = 8000` (`three_fps_game.ts:22947, ~24129`). Pausing is also where Settings live, so adjusting volume kills the session.

### E3. Vitality (+50 max HP) is capped away at every wave start — **Medium** — C/E
- **Steps:** `giveXp`, buy Overcharge then Vitality at the statue (HP shows 150), start the next wave.
- **Actual:** wave starts at **100 / 150**; `maxHp` is 150 but nothing ever heals above 100 (no regen without Stim). Measured `startHp = 100` in all 9 shop-equipped matrix runs ([HOOK] for XP; purchase via real `E`).
- **Cause [CODE]:** `player.hp = Math.min(100, player.maxHp)` at `three_fps_game.ts:17430` (and the guest mirror at `23033`). Should be `player.maxHp`.

### E4. Remote avatars freeze permanently after a >15 m position jump — **Medium** (symptom reproduced via hook; PvP-respawn trigger inferred)
- **Steps:** co-op session, teleport host (`__rbTest.teleportTo`) 70 m. Guest keeps showing host at spawn forever; host walking normally afterwards is never reflected.
- **Cause [CODE]:** `handleNetData` "state" drops any packet whose delta from the *last accepted* position exceeds `NET_MAX_POSITION_DELTA = 15` (`~22422`) with no resync; one rejected jump means all later packets are also > 15 m from the stale target.
- **Hypothesis (untested):** `respawnLocalPlayer()` in PvP teleports to a spawn point and will trigger this for every peer.
- Normal walking sync works (≈0.2–0.3 m lag, first movement seen ≈340 ms).

### E5. Text encoding corruption in multiplayer UI — **Low**
- Lobby roster shows `Â—⊡ HOST` (`mp_host_after_join.jpg`). Source literally contains mojibake: `three_fps_game.ts:22731` (`"â—"` instead of `●`) and PvP scoreboard badges at `:23307` (`"âœ—"`, `"â–º"`, `"Â·"`).

### E6. Controls/Loadout text is wrong — **Low**
- Settings → Keybindings: "F9 Perf Overlay" but the key is **F3** (`~25057`); "1 2 3 Weapons" though 1–9 map to nine guns; **G (utility/grenade)** and **C (look back)** are missing from Briefing/controls even though the HUD says "[G] UTILITY CHARGE READY".
- Loadout card: Combat Shotgun "195 / **pellet**" — in `fireGun` `pelletDamage = damage / pellets`, i.e. 195 per *shot* (~14 per pellet); Mauler says "150 / burst".
- README says "hold 11 s" (game: 7 s) and "~150 MB first load" (measured 351 MB).

### E7. Multiplayer panel ignores Esc — **Low** — E (also seen in menu flow)
- Esc from the Multiplayer modal leaves it open (`panel` reports `root` but the modal stays); needs the Close button. Briefing/Settings/Loadout correctly close on Esc.

### E8. Performance prompt interrupts play — **Medium (UX)** — C/E
- On the reference laptop the "Improve frame rate?" `<dialog>` appears within ~30–45 s of the first wave (`maybePerfGovernor`, needs 4 strikes of <48 FPS), calls `pauseGame()`, swallows clicks, uses an unrelated system font, re-appears on every page load, and in co-op pauses the host (→ E2). Every new player on integrated graphics sees it immediately after the intro. Evidence `c_idle_now.jpg`, `exe2_after_cut.jpg`.

### E9. Unskippable intro on every retry — **Medium (UX)**
- New Mission and Restart both play the ~14 s intro (+~2 s "RESTART UNKNW" terminal) with no skip (`requestCutsceneSkip` is a documented no-op, `~18170`). Combined with E-ranked first-wave lethality, a failed attempt costs ~16–18 s before you can act. Blackout cutscenes (~12 s) are also unskippable.

### E10. Network/asset hygiene — **Low/Medium**
- 47 distinct `net::ERR_ABORTED` requests at boot (Pete.glb, player FBX clips…) and `Pete.glb` (8.25 MB) appears twice in Resource Timing; 351.5 MB total transfer on first load (FBX 281.7 MB — five 54 MB pistol-animation FBXs; GLB 40 MB; JPG 13 MB). Measured over localhost, uncompressed.

---

## F. Prioritised improvements (top 10)

Confirmed-cause items marked **[C]**, hypotheses **[H]**.

| # | Player problem | Proposed change | Expected benefit | Effort | Blocks public beta? |
|---|---|---|---|---|---|
| 1 | **Chrome: Esc doesn't pause; you die with a free cursor** **[C]** | Pause on `pointerlockchange` loss (and on `blur`) when playing and no modal is open; show "PAUSED – click to resume". | Removes the most common new-player death/confusion in the browser build; makes Chrome behave like Electron. | Small | **Yes** |
| 2 | **Wave 1–2 is too sharp, no onboarding** | Spawn wave 1 at ≥ 14 m with 1 s-ish longer shield, or 2 drones; show a 10 s controls/objective card (WASD, Shift, LMB/RMB, R, E, G, V, Esc) on first launch and add controls to Briefing; fix the keybind list (E6). | Cuts "died before I knew what happened"; wave 1 should be won by a first-time player ~70–80 % of the time (currently my bot: 4/6, with perfect aim). | Small–Medium | **Yes** |
| 3 | **Retry friction** **[C]** | Make intro/restart cutscene skippable (hold any key), skip the "RESTART UNKNW" typing on repeat, play the intro only once per session. | A death→action loop of ~3 s instead of ~17 s; encourages "one more run". | Small | Yes |
| 4 | **Perf prompt = rage-quit trigger; Performance Mode doesn't help** **[C]** for modal; **[H]** for CPU cause | Replace the pausing modal with a non-blocking toast + a Settings option; auto-pick a lower quality tier on `deviceMemory/hardwareConcurrency`; reduce per-enemy draw calls (measured 428 → 1097 draws from wave 1 to wave 12) via merged/instanced angel rigs and distance LOD; make Performance Mode cut CPU work (shadow-casting, skinned updates), not just resolution. | Playable 40–60 FPS on iGPUs; removes interruption. | Medium–Large | Yes (for browser launch) |
| 5 | **351 MB first load** **[C]** | Convert the five 54 MB FBX pistol animations (same rig) to one compressed GLB/animation bank (meshopt/draco), strip duplicated skeleton/mesh data, remove duplicate `Pete.glb` fetch, serve with gzip/brotli, show a download-size warning on the loading screen. | 5–10× smaller first load (likely < 60 MB); boot in seconds on average broadband. | Medium | **Yes** (public web) |
| 6 | **Co-op session dies when host pauses** **[C]** | Keep host simulation + heartbeats running while paused (or send `paused` heartbeat and suspend the guest timeout); never allow the perf modal to pause a hosting client. | Co-op becomes usable with real players. | Small–Medium | Yes (if co-op is advertised) |
| 7 | **Economy: PAP is nearly free; Vitality is a trap** **[C]** | Reprice PAP (e.g. 100 + 125·level, or per-gun scaling) so full-PAP ≈ 1–2 boxes; use `player.maxHp` at wave start (E3); add partial healing (relay completion +25 HP, or drops); consider PAP only on box guns. | Meaningful decisions between box / perk / PAP; mid-game stays tense instead of snowballing. | Small (numbers) | No, but fix E3 before beta |
| 8 | **Empty, unfocused arena** **[C]** (cover stats) | Add 20–30 mid-size cover pieces (1–3 m low walls, crates, a raised catwalk), 2–3 funnel structures near relay sites, and bring relay sites to 35–60 m; consider spawning the first relay inside the exterior street so the street becomes part of play. | Real positioning, lines of sight and flanks; shorter dead walks. | Medium | No |
| 9 | **Silent game** **[C]** (metering) | Wire the existing `footstep1/2`, `land`, `jump` samples into movement; add a low arena ambience bed and a looping music track with intensity layers; give the announcer subtitles; add a master "Music" slider. | Spatial awareness (hear flanks), weight and atmosphere; arguably the biggest *feel* gain per hour of work. | Small–Medium | No (but strongly recommended) |
| 10 | **Readability & polish** **[C]** | Stagger/merge damage numbers; cap flame bloom at close range; move the toast feed away from the minimap; fix mojibake (E5), shotgun label, Esc in Multiplayer panel; style the perf prompt in-theme; add accessibility basics (subtitles, camera-shake/head-bob scale, Y-invert, rebinding, toggle-ADS). | Fewer "is this broken?" moments; wider audience. | Small–Medium | No |

---

## G. Release recommendation

### Must fix before a public beta
1. Chrome Esc/pause (E1).
2. First-wave onboarding and spawn distance; add controls to Briefing (F2).
3. Skippable intro/retry flow (F3).
4. First-load size (351 MB) and the pausing perf modal (F4/F5) — if the browser build is the public entry point. If distribution is **Electron only**, F5 can be demoted to "next".
5. Co-op host-pause kick (E2) and the position-freeze guard (E4) — or hide Multiplayer until fixed.
6. Vitality wave-start cap (E3), mojibake and wrong control text (E5/E6) — trivial but embarrassing.

### Should improve next
Economy retune (F7); cover and relay placement (F8); footsteps/ambience/music (F9); late-wave rush pressure (add mid-wave healing, telegraph zombie wave spawns, give G utility a clearer tutorial); draw-call reduction for 15–20 enemy waves; flame bloom/readability.

### Can wait
Meta-progression, additional enemy types or randomised squads, extra maps, mobile/Capacitor, accessibility depth, PvP, WebGPU, colour-blind palettes.

### The three changes most likely to raise the rating by one full star
1. **Fix the front door:** Chrome pause + wave-1 tuning/onboarding + skippable retry (F1–F3). These remove the reasons a new player quits in the first five minutes.
2. **Make it sound and move like a game:** footsteps/jump/land, ambience and a music bed (F9) plus cover-rich arena layout (F8). It converts "tech demo in a concrete lot" into a place you want to fight in.
3. **Make it fit on normal machines:** compress the animation payload and cut per-enemy draw calls so a 4500U-class laptop hits ~45 FPS and the first load is < 60 MB (F4/F5).

---

## Appendix 1 — Browser vs. Electron parity

| Check | Result |
|---|---|
| Package contents | `dist/` == packaged `release/win-unpacked/resources/app/dist` (identical bundle hash; `environment.js`/`exterior_map.js` identical to `src/`). |
| Visual parity | 6 fixed free-cam poses (interior centre/corner/south gate, street, statue, far street) rendered in both with HUD: mean absolute pixel difference 0.53–0.85 / 255 (film grain only). Models, lighting, textures, HUD identical. Evidence `sbs_*.jpg`. |
| Menus/HUD | Identical in screenshots. Note: `src/index.html` and the legacy `first_person_shooter_room_game (1).html` differ by ~3,055 diff lines (CSS tokens/markup); I only verified the screens I visited — keep them in sync (CLAUDE.md requires it). |
| Performance (same load, 1280×681, ms from rAF) | Wave 1: Chrome 32.3 / Electron 33.6 FPS · Wave 5: 26.9 / 29.7 · Wave 12: 22.1 / 22.8 · Wave 20: 22.5 / 24.4 · Street idle: 27.9 / 29.1. Electron worst frame 117 ms vs 83 ms in Chrome on waves 12/20 (2 and 1 frames > 100 ms). |
| Boot (first / second launch) | Chrome 37 s / 28–33 s (localhost, ~351 MB cached after first); Electron 47.5 s / 14 s. |
| Behavioural difference | **Esc:** works in Electron/exe, broken in Chrome (E1). **Pointer lock under Playwright-driven Electron** threw `SecurityError: root document … not valid` even with a real OS click, but the standalone exe locked and mouse-look worked with real input → harness limitation, not a product bug. |
| Electron chrome | Standard Windows title bar, window default 1600×900, no menu bar; F11 fullscreen per source. |

## Appendix 2 — Selected measurements

**Per-wave bot matrix** (`matrix1.json`; bot with perfect aim at 6 rad/s, 75 s per run, jumped to wave via hooks, start at arena centre, 5 s wave shield; single run each — variance is high):

| Loadout | W2 (4) | W3 (6) | W5 (8) | W8 (12) | W12 (18) |
|---|---|---|---|---|---|
| Pistol, no PAP | clear, 0 dmg | clear, 0 dmg | **died** 3/8 | **died** 2/12 | **died** 3/18 |
| Pistol PAP4 (168 XP) | clear (−10) | clear | clear (−3) | **died** 7/12 | **died** 3/18 |
| Rifle MK8 + Overcharge + Vitality | clear | clear | clear (−22) | clear (−17) | **died** 0/18 (≈7 s of melee) |

Enemy composition: W5 = 4 Zombie + 2 Ghost + 2 Drone; W8 = 3 Ghost + 3 Seraph + …; W12 = 7 Zombie + 4 Cherub + ghosts/seraphs (18); count = `round(1.6 + 1.35·wave)`, cap 20. HP +5 %/wave (cap ×1.85), damage +3.2 %/wave (cap ×1.7), speed +2.2 %/wave (cap ×1.45).

**Single-enemy stationary DPS** (wave-1 scaling, 6 m, 8 s): Drone first hit at 7.4 s (12.6 dmg); Ghost 3.9 DPS; **Zombie 12.7 DPS (90 dmg in 7 s)**; Seraph/Cherub 0 in 8 s.

**Frame pacing** (rAF, Chrome, default settings): wave 1 32.3 FPS (p95 50 ms, max 50 ms); wave 5 26.9; wave 12 22.1 (p95 67, max 83); wave 20 22.5; street 27.9; **blackout wave with flamethrower 11.5 FPS avg, p95 167 ms, max 533 ms, 16 frames > 100 ms (8 s window)**. Draw calls with post-FX off: 428 (wave 1) → 1,097 (wave 12). Performance Mode (65 % scale): 29.8 / 21.2 / 26.9 FPS — no gain.

**Audio levels** (WebAudio destination tap, dBFS): arena idle −120 (silent), walk −120, sprint −120, jump/land −120; pistol peak −7.2, rifle −2.5, shotgun −2.3, sniper −1.6; drone beds −16.9 mean RMS; zombie −23.9; ghost fire −26.5; kill sfx −21.8. Menu −85. (Contexts: 3 AudioContexts; Howler layer + synth bus both tapped.)

**Interactions verified [PLAYED, via real `E`]:** mystery box 475 XP (rolled Precision Rifle, prompt and 2.2 s animation fine), perk statue tier 1 Overcharge 350 XP (HUD chip appears), PAP at (0,22) 18/34/50/66… XP (needs ≤ 2.75 m), car alarm (3.4 m, 10 s alarm, 30 s cooldown, "ENEMIES INBOUND" feed).

**Map numbers:** interior inner area 32×38 cells (128×152 m); cover = 12 pieces, 92 of 1,216 cells (7.6 %); 64 % of open cells are within 12 m of some cover; street bounds x ±35, z up to 229.

**Console:** 0 page errors, 0 console errors, 0 HTTP ≥ 400 in all sessions; 153 warnings (130 × FBXLoader "ShininessExponent map not supported", 13 × PeerJS deprecated init params, 10 × ANGLE `X4713` sample-bias clamp).

## Appendix 3 — Not tested / limitations
Audio quality by ear; gun/camera "feel"; WebGPU; touch/mobile; PvP; real-WAN co-op (only loopback via the public PeerJS broker: join ≈ 4 s); Pack-a-Punch visuals at every tier; Intel Records/Model Editor content; memory over multi-hour soak (heap was ~460 MB after ~2 h of mixed sessions, no growth test); every enemy ability seen at close range (only Drone/Cherub/Zombie/Ghost partially via screenshots).
