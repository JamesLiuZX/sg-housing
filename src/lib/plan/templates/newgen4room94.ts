import type { Plan } from '../types';

/**
 * A 4-room New Generation flat at the end of a corridor, about 94 m², of the
 * kind HDB built from the mid-1970s to the mid-1980s. An original drawing of
 * the type, rebuilt from the dimension strings of a real flat of it (built
 * 1984): it copies no plan's lines or lettering.
 *
 * Drawn as HDB's plan has it. The kitchen and dining room runs back from the
 * passage to the block's rear wall, with the refuse chute in its corner (the
 * shaft is shared with the next flat, so half of it is drawn). Two bath/WC
 * rooms sit side by side behind the kitchen wall: one entered from the
 * kitchen, one from the main bedroom, which turns its far corner into a bay
 * window. The store and the passage lead to a long living room, and off its
 * end a lobby serves bedrooms 2 and 3, which reach out to the block's gable
 * end. The front door is at the foot of the living room, three steps (400 mm)
 * up from where the common corridor ends. There is no household shelter:
 * blocks built before 1996 have none.
 *
 * Every dimension string on the plan is kept, between the faces or centres it
 * runs to: 7.5 m from the party wall's centre to the gable's; the store 1.75 m
 * clear; and down the bedroom side 1500 | 1400 | 4550 | 4000 | 3100 between
 * the walls' upper faces, which makes Bath/WC 1 1.4 m deep inside.
 *
 * Walls follow the weight of HDB's lines. Heavy: the chute shaft, the column
 * at the head of the kitchen wall, the bath's end wall, the wall between the
 * main bath and the main bedroom, and the pier between the living room and
 * bedroom 3. The wall between the main bedroom and the lobby lies under a
 * band the listing blurred; it shows dark there and is marked structural, the
 * cautious reading. The gable walls of the main bedroom and bedrooms 2 and 3
 * are drawn with four lines and no casements: read as solid concrete. The
 * party wall is drawn light between heavy columns and is marked structural,
 * as a party wall cannot be hacked in any case. Every other wall is light: a
 * partition. The store and main bedroom doors also lie under the blurred band
 * and are placed as HDB's other plans of this type place them.
 *
 * What this format cannot say: the chute's hopper door in the kitchen; the
 * three risers from the corridor to the door and the 100 mm drop into the main
 * bath; the bath vents, drawn here as high windows.
 */
