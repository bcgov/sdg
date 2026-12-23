import { faChevronRight, faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  cloneElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type JSX,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';

import type { BadgeProps } from '../badge';

import styles from './card.module.css';

/** `centered` and the image only apply to the vertical layout, so they can't be combined with `horizontal`. */
type CardOrientationProps =
  | {
      /** `vertical` stacks the badge above the content; `horizontal` is full width, with the badge on the left. */
      orientation: 'horizontal';
      centered?: never;
      imageSrc?: never;
      imageAlt?: never;
    }
  | {
      orientation?: 'vertical';
      /** Centre-aligns everything in the vertical layout. */
      centered?: boolean;
      /** The address of an image shown between the title and the description, at the card's full width. */
      imageSrc?: string;
      /**
       * The image's alt text. Empty by default, so screen readers skip the image: most card images are decorative.
       * Describe the image only when it shows something the card's text doesn't say.
       */
      imageAlt?: string;
    };

export type CardProps = Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> &
  CardOrientationProps & {
    title: string;
    /** The title's element. A heading level fits the card into the page outline; it doesn't change the size. Defaults to `p`. */
    titleElement?: 'p' | 'h2' | 'h3' | 'h4';
    /** `medium` is 16px (body text) and `large` is 20px, both bold. Defaults to `medium`. */
    titleSize?: 'medium' | 'large';
    description?: string;
    /**
     * Cuts the description off after 3 lines, with an ellipsis. When the text is cut off, an info button after it opens
     * the full description in a popover. Screen readers read the whole text either way.
     */
    clampDescription?: boolean;
    /** A `<Badge>`, which sets its own size, colour and accessibility (decorative unless given a `title`). */
    badge?: ReactElement<BadgeProps>;
    /**
     * A link element without children, which makes the title a link, followed by a chevron. For an internal link, pass the app's router link
     * (`<Link to="…" />`); for an external one, the design-system `Link` with an `href`. Its className is replaced if
     * it renders the upstream `Link`; the card restyles it to match.
     */
    linkElement?: ReactElement<{ className?: string; children?: ReactNode }>;
    /**
     * Actions shown at the bottom: buttons, or links styled as buttons (`isButton`).
     * Pass them small (`size="small"`): the card doesn't resize them.
     */
    buttons?: ReactNode;
    children?: ReactNode;
    /** A short gold accent on the border: down the left edge of a vertical card, across the top of a horizontal one. */
    highlighted?: boolean;
    /** Hides the border. The card keeps its size, so bordered and borderless cards line up. */
    borderless?: boolean;
  };

/**
 * A linked title with a chevron after it. The last word and the chevron can't be split across lines, so the chevron
 * never wraps on its own.
 */
function LinkTitle({ title }: Readonly<{ title: string }>): JSX.Element {
  const lastSpace = title.lastIndexOf(' ');
  return (
    <>
      {title.slice(0, lastSpace + 1)}
      <span className={styles['noWrap']}>
        {title.slice(lastSpace + 1)}
        <FontAwesomeIcon icon={faChevronRight} className={styles['chevron']} />
      </span>
    </>
  );
}

/**
 * Whether the element's text is cut off: true when it's taller than the space it's shown in. Rechecked whenever the
 * element resizes, which also covers a change of text that changes whether it fits.
 */
function useIsClamped(ref: { current: HTMLElement | null }, enabled: boolean): boolean {
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element) {
      setClamped(false);
      return undefined;
    }
    const check = (): void => setClamped(element.scrollHeight > element.clientHeight);
    check();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return clamped;
}

/**
 * An info button that opens the full description in a popover. It opens on click, tap, Enter or Space, and closes on
 * Escape or a click outside. The popover is named by the card's title.
 */
function FullDescription({
  description,
  title,
  titleId,
}: Readonly<{ description: string; title: string; titleId: string }>): JSX.Element {
  return (
    <DialogTrigger>
      <Button className={styles['infoButton']} aria-label={`Full description of ${title}`}>
        <FontAwesomeIcon icon={faCircleInfo} />
      </Button>
      <Popover className={styles['popover']} placement="bottom end">
        <Dialog className={styles['popoverDialog']} aria-labelledby={titleId}>
          <p>{description}</p>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** A bordered container for a titled item, optionally linked. */
export function Card({
  title,
  titleElement: TitleElement = 'p',
  titleSize = 'medium',
  description,
  clampDescription = false,
  badge,
  linkElement,
  buttons,
  orientation = 'vertical',
  centered,
  imageSrc,
  imageAlt = '',
  highlighted = false,
  borderless = false,
  className,
  children,
  ...props
}: CardProps): JSX.Element {
  const titleId = useId();
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const clamped = useIsClamped(descriptionRef, clampDescription && Boolean(description));
  const horizontal = orientation === 'horizontal';
  const titleContent = linkElement
    ? cloneElement(linkElement, {
        className: [linkElement.props.className, styles['titleLink']].filter(Boolean).join(' '),
        children: <LinkTitle title={title} />,
      })
    : title;

  return (
    <article
      {...props}
      className={[
        styles['card'],
        horizontal && styles['horizontal'],
        !horizontal && centered && styles['centered'],
        highlighted && styles['highlighted'],
        borderless && styles['borderless'],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={titleId}
    >
      {badge ? <span className={styles['badge']}>{badge}</span> : null}
      <div className={styles['content']}>
        <TitleElement className={[styles['title'], styles[titleSize]].join(' ')} id={titleId}>
          {titleContent}
        </TitleElement>
        {imageSrc && !horizontal ? <img className={styles['image']} src={imageSrc} alt={imageAlt} /> : null}
        {description && clampDescription ? (
          <div className={styles['descriptionRow']}>
            <p ref={descriptionRef} className={[styles['description'], styles['clamped']].join(' ')}>
              {description}
            </p>
            {clamped ? <FullDescription description={description} title={title} titleId={titleId} /> : null}
          </div>
        ) : null}
        {description && !clampDescription ? <p className={styles['description']}>{description}</p> : null}
        {children ? <div>{children}</div> : null}
        {buttons ? <div className={styles['buttons']}>{buttons}</div> : null}
      </div>
    </article>
  );
}
