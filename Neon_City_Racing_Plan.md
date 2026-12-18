# Jabalpur Racing | Browser game development plan

**Working title • Single player • Desktop first • Planning only**

Build a rainy city where players can explore freely, chase a personal best on a timed route or practise drifting. Make the first deliverable a short, repeatable drive. Use it to tune the handling and measure rendering cost before producing four detailed cars and an entire city.

## 1. First playable build

Start with a 400 × 400 m block, one simple car, a straight, a sweeping bend, a hairpin and a three-gate time trial. Add a chase camera, speedometer, timer, reset and frame-time display. Use simple geometry and one wet neon street to test the look early.

**Pass condition:** A tester can start without instructions from the developer, complete two laps, recover from a crash and retry without reloading. Missing a gate must prevent a valid finish. Free driving remains available after the finish.

### The first minute after pressing Drive

| Time | Player experience |
|---|---|
| 0–10 s | Spawn facing a lit boulevard. Show acceleration and steering keys beside the car. |
| 10–20 s | Drive through the optional start arch to begin the timer. Bypass it to explore. |
| 20–35 s | Follow illuminated arrows through the first two gates. Show braking guidance before the bend. |
| 35–50 s | Tap the handbrake at the hairpin. The drift counter follows the slide and banks points when the car straightens. |
| 50–60 s | Cross the finish gate. Show time, best time and drift points, then offer retry or free drive. |

These are pacing goals. Trigger prompts by position so slower drivers can finish at their own pace.

## 2. Full world and vehicles

**Proposed map:** 1.8 × 1.8 km (3.24 km²), divided into 36 cells of 300 m per side. Connect all districts with a continuous ring road and two shortcuts. Place a landmark at each major turn.

| District | Visual identity | Driving purpose |
|---|---|---|
| Neon Core | Magenta towers, animated shop signs, lit windows and busy crossings | Technical turns and short sprints |
| Cascade Quay | Cyan reflections, waterfall, riverside promenade and suspension bridge | Long acceleration runs and cinematic views |
| Ember Works | Amber streetlights, warehouses, mist and broad service roads | Hairpins and open drift practice |

Generate lane markings, sidewalks, crosswalks, trees and fictional storefronts from the road layout. Reuse 12 building parts comprising three bases, four floor sections, three roofs and two entrances. Vary height, signs and window patterns by district.

| Original car | Handling target | Reason to pick it |
|---|---|---|
| Vela GT | Balanced rear-wheel-drive coupe | Learn the route |
| Kite RS | Light, quick-steering hatchback | Navigate narrow streets |
| Orion X | Stable all-wheel-drive sports car | Maintain grip in rain |
| Rook V8 | Heavy, high-torque fastback | Hold long drifts |

Create Vela first with Blender Python. Model the shell, rotating wheels, steering pivots, mirrors, glass, glowing lights, seats, dashboard and steering wheel. Export GLB with named parts and verify scale in the browser. Capture front, rear, side and driver-seat views and record triangle counts before producing the other cars. Generate all art and audio in code. Use no downloaded models, textures, logos or sound files.

## 3. Implementation architecture

| Module | Responsibility |
|---|---|
| Next.js App Router, TypeScript and Tailwind | Landing screen, garage, options, loading, pause and results. Load the game client-side on /play. |
| Three.js and React Three Fiber | Scene, cameras, materials, lighting, weather and instanced buildings. Keep per-frame transforms outside React state. |
| Rapier and custom vehicle logic | Rigid bodies, road contact, suspension, tire forces, collisions and recovery. |
| Blender Python and GLB | Generate cars and reusable architecture offline. Include export scripts and asset manifests in the repository. |
| Zustand and local storage | Menu state, selected car, weather, quality and personal records per route and vehicle. No server needed for solo play. |
| Web Audio API | Start sound on player input. Synthesize engine pitch from RPM, tire noise from slip, and rain, traffic and city ambience from filtered noise. |

Keep source under `src/game/` with separate folders for simulation, world, rendering, input, audio and events. Store car tuning and routes in data files. Keep generation scripts under `tools/blender/` and automated checks under `tests/`.

### Driving and world rules

