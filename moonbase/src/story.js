// All narrative content: per-day task lists, transmissions, findings and night logs.

export const RELIEF_DAYS = 7;

export const INTRO_TEXT =
`NASA could only afford to send one astronaut to its new outpost on the far side of the Moon. That astronaut is you.

It is the long lunar night: fourteen days without sun. Earth never rises here. Your only link home is one relay satellite.

You have been alone on Selene-1 for 41 days. Keep the crops alive, collect samples, document everything, keep the station intact.

The relief crew of ARTEMIS RELIEF lands in 7 days with your evac pod. Just 7 more days.`;

export const TASK_LABELS = {
  comms: 'Read transmission (console)',
  crops: 'Tend hydroponic crops',
  sample: 'Collect rock sample — Site {site}',
  analyze: 'Analyze sample (microscope)',
  photo: 'Survey photo — Point {survey}',
  cams: 'Check all security cameras',
  repair_solar: 'Repair Solar Array B',
  inspect_airlock: 'Inspect outer airlock door',
  repair_o2: 'Repair O2 scrubber',
  repair_dish: 'Realign comms dish',
  patch_hull: 'PATCH HULL BREACH',
  inspect_container: 'Check sample container',
  repair_gen: 'Restore power — generator',
  beacon: 'Light landing beacon — Pad 1',
  door: 'Check the door that wasn\'t there',
  sleep: 'Sleep (bunk)',
};

export const DAYS = {
  1: {
    sub: 'RELIEF ARRIVES IN 7 DAYS',
    tasks: ['comms', 'crops', 'sample', 'analyze', 'photo', 'cams'],
    site: 'A', survey: 'A',
    comms: { from: 'HOUSTON — MISSION CONTROL', text:
`Selene-1, Houston, via Lumen relay. Good morning, or whatever passes for it out there.
All telemetry nominal. Relief crew is on schedule: T-minus 7 days.

Standard rotation today: tend the crops, pull a core from Site A, and grab a long-exposure survey photo from the Daedalus rim. Check the perimeter cameras when you get a chance.

Enjoy the quiet. Houston out.` },
    crops: 'Lettuce, beans and potatoes all healthy. Watered and logged.\nEnough food to last until the relief crew gets here.',
    micro: 'Regolith. Anorthosite fragments, impact glass beads.\nExactly what it should be.',
    photo: 'SURVEY A — Daedalus rim. 30-second exposure. Nominal.',
    night: ['Slept well.', 'Dreamed of rain on Earth.'],
  },
  2: {
    sub: 'RELIEF ARRIVES IN 6 DAYS',
    tasks: ['comms', 'crops', 'repair_solar', 'sample', 'analyze', 'photo'],
    site: 'B', survey: 'A',
    comms: { from: 'HOUSTON — MISSION CONTROL', text:
`Selene-1, Houston.
Our seismometer registered a small event near your position overnight. Probably a shallow moonquake, nothing to worry about.

Solar Array B is reporting a fault. You will need it when the sun comes back. Please go out and inspect.

Also: your survey photo came through with some compression artifacts. Please retake it from Point A.` },
    crops: 'A few leaves have grey spots on them. Fungus, probably.\nPruned them and adjusted the nutrient mix.',
    micro: 'Crystalline lattice. Perfect hexagons, repeating.\nToo regular. Nothing volcanic forms like this.',
    photo: 'RETAKE — Something on the crater floor.\nIt wasn\'t there when I looked.',
    solar: 'Panel B is cracked. It doesn\'t look like a micrometeorite hit.\nFour long parallel gouges. Replaced the cell.',
    night: ['03:12.', 'Woke up to knocking on the hull.', 'Three knocks. Then nothing.', 'The nearest human being is 384,400 km away.'],
  },
  3: {
    sub: 'RELIEF ARRIVES IN 5 DAYS',
    tasks: ['comms', 'crops', 'inspect_airlock', 'repair_o2', 'sample', 'analyze', 'cams'],
    site: 'C',
    comms: { from: 'HOUSTON — MISSION CONTROL', text:
`Selene-1, Houston.
The seismometer is picking up rhythmic signals. A pulse every 40 seconds. It almost looks like footsteps.

Thermal contraction, most likely. We'd still like you to verify the outer airlock seal.

Good news: Artemis Relief launched successfully. They're on their way.` },
    crops: 'Black veins through every leaf.\nThe roots are growing UP. Out of the soil. Toward the light.',
    micro: 'The sample is WARM. 37 degrees Celsius. Body temperature.\nThe lattice has rearranged itself since I collected it.',
    airlock: 'Scratches on the outer door. Deep ones, at head height.\nSomething was trying to get in.',
    o2: 'Scrubber intake was clogged with a fine grey fibre.\nIt was not there yesterday. Cleared it.',
    night: ['Couldn\'t sleep.', 'Something was scraping along the outside wall.', 'Slowly. All the way around the hab.', 'Then it stopped right outside the bunk.'],
  },
  4: {
    sub: 'RELIEF ARRIVES IN 4 DAYS',
    tasks: ['comms', 'crops', 'repair_dish', 'sample', 'analyze', 'photo', 'cams'],
    site: 'D', survey: 'B',
    comms: { from: 'HOUSTON — MISSION CONTROL', garble: 0.18, text:
`Selene-1... Houston... do you copy...
We are receiving a second carrier signal on your frequency. It originates from the surface, about thirty kilometres EAST of your position.

It is playing back your voice logs. Including ones you haven't recorded yet.

Your dish has lost the relay. Realign it. And Selene-1... do not go east.` },
    crops: 'Every plant has turned to face the east window. Overnight.\nThere is no light coming from that direction.',
    micro: 'Cells. Membranes, nuclei. Something is alive in the regolith.\nThey\'re arranging themselves into a shape. It looks like an eye.\nIt blinked.',
    photo: 'SURVEY B — East horizon.\nThey\'re standing in a line. Watching the base.',
    dish: 'The dish was bent DOWN. Toward the ground.\nAs if something wanted to stop me listening. Realigned.',
    night: ['02:00.', 'The radio switched on by itself.', 'It was my own voice.', 'Reading tomorrow\'s log.'],
  },
  5: {
    sub: 'RELIEF ARRIVES IN 3 DAYS',
    tasks: ['comms', 'crops', 'patch_hull', 'photo', 'cams'],
    survey: 'B',
    comms: { from: 'HOUSTON — MISSION CONTROL', text:
`SELENE-1. This is Houston. Listen carefully.
Do not go outside unless absolutely necessary.

The relay's thermal camera picked up something on your eastern horizon this morning. It is large. Our best estimate is over a kilometre tall. And it is warm.

It is moving. Toward you.

Artemis Relief is burning extra fuel to get to you sooner. Hold on. Please hold on.` },
    crops: 'The potatoes have teeth.\nSmall. Human. Molars. Growing out of the skin.\nI am not eating these. Food reserves: 3 days.',
    photo: 'That is what\'s coming.\nAnd there are so many more of them down there. Between the rocks.',
    hull: 'Something punched through the hull from the outside.\nThe hole is the shape of a hand. Patched.',
    night: ['The ground shook every forty seconds, all night.', 'I can feel it through the floor.', 'It\'s getting closer.'],
  },
  6: {
    sub: 'RELIEF ARRIVES IN 2 DAYS',
    tasks: ['comms', 'door', 'inspect_container', 'repair_gen', 'cams'],
    comms: { from: 'HOUSTON — MISSION CONTROL', garble: 0.32, text:
`...lene-1... ...ouston... ...bouncing this off Artemis Relief...
...the relay satellite is gone. It went dark over your position...
...it's in every frame now. Every single frame...

Artemis Relief will attempt landing at Pad 1 tomorrow. You will need to light the beacon by hand.

Restore your power. Survive the night. We are so sorry. We're so...` },
    container: 'The sample container is cracked. From the INSIDE.\nThe sample is gone.\nThere are tiny grey footprints leading under the bunk.',
    gen: 'Power restored. The generator housing was torn open.\nThey know what keeps me alive.',
    night: ['I didn\'t sleep.', 'They were at the window. All of them.', 'Just standing there. Watching me.', 'Tomorrow I go home.', 'Tomorrow I go home.'],
  },
  7: {
    sub: 'RELIEF ARRIVES TODAY',
    tasks: ['comms', 'beacon'],
    comms: { from: 'ARTEMIS RELIEF — CDR. OKAFOR', text:
`Selene-1, this is Artemis Relief. We are forty minutes out.

We see it. My god... we can see it from orbit. It's standing over your base.

We are coming in anyway. Get to Pad 1 and light the beacon. Don't stop for anything.

We're bringing you home.` },
  },
};

