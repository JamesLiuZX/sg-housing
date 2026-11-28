import type { Plan } from '../types';

/**
 * A 4-room flat of the 2010s in a tall point block, about 87 m² with its
 * balcony (83 m² without). Our own drawing, rebuilt from the dimension
 * strings of a real flat of this kind completed in 2015, not a copy of HDB's
 * plan. There is no common corridor: the front door opens off the lift lobby.
 *
 * Along the window side, the master bedroom, bedrooms 2 and 3 and the living
 * room, which opens through glass onto a balcony. The master bedroom turns the
 * corner into a lobby of its own in front of its bathroom, closed by a door at
 * the end of the hallway. Behind the hallway, both bathrooms and the household
 * shelter; behind them, the service yard, a galley kitchen that opens onto the
 * dining area, and a store by the front door. An air-con ledge sits in the
 * notch behind the master bedroom.
 *
 * Structural walls are the end and party walls, the facade line behind the
 * balcony and the thick wall between the master bathroom and the ledge, as the
 * plan draws them; every wall between rooms is a partition. HDB's own figure of
 * 87 m² counts the balcony; the rooms here add up to 88.6 m² on wall centrelines.
 */
export const point4room87: Plan = {
  id: 'point-4room-87',
  title: '4-room',
  subtitle: 'Typical point-block layout',
  areaSqm: 87,
  height: 2600,
  north: 200,
  outline: [
    [0, 0],
    [8950, 0],
    [8950, -1600],
    [12250, -1600],
    [12250, 6050],
    [10850, 6050],
    [10850, 8450],
    [5600, 8450],
    [5600, 6050],
    [2000, 6050],
    [2000, 4375],
    [0, 4375]
  ],
  entry: { x: 11450, y: 5500, face: 'N' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'facade', a: [0, 0], b: [8950, 0], t: 200, kind: 'external' },
    { id: 'balcony-w', a: [8950, 0], b: [8950, -1600], t: 120, kind: 'parapet', h: 1050 },
    { id: 'balcony-n', a: [8950, -1600], b: [12250, -1600], t: 120, kind: 'parapet', h: 1050 },
    { id: 'balcony-e', a: [12250, -1600], b: [12250, 0], t: 120, kind: 'parapet', h: 1050 },
    { id: 'party-e', a: [12250, 0], b: [12250, 6050], t: 200, kind: 'structural' },
    { id: 'front', a: [12250, 6050], b: [10850, 6050], t: 200, kind: 'external' },
    { id: 'store-e', a: [10850, 6050], b: [10850, 8450], t: 150, kind: 'external' },
    { id: 'service', a: [10850, 8450], b: [5600, 8450], t: 200, kind: 'external' },
    { id: 'yard-w', a: [5600, 8450], b: [5600, 6050], t: 200, kind: 'external' },
    { id: 'bath-s', a: [5600, 6050], b: [2000, 6050], t: 200, kind: 'external', wet: true },
    { id: 'mbath-w', a: [2000, 6050], b: [2000, 4375], t: 300, kind: 'external', wet: true },
    { id: 'mbr-s', a: [2000, 4375], b: [0, 4375], t: 200, kind: 'external' },
    { id: 'end-w', a: [0, 4375], b: [0, 0], t: 200, kind: 'external' },

    // The facade line behind the balcony: concrete piers either side of the glass.
    { id: 'living-front', a: [8950, 0], b: [12250, 0], t: 200, kind: 'structural' },

    // Household shelter.
    { id: 'hs-n', a: [6475, 4375], b: [8800, 4375], t: 300, kind: 'shelter' },
    { id: 'hs-e', a: [8800, 4375], b: [8800, 6050], t: 300, kind: 'shelter' },
    { id: 'hs-s', a: [8800, 6050], b: [6475, 6050], t: 300, kind: 'shelter' },
    { id: 'hs-w', a: [6475, 6050], b: [6475, 4375], t: 300, kind: 'shelter' },

    // Partitions.
    { id: 'p-beds', a: [3325, 0], b: [3325, 3175], t: 100, kind: 'partition' },
    { id: 'p-beds-2', a: [6150, 0], b: [6150, 3175], t: 100, kind: 'partition' },
    { id: 'p-bed3-e', a: [8950, 0], b: [8950, 3175], t: 100, kind: 'partition' },
    { id: 'p-bed2-s', a: [3325, 3175], b: [6150, 3175], t: 100, kind: 'partition' },
    { id: 'p-bed3-s', a: [6150, 3175], b: [8950, 3175], t: 100, kind: 'partition' },
    { id: 'p-mbr-door', a: [5050, 3175], b: [5050, 4375], t: 100, kind: 'partition' },
    { id: 'p-bath-n', a: [2000, 4375], b: [4675, 4375], t: 100, kind: 'partition', wet: true },
    { id: 'p-baths', a: [4675, 4375], b: [4675, 6050], t: 100, kind: 'partition', wet: true },
    { id: 'p-bath2-n', a: [4675, 4375], b: [6475, 4375], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-n', a: [5600, 6050], b: [6475, 6050], t: 100, kind: 'partition', wet: true },
    { id: 'p-yard-e', a: [6800, 6050], b: [6800, 8450], t: 100, kind: 'partition' },
    { id: 'p-store-w', a: [9850, 6050], b: [9850, 8450], t: 100, kind: 'partition' },
    { id: 'p-store-n', a: [9850, 6050], b: [10850, 6050], t: 100, kind: 'partition' },

    // Outside the flat: the air-con ledge behind the master bedroom and the planter ledge along the bedrooms.
    { id: 'ledge-s', a: [1850, 6250], b: [900, 6250], t: 100, kind: 'parapet', h: 900 },
    { id: 'ledge-w', a: [900, 6250], b: [900, 4475], t: 100, kind: 'parapet', h: 900 },
    { id: 'planter-n', a: [8890, -850], b: [700, -850], t: 100, kind: 'parapet', h: 600 },
    { id: 'planter-w', a: [700, -850], b: [700, -100], t: 100, kind: 'parapet', h: 600 }
  ],

  openings: [
    { id: 'door-main', wall: 'front', at: 300, w: 1000, type: 'door', head: 2100, leaf: 'timber', hinge: 'start', into: 1, angle: 84, gate: true },

    { id: 'win-mbr', wall: 'facade', at: 1050, w: 1750, type: 'window', sill: 1000, head: 2400, room: 'mbr' },
    { id: 'win-bed2', wall: 'facade', at: 3825, w: 1800, type: 'window', sill: 1000, head: 2400, room: 'bed2' },
    { id: 'win-bed3', wall: 'facade', at: 6650, w: 1950, type: 'window', sill: 1000, head: 2400, room: 'bed3' },
    { id: 'win-living', wall: 'living-front', at: 700, w: 1000, type: 'window', sill: 100, head: 2400, room: 'living' },
    { id: 'door-balcony', wall: 'living-front', at: 1750, w: 1000, type: 'door', head: 2400, leaf: 'glass', hinge: 'end', into: -1, angle: 70 },
    { id: 'win-ledge', wall: 'mbr-s', at: 200, w: 850, type: 'window', sill: 1000, head: 2100, room: 'mbr' },

    { id: 'win-kitchen', wall: 'service', at: 1080, w: 950, type: 'window', sill: 1100, head: 2300, room: 'kitchen' },
    { id: 'win-yard', wall: 'yard-w', at: 750, w: 1300, type: 'window', sill: 1000, head: 2300, room: 'yard' },
    { id: 'win-bath', wall: 'bath-s', at: 250, w: 500, type: 'window', sill: 1500, head: 2200, room: 'bath' },
    { id: 'win-mbath', wall: 'bath-s', at: 2600, w: 700, type: 'window', sill: 1500, head: 2200, room: 'mbath' },

    { id: 'door-mbr', wall: 'p-mbr-door', at: 150, w: 900, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 82 },
    { id: 'door-bed2', wall: 'p-bed2-s', at: 1825, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: -1, angle: 82 },
    { id: 'door-bed3', wall: 'p-bed3-s', at: 100, w: 850, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: -1, angle: 82 },
    { id: 'door-mbath', wall: 'p-bath-n', at: 1000, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 80 },
    { id: 'door-bath', wall: 'p-bath2-n', at: 775, w: 750, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 80 },
    { id: 'door-hs', wall: 'hs-n', at: 575, w: 800, type: 'door', head: 2000, leaf: 'steel', hinge: 'end', into: -1, angle: 24 },
    { id: 'door-yard', wall: 'p-yard-e', at: 800, w: 800, type: 'door', head: 2100, leaf: 'glass', hinge: 'start', into: 1, angle: 84 },
    { id: 'door-store', wall: 'p-store-n', at: 75, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 60 }
  ],

  rooms: [
    { id: 'mbr', name: 'Master bedroom', finish: 'vinyl', label: [1650, 1600], poly: [[0, 0], [3325, 0], [3325, 3175], [5050, 3175], [5050, 4375], [0, 4375]] },
    { id: 'bed2', name: 'Bedroom 2', finish: 'vinyl', poly: [[3325, 0], [6150, 0], [6150, 3175], [3325, 3175]] },
    { id: 'bed3', name: 'Bedroom 3', finish: 'vinyl', poly: [[6150, 0], [8950, 0], [8950, 3175], [6150, 3175]] },
    { id: 'living', name: 'Living', finish: 'porcelain', poly: [[8950, 0], [12250, 0], [12250, 3175], [8950, 3175]] },
    { id: 'balcony', name: 'Balcony', finish: 'tile', poly: [[8950, -1600], [12250, -1600], [12250, 0], [8950, 0]] },
    { id: 'hall', name: 'Hallway', finish: 'porcelain', quiet: true, poly: [[5050, 3175], [8950, 3175], [8950, 4375], [5050, 4375]] },
    { id: 'dining', name: 'Dining', finish: 'porcelain', label: [10600, 4600], poly: [[8950, 3175], [12250, 3175], [12250, 6050], [8800, 6050], [8800, 4375], [8950, 4375]] },
    { id: 'kitchen', name: 'Kitchen', finish: 'tile', label: [8300, 7250], poly: [[6800, 6050], [9850, 6050], [9850, 8450], [6800, 8450]] },
    { id: 'store', name: 'Store', finish: 'tile', poly: [[9850, 6050], [10850, 6050], [10850, 8450], [9850, 8450]] },
    { id: 'yard', name: 'Service yard', finish: 'tile', poly: [[5600, 6050], [6800, 6050], [6800, 8450], [5600, 8450]] },
    { id: 'mbath', name: 'Master bath', finish: 'tile', poly: [[2000, 4375], [4675, 4375], [4675, 6050], [2000, 6050]] },
    { id: 'bath', name: 'Bath', finish: 'tile', poly: [[4675, 4375], [6475, 4375], [6475, 6050], [4675, 6050]] },
    { id: 'shelter', name: 'Household shelter', finish: 'cement', poly: [[6475, 4375], [8800, 4375], [8800, 6050], [6475, 6050]] }
  ],

  slabs: [
    // The lift lobby outside the front door.
    { id: 'corridor', rect: [10950, 6150, 13250, 8450], finish: 'cement' },
    { id: 'ledge', rect: [900, 4475, 1850, 6250], finish: 'cement' },
    { id: 'planter', rect: [700, -850, 8890, -100], finish: 'cement' }
  ],

  lights: [
    [10600, 1590],
    [10600, -800],
    [10450, 4150],
    [8300, 7250],
    [10350, 7250],
    [6200, 7250],
    [1650, 1600],
    [3500, 3775],
    [4740, 1590],
    [7550, 1590],
    [7000, 3775],
    [3300, 5200],
    [5575, 5200],
    [7640, 5210]
  ],

  items: [
    // Living
    { kind: 'rug', x: 10450, y: 1610, w: 1700, d: 2300 },
    { kind: 'tvConsole', x: 9225, y: 1610, face: 'E', w: 1800, d: 450, solid: true },
    { kind: 'sofa', x: 11690, y: 1610, face: 'W', w: 2200, d: 920, solid: true },
    { kind: 'coffeeTable', x: 10450, y: 1610, w: 800, d: 800, solid: true },
    { kind: 'plant', x: 9300, y: 2900, w: 480, d: 480, solid: true, opts: { tall: true } },
    { kind: 'floorLamp', x: 11950, y: 2950, w: 380, d: 380, solid: true },
    { kind: 'aircon', x: 12150, y: 1610, face: 'W' },

    // Balcony
    { kind: 'plant', x: 9250, y: -1300, w: 420, d: 420, solid: true, opts: { tall: true } },
    { kind: 'plant', x: 11950, y: -1300, w: 420, d: 420, solid: true },

    // Dining and entrance
    { kind: 'diningSet', x: 10450, y: 4150, face: 'S', w: 1600, d: 850, solid: true },
    { kind: 'pendant', x: 10450, y: 4150 },
    { kind: 'shoeCabinet', x: 11975, y: 4400, face: 'W', w: 1000, d: 350, solid: true },

    // Kitchen, store and yard. Nothing is hung on the shelter wall: it may not be drilled.
    { kind: 'counter', x: 7800, y: 6500, face: 'S', w: 1900, d: 600, solid: true },
    { kind: 'fridge', x: 7200, y: 8000, face: 'N', w: 700, d: 700, solid: true },
    { kind: 'counter', x: 8075, y: 8050, face: 'N', w: 1050, d: 600, solid: true, opts: { hob: 0.5, upper: true } },
    { kind: 'counter', x: 9175, y: 8050, face: 'N', w: 1150, d: 600, solid: true, opts: { sink: 0 } },
    { kind: 'rack', x: 10125, y: 7650, face: 'E', w: 1400, d: 450, solid: true },
    { kind: 'washer', x: 6200, y: 8050, face: 'N', w: 600, d: 600, solid: true },
    { kind: 'dryingRack', x: 5500, y: 7050, face: 'W' },

    // Master bedroom
    { kind: 'bed', x: 1190, y: 1700, face: 'E', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 310, y: 640, face: 'E', w: 450, d: 420, solid: true },
    { kind: 'wardrobe', x: 400, y: 3450, face: 'E', w: 1600, d: 600, solid: true },
    { kind: 'aircon', x: 3275, y: 1600, face: 'W' },

    // Bedroom 2
    { kind: 'bed', x: 3930, y: 1165, face: 'S', w: 1000, d: 1950, solid: true, opts: { tone: 1 } },
    { kind: 'wardrobe', x: 5800, y: 1000, face: 'W', w: 1400, d: 600, solid: true },
    { kind: 'desk', x: 4000, y: 2845, face: 'N', w: 1100, d: 560, solid: true },
    { kind: 'aircon', x: 3375, y: 2600, face: 'E' },

    // Bedroom 3
    { kind: 'bed', x: 8345, y: 1165, face: 'S', w: 1000, d: 1950, solid: true },
    { kind: 'wardrobe', x: 6500, y: 1300, face: 'E', w: 1400, d: 600, solid: true },
    { kind: 'aircon', x: 8100, y: 3125, face: 'N' },

    // Bathrooms
    { kind: 'wc', x: 4275, y: 4625, face: 'W', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 2600, y: 5720, face: 'N', w: 700, d: 460, solid: true },
    { kind: 'showerScreen', x: 4262, y: 5150, face: 'S', w: 725, d: 24, solid: true },
    { kind: 'wc', x: 5075, y: 4700, face: 'E', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 5900, y: 5720, face: 'N', w: 700, d: 460, solid: true },
    { kind: 'showerScreen', x: 5087, y: 5150, face: 'S', w: 725, d: 24, solid: true },

    // Household shelter
    { kind: 'rack', x: 7600, y: 5675, face: 'N', w: 1500, d: 450, solid: true },
    { kind: 'hsVent', x: 8300, y: 4525, face: 'S' },

    // Outside
    { kind: 'compressor', x: 1375, y: 4900, face: 'S' },
    { kind: 'compressor', x: 1375, y: 5600, face: 'S' },
    { kind: 'shoeRack', x: 12800, y: 6350, face: 'S', w: 700, d: 300, solid: true }
  ],

  source: 'template'
};
