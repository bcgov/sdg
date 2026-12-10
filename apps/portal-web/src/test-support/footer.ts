import { type BoundFunctions, type queries, waitFor, within } from '@testing-library/react';

/** Testing Library queries inside `<sdg-footer>`'s shadow root, once it holds the first render. */
export async function footerQueries(): Promise<BoundFunctions<typeof queries>> {
  const element = await waitFor(() => {
    const found = document.querySelector<HTMLElement>('sdg-footer');
    if (!found?.shadowRoot?.querySelector('footer')) throw new Error('sdg-footer not rendered yet');
    return found;
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the queries only use querySelectorAll, which a ShadowRoot has.
  return within(element.shadowRoot as unknown as HTMLElement);
}
