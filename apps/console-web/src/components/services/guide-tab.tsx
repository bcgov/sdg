import { ToggleButton, ToggleButtonGroup } from '@repo/design-system/components/toggle-button';
import { useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import type { ConsoleService } from '../../api/services';
import type { GuideVersion } from './detail-search';
import { Guide, LastSaved } from './guide';

import styles from './services.module.css';

interface GuideTabProps {
  service: ConsoleService;
  /** The version the address asks for; it counts only when there are both. */
  shown: GuideVersion;
  onShow: (version: GuideVersion) => void;
}

/** The guide as it is being written or as it was published, with a choice when there are both. */
export function GuideTab({ service: { open, published, status }, shown, onShow }: Readonly<GuideTabProps>) {
  const selected = useMemo(() => new Set([shown]), [shown]);
  const change = useCallback((keys: Set<Key>) => onShow(keys.has('published') ? 'published' : 'draft'), [onShow]);
  const version = shown === 'published' ? (published ?? open) : (open ?? published);
  if (!version) return null;
  return (
    <div className={styles.guide}>
      <div className={styles.guideHeader}>
        <LastSaved version={version} />
        {open && published && (
          <div className={styles.versions}>
            <ToggleButtonGroup
              aria-label="Version shown"
              size="small"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={selected}
              onSelectionChange={change}
            >
              <ToggleButton id="draft">Draft</ToggleButton>
              <ToggleButton id="published">{status === 'published' ? 'Published' : 'Last published'}</ToggleButton>
            </ToggleButtonGroup>
          </div>
        )}
      </div>
      <Guide version={version} />
    </div>
  );
}
