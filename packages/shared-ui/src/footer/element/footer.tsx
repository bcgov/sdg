import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { BcFullLogo } from '../../header/element/logo.js';
import { FOOTER_SLOTS } from '../contract.js';

// The BCDS footer's fixed content, copied from Footer in @bcgov/design-system-react-components 0.9.1 (R2).
const ACKNOWLEDGEMENT =
  'The B.C. Public Service acknowledges the territories of First Nations around B.C. and is grateful to carry out our ' +
  'work on these lands. We acknowledge the rights, interests, priorities, and concerns of all Indigenous Peoples — ' +
  'First Nations, Métis, and Inuit — respecting and acknowledging their distinct cultures, histories, rights, laws, ' +
  'and governments.';
// "Call, email or text us": https://www2.gov.bc.ca/gov/content/home/get-help-with-government-services
const CONTACT_HREF = 'https://www2.gov.bc.ca/gov/content?id=6A77C17D0CCB48F897F8598CCC019111';
// "find a service centre": https://www2.gov.bc.ca/gov/content/home/services-a-z
const SERVICE_CENTRE_HREF = 'https://www2.gov.bc.ca/gov/content?id=FBC4210F6BC047A5884198F543C97D53';

export interface FooterProps {
  fluid: boolean;
  /** The copyright year: the current UTC year, as BCDS computes it. */
  year: number;
}

/**
 * The site's links under "More Info". The slot always renders, so it can report links that arrive later
 * (`slotchange`); with none assigned the whole group is hidden, heading included (R7).
 */
function Links(): JSX.Element {
  const [hasLinks, setHasLinks] = useState(false);
  const slotRef = useRef<HTMLSlotElement>(null);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return undefined;
    const update = (): void => setHasLinks(slot.assignedElements().length > 0);
    slot.addEventListener('slotchange', update);
    update();
    return () => slot.removeEventListener('slotchange', update);
  }, []);

  // A figure with a caption, as BCDS does: the caption names the group. Slotted links can't be wrapped in <li>s, so
  // the list is a grid of the links themselves.
  return (
    <figure className="links" data-part="links" hidden={!hasLinks}>
      <figcaption className="links-title">More Info</figcaption>
      <div className="links-list">
        <slot ref={slotRef} name={FOOTER_SLOTS.links} />
      </div>
    </figure>
  );
}

/** The footer's rows: acknowledgement, then logo, contact and links over the copyright. */
export function Footer({ fluid, year }: Readonly<FooterProps>): JSX.Element {
  const container = fluid ? 'container container-fluid' : 'container';
  return (
    <footer className="footer">
      <div className="acknowledgement" data-part="acknowledgement">
        <div className={container} data-part="container">
          <p>{ACKNOWLEDGEMENT}</p>
        </div>
      </div>
      <div className="main" data-part="main">
        <div className={`${container} content`} data-part="container">
          <div className="logo-links">
            <div className="logo-contact" data-part="contact">
              <BcFullLogo />
              <p>
                We can help in over 220 languages and through other accessible options.{' '}
                <a href={CONTACT_HREF}>Call, email or text us</a>, or{' '}
                <a href={SERVICE_CENTRE_HREF}>find a service centre</a>
              </p>
            </div>
            <Links />
          </div>
          <hr />
          <p className="copyright" data-part="copyright">
            © {year} Government of British Columbia.
          </p>
        </div>
      </div>
    </footer>
  );
}
