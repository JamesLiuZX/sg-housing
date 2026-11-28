import type { Plan } from '../types';

/**
 * A 3-room Improved flat in a 1970s slab block with a common corridor, about
 * 65 m². An original drawing of the type, rebuilt from the dimensions of a
 * real flat of it (built 1976): it copies no plan's lines or lettering.
 *
 * Drawn as HDB's plan has it, with the access balcony (the common corridor)
 * along the bottom. The living room and bedroom 2 look onto the corridor;
 * bedroom 1 and the WC and bath look into the recess between this flat and the
 * next; the kitchen runs back from the living room to the utility room and
 * kitchen extension, which stand beyond the block's old back wall. The WC and
 * the bath are separate rooms, both entered from the kitchen. There is no
 * household shelter: blocks built before 1996 have none.
 *
 * The plan's dimension strings run between particular wall faces; read that
 * way they give the drawing's own wall positions to within 35 mm, so the clear
 * sizes here are the real ones: bedroom 1 is 4.0 m deep inside, the utility
 * room 2.1 by 2.05 m, the living room 6.06 m from kitchen wall to corridor wall.
 *
 * Walls follow the weight of HDB's lines. Heavy: the old back wall of the
 * block behind the WC, with the utility room beyond it, and the refuse chute
 * shaft in the corner of the kitchen, half of it in the next flat. Light:
 * every wall between rooms. The walls between this flat and its neighbours
 * are drawn light between heavy columns; they are marked structural, the
 * cautious reading, since a party wall cannot be hacked in any case.
 *
 * What this format cannot say: the chute's hopper door in the kitchen (the
 * shaft is drawn, as the walls around it); the 80 mm step down into the
 * utility room and the 76 mm steps at the front door and the kitchen doorway;
 * the double-leaf gate at the front door, drawn as one leaf.
 */
