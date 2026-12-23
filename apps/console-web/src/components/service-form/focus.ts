/** What a person can move to; react-aria hides native controls out of the tab order beside its own. */
const CONTROL = ['input', 'textarea', 'button', 'a[href]']
  .map((control) => `${control}:not([tabindex="-1"], [type="hidden"])`)
  .join(', ');

/** Moves to the first control inside an element, or to the element itself when it has none that can take focus. */
export function focusInside(element: HTMLElement | null | undefined): void {
  if (!element) return;
  (element.querySelector<HTMLElement>(CONTROL) ?? element).focus();
}

/** Brings a section of the form to the top of the view and moves to it, as an address ending in `#hasCost` asks. */
export function goToSection(id: string): void {
  const section = document.getElementById(id);
  section?.scrollIntoView({ block: 'start' });
  section?.focus({ preventScroll: true });
}

/** Moves to the field an error is about. */
export const goToField = (id: string) => focusInside(document.getElementById(id));
