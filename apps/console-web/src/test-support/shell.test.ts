import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderMobileShell, renderShell, tabTo } from './shell';

describe('shell test support', () => {
  it('Should render the desktop shell, locate its sidebar, and tab to a control in it', async () => {
    const { sidebar } = await renderShell('/');
    const search = sidebar.querySelector('button');
    if (!search) throw new Error('the sidebar has no button');
    await tabTo(userEvent.setup(), search);
    expect(search).toHaveFocus();
  });

  it('Should render the mobile shell with its menu button, which goes when the screen widens', async () => {
    const { menuButton, viewport } = await renderMobileShell('/');
    expect(menuButton).toBeInTheDocument();
    viewport.set('wide');
    expect(menuButton).not.toBeInTheDocument();
  });
});
