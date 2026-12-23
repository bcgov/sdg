import { Button } from '@repo/design-system/components/button';
import { faPlus, FontAwesomeIcon } from '@repo/design-system/icons';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { focusInside } from './focus';
import { RowProvider, useForm } from './form-context';
import { ROW_NAMES } from './form-labels';
import { ROWS_MAX } from './form-limits';
import type { FormRow, RowSection } from './form-values';

import styles from './service-form.module.css';

interface RowProps {
  section: RowSection;
  row: FormRow;
  position: number;
  onRemove: (position: number) => void;
  children: ReactNode;
}

function Row({ section, row, position, onRemove, children }: Readonly<RowProps>) {
  const context = useMemo(() => ({ section, row }), [section, row]);
  const remove = useCallback(() => onRemove(position), [onRemove, position]);
  const name = `${ROW_NAMES[section]} ${position + 1}`;
  return (
    <li>
      <fieldset className={styles.row} aria-label={name} tabIndex={-1}>
        <div className={styles.rowHeader}>
          <span className={styles.rowName}>{name}</span>
          <Button size="small" variant="tertiary" aria-label={`Remove ${name}`} onPress={remove}>
            Remove
          </Button>
        </div>
        <div className={styles.fields}>
          <RowProvider value={context}>{children}</RowProvider>
        </div>
      </fieldset>
    </li>
  );
}

interface RepeatableRowsProps {
  section: RowSection;
  addLabel: string;
  /** One row's fields; they read their row from the context. */
  children: ReactNode;
}

/**
 * Focus after a change to the rows: into a new row, and after a removal to the row that took its place, or to Add when
 * there is none (the button pressed is gone).
 */
function useRowFocus() {
  const list = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLDivElement>(null);
  const [focusNext, setFocusNext] = useState<{ readonly position: number; readonly isNew: boolean } | null>(null);
  useEffect(() => {
    if (!focusNext) return;
    const { position, isNew } = focusNext;
    const row = list.current?.children[position]?.querySelector('fieldset');
    if (isNew) focusInside(row?.querySelector<HTMLElement>(`.${styles.fields}`));
    else if (row) row.focus();
    else focusInside(addButton.current);
  }, [focusNext]);

  return { list, addButton, setFocusNext };
}

/** A section's rows with buttons to add and remove them. Focus follows. */
export function RepeatableRows({ section, addLabel, children }: Readonly<RepeatableRowsProps>) {
  const { values, edits, announce } = useForm();
  const rows: readonly FormRow[] = values[section];
  const { list, addButton, setFocusNext } = useRowFocus();
  const name = ROW_NAMES[section];
  const isFull = rows.length >= ROWS_MAX;

  const add = useCallback(() => {
    setFocusNext({ position: rows.length, isNew: true });
    edits.addRow(section);
    announce(`${name} ${rows.length + 1} added.`);
  }, [announce, edits, name, rows.length, section, setFocusNext]);
  const remove = useCallback(
    (position: number) => {
      const row = rows[position];
      if (!row) return;
      setFocusNext({ position, isNew: false });
      edits.removeRow(section, row.key);
      announce(`${name} ${position + 1} removed. ${rows.length - 1} left.`);
    },
    [announce, edits, name, rows, section, setFocusNext],
  );

  return (
    <>
      {rows.length > 0 && (
        <ul ref={list} className={styles.rows}>
          {rows.map((row, position) => (
            <Row key={row.key} section={section} row={row} position={position} onRemove={remove}>
              {children}
            </Row>
          ))}
        </ul>
      )}
      <div ref={addButton} className={styles.add}>
        {isFull ? (
          <p className={styles.hint}>That is the most there can be ({ROWS_MAX}).</p>
        ) : (
          <Button size="small" variant="secondary" onPress={add}>
            <FontAwesomeIcon icon={faPlus} />
            {addLabel}
          </Button>
        )}
      </div>
    </>
  );
}
