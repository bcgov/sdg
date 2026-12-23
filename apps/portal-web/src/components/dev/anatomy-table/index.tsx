import type { JSX, ReactNode } from 'react';

import { WorkInProgress } from '../work-in-progress';

import styles from './anatomy-table.module.css';

/** A region of a component, the prop that fills it, and its name in the designers' Figma component. */
export interface AnatomyRow {
  id: string;
  region: string;
  prop: ReactNode;
  /** Its name in Figma. Leave it out until the component has been compared with its Figma page. */
  figma?: string;
}

export interface AnatomyTableProps {
  /** The component's name, for the "Work in progress" alert shown while any row has no Figma name. */
  component: string;
  /** Names the table, such as "Card regions". */
  caption: string;
  rows: readonly AnatomyRow[];
}

/**
 * A dev page's Anatomy table: Region, Prop and In Figma. Scrolls inside the page rather than widening it. While any row
 * has no Figma name, a "Work in progress" alert above it says the comparison is still to do.
 */
export function AnatomyTable({ component, caption, rows }: Readonly<AnatomyTableProps>): JSX.Element {
  const notCompared = rows.some(({ figma }) => figma === undefined);
  return (
    <>
      {notCompared && (
        <WorkInProgress
          description={`The In Figma column is filled in once ${component} is compared with the designers' Figma page.`}
        />
      )}
      <div className={styles['scroller']}>
        <table className={styles['table']}>
          <caption className={styles['caption']}>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Region</th>
              <th scope="col">Prop</th>
              <th scope="col">In Figma</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, region, prop, figma }) => (
              <tr key={id}>
                <th scope="row">{region}</th>
                <td>{prop}</td>
                <td>{figma ?? <span className={styles['pending']}>Not compared yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
