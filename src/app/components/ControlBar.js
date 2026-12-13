import React from 'react';
import PropTypes from 'prop-types';
import {
  DEFAULT_PINNED_TOOLS,
  getPinnedTools,
  getShowSizes,
  sanitizePinnedTools,
  setPinnedTools,
  setShowSizes,
} from '../utils/config';
import { SORT_MODE } from '../../helpers/constants';
import { SetShowSizes, SetSortMode } from '../context/actions';
import { Context } from '../context/context';
import Button, { Variant } from './core/button/Button';
import Popover from './core/popover/Popover';
import Tooltip, { Position } from './core/tooltip/Tooltip';
import ChevronDownIcon from '../icons/ChevronDownIcon';
import CollapseIcon from '../icons/CollapseIcon';
import CopyIcon from '../icons/CopyIcon';
import DownloadIcon from '../icons/DownloadIcon';
import ExpandIcon from '../icons/ExpandIcon';
import PanelRightIcon from '../icons/PanelRightIcon';
import PinIcon from '../icons/PinIcon';
import RefreshIcon from '../icons/RefreshIcon';
import SizesIcon from '../icons/SizesIcon';
import SortIcon from '../icons/SortIcon';
import SparklesIcon from '../icons/SparklesIcon';
import ToolsIcon from '../icons/ToolsIcon';

import * as styles from './ControlBar.module.css';

const SORT_CYCLE = {
  [SORT_MODE.ORIGINAL]: {
    next: SORT_MODE.SIZE,
    badge: 'Original',
    label: 'Sort: Original (click for Largest first)',
  },
  [SORT_MODE.SIZE]: {
    next: SORT_MODE.ALPHA,
    badge: 'Largest',
    label: 'Sort: Largest first (click for A-Z)',
  },
  [SORT_MODE.ALPHA]: {
    next: SORT_MODE.ORIGINAL,
    badge: 'A-Z',
    label: 'Sort: A-Z (click for Original)',
  },
};

