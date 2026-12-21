// Every prop type the engine can build: its default name, the anchor points
// cables can plug into, the state keys it understands, and options. Kept free
// of three.js so tools/validate-scenario.mjs can read it in Node. The 3D
// builders live in js/props.js; docs/SCENARIO_GUIDE.md explains each one.
//
// wall: true  -> mounted on a wall with "wall": "back" | "left" | "right", "at" and "y".
// y           -> default mounting height for wall props (meters).
// surface     -> other props can sit on it with "on": "<this prop's id>".

export const PROP_TYPES = {
  desk: { name: 'Desk', surface: true, about: 'Office desk, drawer pedestal on the left, open knee space. Options: width, depth, color.' },
  chair: { name: 'Chair', about: 'Office chair on casters. A sitting client uses it as their seat ("seat": "<chair id>").' },
  cabinet: { name: 'Cabinet', surface: true, about: 'Low two-door cabinet, handy as a printer stand. Options: width, height, depth, color.' },
  filecabinet: { name: 'Filing cabinet', surface: true, about: 'Three-drawer filing cabinet. Options: height, drawers, color.' },
  bookshelf: { name: 'Bookshelf', about: 'Tall bookshelf full of binders and books. Options: width, height, color.' },
  pc: { name: 'Computer', anchors: ['power', 'usb', 'net'], state: ['on'], about: 'Desktop tower. state.on lights the power LED.' },
  monitor: {
    name: 'Monitor',
    anchors: ['power'],
    state: ['screen'],
    about: 'Flat screen. state.screen = { mode: "desktop" | "window" | "off", title, lines, toast, toastColor }.',
  },
  keyboard: { name: 'Keyboard', about: 'Decoration for a desk.' },
  mouse: { name: 'Mouse', about: 'Decoration for a desk.' },
  printer: {
    name: 'Printer',
    anchors: ['power', 'usb', 'net'],
    state: ['power', 'display', 'print', 'pages'],
    about:
      'Laser printer. state.power "on" | "off" (turning on plays a warm-up), display = text on its screen when idle, print = number of jobs to print now (each lands in the tray), pages = jobs already in the tray.',
  },
  powerstrip: { name: 'Power strip', anchors: ['s1', 's2', 's3', 's4', 's5', 'cord'], state: ['on'], about: 'Floor power strip with five sockets s1..s5 and its own cord. state.on lights the switch.' },
  outlet: { name: 'Wall outlet', wall: true, y: 0.3, anchors: ['s1', 's2'], about: 'Duplex wall outlet: s1 (top), s2 (bottom).' },
  jack: { name: 'Network jack', wall: true, y: 0.3, anchors: ['port'], about: 'Wall network (Ethernet) jack.' },
  heater: { name: 'Space heater', anchors: ['cord'], state: ['on'], about: 'Small space heater with a glowing grille. state.on.' },
  lamp: { name: 'Desk lamp', anchors: ['cord'], state: ['on'], about: 'Desk lamp. state.on.' },
  phone: { name: 'Desk phone', about: 'Desk phone (good for calls to vendors, facilities, etc.).' },
  plant: { name: 'Plant', about: 'Potted floor plant. Option: leaves.' },
  trash: { name: 'Trash can', about: 'Small trash can.' },
  mug: { name: 'Mug', about: 'Coffee mug. Option: color.' },
  papers: { name: 'Papers', about: 'A small stack of papers. Option: count.' },
  sticky: { name: 'Sticky note', about: 'A sticky note. Options: text (use \\n for new lines), color. Place it with "on", or with "y" and "rot".' },
  clock: { name: 'Clock', wall: true, y: 2.05, about: 'Wall clock that shows the in-game time.' },
  whiteboard: { name: 'Whiteboard', wall: true, y: 1.45, about: 'Whiteboard. Options: width, height, lines: [text | {text, color, size}].' },
  poster: { name: 'Poster', wall: true, y: 1.5, about: 'Framed poster. Options: title, text, bg: [color, color], fg, art: "mountain" | "none", width, height.' },
  window: { name: 'Window', wall: true, y: 1.45, about: 'Window with a daytime view. Options: width, height.' },
};

// Cable types: what the cable and its plugs look like.
export const CABLE_TYPES = ['power', 'usb', 'ethernet', 'hdmi'];

export const ANIMS = ['use', 'crouch', 'type', 'phone', 'look', 'talk', 'point', 'think'];
export const FACES = ['neutral', 'happy', 'worried', 'annoyed', 'surprised'];
export const SOUNDS = ['chime', 'fail', 'buzz', 'plug', 'whir', 'feed', 'phone', 'typing', 'rummage', 'door', 'note', 'click'];
