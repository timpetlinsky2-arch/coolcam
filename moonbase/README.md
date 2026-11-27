# SELENE-1 — a lunar found-footage horror game

A mobile-friendly 3D atmospheric/cosmic horror game, presented as a degraded VHS
recording recovered from a one-person NASA base on the far side of the Moon.

NASA could only afford to send one astronaut to its new far side outpost. It is the
fourteen-day lunar night: no sun, and Earth never rises here. Your only link home is
a single relay satellite. You've been alone on Selene-1 for 41 days, and the relief
crew of *Artemis Relief* lands in 7 days with your evac pod. Keep the crops alive, collect and analyze samples, take survey
photos, check the security cameras and keep the station repaired.

Then things start going wrong.

## Running it

Everything is local and static (Three.js is vendored in `lib/`), but ES modules need
a web server, so opening `index.html` from disk won't work:

```sh
cd moonbase
python3 -m http.server 8000
# open http://localhost:8000 (or http://<your-computer-ip>:8000 on your phone)
```

Progress is saved per day in `localStorage` ("CONTINUE — DAY N" on the title screen).

## Controls

| | Phone / tablet | Desktop |
|---|---|---|
| Move | Left thumb (floating joystick) | WASD / arrows, Shift to hurry |
| Look | Drag with right thumb | Click, then mouse |
| Interact | **USE** (hold it for repairs) | **E** (hold for repairs) |
| Flashlight | **LIGHT** | **F** |
| Task list | Tap the task header | Tab |

Landscape orientation recommended. Headphones strongly recommended: all audio is
synthesized live with Web Audio.

## The 7 days

| Day | Tasks | What goes wrong |
|---|---|---|
| 1 | Transmission, crops, sample A, microscope, survey photo, cameras | Nothing. Enjoy the quiet. |
| 2 | Repair Solar Array B, sample B, retake photo | Claw gouges in the panel; something in the photo that wasn't there |
| 3 | Inspect airlock, fix O2 scrubber, sample C, cameras | Scratches at head height; warm samples; a figure on the ridge and on CAM 01 |
| 4 | Realign comms dish, sample D, east survey photo, cameras | Plants turn toward the east; a line of figures in the photo; something behind you on CAM 03; a face at the window |
| 5 | Patch the hull breach, photograph the horizon, cameras | Something over a kilometre tall appears on the horizon. Footsteps every 40 seconds. |
| 6 | Check the sample container, restore power at the generator | Creatures hunt you outside. They only move when you aren't looking at them. |
| 7 | Light the landing beacon at Pad 1 | Relief arrives. |

## What builds the dread

- **Escalating evidence:** tracks in the regolith (day 2), hand prints in the window frost (day 3), claw-gouged camera lenses (day 4), photos of you asleep pinned above your bunk (day 5), a door that wasn't there (day 6), and a sample jar opened from the inside.
- **Escalating sightings:** a photo, a camera feed, the horizon, standing under a floodlight, then inside the hab.
- **It learns your habits:** whatever you do first each morning (cameras, crops, or going outside) becomes the trap on day 5.
- **The colossus:** on day 3 it is a low ridge on the eastern horizon, a mountain that isn't on any map. Each day more of it rises out of the far basin until it stands up, sheds the rock on its back and unfolds its legs (day 5): a starved giant on six long arms that end in human hands, with a smooth, pale human face that grins and opens its eyes. The ground shakes harder every day.
- **Instruments:** the survey camera is a real viewfinder: aim, zoom, wait for the autofocus, then hold still through a 30-second exposure while the viewfinder is blind and things move around you in the dark. Afterwards you review the frame on the camera's screen and zoom in on it; look closely enough and the photograph is different. The microscope has a stage you drag, three objectives and a focus knob; centre the slide at 400× and get it sharp to log the sample. On day 4 the cells have arranged themselves into an eye, and it follows you around the slide.
- **Standing:** they don't only crawl. Still and watched, the crawlers get up on their hind legs and stare back. From day 4 a tall one walks upright behind you, only while you aren't looking at it.
- **Chases:** the long walk out to the far sample site on day 4, and the generator on day 6. Finish the job, and something screams behind you: run back to the airlock. It lunges every few seconds. If it catches you, the tape rewinds one minute, not a whole day.
- **Set pieces:** the airlock that weighs two occupants (day 3); a radio mimic using the relief crew's callsign, spoken with text-to-speech (night 4, and opening the door has consequences); hiding in a locker (looking out through the door's louvres) or behind the bunk curtain, holding your breath whenever it stops to listen, while it creeps up and tests the door (night 5); a night-vision-only corridor (day 6); repairs that reset if you let go or look away (day 6 generator, day 7 beacon, long-exposure photos).
- **Systems:** death rewinds to that morning; the flashlight battery drains faster near them; visor fog and cracks; sound sometimes comes from the wrong side; faces cut into the static; on day 7 the tape counter runs out and the recording jumps.

## Structure

- `index.html`: HUD/OSD overlay, touch controls, screens, styles
- `src/main.js`: game loop, controls, day/task logic, events, creature AI, camera feeds, photos, ending cinematic
- `src/world.js`: procedural terrain, sky, Earth, habitat interior, exterior equipment
- `src/creatures.js`: crawlers, watchers, the relief lander, the astronaut avatar
- `src/colossus.js`: the thing in the east, its reach and its face
- `src/devices.js`: the survey camera (viewfinder, exposure, review) and the microscope
- `src/kit.js`: modelling helpers (organic tube sweeps, noise displacement, procedural textures, static mesh batching)
- `src/vhs.js`: low-resolution render target + VHS tape shader (including the infrared camera mode); photo capture
- `src/audio.js`: procedural soundscape: modal-synthesis impacts and footsteps, formant-synthesised screams, whispers and breathing, coloured-noise beds and convolution reverb
- `src/story.js`: all narrative text
- `lib/three.module.min.js`: Three.js r160 (MIT, see `lib/THREE_LICENSE`)

Things that only appear on photos and camera feeds live on render layer 1, which the
player's own camera never draws.

Outside, the only light comes from the stars, the base's floodlights (which run off
the generator) and your flashlight. Security feeds are infrared and survey photos are
long exposures, so both can see further into the dark than you can.
