import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { FOOTER_TAG } from '../contract.js';
import { defineSdgFooter, SdgFooterElement } from './sdg-footer-element.js';

function mount(attributes: Record<string, string> = {}, links: Record<string, string>[] = []): SdgFooterElement {
  const element = new SdgFooterElement();
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const link of links) element.append(anchor(link));
  document.body.append(element);
  return element;
}

function anchor(attributes: Record<string, string>): HTMLAnchorElement {
  const link = document.createElement('a');
  link.slot = 'links';
  for (const [name, value] of Object.entries(attributes)) {
    if (name === 'text') link.textContent = value;
    else link.setAttribute(name, value);
  }
  return link;
}

function shadow(element: SdgFooterElement): ShadowRoot {
  if (!element.shadowRoot) throw new Error('sdg-footer has no open shadow root');
  return element.shadowRoot;
}

function linksGroup(element: SdgFooterElement): HTMLElement {
  const group = shadow(element).querySelector<HTMLElement>('[data-part="links"]');
  if (!group) throw new Error('sdg-footer has no links group');
  return group;
}

/** Lets jsdom deliver `slotchange` (a microtask) and Preact re-render. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(() => {
  defineSdgFooter();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('defineSdgFooter', () => {
  it('defines <sdg-footer> once and is safe to call again', () => {
    expect(() => defineSdgFooter()).not.toThrow();
    expect(customElements.get(FOOTER_TAG)).toBe(SdgFooterElement);
  });
});

describe('<sdg-footer> content', () => {
  it('renders the BCDS footer content in a footer landmark', () => {
    const root = shadow(mount());
    const footer = root.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer?.textContent).toContain('The B.C. Public Service acknowledges the territories of First Nations');
    expect(footer?.textContent).toContain(
      'respecting and acknowledging their distinct cultures, histories, rights, laws, and governments.',
    );
    expect(root.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBe('Government of British Columbia');
    expect(footer?.textContent).toContain('We can help in over 220 languages and through other accessible options.');
    const contact = [...root.querySelectorAll<HTMLAnchorElement>('[data-part="contact"] a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(contact).toEqual([
      ['Call, email or text us', 'https://www2.gov.bc.ca/gov/content?id=6A77C17D0CCB48F897F8598CCC019111'],
      ['find a service centre', 'https://www2.gov.bc.ca/gov/content?id=FBC4210F6BC047A5884198F543C97D53'],
    ]);
    expect(root.querySelector('[data-part="copyright"]')?.textContent).toBe(
      `© ${new Date().getUTCFullYear()} Government of British Columbia.`,
    );
  });
});

describe('<sdg-footer> links', () => {
  it('lists the slotted links in document order under "More Info"', async () => {
    const element = mount({}, [
      { href: '/a', text: 'A' },
      { href: '/b', text: 'B' },
      { href: '/c', text: 'C' },
    ]);
    await settle();
    const slot = shadow(element).querySelector<HTMLSlotElement>('slot[name="links"]');
    expect(slot?.assignedElements().map((link) => link.textContent)).toEqual(['A', 'B', 'C']);
    expect(linksGroup(element).hidden).toBe(false);
    expect(linksGroup(element).textContent).toContain('More Info');
  });

  it('hides the heading and list with no links, and follows links added and removed later', async () => {
    const element = mount();
    await settle();
    expect(linksGroup(element).hidden).toBe(true);

    const link = anchor({ href: '/a', text: 'A' });
    element.append(link);
    await settle();
    expect(linksGroup(element).hidden).toBe(false);

    link.remove();
    await settle();
    expect(linksGroup(element).hidden).toBe(true);
  });

  it("leaves the site's link attributes alone", async () => {
    const element = mount({}, [
      {
        href: 'https://example.com/privacy',
        target: '_blank',
        rel: 'noopener noreferrer',
        'aria-label': 'Privacy (opens in a new tab)',
        text: 'Privacy',
      },
    ]);
    await settle();
    const link = element.querySelector('a');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('aria-label')).toBe('Privacy (opens in a new tab)');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    link?.addEventListener('click', (event) => event.preventDefault(), { once: true });
    link?.dispatchEvent(click);
    // Only the page's own listener cancelled it: the footer neither navigates nor dispatches anything of its own.
    expect(click.defaultPrevented).toBe(true);
  });
});

function fluidStates(element: SdgFooterElement): boolean[] {
  return [...shadow(element).querySelectorAll('[data-part="container"]')].map((c) =>
    c.classList.contains('container-fluid'),
  );
}

describe('<sdg-footer> container', () => {
  it('caps every row by default and spans the full width with fluid, switching at runtime', () => {
    const element = mount();
    expect(fluidStates(element)).toEqual([false, false]);
    element.setAttribute('fluid', '');
    expect(fluidStates(element)).toEqual([true, true]);
    element.removeAttribute('fluid');
    expect(fluidStates(element)).toEqual([false, false]);
  });
});
