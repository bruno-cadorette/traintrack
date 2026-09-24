import { railShapeFromConnections } from '../../src/game/components/RailArtwork';
import { RailConnections, RailShape } from '../../src/game/types';

const railCases: [RailShape, RailConnections][] = [
  ['horizontal', ['west', 'east']],
  ['vertical', ['north', 'south']],
  ['north-east', ['north', 'east']],
  ['east-south', ['east', 'south']],
  ['south-west', ['south', 'west']],
  ['west-north', ['west', 'north']],
];

describe('railShapeFromConnections', () => {
  it.each(railCases)(
    'maps %s connections to the matching artwork',
    (shape, connections) => {
      expect(railShapeFromConnections(connections)).toBe(shape);
    },
  );
});
