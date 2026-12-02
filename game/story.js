// The story, told in small moments. Sol is the courier; Old Wren is the last engineer who remembers the beacons.
// Each beat fires once, the first time you enter its room (or reach the goal). Jump advances, Esc skips.
export const CAST = {
  sol: { name: 'SOL', art: 'story/courier', color: '#3fe8ff' },
  wren: { name: 'OLD WREN', art: 'story/wren', color: '#ffb46a' },
  radio: { name: 'WREN · RADIO', art: 'story/wren', color: '#ffb46a', radio: true },
};
export const STORY = {
  prologue: {
    panel: 'story/1',
    p1: [['wren', 'Easy, kid. You slept through the last light again. Mind the edge, it\'s a long way down.'], ['wren', 'That gauntlet on your arm belonged to the last courier. It answers to you now.'], ['sol', 'And the beacons?'], ['wren', 'Dark. Every one of them, all the way down to the bottom of the world. Walk with me. Let\'s see if your legs remember.']],
    p3: [['wren', 'Hold the jump and you\'ll go higher. Let go early for the short hops.']],
    p4: [['wren', 'Walls are just floors that forgot which way is down. Kick off them.']],
    p5: [['wren', 'Steel grates hold. Grab on and climb, but your arms won\'t last forever.']],
    p6: [['wren', 'The gauntlet stores one burst. Spend it in the air, get it back when your feet touch ground.']],
    p7: [['wren', 'See the rings? Old courier anchors. Throw the tether, trust the swing.'], ['wren', 'Let go while you\'re rising. That\'s the whole trick. Took me nine years.']],
    p8: [['sol', 'The island\'s breaking apart!'], ['wren', 'Then this is where you jump. Light the beacon on your way. I\'ll find you on the radio.']],
  },
  ch1: {
    panel: 'story/3',
    c1: [['sol', 'Sunfall. You said the first real beacon is up on the viaduct.'], ['radio', 'Forty years of nobody fixing anything. Don\'t stand still on stone that cracks.']],
    c3: [['radio', 'Cargo blocks still run on the old lines. Jump while they\'re moving and they\'ll throw you.']],
    c5: [['sol', 'This shaft goes all the way up.'], ['radio', 'Then so do you.']],
    c7: [['radio', 'Spikes. Somebody really didn\'t want visitors.'], ['sol', 'Somebody really should have built a door.']],
    c10: [['sol', 'There it is.'], ['radio', 'Go on, Sol. Wake it up.']],
    goal: [['radio', '...I can see it from the clouds. I haven\'t seen that light since I was your age.'], ['sol', 'Wren, the floor is draining. It\'s pulling me down.'], ['radio', 'The sewers run to the sea. Hold your breath, kid.']],
  },
  ch2: {
    panel: 'story/5',
    d1: [['sol', 'Daylight. I never thought I\'d see it again.'], ['radio', 'Redrock. You climbed out of the deepest hole in the world, kid. The beacon is up on the mesa.'], ['radio', 'And mind the cactus. It minds you back.']],
    d3: [['radio', 'Mine lifts. Older than me. Probably safer than me, too.']],
    d6: [['sol', 'It\'s narrow. Spikes on both sides.'], ['radio', 'Narrow is good. Narrow means two walls to kick.']],
    d9: [['radio', 'Four rings across the gap. Don\'t look down. Actually, do. It\'s beautiful.']],
    d10: [['sol', 'Two beacons.'], ['radio', 'Two. Somebody out there is going to notice.']],
    goal: [['sol', 'Wren, there\'s a temple cut right into the cliff.'], ['radio', 'The Cradle. The way through to the jungle is inside. I hoped I\'d live long enough to hear you say that.']],
  },
  ch4: {
    panel: 'story/7',
    s1: [['sol', 'It\'s freezing up here.'], ['radio', 'Whiteout Observatory. They built it to listen to the sky.'], ['radio', 'The wind comes in gusts. Watch the snow, it\'ll tell you when to move.']],
    s3: [['radio', 'Tailwind. Don\'t fight it, ride it.']],
    s6: [['sol', 'Warm air coming up from the vents.'], ['radio', 'The old heaters. Jump in and let them lift you.']],
    s9: [['sol', 'I can\'t see anything.'], ['radio', 'Then trust the crystals. They were placed for runners like you.']],
    s12: [['sol', 'There\'s a rocket on the pad. Still fuelled.'], ['radio', 'They were going to the station when the lights went out. Light the beacon, then go finish their trip.']],
    goal: [['radio', 'Every beacon on the mountain is lit. The station is answering.'], ['sol', 'Then I\'m going up.']],
  },
  ch3: {
    panel: 'story/6',
    t1: [['sol', 'The light from the mesa pointed here.'], ['radio', 'Serpent\'s Cradle. The first tethers were carved into its walls before there were cities.'], ['radio', 'Read the stone, Sol. It\'ll tell you where to go.']],
    t4: [['sol', 'These rings move.'], ['radio', 'The old builders liked a challenge. Time your throw.']],
    t8: [['sol', 'There are pictures on the walls. People climbing toward the stars.'], ['radio', '...Then that\'s where the last beacon is.']],
    goal: [['sol', 'The other side is all jungle. Trees taller than the city.'], ['radio', 'Then climb them. The mountains are waiting above the canopy.']],
  },
  ocean: {
    o1: [['sol', 'Wren? Wren, I\'m underwater.'], ['radio', '...the drains empty into the old harbour. The whole lower city sank before I was born.'], ['radio', 'Swim down, kid. There\'s a tunnel under the bell tower that the miners used.']],
    o3: [['radio', 'Feel that pull? Undertow. Dash against it, don\'t fight it with your arms.']],
    o7: [['sol', 'Air!'], ['radio', 'Breathe while you can. The trench is next, and it goes deep.']],
    goal: [['sol', 'The beacon\'s lit. The tunnel keeps going down.'], ['radio', 'Into the mines. Into the deep. I\'m right here on the radio.']],
  },
  caves: {
    v1: [['sol', 'It\'s so dark.'], ['radio', 'Your scarf will light the way. And the miners left their lanterns burning, bless them.']],
    v3: [['radio', 'Those glowing mushrooms bounce like springs. Don\'t ask me why. Just jump on them.']],
    v6: [['sol', 'I think this is the bottom.'], ['radio', 'The bottom of the world. Nobody has stood where you are in a hundred years.'], ['radio', 'Now climb.']],
    v12: [['sol', 'Daylight. Through the crack, up there.'], ['radio', 'Light the beacon and go meet it.']],
    goal: [['radio', 'You did it. The deep is lit.'], ['sol', 'Red rock above me. A whole canyon.']],
  },
  canopy: {
    j1: [['sol', 'The trees are taller than the city was.'], ['radio', 'Canopy Road. The temple builders lived up in the branches.'], ['radio', 'Vines hold. Grab on and climb.']],
    j2: [['radio', 'Old log swings. Wait for them to come to you.']],
    j10: [['sol', 'I can see mountains above the leaves. Snow on the peaks.'], ['radio', 'The observatory. The last place on the ground.']],
    goal: [['radio', 'Every tree on the hill just lit up gold. Go on, up to the snow.']],
  },
  ch5: {
    h1: [['sol', 'I\'m... floating.'], ['radio', 'Halo Station. Gravity\'s weak outside the ring. Your jumps will carry.'], ['radio', 'Kid, the station is answering the beacons. Something here is still alive.']],
    h2: [['radio', 'The defence grid is still running. Lasers fire in rhythm. Watch the flicker.']],
    h5: [['radio', 'Those prisms will throw you, and recharge your gauntlet. Use them.']],
    h10: [['sol', 'There\'s a gate. A ring, with stars inside it.'], ['radio', 'A warp gate. The last beacon isn\'t on our world at all, is it?'], ['sol', 'No. Light this one, Wren. I\'m going through.']],
  },
  planet: {
    f1: [['sol', 'Wren, can you hear me?'], ['radio', '...faint... but I hear you. Where are you?'], ['sol', 'Somewhere new. There\'s a beacon on the summit. The last one.']],
    f4: [['radio', 'You were always good at the long swings. Even when you were small.']],
    f6: [['sol', 'This is it.'], ['radio', 'Then light it, kid. Light them all.']],
  },
};