export const improved3room65: Plan = {
  id: 'improved-3room-65',
  title: '3-room Improved',
  subtitle: 'Typical layout of a 1970s corridor block',
  areaSqm: 65,
  height: 2600,
  north: 15,
  outline: [
    [2200, 0],
    [4400, 0],
    [4400, 1307],
    [5700, 1307],
    [5700, 3291],
    [6096, 3291],
    [6096, 12678],
    [0, 12678],
    [0, 4639],
    [1600, 4639],
    [1600, 2250],
    [2200, 2250]
  ],
  entry: { x: 3750, y: 12050, face: 'N' },

  walls: [
    // Perimeter, clockwise, so the left normal of each wall points indoors.
    { id: 'util-n', a: [2200, 0], b: [4400, 0], t: 150, kind: 'external' },
    { id: 'util-e', a: [4400, 0], b: [4400, 1307], t: 150, kind: 'external' },
    { id: 'kext-n', a: [4400, 1307], b: [5700, 1307], t: 150, kind: 'external' },
    { id: 'kext-e', a: [5700, 1307], b: [5700, 2250], t: 150, kind: 'external' },
    { id: 'chute-w', a: [5700, 2250], b: [5700, 3291], t: 150, kind: 'structural' },
    { id: 'chute-s', a: [5700, 3291], b: [6096, 3291], t: 150, kind: 'structural' },
    { id: 'party-e', a: [6096, 3291], b: [6096, 12678], t: 200, kind: 'structural' },
    { id: 'corridor', a: [6096, 12678], b: [0, 12678], t: 150, kind: 'external' },
    { id: 'party-w', a: [0, 12678], b: [0, 4639], t: 200, kind: 'structural' },
    { id: 'bed1-n', a: [0, 4639], b: [1600, 4639], t: 100, kind: 'external' },
    { id: 'wcbath-w', a: [1600, 4639], b: [1600, 2250], t: 100, kind: 'external', wet: true },
    { id: 'util-w', a: [2200, 2250], b: [2200, 0], t: 150, kind: 'external' },

    // The old back wall of the block, heavy on HDB's plan: outside wall beside the WC, then between the utility room and the WC and kitchen.
    { id: 'back', a: [1600, 2250], b: [3820, 2250], t: 150, kind: 'structural', wet: true },

    // Partitions.
    { id: 'util-diag', a: [4400, 1307], b: [3820, 2250], t: 100, kind: 'partition' },
    { id: 'p-wcbath-e', a: [3162, 2250], b: [3162, 4639], t: 100, kind: 'partition', wet: true },
    { id: 'p-wcbath', a: [1600, 3291], b: [3162, 3291], t: 100, kind: 'partition', wet: true },
    { id: 'p-bath-s', a: [1600, 4639], b: [3162, 4639], t: 100, kind: 'partition', wet: true },
    { id: 'p-bed1-e', a: [3162, 4639], b: [3162, 8739], t: 100, kind: 'partition' },
    { id: 'p-bed2-e', a: [3162, 8739], b: [3162, 12678], t: 100, kind: 'partition' },
    { id: 'p-beds', a: [0, 8739], b: [3162, 8739], t: 100, kind: 'partition' },
    { id: 'p-kitchen-s', a: [3162, 6491], b: [6096, 6491], t: 100, kind: 'partition' },

    // Outside the flat: the parapet of the access balcony.
    { id: 'corridor-parapet', a: [6600, 14250], b: [-500, 14250], t: 120, kind: 'parapet', h: 1050 }
  ],

  openings: [
    // Onto the access balcony.
    { id: 'win-living', wall: 'corridor', at: 720, w: 1260, type: 'window', sill: 1000, head: 2100, room: 'living' },
    { id: 'door-main', wall: 'corridor', at: 1984, w: 900, type: 'door', head: 2100, leaf: 'timber', hinge: 'end', into: 1, angle: 84, gate: true },
    { id: 'win-bed2', wall: 'corridor', at: 3946, w: 1250, type: 'window', sill: 1000, head: 2100, room: 'bed2' },

    // Into the recess beside the flat.
    { id: 'win-bed1', wall: 'bed1-n', at: 150, w: 1250, type: 'window', sill: 1000, head: 2100, room: 'bed1' },
    { id: 'win-bath', wall: 'wcbath-w', at: 490, w: 740, type: 'window', sill: 1500, head: 2100, room: 'bath' },
    { id: 'win-wc', wall: 'wcbath-w', at: 1529, w: 700, type: 'window', sill: 1500, head: 2100, room: 'wc' },

    // At the back.
    { id: 'win-utility', wall: 'util-n', at: 600, w: 1400, type: 'window', sill: 1000, head: 2100, room: 'utility' },
    { id: 'win-kext', wall: 'kext-n', at: 150, w: 900, type: 'window', sill: 1100, head: 2100, room: 'kext' },

    // Indoors.
    { id: 'door-utility', wall: 'util-diag', at: 195, w: 750, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'door-wc', wall: 'p-wcbath-e', at: 150, w: 700, type: 'door', head: 2100, leaf: 'fold', hinge: 'start', into: 1 },
    { id: 'door-bath', wall: 'p-wcbath-e', at: 1485, w: 700, type: 'door', head: 2100, leaf: 'fold', hinge: 'end', into: 1 },
    { id: 'door-bed1', wall: 'p-bed1-e', at: 3011, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'end', into: 1, angle: 82 },
    { id: 'door-bed2', wall: 'p-bed2-e', at: 335, w: 800, type: 'door', head: 2100, leaf: 'room', hinge: 'start', into: 1, angle: 82 },
    { id: 'open-kitchen', wall: 'p-kitchen-s', at: 720, w: 900, type: 'open' }
  ],

  rooms: [
    { id: 'living', name: 'Living', finish: 'porcelain', label: [4600, 9600], poly: [[3162, 6491], [6096, 6491], [6096, 12678], [3162, 12678]] },
    { id: 'kitchen', name: 'Kitchen', finish: 'tile', label: [4500, 4500], poly: [[3162, 2250], [3820, 2250], [5700, 2250], [5700, 3291], [6096, 3291], [6096, 6491], [3162, 6491]] },
    { id: 'kext', name: 'Kitchen extension', finish: 'tile', quiet: true, poly: [[4400, 1307], [5700, 1307], [5700, 2250], [3820, 2250]] },
    { id: 'utility', name: 'Utility', finish: 'tile', label: [3100, 1000], poly: [[2200, 0], [4400, 0], [4400, 1307], [3820, 2250], [2200, 2250]] },
    { id: 'wc', name: 'WC', finish: 'tile', poly: [[1600, 2250], [3162, 2250], [3162, 3291], [1600, 3291]] },
    { id: 'bath', name: 'Bath', finish: 'tile', poly: [[1600, 3291], [3162, 3291], [3162, 4639], [1600, 4639]] },
    { id: 'bed1', name: 'Bedroom 1', finish: 'vinyl', poly: [[0, 4639], [1600, 4639], [3162, 4639], [3162, 8739], [0, 8739]] },
    { id: 'bed2', name: 'Bedroom 2', finish: 'vinyl', poly: [[0, 8739], [3162, 8739], [3162, 12678], [0, 12678]] }
  ],

  slabs: [{ id: 'corridor', rect: [-500, 12678, 6600, 14250], finish: 'cement' }],

  lights: [
    [4600, 9900],
    [5000, 7500],
    [4500, 4500],
    [5050, 1800],
    [3100, 1000],
    [2380, 2770],
    [2380, 3970],
    [1600, 6700],
    [1600, 10700]
  ],

  items: [
    // Living: the sofa on the party wall, the television on the bedroom wall by the corridor.
    { kind: 'rug', x: 4404, y: 10750, w: 1500, d: 2000 },
    { kind: 'tvConsole', x: 3437, y: 10750, face: 'E', w: 1600, d: 450, solid: true },
    { kind: 'sofa', x: 5571, y: 10750, face: 'W', w: 2000, d: 850, solid: true },
    { kind: 'coffeeTable', x: 4404, y: 10750, w: 700, d: 700, solid: true },
    { kind: 'plant', x: 5750, y: 9350, w: 420, d: 420, solid: true, opts: { tall: true } },
    { kind: 'shoeCabinet', x: 4800, y: 12428, face: 'N', w: 1000, d: 350, solid: true },
    { kind: 'aircon', x: 5996, y: 11981, face: 'W' },

    // Dining, at the kitchen end, against the party wall.
    { kind: 'diningSet', x: 5196, y: 7500, face: 'S', w: 1400, d: 800, solid: true },
    { kind: 'pendant', x: 5196, y: 7500 },

    // Kitchen: the sink on the party wall below the chute, as HDB placed it; the fridge at the living room end.
    { kind: 'counter', x: 5696, y: 4516, face: 'W', w: 2300, d: 600, solid: true, opts: { sink: -0.05, hob: 0.82, upper: true } },
    { kind: 'fridge', x: 5646, y: 6070, face: 'W', w: 700, d: 700, solid: true },

    // Utility room: the washing machine.
    { kind: 'washer', x: 2575, y: 1825, face: 'E', w: 600, d: 600, solid: true },

    // WC: the pan under the window, facing the door. Bath: a basin; the shower has no screen.
    { kind: 'wc', x: 2000, y: 2780, face: 'E', w: 400, d: 700, solid: true },
    { kind: 'vanity', x: 2000, y: 3571, face: 'S', w: 600, d: 460, solid: true },

    // Bedroom 1: the bed's head on the partition, a desk under the window, the wardrobe on the bedroom 2 wall.
    { kind: 'bed', x: 2022, y: 6110, face: 'W', w: 1520, d: 2000, solid: true },
    { kind: 'sideTable', x: 2902, y: 5045, face: 'W', w: 400, d: 420, solid: true },
    { kind: 'sideTable', x: 2902, y: 7175, face: 'W', w: 400, d: 420, solid: true },
    { kind: 'desk', x: 700, y: 4989, face: 'S', w: 1100, d: 600, solid: true },
    { kind: 'wardrobe', x: 1000, y: 8389, face: 'N', w: 1800, d: 600, solid: true },
    { kind: 'aircon', x: 3112, y: 6110, face: 'W' },

    // Bedroom 2: the bed's head on the bedroom 1 wall, the wardrobe on the partition, a desk under the corridor window.
    { kind: 'bed', x: 1000, y: 9879, face: 'S', w: 1520, d: 2000, solid: true, opts: { tone: 1 } },
    { kind: 'wardrobe', x: 2812, y: 11100, face: 'W', w: 2000, d: 600, solid: true },
    { kind: 'desk', x: 1500, y: 12303, face: 'N', w: 1100, d: 600, solid: true },
    { kind: 'aircon', x: 100, y: 12013, face: 'E' },

    // On the access balcony.
    { kind: 'shoeRack', x: 4500, y: 13050, face: 'S', w: 700, d: 300, solid: true },
    { kind: 'plant', x: 5600, y: 13000, w: 420, d: 420, solid: true }
  ],

  source: 'template'
};
