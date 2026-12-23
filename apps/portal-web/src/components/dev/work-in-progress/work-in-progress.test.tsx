import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { WorkInProgress } from '.';

afterEach(cleanup);

describe('WorkInProgress', () => {
  it('says what is unfinished under a "Work in progress" title', () => {
    render(<WorkInProgress description="The keyboard table is still to come." />);

    expect(screen.getByText('Work in progress')).toBeInTheDocument();
    expect(screen.getByText('The keyboard table is still to come.')).toBeInTheDocument();
  });
});
