import type { Plan } from '../types';

/**
 * A 3-room Model A flat in a point block of about 2011, 69 m². An original
 * drawing of the type, rebuilt from the dimensions of a real flat of it: it
 * copies no plan's lines or lettering.
 *
 * Drawn as HDB's plan has it. The main bedroom and bedroom 2 share the top
 * facade; the living and dining room runs down the right, from a bay window
 * at its far end to the front door off the lift lobby; a short passage behind
 * an arch leads to both bedrooms and to bath/WC 2, while bath/WC 1 opens off
 * the main bedroom; the household shelter stands between the bathrooms and
 * the dining area and opens into the kitchen, which has the service yard
 * beyond it. The main bedroom reaches the air-conditioner ledge through a
 * window, as the listing's photograph shows.
 *
 * Sizes are the plan's own strings, measured where HDB measured them: the
 * main bedroom 2.9 m from its outer wall to the middle of its partition and
 * 3.8 m deep, bedroom 2 3.6 by 2.75 m, the bathrooms 2.3 and 1.9 m wide and
 * 2.02 m deep, the shelter 2.1 m with its walls, the yard 1.2 m and the
 * kitchen 3.0 m, the living room 3.3 m wide and 5.5 m deep behind its 0.5 m
 * bay. The flat is 10.125 by 8.45 m overall.
 *
 * Walls follow the weight of HDB's lines: heavy are the main bedroom's outer
 * wall, bath/WC 1's outer wall with the pipe duct inside it, the wall between
 * bedroom 2 and the living room, the living room's far wall, the kitchen's
 * outer wall and the shelter. The bedroom and bathroom walls are partitions.
 *
 * What this format cannot say: the bay window's 0.5 m deep raised ledge,
 * drawn as floor under the window; the arch over the passage; the 55 mm ramp
 * up into each bathroom and the 50 mm one at the front door; bath/WC 2's
 * window into the service yard and the kitchen's window over the sink, which
 * look into the yard rather than out of the flat; the pipe duct in bath/WC 1.
 */
