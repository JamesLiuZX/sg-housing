import type { Plan } from '../types';

/**
 * A 4-room BTO flat of the 2020s, about 93 m², with an open kitchen. Our own
 * drawing, rebuilt from the dimension strings of a real flat of this kind
 * completed in 2021, not a copy of HDB's plan.
 *
 * The window side steps: bedrooms 2 and 3 stand forward, the master bedroom
 * half a metre back, the living room a metre and a half back between concrete
 * fins. The master bedroom is deep, with a lobby of its own in front of its
 * bathroom behind a door at the end of the hallway. Behind the hallway, both
 * bathrooms; the dining area runs from the living room past the front door to
 * a kitchen open to it under a beam, with the service yard beyond. The
 * household shelter opens off the dining area by the front door, and the
 * air-con ledge sits under the master bathroom.
 *
 * HDB draws the concrete as solid black: short lengths of wall at the window
 * side and round the bathrooms and kitchen, drawn here as structural; the rest
 * are partitions. HDB's 93 m² also counts the 2.4 m² air-con ledge, which is
 * outside the walls here, so the rooms add up to 90.4 m² on wall centrelines.
 */
export const open4room93: Plan = {
  id: 'open-4room-93',
  title: '4-room',
  subtitle: 'Typical BTO layout, open kitchen',
  areaSqm: 93,
  height: 2600,
  north: 20,
  outline: [
    [0, 500],
    [3150, 500],
    [3150, 0],
    [8900, 0],
    [8900, 1500],
    [12500, 1500],
    [12500, 7650],
    [8900, 7650],
    [8900, 9200],
    [4100, 9200],
    [4100, 6700],
    [975, 6700],
    [975, 4875],
    [0, 4875]
  ],
  entry: { x: 9950, y: 7000, face: 'N' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'facade-mbr', a: [0, 500], b: [3150, 500], t: 200, kind: 'external' },
    { id: 'step-bed2', a: [3150, 500], b: [3150, 0], t: 200, kind: 'external' },
    { id: 'facade', a: [3150, 0], b: [8900, 0], t: 200, kind: 'external' },
    { id: 'step-bed3', a: [8900, 0], b: [8900, 1500], t: 200, kind: 'external' },
    { id: 'facade-living', a: [8900, 1500], b: [12500, 1500], t: 200, kind: 'external' },
    { id: 'party-e', a: [12500, 1500], b: [12500, 5150], t: 200, kind: 'structural' },
    { id: 'hs-e', a: [12500, 5150], b: [12500, 7650], t: 300, kind: 'shelter' },
    { id: 'hs-s', a: [12500, 7650], b: [11000, 7650], t: 300, kind: 'shelter' },
    { id: 'front', a: [11000, 7650], b: [8900, 7650], t: 200, kind: 'external' },
    { id: 'kitchen-e', a: [8900, 7650], b: [8900, 9200], t: 200, kind: 'external' },
    { id: 'service', a: [8900, 9200], b: [4100, 9200], t: 200, kind: 'external' },
    { id: 'yard-w', a: [4100, 9200], b: [4100, 6700], t: 200, kind: 'external' },
    { id: 'bath-s', a: [4100, 6700], b: [975, 6700], t: 200, kind: 'external', wet: true },
    { id: 'mbath-w', a: [975, 6700], b: [975, 4875], t: 200, kind: 'external', wet: true },
    { id: 'mbr-s', a: [975, 4875], b: [0, 4875], t: 200, kind: 'external' },
    { id: 'end-w', a: [0, 4875], b: [0, 500], t: 200, kind: 'external' },

    // Concrete inside the flat: the cross walls at the window side, beside the second bathroom and the kitchen.
    { id: 's-beds', a: [3150, 500], b: [3150, 1900], t: 200, kind: 'structural' },
    { id: 's-bed3', a: [8900, 1500], b: [8900, 1900], t: 200, kind: 'structural' },
    { id: 's-bath2-e', a: [5650, 4875], b: [5650, 6700], t: 200, kind: 'structural', wet: true },
    { id: 's-kitchen', a: [8900, 6600], b: [8900, 7650], t: 200, kind: 'structural' },

    // Household shelter.
    { id: 'hs-n', a: [11000, 5150], b: [12500, 5150], t: 300, kind: 'shelter' },
    { id: 'hs-w', a: [11000, 7650], b: [11000, 5150], t: 300, kind: 'shelter' },

    // Partitions.
    { id: 'p-beds', a: [3150, 1900], b: [3150, 3575], t: 100, kind: 'partition' },
    { id: 'p-beds-2', a: [6050, 0], b: [6050, 3575], t: 100, kind: 'partition' },
    { id: 'p-bed3-e', a: [8900, 1900], b: [8900, 3575], t: 100, kind: 'partition' },
    { id: 'p-bed2-s', a: [3150, 3575], b: [6050, 3575], t: 100, kind: 'partition' },
    { id: 'p-bed3-s', a: [6050, 3575], b: [8900, 3575], t: 100, kind: 'partition' },
    { id: 'p-mbr-door', a: [4100, 3575], b: [4100, 4875], t: 100, kind: 'partition' },
    { id: 'p-bath-n', a: [975, 4875], b: [3400, 4875], t: 100, kind: 'partition', wet: true },
    { id: 'p-bath2-n', a: [3400, 4875], b: [5650, 4875], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths', a: [3400, 4875], b: [3400, 6700], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-n', a: [4100, 6700], b: [5650, 6700], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-e', a: [5650, 6700], b: [5650, 9200], t: 100, kind: 'partition' },

    // Outside the flat.
    { id: 'corridor-parapet', a: [13600, 9600], b: [9000, 9600], t: 120, kind: 'parapet', h: 1050 },
    { id: 'ledge-s', a: [3400, 7700], b: [900, 7700], t: 100, kind: 'parapet', h: 900 },
    { id: 'ledge-w', a: [900, 7700], b: [900, 6800], t: 100, kind: 'parapet', h: 900 }
  ],

  openings: [
    { id: 'door-main', wall: 'front', at: 550, w: 1000, type: 'door', head: 2100, leaf: 'timber', hinge: 'end', into: 1, angle: 84, gate: true },

    { id: 'win-mbr', wall: 'facade-mbr', at: 600, w: 2100, type: 'window', sill: 1000, head: 2400, room: 'mbr' },
    { id: 'win-bed2', wall: 'facade', at: 500, w: 2100, type: 'window', sill: 1000, head: 2400, room: 'bed2' },
    { id: 'win-bed3', wall: 'facade', at: 3200, w: 2100, type: 'window', sill: 1000, head: 2400, room: 'bed3' },
    { id: 'win-living', wall: 'facade-living', at: 550, w: 2550, type: 'window', sill: 550, head: 2400, room: 'living' },

    { id: 'win-kitchen', wall: 'kitchen-e', at: 450, w: 900, type: 'window', sill: 1100, head: 2300, room: 'kitchen' },
    { id: 'win-yard', wall: 'yard-w', at: 200, w: 1300, type: 'window', sill: 1000, head: 2300, room: 'yard' },
    { id: 'win-bath', wall: 'bath-s', at: 150, w: 450, type: 'window', sill: 1500, head: 2200, room: 'bath' },
    { id: 'win-mbath', wall: 'bath-s', at: 1700, w: 700, type: 'window', sill: 1500, head: 2200, room: 'mbath' },

    { id: 'door-mbr', wall: 'p-mbr-door', at: 150, w: 900, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'door-bed2', wall: 'p-bed2-s', at: 1850, w: 900, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-bed3', wall: 'p-bed3-s', at: 100, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: -1, angle: 82 },
    { id: 'door-mbath', wall: 'p-bath-n', at: 1125, w: 750, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: 1 },
    { id: 'door-bath', wall: 'p-bath2-n', at: 1200, w: 750, type: 'door', head: 2100, leaf: 'fold', hinge: 'end', into: 1 },
    { id: 'door-yard', wall: 'p-yard-e', at: 600, w: 800, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: 1 },
    { id: 'door-hs', wall: 'hs-w', at: 1100, w: 750, type: 'door', head: 2000, leaf: 'steel', hinge: 'start', into: -1, angle: 24 }
  ],

  rooms: [
    { id: 'mbr', name: 'Master bedroom', finish: 'vinyl', label: [1600, 2000], poly: [[0, 500], [3150, 500], [3150, 3575], [4100, 3575], [4100, 4875], [0, 4875]] },
    { id: 'bed2', name: 'Bedroom 2', finish: 'vinyl', poly: [[3150, 0], [6050, 0], [6050, 3575], [3150, 3575]] },
    { id: 'bed3', name: 'Bedroom 3', finish: 'vinyl', poly: [[6050, 0], [8900, 0], [8900, 3575], [6050, 3575]] },
    { id: 'living', name: 'Living', finish: 'porcelain', poly: [[8900, 1500], [12500, 1500], [12500, 4400], [8900, 4400]] },
    { id: 'hall', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[4100, 3575], [8900, 3575], [8900, 4875], [4100, 4875]] },
    {
      id: 'dining',
      name: 'Dining',
      finish: 'porcelain',
      label: [7275, 5750],
      poly: [[8900, 4400], [12500, 4400], [12500, 5150], [11000, 5150], [11000, 7650], [8900, 7650], [8900, 6600], [5650, 6600], [5650, 4875], [8900, 4875]]
    },
    { id: 'kitchen', name: 'Kitchen', finish: 'tile', label: [7275, 7700], poly: [[5650, 6600], [8900, 6600], [8900, 9200], [5650, 9200]] },
    { id: 'yard', name: 'Service yard', finish: 'tile', poly: [[4100, 6700], [5650, 6700], [5650, 9200], [4100, 9200]] },
    { id: 'mbath', name: 'Master bath', finish: 'tile', poly: [[975, 4875], [3400, 4875], [3400, 6700], [975, 6700]] },
    { id: 'bath', name: 'Bath', finish: 'tile', poly: [[3400, 4875], [5650, 4875], [5650, 6700], [3400, 6700]] },
    { id: 'shelter', name: 'Household shelter', finish: 'cement', poly: [[11000, 5150], [12500, 5150], [12500, 7650], [11000, 7650]] }
  ],

  slabs: [
    { id: 'corridor', rect: [9000, 7750, 13600, 9600], finish: 'cement' },
    { id: 'ledge', rect: [900, 6800, 3400, 7700], finish: 'cement' }
  ],

  lights: [
    [10700, 2950],
    [7275, 5750],
    [9950, 5600],
    [7275, 7900],
    [4875, 7950],
    [1600, 2000],
    [3600, 4225],
    [4600, 1800],
    [7475, 1800],
    [6500, 4225],
    [2200, 5800],
    [4500, 5800],
    [11750, 6400]
  ],

  items: [
    // Living
    { kind: 'rug', x: 10700, y: 2600, w: 1800, d: 1900 },
    { kind: 'sofa', x: 9450, y: 2600, face: 'E', w: 1900, d: 900, solid: true },
    { kind: 'tvConsole', x: 12175, y: 2600, face: 'W', w: 1600, d: 450, solid: true },
    { kind: 'coffeeTable', x: 10700, y: 2600, w: 800, d: 800, solid: true },
    { kind: 'plant', x: 12150, y: 4100, w: 480, d: 480, solid: true, opts: { tall: true } },
    { kind: 'aircon', x: 12400, y: 2600, face: 'W' },

    // Dining, in front of the open kitchen, and the entrance
    { kind: 'diningSet', x: 7275, y: 5750, face: 'S', w: 1600, d: 850, solid: true },
    { kind: 'pendant', x: 7275, y: 5750 },
    { kind: 'shoeCabinet', x: 10675, y: 7050, face: 'W', w: 900, d: 350, solid: true },

    // Kitchen and yard
    { kind: 'fridge', x: 6100, y: 8750, face: 'N', w: 700, d: 700, solid: true },
    { kind: 'counter', x: 7325, y: 8800, face: 'N', w: 1750, d: 600, solid: true, opts: { hob: 0.5, upper: true } },
    { kind: 'counter', x: 8500, y: 8400, face: 'W', w: 1400, d: 600, solid: true, opts: { sink: 0 } },
    { kind: 'washer', x: 5250, y: 8800, face: 'N', w: 600, d: 600, solid: true },
    { kind: 'dryingRack', x: 4000, y: 8400, face: 'W' },

    // Master bedroom
    { kind: 'bed', x: 1190, y: 2300, face: 'E', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 310, y: 1240, face: 'E', w: 450, d: 420, solid: true },
    { kind: 'sideTable', x: 310, y: 3360, face: 'E', w: 450, d: 420, solid: true },
    { kind: 'desk', x: 2790, y: 1100, face: 'W', w: 1000, d: 520, solid: true, opts: { vanity: true } },
    { kind: 'wardrobe', x: 1000, y: 4475, face: 'N', w: 1800, d: 600, solid: true },
    { kind: 'aircon', x: 100, y: 2300, face: 'E' },

    // Bedroom 2
    { kind: 'bed', x: 3830, y: 1165, face: 'S', w: 1000, d: 1950, solid: true, opts: { tone: 1 } },
    { kind: 'wardrobe', x: 5700, y: 1100, face: 'W', w: 1400, d: 600, solid: true },
    { kind: 'desk', x: 3900, y: 3245, face: 'N', w: 1100, d: 560, solid: true },
    { kind: 'aircon', x: 3200, y: 2600, face: 'E' },

    // Bedroom 3
    { kind: 'bed', x: 8245, y: 1165, face: 'S', w: 1000, d: 1950, solid: true },
    { kind: 'wardrobe', x: 6400, y: 1200, face: 'E', w: 1400, d: 600, solid: true },
    { kind: 'aircon', x: 8000, y: 3525, face: 'N' },

    // Bathrooms
    { kind: 'wc', x: 1425, y: 5350, face: 'E', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 3120, y: 5400, face: 'W', w: 700, d: 460, solid: true },
    { kind: 'showerScreen', x: 1575, y: 6000, face: 'S', w: 1000, d: 24, solid: true },
    { kind: 'wc', x: 3800, y: 5300, face: 'E', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 5320, y: 5900, face: 'W', w: 700, d: 460, solid: true },
    { kind: 'showerScreen', x: 3850, y: 6050, face: 'S', w: 800, d: 24, solid: true },

    // Household shelter
    { kind: 'rack', x: 12125, y: 6400, face: 'W', w: 1600, d: 450, solid: true },
    { kind: 'hsVent', x: 11700, y: 5300, face: 'S' },

    // Outside
    { kind: 'compressor', x: 1500, y: 7250, face: 'S' },
    { kind: 'compressor', x: 2500, y: 7250, face: 'S' },
    { kind: 'shoeRack', x: 11300, y: 8000, face: 'N', w: 700, d: 300, solid: true }
  ],

  source: 'template'
};