export const NIGHT_GENERIC = ['...'];

export const ENDING_LINES = [
  'SELENE-1 — FINAL TAPE.',
  'ARTEMIS RELIEF was lost with all four crew.',
  'This recording was still transmitting from the far side, on a loop, thirty-one days after contact was lost.',
  'Orbital imaging of the site shows no outpost. No crater. No trace.',
  'On day thirty-two, seismometers on Earth began registering a rhythmic signal.',
  'One pulse every forty seconds.',
  'Getting closer.',
];

export const CINE_RADIO = [
  { t: 1.0, text: 'ARTEMIS: Beacon acquired, Selene-1. Beginning descent. Hang tight.' },
  { t: 4.6, text: 'ARTEMIS: Gear down. Thirty seconds and you\'re going home—' },
  { t: 7.4, text: 'ARTEMIS: Its head... it turned. It\'s WATCHING us.' },
  { t: 8.9, text: 'ARTEMIS: ABORT. Full burn. Get us OUT of here—' },
  { t: 10.8, text: 'ARTEMIS: It\'s REACHING— PULL UP! PULL UP—' },
]

export function garble(text, amount) {
  if (!amount) return text;
  const chars = '#%@&*░▒▓/\\|<>?';
  return text.split('').map(c => (c !== '\n' && c !== ' ' && Math.random() < amount) ? chars[Math.floor(Math.random() * chars.length)] : c).join('');
}

// ---- night 4: something on the radio using the relief crew's callsign ----
export const MIMIC_FIRST = {
  from: 'ARTEMIS RELIEF — CDR. OKAFOR',
  text: `Selene-1, Selene-1, this is Artemis Relief.
We came down early. We had to. We're outside your airlock right now.

Cycle the outer door and let us in. It's so cold out here.

Please hurry.`,
};
export const MIMIC_LINES = [
  'Selene-1, we are at your outer hatch. Cycle the airlock.',
  'It is cold. It is so cold out here. Please.',
  'We can see your light through the window.',
  'Why won\'t you open the door?',
  'Open the door.',
  'Open the door.',
  'OPEN THE DOOR.',
];
export const MIMIC_SEEN = 'You saw me.';
export const MIMIC_THANKS = 'Thank you.';

export const NIGHT_OBJ = {
  4: { call: 'Answer the radio (console)', after: ['Check the airlock camera (CAM 05)', 'Open the outer door? (airlock panel)'], sleep: 'Go back to bed' },
  5: { hide: 'HIDE — bunk or locker', wait: 'Stay hidden. Hold your breath when it stops to listen.' },
};