export const point3room69: Plan = {
  id: 'point-3room-69',
  title: '3-room Model A',
  subtitle: 'Typical layout of a 2010s point block',
  areaSqm: 69,
  height: 2600,
  north: 200,
  outline: [
    [150, 75],
    [6650, 75],
    [6650, 1100],
    [10125, 1100],
    [10125, 7105],
    [6750, 7105],
    [6750, 8325],
    [2550, 8325],
    [2550, 5770],
    [300, 5770],
    [300, 3850],
    [150, 3850]
  ],
  entry: { x: 9375, y: 6350, face: 'N' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'facade', a: [150, 75], b: [6650, 75], t: 150, kind: 'external' },
    { id: 'br2-e-out', a: [6650, 75], b: [6650, 1100], t: 300, kind: 'structural' },
    { id: 'bay', a: [6650, 1100], b: [10125, 1100], t: 150, kind: 'external' },
    { id: 'living-e', a: [10125, 1100], b: [10125, 7105], t: 300, kind: 'structural' },
    { id: 'front', a: [10125, 7105], b: [6750, 7105], t: 100, kind: 'external' },
    { id: 'kitchen-e', a: [6750, 7105], b: [6750, 8325], t: 100, kind: 'external' },
    { id: 'back', a: [6750, 8325], b: [2550, 8325], t: 250, kind: 'structural' },
    { id: 'yard-w', a: [2550, 8325], b: [2550, 5770], t: 100, kind: 'external' },
    { id: 'bath1-s', a: [2550, 5770], b: [300, 5770], t: 100, kind: 'external', wet: true },
    { id: 'bath1-w', a: [300, 5770], b: [300, 3850], t: 400, kind: 'structural', wet: true },
    { id: 'mbr-w', a: [150, 3850], b: [150, 1800], t: 300, kind: 'external' },
    { id: 'mbr-w-rc', a: [150, 1800], b: [150, 75], t: 300, kind: 'structural' },

    // Inside, heavy: the wall between bedroom 2 and the living room.
    { id: 'br2-e', a: [6650, 1100], b: [6650, 2800], t: 300, kind: 'structural' },

    // Household shelter.
    { id: 'hs-w', a: [4850, 3850], b: [4850, 5770], t: 300, kind: 'shelter' },
    { id: 'hs-n', a: [4850, 3925], b: [6650, 3925], t: 250, kind: 'shelter' },
    { id: 'hs-e', a: [6650, 3925], b: [6650, 5720], t: 300, kind: 'shelter' },
    { id: 'hs-s', a: [4850, 5720], b: [6650, 5720], t: 200, kind: 'shelter' },

    // Partitions.
    { id: 'p-beds', a: [3200, 75], b: [3200, 2800], t: 100, kind: 'partition' },
    { id: 'p-mbr-e', a: [3200, 2800], b: [3200, 3850], t: 100, kind: 'partition' },
    { id: 'p-br2-s', a: [3200, 2800], b: [6650, 2800], t: 100, kind: 'partition' },
    { id: 'p-baths-n', a: [150, 3850], b: [4850, 3850], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths', a: [2800, 3850], b: [2800, 5770], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths-s', a: [2550, 5770], b: [4850, 5770], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-e', a: [3800, 5770], b: [3800, 8325], t: 100, kind: 'partition' },
    { id: 'p-kitchen-e', a: [6750, 5720], b: [6750, 7105], t: 100, kind: 'partition' },

    // Outside the flat: the lift lobby's parapet.
    { id: 'corridor-parapet', a: [11200, 9600], b: [6750, 9600], t: 120, kind: 'parapet', h: 1050 }
  ],

  openings: [
    // The front door first: the validator takes the first door in an outer wall as the way in.
    { id: 'door-main', wall: 'front', at: 250, w: 1000, type: 'door', head: 2100, leaf: 'timber', hinge: 'end', into: 1, angle: 84, gate: true },

    { id: 'win-mbr', wall: 'facade', at: 350, w: 2500, type: 'window', sill: 1000, head: 2400, room: 'mbr' },
    { id: 'win-br2', wall: 'facade', at: 3550, w: 2650, type: 'window', sill: 1000, head: 2400, room: 'br2' },
    { id: 'win-living', wall: 'bay', at: 440, w: 2600, type: 'window', sill: 500, head: 2400, room: 'living' },
    { id: 'win-ledge', wall: 'mbr-w', at: 60, w: 700, type: 'window', sill: 1000, head: 2000, room: 'mbr' },
    { id: 'win-bath1', wall: 'bath1-s', at: 550, w: 530, type: 'window', sill: 1500, head: 2200, room: 'bath1' },
    { id: 'win-yard', wall: 'yard-w', at: 425, w: 1800, type: 'window', sill: 900, head: 2200, room: 'yard' },

    { id: 'door-mbr', wall: 'p-mbr-e', at: 75, w: 900, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 82 },
    { id: 'door-br2', wall: 'p-br2-s', at: 255, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: -1, angle: 82 },
    { id: 'door-bath1', wall: 'p-baths-n', at: 1370, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'door-bath2', wall: 'p-baths-n', at: 3500, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 82 },
    { id: 'door-hs', wall: 'hs-s', at: 580, w: 700, type: 'door', head: 2000, leaf: 'steel', hinge: 'start', into: 1, angle: 24 },
    { id: 'door-yard', wall: 'p-yard-e', at: 150, w: 800, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: -1 },
    { id: 'open-kitchen', wall: 'p-kitchen-e', at: 100, w: 950, type: 'open' }
  ],

  rooms: [
    { id: 'living', name: 'Living/Dining', finish: 'porcelain', label: [8400, 3600], poly: [[6650, 1100], [10125, 1100], [10125, 7105], [6750, 7105], [6750, 5720], [6650, 5720]] },
    { id: 'mbr', name: 'Main bedroom', finish: 'vinyl', label: [1700, 1700], poly: [[150, 75], [3200, 75], [3200, 3850], [150, 3850]] },
    { id: 'br2', name: 'Bedroom 2', finish: 'vinyl', poly: [[3200, 75], [6650, 75], [6650, 2800], [3200, 2800]] },
    { id: 'hall', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[3200, 2800], [6650, 2800], [6650, 3925], [4850, 3925], [4850, 3850], [3200, 3850]] },
    { id: 'kitchen', name: 'Kitchen', finish: 'tile', label: [5300, 7000], poly: [[3800, 5770], [4850, 5770], [4850, 5720], [6750, 5720], [6750, 8325], [3800, 8325]] },
    { id: 'yard', name: 'Service yard', finish: 'tile', poly: [[2550, 5770], [3800, 5770], [3800, 8325], [2550, 8325]] },
    { id: 'bath1', name: 'Bath/WC 1', finish: 'tile', poly: [[300, 3850], [2800, 3850], [2800, 5770], [300, 5770]] },
    { id: 'bath2', name: 'Bath/WC 2', finish: 'tile', poly: [[2800, 3850], [4850, 3850], [4850, 5770], [2800, 5770]] },
    { id: 'shelter', name: 'Household shelter', finish: 'cement', poly: [[4850, 3925], [6650, 3925], [6650, 5720], [4850, 5720]] }
  ],

  slabs: [
    { id: 'corridor', rect: [6750, 7105, 11200, 9600], finish: 'cement' },
    { id: 'ledge', rect: [-700, 1800, 0, 3850], finish: 'cement' },
    { id: 'rack-ledge', rect: [1875, 5820, 2500, 8200], finish: 'cement' }
  ],

  lights: [
    [8400, 4750],
    [8400, 2300],
    [1700, 1900],
    [4900, 1400],
    [4000, 3325],
    [5300, 7000],
    [3200, 7000],
    [1600, 4800],
    [3800, 4800],
    [5745, 4820]
  ],

  items: [
    // Living: the sofa on the shelter wall, the television opposite, the dining table toward the bay window,
    // and the way from the front door to the kitchen doorway left clear.
    { kind: 'rug', x: 8590, y: 4750, w: 1500, d: 2000 },
    { kind: 'sofa', x: 7225, y: 4750, face: 'E', w: 1600, d: 850, solid: true },
    { kind: 'tvConsole', x: 9750, y: 4750, face: 'W', w: 1600, d: 450, solid: true },
    { kind: 'coffeeTable', x: 8590, y: 4750, w: 700, d: 700, solid: true },
    { kind: 'diningSet', x: 8400, y: 2300, face: 'E', w: 1200, d: 800, solid: true },
    { kind: 'pendant', x: 8400, y: 2300 },
    { kind: 'aircon', x: 9975, y: 1765, face: 'W' },
    { kind: 'shoeCabinet', x: 8200, y: 6880, face: 'N', w: 1000, d: 350, solid: true },

    // Kitchen: the hob on the long counter against the outer wall, the sink at the yard end, the fridge by the doorway.
    { kind: 'counter', x: 5580, y: 7900, face: 'N', w: 2240, d: 600, solid: true, opts: { hob: 0.45, upper: true } },
    { kind: 'counter', x: 4150, y: 7550, face: 'E', w: 1300, d: 600, solid: true, opts: { sink: 0.15 } },
    { kind: 'fridge', x: 6320, y: 7200, face: 'W', w: 700, d: 700, solid: true },

    // Service yard: the washer, and the laundry rack out over the ledge.
    { kind: 'washer', x: 2925, y: 7900, face: 'N', w: 600, d: 600, solid: true },
    { kind: 'dryingRack', x: 2500, y: 7000, face: 'W' },

    // Bathrooms: the WC on the outer wall, the basins back to back on the partition between them.
    { kind: 'wc', x: 1790, y: 5370, face: 'N', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 2520, y: 4800, face: 'W', w: 600, d: 460, solid: true },
    { kind: 'wc', x: 4077, y: 5370, face: 'N', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 3080, y: 4800, face: 'E', w: 600, d: 460, solid: true },

    // Main bedroom: the bed's head under the window, as in the listing's photograph; the wardrobe on the
    // partition, clear of the doors to the passage and to bath/WC 1, which opens off this room.
    { kind: 'bed', x: 1180, y: 1240, face: 'S', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 2240, y: 360, face: 'S', w: 400, d: 420, solid: true },
    { kind: 'wardrobe', x: 2850, y: 2000, face: 'W', w: 1500, d: 600, solid: true },
    { kind: 'aircon', x: 3150, y: 740, face: 'W' },

    // Bedroom 2: a single bed under the window with its head on the wall to the living room, a desk, the wardrobe by the door.
    { kind: 'bed', x: 5435, y: 1000, face: 'W', w: 1070, d: 1950, solid: true, opts: { tone: 1 } },
    { kind: 'desk', x: 3900, y: 450, face: 'S', w: 900, d: 600, solid: true },
    { kind: 'wardrobe', x: 5400, y: 2450, face: 'N', w: 2000, d: 600, solid: true },
    { kind: 'aircon', x: 6500, y: 740, face: 'W' },

    // Outside: the air-conditioner compressors on their ledge, shoes on the lobby.
    { kind: 'compressor', x: -350, y: 2300, face: 'W' },
    { kind: 'compressor', x: -350, y: 3300, face: 'W' },
    { kind: 'shoeRack', x: 8200, y: 7500, face: 'S', w: 700, d: 300, solid: true }
  ],

  source: 'template'
};
