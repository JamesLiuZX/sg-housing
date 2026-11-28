import type { Plan } from '../types';

/**
 * A 5-room Improved flat of the late 1990s, about 120 m², the first
 * generation with a household shelter. An original drawing of the type,
 * rebuilt from the dimension strings of a real flat of it (built 1997): it
 * copies no plan's lines or lettering.
 *
 * Drawn as HDB's plan has it. Bedrooms 2 and 3 take the rear facade, their
 * doors facing each other across a small lobby; below them the main bedroom
 * and an open study, with the dining end of the living room between. The main
 * bedroom reaches Bath/WC 1 through a dressing area; Bath/WC 2 opens onto the
 * kitchen. The kitchen, the service balcony and the household shelter (HDB's
 * plan calls it the store or pantry) line the corridor side, and the front
 * door opens beside the shelter into the living and dining room, which looks
 * out of the block's end. An open recess beside the bathrooms holds the
 * air-con ledge. The study is drawn as HDB built it: open to the dining area.
 *
 * Every dimension string on the plan is kept: 10.6 m inside the side walls,
 * bedroom 2 at 5.6 m, the study 3 m wide; down the left 3000 | 3300 | 3100 |
 * 2700; the service balcony 1.75 m and the kitchen 3.3 m wide; Bath/WC 1 and 2
 * at 1.7 and 1.6 m; an 800 mm passage to the shelter, which is 4 m by 1.7 m
 * outside. The plan is a photograph of a paper copy, so undimensioned
 * positions are read off it rectified, to within about 100 mm. The chain down
 * the right (3300 | 3300 | 5600) does not meet the walls it flanks: on the
 * drawing its ticks stand 300 mm below them, and its total is 100 mm more
 * than the left's. The walls of bedroom 3 and the study are drawn in line
 * with those of bedroom 2 and the main bedroom, as the drawing and the
 * left-hand chain have them.
 *
 * Walls follow the weight of HDB's lines. Heavy: the shelter, the piers that
 * end the cross walls at both facades, the wall between the main bedroom and
 * the dressing area, and the column at the corner of the bathrooms. The wall
 * between the main bedroom and Bath/WC 1 lies under a band the listing
 * blurred and is marked structural, the cautious reading. Everything else is
 * light: a partition.
 *
 * What this format cannot say: the 100 mm drop at the front door; the air-con
 * sleeves set into the bedroom windows; the service balcony's open, grilled
 * side, drawn as a window.
 */
