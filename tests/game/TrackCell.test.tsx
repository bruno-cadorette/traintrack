import { fireEvent, render } from '@testing-library/react-native';

import * as RailArtworkModule from '../../src/game/components/RailArtwork';
import { TrackCell } from '../../src/game/components/TrackCell';

const cellProps = {
  position: { row: 0, column: 0 },
  size: 48,
  fixed: false,
  onPress: jest.fn(),
};

describe('TrackCell', () => {
  it('keeps an unknown cell blank', () => {
    const { queryByText } = render(
      <TrackCell {...cellProps} cell={{ kind: 'unknown' }} />,
    );

    expect(queryByText('?')).toBeNull();
  });

  it('shows a question mark for an uncertain cell', () => {
    const { getByText } = render(
      <TrackCell {...cellProps} cell={{ kind: 'uncertain' }} />,
    );

    expect(getByText('?')).toBeTruthy();
  });

  it.each([
    { endpoint: 'entry' as const, label: 'entrée', marker: 'E' },
    { endpoint: 'exit' as const, label: 'sortie', marker: 'S' },
  ])(
    'keeps the $endpoint endpoint accessible without showing its marker',
    ({ endpoint, label, marker }) => {
      const { getByLabelText, queryByText } = render(
        <TrackCell
          {...cellProps}
          cell={{ kind: 'rail', connections: ['west', 'east'] }}
          endpoint={endpoint}
          fixed
        />,
      );

      expect(getByLabelText(new RegExp(label))).toBeTruthy();
      expect(queryByText(marker)).toBeNull();
      expect(queryByText('•')).toBeNull();
    },
  );

  it('shows a question mark and describes the incoming side of a path placeholder', () => {
    const { getByLabelText, getByText } = render(
      <TrackCell
        {...cellProps}
        cell={{ kind: 'placeholder', incoming: 'west' }}
      />,
    );

    expect(getByText('?')).toBeTruthy();
    expect(getByLabelText(/chemin provisoire entrant par la gauche/)).toBeTruthy();
  });

  it('keeps fixed rails pressable so they can start a drag', () => {
    const onDragStart = jest.fn();
    const onPress = jest.fn();
    const { getByLabelText } = render(
      <TrackCell
        {...cellProps}
        cell={{ kind: 'rail', connections: ['west', 'east'] }}
        fixed
        index={7}
        onDragStart={onDragStart}
        onPress={onPress}
      />,
    );

    fireEvent(getByLabelText(/case imposée/), 'pressIn', {
      nativeEvent: { pageX: 12, pageY: 34, locationX: 5, locationY: 6 },
    });
    fireEvent.press(getByLabelText(/case imposée/));

    expect(onDragStart).toHaveBeenCalledWith(7, 12, 34, 5, 6);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledWith(7);
  });

  it('skips redrawing when the board hands it an identical copy of its cell', () => {
    const artwork = jest.spyOn(RailArtworkModule, 'RailArtwork');
    const { rerender } = render(
      <TrackCell
        {...cellProps}
        cell={{ kind: 'rail', connections: ['west', 'east'] }}
      />,
    );
    const rendersBefore = artwork.mock.calls.length;

    rerender(
      <TrackCell
        {...cellProps}
        cell={{ kind: 'rail', connections: ['east', 'west'] }}
        position={{ row: 0, column: 0 }}
      />,
    );
    expect(artwork.mock.calls.length).toBe(rendersBefore);

    rerender(
      <TrackCell
        {...cellProps}
        cell={{ kind: 'rail', connections: ['north', 'south'] }}
      />,
    );
    expect(artwork.mock.calls.length).toBeGreaterThan(rendersBefore);
    artwork.mockRestore();
  });
});