- Run physics at a fixed 60 Hz with two tire-force substeps if profiling permits. Interpolate rendered poses, cap catch-up work and pause when the tab loses focus.
- Reduce steering sensitivity at speed. Reduce rear grip gradually under handbraking and restore it smoothly. Tune dry and wet grip separately.
- Start drift scoring above 25 km/h and 12° of sideways slip. Award points for speed, angle and duration. Bank after 0.5 seconds of stable driving. Cancel unbanked points on collision, reset or spin.
- Derive traffic lanes, minimap and checkpoint positions from one road graph. Cars follow lane paths and yield at occupied junctions. Keep pedestrians on sidewalks and stop them at crossings.
- Provide chase, hood, cockpit with animated hands and wide cinematic cameras. Add a separate slow city tour on a fixed path for recording clips.

**Keyboard:** W or ↑ accelerates, S or ↓ brakes and reverses, A/D or arrows steer, Space applies handbrake, C cycles cameras, R recovers the car, T toggles the tour and Esc pauses. Show controls in the pause menu.

## 4. Delivery schedule

Rough estimate for one full-time developer familiar with web development and learning some 3D work. Review the estimate after the first playable build. Detailed art and vehicle tuning carry the most uncertainty.

| Weeks | Work | Exit check |
|---|---|---|
| 1–2 | Build the first playable route, input, timer, reset and benchmark | Two clean laps and one deliberate missed gate |
| 3–4 | Generate Vela, tune grip and drifting, add four cameras and HUD | Car previews, triangle report and playable handling test |
| 5–7 | Expand the city, add traffic, pedestrians and one timed route per district | Top-down map, three street views and a continuous drive across every boundary |
| 8–9 | Add variable rain, road reflections, fog, moving clouds, shifting sky, glow, soft shadows and optional speed blur | Same-street comparison with measured frame rates |
| 10–11 | Finish three more cars, color and weather menu, procedural sound and city tour | All four cars complete a route and the tour exits cleanly |
| 12–14 | Profile, fix issues, test browsers and deploy a preview | Release checklist passes and play link opens in a clean browser |

## 5. Five hardest problems

| Risk | Mitigation | Verification |
|---|---|---|
| Drifting feels unpredictable | Tune one vehicle on a fixed skidpad before varying the cars | Replay identical inputs at 30, 60 and 120 render FPS and compare paths |
| Wet streets exceed the frame budget | Begin with projected neon streaks and roughness variation. Reserve expensive reflections for high quality | Compare the same wet bend with each effect toggled |
| City loading causes pauses | Preload neighboring cells, share geometry, pool objects and use simpler distant meshes | Cross the bridge repeatedly and log frame spikes and memory |
| Traffic blocks the player | Reserve junctions, limit nearby agents and recycle stuck cars outside view | Run a ten-minute traffic test at the busiest intersection |
| Cockpit clips through geometry | Establish shared seat, steering and camera anchors and test each model | Check all 16 car and camera combinations at full steering lock and near walls |

## 6. Release checklist

- [ ] Choose and record a reference laptop, GPU, browser and power mode. Test at 1280 × 720 on medium settings after warm-up. Run the same two-minute route three times with fixed weather and traffic seeds.
- [ ] Target above 50 FPS average on each run. Report 1% lows and frame spikes separately. Save matching before-and-after screenshots with performance figures. These are targets pending measurement.
- [ ] If performance falls short, reduce reflection resolution, shadow distance, rain density and distant traffic in that order. Retest after each change.
- [ ] Test Chrome, Edge and Firefox from garage through a two-minute drive. Check pause, focus loss, mute, weather changes, restart, saved records and recovery after a crash.
- [ ] Publish a preview on Vercel, check asset loading and audio activation in a fresh browser, then deliver the link, controls, source, generation scripts and benchmark report.

## 7. Optional branded edition

After desktop validation, add touch controls, responsive HUD and lower graphics settings. Test on physical phones and inside Instagram’s browser before offering a bio-link campaign. Keep approved brand colors, signs, product placements and end-screen links in a separate campaign configuration.

Use the tour to record a 20-second sample. Research 15 relevant brands running events or giveaways, record their Instagram handles and one game idea each, then prepare a personalized DM and a follow-up for three days later. Treat $2,000 per campaign as a proposed price to validate. Scope custom modeling, hosting and revisions separately.

**Decision before implementation:** Confirm the desktop-first scope, reference laptop and initial driving feel. The proposed default is forgiving arcade handling with visible weight transfer and controllable slides.