function ControlBar({
  onExport,
  onCopy,
  onCopyAiSummary,
  onShowInfo,
  onExpandAll,
  onCollapseAll,
  onRefresh,
  isRefreshing = false,
}) {
  const [{ showSizes, isSearching, showPageInfo, sortMode = SORT_MODE.ORIGINAL }, dispatch] =
    React.useContext(Context);
  const [toolsOpen, setToolsOpen] = React.useState(false);
  const [pinnedTools, setPinnedToolsState] = React.useState(DEFAULT_PINNED_TOOLS);
  const pinnedToolsRef = React.useRef(DEFAULT_PINNED_TOOLS);
  const hasUserModifiedPinsRef = React.useRef(false);
  const currentSort = SORT_CYCLE[sortMode] || SORT_CYCLE[SORT_MODE.ORIGINAL];

  const handleCloseTools = React.useCallback(() => setToolsOpen(false), []);

  const handleOnShowSizesClick = React.useCallback(() => {
    setShowSizes(!showSizes);
    dispatch(SetShowSizes(!showSizes));
  }, [showSizes, dispatch]);

  const handleOnSortClick = React.useCallback(() => {
    dispatch(SetSortMode(currentSort.next));
  }, [currentSort.next, dispatch]);

  const handleOnCollapseClick = React.useCallback(() => onCollapseAll?.(), [onCollapseAll]);
  const handleOnExpandClick = React.useCallback(() => onExpandAll?.(), [onExpandAll]);
  const handleOnCopy = React.useCallback(() => onCopy?.(), [onCopy]);
  const handleOnCopyAiSummary = React.useCallback(() => onCopyAiSummary?.(), [onCopyAiSummary]);
  const handleOnExportRawClick = React.useCallback(() => onExport?.(0), [onExport]);
  const handleOnExportFormattedClick = React.useCallback(() => onExport?.(2), [onExport]);

  const handleTogglePin = React.useCallback((toolId, event) => {
    event.stopPropagation();
    hasUserModifiedPinsRef.current = true;
    const prev = pinnedToolsRef.current;
    const next = prev.includes(toolId)
      ? prev.filter((id) => id !== toolId)
      : sanitizePinnedTools([...prev, toolId]);
    pinnedToolsRef.current = next;
    setPinnedToolsState(next);
    setPinnedTools(next);
  }, []);

  React.useEffect(() => {
    let mounted = true;
    const handleInit = async () => {
      const [sizesConfig, storedPins] = await Promise.all([getShowSizes(), getPinnedTools()]);
      if (!mounted) return;
      dispatch(SetShowSizes(sizesConfig?.sizes));
      if (!hasUserModifiedPinsRef.current) {
        const sanitized = sanitizePinnedTools(storedPins);
        pinnedToolsRef.current = sanitized;
        setPinnedToolsState(sanitized);
      }
    };

    handleInit();
    return () => {
      mounted = false;
    };
  }, [dispatch]);

  const tools = React.useMemo(() => {
    const list = [];
    if (onRefresh) {
      list.push({
        id: 'refresh',
        group: 'tree',
        label: 'Refresh data',
        ariaLabel: 'Refresh page data',
        tooltip: isRefreshing ? 'Refreshing page data...' : 'Refresh page data',
        icon: <RefreshIcon />,
        onClick: onRefresh,
        disabled: isRefreshing,
        closeOnClick: true,
      });
    }

    list.push(
      {
        id: 'sort',
        group: 'tree',
        label: 'Sort keys',
        ariaLabel: currentSort.label,
        tooltip: currentSort.label,
        icon: <SortIcon />,
        status: currentSort.badge,
        active: sortMode !== SORT_MODE.ORIGINAL,
        onClick: handleOnSortClick,
        closeOnClick: false,
      },
      {
        id: 'sizes',
        group: 'tree',
        label: 'Show byte sizes',
        shortLabel: 'Sizes',
        ariaLabel: showSizes ? 'Hide sizes' : 'Show sizes',
        tooltip: showSizes ? 'Hide sizes in tree' : 'Show sizes in tree',
        icon: <SizesIcon />,
        status: showSizes ? 'On' : 'Off',
        active: Boolean(showSizes),
        onClick: handleOnShowSizesClick,
        closeOnClick: false,
      },
      {
        id: 'expand',
        group: 'tree',
        label: 'Expand all',
        ariaLabel: 'Expand all',
        tooltip: isSearching ? 'Expand all (disabled during search)' : 'Expand all',
        icon: <ExpandIcon />,
        disabled: isSearching,
        onClick: handleOnExpandClick,
        closeOnClick: true,
      },
      {
        id: 'collapse',
        group: 'tree',
        label: 'Collapse all',
        ariaLabel: 'Collapse all',
        tooltip: isSearching ? 'Collapse all (disabled during search)' : 'Collapse all',
        icon: <CollapseIcon />,
        disabled: isSearching,
        onClick: handleOnCollapseClick,
        closeOnClick: true,
      },
      {
        id: 'copy',
        group: 'export',
        label: 'Copy full JSON',
        ariaLabel: 'Copy JSON',
        tooltip: 'Copy JSON',
        icon: <CopyIcon />,
        onClick: handleOnCopy,
        closeOnClick: true,
      },
      ...(onCopyAiSummary
        ? [
            {
              id: 'copyAi',
              group: 'export',
              pinnable: false,
              label: 'Copy AI summary (.md)',
              ariaLabel: 'Copy AI summary',
              tooltip: 'Copy compact Markdown summary for LLMs',
              icon: <SparklesIcon />,
              onClick: handleOnCopyAiSummary,
              closeOnClick: true,
            },
          ]
        : []),
      {
        id: 'exportRaw',
        group: 'export',
        label: 'Export raw (.json)',
        shortLabel: 'Raw',
        ariaLabel: 'Export raw',
        tooltip: 'Export raw JSON',
        icon: <DownloadIcon />,
        onClick: handleOnExportRawClick,
        closeOnClick: true,
      },
      {
        id: 'exportFormatted',
        group: 'export',
        label: 'Export formatted (.json)',
        shortLabel: 'Formatted',
        ariaLabel: 'Export formatted JSON',
        tooltip: 'Export formatted JSON',
        icon: <DownloadIcon />,
        onClick: handleOnExportFormattedClick,
        closeOnClick: true,
      }
    );

    return list;
  }, [
    onRefresh,
    isRefreshing,
    currentSort,
    sortMode,
    handleOnSortClick,
    showSizes,
    handleOnShowSizesClick,
    isSearching,
    handleOnExpandClick,
    handleOnCollapseClick,
    handleOnCopy,
    onCopyAiSummary,
    handleOnCopyAiSummary,
    handleOnExportRawClick,
    handleOnExportFormattedClick,
  ]);

  const pinnedSet = React.useMemo(() => new Set(pinnedTools), [pinnedTools]);
  const pinnedList = React.useMemo(
    () =>
      tools.filter(
        (tool) => tool.group !== 'export' && tool.pinnable !== false && pinnedSet.has(tool.id)
      ),
    [tools, pinnedSet]
  );
  const treeTools = React.useMemo(() => tools.filter((tool) => tool.group === 'tree'), [tools]);
  const exportTools = React.useMemo(() => tools.filter((tool) => tool.group === 'export'), [tools]);

  const renderMenuRow = (tool) => {
    const isPinnable = tool.group !== 'export' && tool.pinnable !== false;
    const isPinned = isPinnable && pinnedSet.has(tool.id);
    const handleItemClick = () => {
      if (tool.disabled) return;
      tool.onClick();
      if (tool.closeOnClick) {
        setToolsOpen(false);
      }
    };

    return (
      <div key={tool.id} className={styles.row}>
        <button
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={handleItemClick}
          disabled={tool.disabled}
          aria-label={tool.ariaLabel}
          title={tool.tooltip}
        >
          <span className={styles.icon}>{tool.icon}</span>
          <span className={styles.label}>{tool.label}</span>
          {tool.status && (
            <span className={`${styles.status} ${tool.active ? styles.active : ''}`}>
              {tool.status}
            </span>
          )}
        </button>
        {isPinnable && (
          <button
            type="button"
            className={`${styles.pin} ${isPinned ? styles.pinned : ''}`}
            onClick={(event) => handleTogglePin(tool.id, event)}
            aria-pressed={isPinned}
            aria-label={
              isPinned ? `Unpin ${tool.label} from toolbar` : `Pin ${tool.label} to toolbar`
            }
            title={isPinned ? 'Unpin from toolbar' : 'Pin to toolbar'}
          >
            <PinIcon width="14" height="14" filled={isPinned} />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={styles.actions}>
      {pinnedList.map((tool) => (
        <Tooltip key={tool.id} content={tool.tooltip} position={Position.BOTTOM}>
          <Button
            onClick={tool.onClick}
            ariaLabel={tool.ariaLabel}
            disabled={tool.disabled}
            variant={tool.active ? Variant.ACCENT : Variant.DEFAULT}
            className={styles.pinned}
          >
            {tool.icon}
            {tool.shortLabel && <span>{tool.shortLabel}</span>}
            {tool.active && <span className={styles.dot} aria-hidden="true" />}
          </Button>
        </Tooltip>
      ))}

      <Popover
        open={toolsOpen}
        onClose={handleCloseTools}
        align="right"
        ariaLabel="Tools"
        trigger={
          <Button
            onClick={() => setToolsOpen((prev) => !prev)}
            ariaLabel="Tools menu"
            aria-haspopup="menu"
            aria-expanded={toolsOpen}
            variant={toolsOpen ? Variant.ACCENT : Variant.DEFAULT}
          >
            <ToolsIcon />
            <span>Tools</span>
            <ChevronDownIcon />
          </Button>
        }
      >
        <div className={styles.menu}>
          {treeTools.map(renderMenuRow)}
          <div className={styles.divider} role="separator" />
          {exportTools.map(renderMenuRow)}
        </div>
      </Popover>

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
  onCopyAiSummary: PropTypes.func,
  onExport: PropTypes.func.isRequired,
  onShowInfo: PropTypes.func,
  onExpandAll: PropTypes.func,
  onCollapseAll: PropTypes.func,
  onRefresh: PropTypes.func,
  isRefreshing: PropTypes.bool,
};

export default ControlBar;
