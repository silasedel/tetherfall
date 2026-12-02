// Chapter list, save data and art lookup. The journey falls from the sky to the deepest cave, then climbs to space.
// map: [x%, y%] marker positions on the chapter-map painting (placeholder spots until the 10-stop map art arrives).
export const CHAPTERS = [
  { id: 'prologue', sub: 'PROLOGUE', title: 'Cloudbreak', playable: true, map: [11.4, 19.3], blurb: 'Wren\'s camp floats above the clouds. Learn to run, leap, climb, dash and tether, then fall.' },
  { id: 'ch1', title: 'Sunfall Viaduct', playable: true, map: [9.1, 44.6], blurb: 'A broken megacity burning in the last light, and the poisoned sewers beneath it.' },
  { id: 'ocean', title: 'Drowned Hollow', playable: true, map: [19.8, 76.7], blurb: 'The drains empty into a sunken sea. Swim down through what the city lost.' },
  { id: 'caves', title: 'The Deep', playable: true, map: [41.6, 91.4], blurb: 'The lowest place in the world. Dark, quiet, and full of old mines.' },
  { id: 'ch2', title: 'Redrock Reach', playable: true, map: [45.5, 62.2], blurb: 'Out of the earth and into the canyons. Hoodoos, mine lifts and cactus spines.' },
  { id: 'ch3', title: "Serpent's Cradle", playable: true, map: [62.9, 58.7], blurb: 'A temple carved through the cliffs, older than any city.' },
  { id: 'canopy', title: 'Canopy Road', playable: true, map: [81.5, 52.1], blurb: 'Beyond the temple, a jungle of giant trees. Climb to the very top.' },
  { id: 'ch4', title: 'Whiteout Observatory', playable: true, map: [86.2, 31.6], blurb: 'The summit, the wind, and a rocket waiting on the pad.' },
  { id: 'ch5', title: 'Halo Station', playable: true, map: [81.9, 17.7], blurb: 'A derelict ring in orbit, and a way through the stars.' },
  { id: 'planet', title: 'Last Light', playable: true, map: [94.2, 9.8], blurb: 'The far planet. The final beacon.' },
];
CHAPTERS.forEach((c, i) => { c.num = i; if (!c.sub) c.sub = `CHAPTER ${i}`; });
export const progress = Object.assign({ done: {}, best: {} }, JSON.parse(localStorage.getItem('tf.progress') || '{}'));
export function saveProgress() { localStorage.setItem('tf.progress', JSON.stringify(progress)); }
// look for a user-supplied image in ~/Downloads/Tetherfall Assets/<name>.(png|webp|jpg)
export async function findArt(name) {
  for (const ext of ['png', 'webp', 'jpg', 'jpeg']) { try { const r = await fetch(`/tetherfall/layers/${name}.${ext}`, { method: 'HEAD' }); if (r.ok) return `/tetherfall/layers/${name}.${ext}`; } catch { } }
  return null;
}
