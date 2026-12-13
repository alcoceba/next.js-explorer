import React from 'react';
import PropTypes from 'prop-types';
import { getShowSizes, setShowSizes } from '../utils/config';
import { SORT_MODE } from '../../helpers/constants';
import { SetShowSizes, SetSortMode } from '../context/actions';
import { Context } from '../context/context';
import Button, { Variant } from './core/button/Button';
import CollapseIcon from '../icons/CollapseIcon';
import ExpandIcon from '../icons/ExpandIcon';
import Tooltip, { Position } from './core/tooltip/Tooltip';
import CopyIcon from '../icons/CopyIcon';
import PanelRightIcon from '../icons/PanelRightIcon';
import RefreshIcon from '../icons/RefreshIcon';
import SizesIcon from '../icons/SizesIcon';
import SortIcon from '../icons/SortIcon';

import * as styles from './ControlBar.module.css';

const SORT_CYCLE = {
  [SORT_MODE.ORIGINAL]: {
    next: SORT_MODE.SIZE,
    label: 'Sort: Original (click for Largest first)',
  },
  [SORT_MODE.SIZE]: {
    next: SORT_MODE.ALPHA,
    label: 'Sort: Largest first (click for A-Z)',
  },
  [SORT_MODE.ALPHA]: {
    next: SORT_MODE.ORIGINAL,
    label: 'Sort: A-Z (click for Original)',
  },
};

function ControlBar({
  onExport,
  onCopy,
  onShowInfo,
  onExpandAll,
  onCollapseAll,
  onRefresh,
  isRefreshing = false,
}) {
  const [{ showSizes, isSearching, showPageInfo, sortMode = SORT_MODE.ORIGINAL }, dispatch] =
    React.useContext(Context);
  const currentSort = SORT_CYCLE[sortMode] || SORT_CYCLE[SORT_MODE.ORIGINAL];

  const handleOnShowSizesClick = () => {
    setShowSizes(!showSizes);
    dispatch(SetShowSizes(!showSizes));
  };

  const handleOnSortClick = () => {
    dispatch(SetSortMode(currentSort.next));
  };

  const handleOnCollapseClick = () => onCollapseAll?.();
  const handleOnExpandClick = () => onExpandAll?.();
  const handleOnCopy = () => onCopy?.();

  const handleOnExportRawClick = () => onExport?.(0);
  const handleOnExportFormattedClick = () => onExport?.(2);

  React.useEffect(() => {
    const handleInit = async () => {
      const showSizes = await getShowSizes();
      dispatch(SetShowSizes(showSizes?.sizes));
    };

    handleInit();
  }, []);

  return (
    <div className={styles.actions}>
      {onRefresh && (
        <Tooltip
          content={isRefreshing ? 'Refreshing page data...' : 'Refresh page data'}
          position={Position.BOTTOM}
        >
          <Button onClick={onRefresh} ariaLabel="Refresh page data" disabled={isRefreshing}>
            <RefreshIcon />
          </Button>
        </Tooltip>
      )}
      <Tooltip
        content={showSizes ? 'Hide sizes in tree' : 'Show sizes in tree'}
        position={Position.BOTTOM}
      >
        <Button
          onClick={handleOnShowSizesClick}
          ariaLabel={showSizes ? 'Hide sizes' : 'Show sizes'}
        >
          <SizesIcon />
        </Button>
      </Tooltip>
      <Tooltip content={currentSort.label} position={Position.BOTTOM}>
        <Button
          onClick={handleOnSortClick}
          ariaLabel={currentSort.label}
          variant={sortMode !== SORT_MODE.ORIGINAL ? Variant.ACCENT : Variant.DEFAULT}
        >
          <SortIcon />
        </Button>
      </Tooltip>
      <Tooltip
        content={isSearching ? 'Collapse all (disabled during search)' : 'Collapse all'}
        position={Position.BOTTOM}
      >
        <Button onClick={handleOnCollapseClick} ariaLabel="Collapse all" disabled={isSearching}>
          <CollapseIcon />
        </Button>
      </Tooltip>
      <Tooltip
        content={isSearching ? 'Expand all (disabled during search)' : 'Expand all'}
        position={Position.BOTTOM}
      >
        <Button onClick={handleOnExpandClick} ariaLabel="Expand all" disabled={isSearching}>
          <ExpandIcon />
        </Button>
      </Tooltip>
      <Tooltip content="Copy JSON" position={Position.BOTTOM}>
        <Button onClick={handleOnCopy} ariaLabel="Copy JSON">
          <CopyIcon />
        </Button>
      </Tooltip>
      <Button onClick={handleOnExportRawClick} ariaLabel="Export raw">
        export raw
      </Button>
      <Button onClick={handleOnExportFormattedClick} ariaLabel="Export formatted JSON">
        export formatted
      </Button>
      {onShowInfo && (
        <Tooltip
          content={showPageInfo ? 'Close inspector panel' : 'Open inspector panel'}
          position={Position.BOTTOM}
        >
          <Button
            onClick={onShowInfo}
            ariaLabel="Toggle inspector"
            aria-expanded={Boolean(showPageInfo)}
            variant={showPageInfo ? Variant.ACCENT : Variant.DEFAULT}
          >
            <PanelRightIcon />
            <span>Inspector</span>
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

ControlBar.propTypes = {
  onCopy: PropTypes.func.isRequired,
  onExport: PropTypes.func.isRequired,
  onShowInfo: PropTypes.func,
  onExpandAll: PropTypes.func,
  onCollapseAll: PropTypes.func,
  onRefresh: PropTypes.func,
  isRefreshing: PropTypes.bool,
};

export default ControlBar;
