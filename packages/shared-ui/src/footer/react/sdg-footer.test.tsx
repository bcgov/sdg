/** @jsxImportSource react */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Wrappers = [typeof import('./sdg-footer.js'), typeof import('../../header/react/sdg-header.js')];

const INTEGRITY = `sha384-${'A'.repeat(64)}`;

// A fresh module graph per test, so the shared loader's page-lifetime promise starts empty.
async function freshWrappers(): Promise<Wrappers> {
  vi.resetModules();
  return Promise.all([import('./sdg-footer.js'), import('../../header/react/sdg-header.js')]);
}

function footerElement(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>('sdg-footer');
  if (!element) throw new Error('no <sdg-footer> rendered');
  return element;
}

describe('SdgFooter', () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    document.head.replaceChildren();
    fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ src: '/shared-ui/v1/loader.js', integrity: INTEGRITY })),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shares one loader fetch and one script with SdgHeader (AE7)', async () => {
    const [{ SdgFooter }, { SdgHeader }] = await freshWrappers();
    render(
      <>
        <SdgHeader />
        <SdgFooter />
      </>,
    );

    await vi.waitFor(() => expect(document.head.querySelectorAll('script')).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/shared-ui/v1/loader.json');
  });

  it('fetches nothing when the page already defines sdg-footer', async () => {
    const [{ SdgFooter }] = await freshWrappers();
    vi.spyOn(customElements, 'get').mockImplementation((name) =>
      name === 'sdg-footer' ? class extends HTMLElement {} : undefined,
    );
    render(<SdgFooter />);

    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs an error when the served bundle defines sdg-header but not sdg-footer', async () => {
    const [{ SdgFooter }] = await freshWrappers();
    vi.spyOn(customElements, 'get').mockImplementation((name) =>
      name === 'sdg-header' ? class extends HTMLElement {} : undefined,
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<SdgFooter />);

    await vi.waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(
        'shared-ui: the served bundle does not define sdg-footer; the page shows no footer',
        { configUrl: '/shared-ui/v1/loader.json' },
      ),
    );
  });

  it('logs nothing about the footer when the bundle defines it', async () => {
    const [{ SdgFooter }] = await freshWrappers();
    vi.spyOn(customElements, 'get').mockImplementation(() => class extends HTMLElement {});
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<SdgFooter />);

    await Promise.resolve();
    await Promise.resolve();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('sets an empty fluid attribute only when fluid is true', async () => {
    const [{ SdgFooter }] = await freshWrappers();
    const fluid = render(<SdgFooter fluid />);
    expect(footerElement(fluid.container).getAttribute('fluid')).toBe('');
    const fixed = render(<SdgFooter fluid={false} />);
    expect(footerElement(fixed.container).hasAttribute('fluid')).toBe(false);
  });

  it("passes the site's link elements through as the element's children, attributes intact", async () => {
    const [{ SdgFooter }] = await freshWrappers();
    const { container } = render(
      <SdgFooter>
        <a slot="links" href="https://example.com/privacy" target="_blank" rel="noopener noreferrer">
          Privacy
        </a>
        <a slot="links" href="/help">
          Help
        </a>
      </SdgFooter>,
    );
    const links = [...footerElement(container).children];
    expect(links.map((link) => [link.getAttribute('slot'), link.textContent])).toEqual([
      ['links', 'Privacy'],
      ['links', 'Help'],
    ]);
    expect(links[0]?.getAttribute('target')).toBe('_blank');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
