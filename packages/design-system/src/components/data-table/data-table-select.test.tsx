import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TableSelect } from './data-table-select';

const selectHook = vi.hoisted((): { passNull?: boolean } => ({}));

function wrapSelect(actual: typeof import('react-aria-components')): typeof actual.Select {
  return (props) => {
    if (selectHook.passNull && props.onChange) {
      selectHook.passNull = false;
      Reflect.apply(props.onChange, undefined, [null]);
    }
    return <actual.Select {...props} />;
  };
}

vi.mock(import('react-aria-components'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, Select: wrapSelect(actual) };
});

afterEach(() => {
  selectHook.passNull = false;
  cleanup();
});

const options = [{ id: '10', label: '10' }];

describe('TableSelect', () => {
  it('ignores null selection keys from react-aria Select', () => {
    const onChange = vi.fn<(id: string) => void>();
    selectHook.passNull = true;
    render(<TableSelect label="Rows per page" value="10" options={options} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
  });
});
