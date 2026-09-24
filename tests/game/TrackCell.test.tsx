import React from 'react';
import { render } from '@testing-library/react-native';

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
});