export const improved5room120: Plan = {
  id: 'improved-5room-120',
  title: '5-room Improved',
  subtitle: 'Typical layout of a late-1990s corridor block',
  areaSqm: 120,
  height: 2600,
  north: 200,
  outline: [
    [-75, 75],
    [10675, 75],
    [10675, 12075],
    [8650, 12075],
    [4850, 12075],
    [-75, 12075],
    [-75, 9400],
    [2400, 9400],
    [2400, 7150],
    [-75, 7150]
  ],
  entry: { x: 9800, y: 11300, face: 'N' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'back', a: [-75, 75], b: [10675, 75], t: 150, kind: 'external' },
    { id: 'side-e', a: [10675, 75], b: [10675, 12075], t: 150, kind: 'external' },
    { id: 'front', a: [10675, 12075], b: [8650, 12075], t: 150, kind: 'external' },
    { id: 'hs-s', a: [8650, 12075], b: [4850, 12075], t: 200, kind: 'shelter' },
    { id: 'kitchen-s', a: [4850, 12075], b: [-75, 12075], t: 150, kind: 'external' },
    { id: 'yard-w', a: [-75, 12075], b: [-75, 9400], t: 150, kind: 'external' },
    { id: 'recess-s', a: [-75, 9400], b: [2400, 9400], t: 150, kind: 'external' },
    { id: 'recess-e', a: [2400, 9400], b: [2400, 7150], t: 150, kind: 'external', wet: true },
    { id: 'recess-n', a: [2400, 7150], b: [-75, 7150], t: 150, kind: 'external' },
    { id: 'side-w', a: [-75, 7150], b: [-75, 75], t: 150, kind: 'external' },

    // Heavy on HDB's plan.
    { id: 's-mbr-n', a: [-75, 3000], b: [1200, 3000], t: 200, kind: 'structural' },
    { id: 's-bed3-s', a: [9500, 3000], b: [10675, 3000], t: 200, kind: 'structural' },
    { id: 's-study-s', a: [9500, 6300], b: [10675, 6300], t: 200, kind: 'structural' },
    { id: 's-mbr-s', a: [-75, 6300], b: [2400, 6300], t: 200, kind: 'structural' },
    { id: 's-bath1-n', a: [2400, 6300], b: [5000, 6300], t: 200, kind: 'structural', wet: true },
    { id: 's-col', a: [2400, 9400], b: [2400, 9600], t: 150, kind: 'structural' },

    // Household shelter.
    { id: 'hs-n', a: [4850, 10550], b: [8650, 10550], t: 200, kind: 'shelter' },
    { id: 'hs-w', a: [4850, 10550], b: [4850, 12075], t: 200, kind: 'shelter' },
    { id: 'hs-e', a: [8650, 10550], b: [8650, 12075], t: 200, kind: 'shelter' },

    // Partitions.
    { id: 'p-mbr-n', a: [1200, 3000], b: [5000, 3000], t: 100, kind: 'partition' },
    { id: 'p-beds', a: [5600, 75], b: [5600, 1850], t: 100, kind: 'partition' },
    { id: 'p-lobby-n', a: [5000, 1850], b: [6200, 1850], t: 100, kind: 'partition' },
    { id: 'p-lobby-w', a: [5000, 1850], b: [5000, 3000], t: 100, kind: 'partition' },
    { id: 'p-lobby-e', a: [6200, 1850], b: [6200, 3000], t: 100, kind: 'partition' },
    { id: 'p-bed3-s', a: [6200, 3000], b: [9500, 3000], t: 100, kind: 'partition' },
    { id: 'p-mbr-e', a: [5000, 3000], b: [5000, 6300], t: 100, kind: 'partition' },
    { id: 'p-study-w', a: [7675, 3000], b: [7675, 6300], t: 100, kind: 'partition' },
    { id: 'p-study-s', a: [7675, 6300], b: [9500, 6300], t: 100, kind: 'partition' },
    { id: 'p-bath1-w', a: [2400, 6300], b: [2400, 7150], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths', a: [2400, 8000], b: [5000, 8000], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths-e', a: [5000, 6300], b: [5000, 9600], t: 100, kind: 'partition', wet: true },
    { id: 'p-bath2-s', a: [2400, 9600], b: [5000, 9600], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-e', a: [1750, 9400], b: [1750, 12075], t: 100, kind: 'partition' },

    // Outside the flat: the air-con ledge's edge and the common corridor's parapet.
    { id: 'ledge-w', a: [-75, 9400], b: [-75, 7150], t: 100, kind: 'parapet', h: 900 },
    { id: 'corridor-parapet', a: [10500, 13900], b: [6500, 13900], t: 120, kind: 'parapet', h: 1050 }
  ],

  openings: [
    // The front door, off the common corridor beside the shelter.
    { id: 'door-main', wall: 'front', at: 375, w: 950, type: 'door', head: 2100, leaf: 'timber', hinge: 'start', into: 1, angle: 84, gate: true },

    // Bedrooms 2 and 3 on the rear facade, each window in two parts either side of an air-con sleeve.
    { id: 'win-bed2-1', wall: 'back', at: 1375, w: 930, type: 'window', sill: 1000, head: 2100, room: 'bed2' },
    { id: 'win-bed2-2', wall: 'back', at: 3205, w: 1370, type: 'window', sill: 1000, head: 2100, room: 'bed2' },
    { id: 'win-bed3-1', wall: 'back', at: 6085, w: 1470, type: 'window', sill: 1000, head: 2100, room: 'bed3' },
    { id: 'win-bed3-2', wall: 'back', at: 8425, w: 1050, type: 'window', sill: 1000, head: 2100, room: 'bed3' },

    // The block's end: bedroom 3, the study and the living and dining room.
    { id: 'win-bed3-e', wall: 'side-e', at: 585, w: 1810, type: 'window', sill: 1000, head: 2100, room: 'bed3' },
    { id: 'win-study', wall: 'side-e', at: 3585, w: 2110, type: 'window', sill: 1000, head: 2100, room: 'study' },
    { id: 'win-living', wall: 'side-e', at: 6785, w: 3370, type: 'window', sill: 900, head: 2100, room: 'living' },

    // The other side: the main bedroom and bedroom 2, and the service balcony's open side.
    { id: 'win-mbr', wall: 'side-w', at: 1430, w: 2110, type: 'window', sill: 1000, head: 2100, room: 'mbr' },
    { id: 'win-bed2-w', wall: 'side-w', at: 4730, w: 1790, type: 'window', sill: 1000, head: 2100, room: 'bed2' },
    { id: 'win-yard', wall: 'yard-w', at: 175, w: 2300, type: 'window', sill: 1000, head: 2100, room: 'yard' },
    { id: 'win-yard-n', wall: 'recess-s', at: 175, w: 1100, type: 'window', sill: 1000, head: 2100, room: 'yard' },

    // The kitchen looks into the service balcony; the bathrooms vent into the recess.
    { id: 'win-kitchen', wall: 'p-yard-e', at: 1000, w: 1200, type: 'window', sill: 1000, head: 2100, room: 'kitchen' },
    { id: 'win-bath2', wall: 'recess-e', at: 500, w: 600, type: 'window', sill: 1600, head: 2100, room: 'bath2' },
    { id: 'win-bath1', wall: 'recess-e', at: 1500, w: 600, type: 'window', sill: 1600, head: 2100, room: 'bath1' },

    // Indoors.
    { id: 'door-bed2', wall: 'p-lobby-w', at: 200, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 82 },
    { id: 'door-bed3', wall: 'p-lobby-e', at: 200, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-mbr', wall: 'p-mbr-e', at: 150, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'door-dress', wall: 's-mbr-s', at: 325, w: 650, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'door-bath1', wall: 'p-bath1-w', at: 125, w: 650, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: -1 },
    { id: 'door-bath2', wall: 'p-bath2-s', at: 1300, w: 700, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: -1 },
    { id: 'door-yard', wall: 'p-yard-e', at: 100, w: 750, type: 'door', head: 2100, leaf: 'glass', hinge: 'end', into: -1, angle: 84 },
    { id: 'door-hs', wall: 'hs-n', at: 650, w: 700, type: 'door', head: 2000, leaf: 'steel', hinge: 'end', into: -1, angle: 24 },
    { id: 'open-study', wall: 'p-study-w', at: 650, w: 1950, type: 'open' }
  ],

  rooms: [
    {
      id: 'living',
      name: 'Living/Dining',
      finish: 'porcelain',
      label: [7600, 8200],
      poly: [[5000, 3000], [6200, 3000], [7675, 3000], [7675, 6300], [10675, 6300], [10675, 12075], [8650, 12075], [8650, 10550], [4850, 10550], [4850, 9600], [5000, 9600]]
    },
    { id: 'kitchen', name: 'Kitchen', finish: 'tile', label: [3300, 10800], poly: [[1750, 9400], [2400, 9400], [2400, 9600], [4850, 9600], [4850, 12075], [1750, 12075]] },
    { id: 'mbr', name: 'Main bedroom', finish: 'vinyl', poly: [[-75, 3000], [5000, 3000], [5000, 6300], [-75, 6300]] },
    { id: 'bed2', name: 'Bedroom 2', finish: 'vinyl', label: [2600, 1500], poly: [[-75, 75], [5600, 75], [5600, 1850], [5000, 1850], [5000, 3000], [-75, 3000]] },
    { id: 'bed3', name: 'Bedroom 3', finish: 'vinyl', label: [8000, 1500], poly: [[5600, 75], [10675, 75], [10675, 3000], [6200, 3000], [6200, 1850], [5600, 1850]] },
    { id: 'study', name: 'Study', finish: 'vinyl', poly: [[7675, 3000], [10675, 3000], [10675, 6300], [7675, 6300]] },
    { id: 'hall', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[5000, 1850], [6200, 1850], [6200, 3000], [5000, 3000]] },
    { id: 'dress', name: 'Dressing area', finish: 'vinyl', poly: [[-75, 6300], [2400, 6300], [2400, 7150], [-75, 7150]] },
    { id: 'bath1', name: 'Bath/WC 1', finish: 'tile', poly: [[2400, 6300], [5000, 6300], [5000, 8000], [2400, 8000]] },
    { id: 'bath2', name: 'Bath/WC 2', finish: 'tile', poly: [[2400, 8000], [5000, 8000], [5000, 9600], [2400, 9600]] },
    { id: 'yard', name: 'Service balcony', finish: 'tile', poly: [[-75, 9400], [1750, 9400], [1750, 12075], [-75, 12075]] },
    { id: 'shelter', name: 'Store/pantry (household shelter)', finish: 'cement', poly: [[4850, 10550], [8650, 10550], [8650, 12075], [4850, 12075]] }
  ],

  slabs: [
    { id: 'corridor', rect: [6500, 12075, 10500, 13850], finish: 'cement' },
    { id: 'ledge', rect: [-75, 7150, 2400, 9400], finish: 'cement' }
  ],

  lights: [
    [7000, 8200],
    [6200, 4900],
    [6300, 9000],
    [9650, 11300],
    [5600, 2600],
    [2700, 1500],
    [8100, 1700],
    [2500, 4700],
    [9150, 5000],
    [1160, 6725],
    [3675, 7150],
    [3675, 8800],
    [3300, 10500],
    [850, 10700],
    [6700, 11300]
  ],

  items: [
    // Living and dining: the television on the bathrooms' wall, the sofa facing it, the dining table by the kitchen passage.
    { kind: 'rug', x: 6650, y: 7800, w: 2000, d: 2200 },
    { kind: 'tvConsole', x: 5275, y: 7800, face: 'E', w: 1800, d: 450, solid: true },
    { kind: 'sofa', x: 7900, y: 7800, face: 'W', w: 2200, d: 920, solid: true },
    { kind: 'coffeeTable', x: 6650, y: 7800, w: 800, d: 800, solid: true },
    { kind: 'floorLamp', x: 8100, y: 9150, w: 380, d: 380, solid: true },
    { kind: 'aircon', x: 5050, y: 7800, face: 'E' },
    { kind: 'diningSet', x: 6300, y: 9000, face: 'S', w: 1400, d: 800, solid: true },
    { kind: 'pendant', x: 6300, y: 9000 },
    { kind: 'shoeCabinet', x: 8925, y: 11300, face: 'E', w: 1000, d: 350, solid: true },
    { kind: 'plant', x: 10300, y: 10700, w: 420, d: 420, solid: true, opts: { tall: true } },

    // Study, as HDB built it: open to the dining end.
    { kind: 'desk', x: 10320, y: 4700, face: 'W', w: 1400, d: 560, solid: true },
    { kind: 'bookshelf', x: 8850, y: 3210, face: 'S', w: 1000, d: 320, solid: true },

    // Main bedroom: the bed's head on the bedroom 2 wall, the wardrobe by the dressing area door.
    { kind: 'bed', x: 2500, y: 4190, face: 'S', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 1465, y: 3310, face: 'S', w: 400, d: 420, solid: true },
    { kind: 'sideTable', x: 3535, y: 3310, face: 'S', w: 400, d: 420, solid: true },
    { kind: 'wardrobe', x: 2200, y: 5900, face: 'N', w: 2200, d: 600, solid: true },
    { kind: 'aircon', x: 4950, y: 5000, face: 'W' },

    // Bedroom 2: the bed's head on the main bedroom wall, a desk at the side window, the air-con in its sleeve.
    { kind: 'bed', x: 2700, y: 1860, face: 'N', w: 1520, d: 2000, solid: true, opts: { tone: 1 } },
    { kind: 'sideTable', x: 1675, y: 2740, face: 'N', w: 400, d: 420, solid: true },
    { kind: 'sideTable', x: 3725, y: 2740, face: 'N', w: 400, d: 420, solid: true },
    { kind: 'wardrobe', x: 5250, y: 1000, face: 'W', w: 1600, d: 600, solid: true },
    { kind: 'desk', x: 280, y: 1300, face: 'E', w: 1100, d: 560, solid: true },
    { kind: 'aircon', x: 2680, y: 150, face: 'S' },

    // Bedroom 3: the bed's head on the study wall, a desk at the end window.
    { kind: 'bed', x: 8000, y: 1860, face: 'N', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 9040, y: 2740, face: 'N', w: 400, d: 420, solid: true },
    { kind: 'wardrobe', x: 5950, y: 1000, face: 'E', w: 1600, d: 600, solid: true },
    { kind: 'desk', x: 10320, y: 1500, face: 'W', w: 1200, d: 560, solid: true },
    { kind: 'aircon', x: 8000, y: 2950, face: 'N' },

    // Bath/WC 1 and 2: the WC and basin on each back wall.
    { kind: 'wc', x: 3800, y: 6750, face: 'S', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 4450, y: 6630, face: 'S', w: 700, d: 460, solid: true },
    { kind: 'wc', x: 3200, y: 8400, face: 'S', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 4450, y: 8280, face: 'S', w: 700, d: 460, solid: true },

    // Kitchen along the corridor wall; the washer and the laundry rack at the service balcony.
    { kind: 'counter', x: 3300, y: 11700, face: 'N', w: 2900, d: 600, solid: true, opts: { sink: 0.3, hob: 0.2, upper: true } },
    { kind: 'fridge', x: 4400, y: 10950, face: 'W', w: 700, d: 700, solid: true },
    { kind: 'washer', x: 300, y: 11650, face: 'E', w: 600, d: 600, solid: true },
    { kind: 'dryingRack', x: -150, y: 10700, face: 'W' },

    // Household shelter: shelving, and the vent.
    { kind: 'rack', x: 6900, y: 11750, face: 'N', w: 1600, d: 450, solid: true },
    { kind: 'hsVent', x: 8550, y: 11300, face: 'W' },

    // Outside: the air-con ledge, and shoes by the door.
    { kind: 'compressor', x: 1200, y: 7675, face: 'S' },
    { kind: 'compressor', x: 1200, y: 8800, face: 'S' },
    { kind: 'shoeRack', x: 8500, y: 12450, face: 'S', w: 700, d: 300, solid: true }
  ],

  source: 'template'
};