export const newgen4room94: Plan = {
  id: 'newgen-4room-94',
  title: '4-room New Generation',
  subtitle: 'Typical layout of a 1980s corridor block',
  areaSqm: 94,
  height: 2600,
  north: 20,
  outline: [
    [425, -100],
    [6100, -100],
    [6100, 1250],
    [4800, 1250],
    [4800, 2800],
    [5050, 2800],
    [6050, 3800],
    [6050, 7250],
    [7500, 7250],
    [7500, 14450],
    [0, 14450],
    [0, 1295],
    [425, 1295]
  ],
  entry: { x: 600, y: 13500, face: 'E' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'back', a: [425, -100], b: [6100, -100], t: 200, kind: 'external' },
    { id: 'bath-e', a: [6100, -100], b: [6100, 1250], t: 200, kind: 'external', wet: true },
    { id: 'bath-s', a: [6100, 1250], b: [4800, 1250], t: 100, kind: 'external', wet: true },
    { id: 'ensuite-e', a: [4800, 1250], b: [4800, 2800], t: 100, kind: 'external', wet: true },
    { id: 'bay-n', a: [4800, 2800], b: [5050, 2800], t: 200, kind: 'external' },
    { id: 'bay', a: [5050, 2800], b: [6050, 3800], t: 200, kind: 'external' },
    { id: 'mbr-e', a: [6050, 3800], b: [6050, 7250], t: 300, kind: 'external' },
    { id: 'bed2-n', a: [6050, 7250], b: [7500, 7250], t: 200, kind: 'external' },
    { id: 'gable', a: [7500, 7250], b: [7500, 14450], t: 300, kind: 'external' },
    { id: 'front', a: [7500, 14450], b: [0, 14450], t: 200, kind: 'external' },
    { id: 'entrance', a: [0, 14450], b: [0, 12570], t: 100, kind: 'external' },
    { id: 'party-w', a: [0, 12570], b: [0, 1295], t: 100, kind: 'structural' },
    { id: 'chute-s', a: [0, 1295], b: [425, 1295], t: 150, kind: 'structural' },
    { id: 'chute-e', a: [425, 1295], b: [425, -100], t: 150, kind: 'structural' },

    // Heavy on HDB's plan.
    { id: 'col-k', a: [2950, -100], b: [2950, 300], t: 100, kind: 'structural', wet: true },
    { id: 's-bath1-s', a: [2950, 2800], b: [4800, 2800], t: 200, kind: 'structural', wet: true },
    { id: 's-mbr-s', a: [2950, 7300], b: [4800, 7300], t: 150, kind: 'structural' },
    { id: 's-pier', a: [3400, 11300], b: [3400, 12150], t: 200, kind: 'structural' },

    // Partitions.
    { id: 'p-bath2-w', a: [2950, 300], b: [2950, 1250], t: 100, kind: 'partition', wet: true },
    { id: 'p-bath1-w', a: [2950, 1250], b: [2950, 2800], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths', a: [2950, 1250], b: [4800, 1250], t: 100, kind: 'partition', wet: true },
    { id: 'p-mbr-w', a: [2950, 2800], b: [2950, 7300], t: 100, kind: 'partition' },
    { id: 'p-mbr-s', a: [4800, 7300], b: [6050, 7300], t: 100, kind: 'partition' },
    { id: 'p-kitchen-s', a: [0, 6050], b: [1850, 6050], t: 100, kind: 'partition' },
    { id: 'p-store-e', a: [1850, 6050], b: [1850, 7450], t: 100, kind: 'partition' },
    { id: 'p-store-s', a: [0, 7450], b: [1850, 7450], t: 100, kind: 'partition' },
    { id: 'p-bed2-w', a: [4450, 7300], b: [4450, 11300], t: 100, kind: 'partition' },
    { id: 'p-beds', a: [3400, 11300], b: [7500, 11300], t: 100, kind: 'partition' },
    { id: 'p-bed3-w', a: [3400, 12150], b: [3400, 14450], t: 100, kind: 'partition' },

    // Outside the flat: the parapet where the common corridor ends.
    { id: 'corridor-parapet', a: [-50, 14010], b: [-1700, 14010], t: 120, kind: 'parapet', h: 1050 }
  ],

  openings: [
    // The front door, at the corridor's end.
    { id: 'door-main', wall: 'entrance', at: 538, w: 810, type: 'door', head: 2100, leaf: 'timber', hinge: 'start', into: 1, angle: 84, gate: true },

    // Casements: the kitchen on the rear wall, the main bedroom's bay, bedroom 2 beside it, the living room and bedroom 3 at the front.
    { id: 'win-kitchen-1', wall: 'back', at: 120, w: 1140, type: 'window', sill: 1000, head: 2100, room: 'kitchen' },
    { id: 'win-kitchen-2', wall: 'back', at: 1275, w: 1140, type: 'window', sill: 1000, head: 2100, room: 'kitchen' },
    { id: 'win-mbr', wall: 'bay', at: 180, w: 1000, type: 'window', sill: 1000, head: 2100, room: 'mbr' },
    { id: 'win-bed2', wall: 'bed2-n', at: 150, w: 1150, type: 'window', sill: 1000, head: 2100, room: 'bed2' },
    { id: 'win-bed3', wall: 'front', at: 2220, w: 1740, type: 'window', sill: 1000, head: 2100, room: 'bed3' },
    { id: 'win-living-1', wall: 'front', at: 4240, w: 1150, type: 'window', sill: 1000, head: 2100, room: 'living' },
    { id: 'win-living-2', wall: 'front', at: 5390, w: 1150, type: 'window', sill: 1000, head: 2100, room: 'living' },

    // The bath vents onto the open recess beside them.
    { id: 'win-bath2', wall: 'bath-s', at: 100, w: 1150, type: 'window', sill: 1600, head: 2100, room: 'bath2' },
    { id: 'win-bath1', wall: 'ensuite-e', at: 100, w: 1150, type: 'window', sill: 1600, head: 2100, room: 'bath1' },

    // Indoors.
    { id: 'door-bath2', wall: 'p-bath2-w', at: 120, w: 700, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-bath1', wall: 's-bath1-s', at: 80, w: 730, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: -1, angle: 82 },
    { id: 'door-mbr', wall: 'p-mbr-w', at: 3550, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-store', wall: 'p-store-e', at: 100, w: 700, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-bed2', wall: 'p-bed2-w', at: 3100, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-bed3', wall: 'p-beds', at: 100, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 }
  ],

  rooms: [
    { id: 'living', name: 'Living room', finish: 'porcelain', label: [1700, 10300], poly: [[0, 7450], [1850, 7450], [1850, 7300], [3400, 7300], [3400, 14450], [0, 14450]] },
    { id: 'kitchen', name: 'Kitchen/Dining', finish: 'tile', label: [1700, 2600], poly: [[425, -100], [2950, -100], [2950, 6050], [1850, 6050], [0, 6050], [0, 1295], [425, 1295]] },
    { id: 'passage', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[1850, 6050], [2950, 6050], [2950, 7300], [1850, 7300]] },
    { id: 'store', name: 'Store', finish: 'cement', poly: [[0, 6050], [1850, 6050], [1850, 7450], [0, 7450]] },
    { id: 'mbr', name: 'Main bedroom', finish: 'vinyl', label: [4400, 4900], poly: [[2950, 2800], [5050, 2800], [6050, 3800], [6050, 7300], [2950, 7300]] },
    { id: 'hall', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[3400, 7300], [4450, 7300], [4450, 11300], [3400, 11300]] },
    { id: 'bed2', name: 'Bedroom 2', finish: 'vinyl', poly: [[4450, 7300], [6050, 7300], [6050, 7250], [7500, 7250], [7500, 11300], [4450, 11300]] },
    { id: 'bed3', name: 'Bedroom 3', finish: 'vinyl', poly: [[3400, 11300], [7500, 11300], [7500, 14450], [3400, 14450]] },
    { id: 'bath1', name: 'Bath/WC 1', finish: 'tile', poly: [[2950, 1250], [4800, 1250], [4800, 2800], [2950, 2800]] },
    { id: 'bath2', name: 'Bath/WC 2', finish: 'tile', poly: [[2950, -100], [6100, -100], [6100, 1250], [2950, 1250]] }
  ],

  slabs: [{ id: 'corridor', rect: [-1700, 12600, 0, 13950], finish: 'cement' }],

  lights: [
    [1800, 11725],
    [1700, 9000],
    [1700, 2600],
    [2100, 4500],
    [2400, 6700],
    [925, 6750],
    [4500, 5000],
    [3925, 9300],
    [5975, 9300],
    [5450, 12850],
    [3875, 2025],
    [4500, 600]
  ],

  items: [
    // Living room: the sofa on the party wall, the television against the pier, a shoe cabinet by the front door.
    { kind: 'rug', x: 1910, y: 11725, w: 1700, d: 2300 },
    { kind: 'sofa', x: 510, y: 11725, face: 'E', w: 2200, d: 920, solid: true },
    { kind: 'coffeeTable', x: 1910, y: 11725, w: 800, d: 800, solid: true },
    { kind: 'tvConsole', x: 3075, y: 11725, face: 'W', w: 1600, d: 450, solid: true },
    { kind: 'floorLamp', x: 510, y: 10350, w: 380, d: 380, solid: true },
    { kind: 'plant', x: 3050, y: 14050, w: 420, d: 420, solid: true, opts: { tall: true } },
    { kind: 'shoeCabinet', x: 510, y: 14175, face: 'N', w: 900, d: 350, solid: true },
    { kind: 'aircon', x: 50, y: 11725, face: 'E' },

    // Kitchen and dining: the sink and cabinets along the party wall as HDB drew them, the dining table by the passage.
    { kind: 'counter', x: 350, y: 2900, face: 'E', w: 3000, d: 600, solid: true, opts: { sink: 0.155, hob: 0.2, upper: true } },
    { kind: 'fridge', x: 400, y: 4850, face: 'E', w: 700, d: 700, solid: true },
    { kind: 'washer', x: 1600, y: 301, face: 'S', w: 600, d: 600, solid: true },
    { kind: 'diningSet', x: 2100, y: 4500, face: 'S', w: 1400, d: 800, solid: true },
    { kind: 'pendant', x: 2100, y: 4500 },
    { kind: 'dryingRack', x: 2000, y: -200, face: 'N' },

    // Store: shelving along its back wall.
    { kind: 'rack', x: 275, y: 6750, face: 'E', w: 1100, d: 450, solid: true },

    // Main bedroom: the bed's head on the gable wall, the wardrobe along the lobby wall.
    { kind: 'bed', x: 4800, y: 5000, face: 'W', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 5690, y: 6025, face: 'W', w: 400, d: 420, solid: true },
    { kind: 'wardrobe', x: 4800, y: 6925, face: 'N', w: 1800, d: 600, solid: true },
    { kind: 'aircon', x: 5900, y: 5000, face: 'W' },

    // Bedroom 2: the bed's head on the main bedroom wall, a desk under the window, the wardrobe on the gable.
    { kind: 'bed', x: 5370, y: 8490, face: 'S', w: 1520, d: 2000, solid: true, opts: { tone: 1 } },
    { kind: 'desk', x: 6780, y: 7630, face: 'S', w: 1100, d: 560, solid: true },
    { kind: 'wardrobe', x: 7050, y: 10300, face: 'W', w: 1600, d: 600, solid: true },
    { kind: 'aircon', x: 4500, y: 8000, face: 'E' },

    // Bedroom 3: the bed's head on the gable, a desk under the window, the wardrobe on the living room wall.
    { kind: 'bed', x: 6260, y: 12850, face: 'W', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 7140, y: 11800, face: 'W', w: 400, d: 420, solid: true },
    { kind: 'sideTable', x: 7140, y: 13900, face: 'W', w: 400, d: 420, solid: true },
    { kind: 'desk', x: 4500, y: 14070, face: 'N', w: 1100, d: 560, solid: true },
    { kind: 'wardrobe', x: 3750, y: 12950, face: 'E', w: 1300, d: 600, solid: true },
    { kind: 'aircon', x: 6300, y: 11350, face: 'S' },

    // Bath/WC 1, off the main bedroom: basin and WC on its back wall, as drawn. Bath/WC 2: the WC at its far end.
    { kind: 'vanity', x: 3500, y: 1531, face: 'S', w: 600, d: 460, solid: true },
    { kind: 'wc', x: 4250, y: 1650, face: 'S', w: 400, d: 700, solid: true },
    { kind: 'wc', x: 5500, y: 850, face: 'N', w: 400, d: 700, solid: true }
  ],

  source: 'template'
};
