import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ChunkNodeInspector from './ChunkNodeInspector';
import Popover from './core/popover/Popover';
import Tooltip, { Position } from './core/tooltip/Tooltip';
import { classNames } from '../utils/classNames';
import { DEFAULT_MAP_SHOW_BUNDLES, getMapShowBundles, setMapShowBundles } from '../utils/config';
import {
  DUPLICATE_BANNER_MIN_BYTES,
  HEAVY_CHUNK_BYTES,
  getConnectedSubgraph,
  layoutChunkGraph,
} from '../utils/chunkGraph';
import {
  downloadPngFromSvg,
  downloadSvgFile,
  exportChunkMapToMermaid,
  exportChunkMapToSvg,
  resolveExportThemeColors,
} from '../utils/chunkMapExport';
import { copyToClipboard } from '../utils/copy';
import { formatSize } from '../utils/object';
import * as styles from './ChunkMap.module.css';

const MIN_ZOOM = 0.35;
const MIN_AUTO_FIT_ZOOM = 0.56;
const MAX_ZOOM = 1.8;
const ZOOM_STEP = 0.15;
const MINIMAP_WIDTH = 144;
const MINIMAP_HEIGHT = 90;
const MINIMAP_NODE_THRESHOLD = 11;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const getHeatToneClass = (severity) => {
  if (severity === 'critical') return styles.tonecritical;
  if (severity === 'alert') return styles.tonealert;
  if (severity === 'warn') return styles.tonewarn;
  return styles.tonenormal;
};

const getEdgeStrokeClass = (refType) => {
  if (refType === 'client') return styles.edgeclient;
  if (refType === 'stream') return styles.edgestream;
  if (refType === 'bundle') return styles.edgebundle;
  return styles.edgedirect;
};

const getEdgeLabelClass = (refType) => {
  if (refType === 'client') return styles.edgelabelclient;
  if (refType === 'stream') return styles.edgelabelstream;
  if (refType === 'bundle') return styles.edgelabelbundle;
  return styles.edgelabeldirect;
};

const formatDurationShort = (ms) => {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 1) return '<1ms';
  return `${Math.round(ms)}ms`;
};

function ChunkMap({
  graph,
  selectedNodeId = null,
  onSelectNode,
  onJumpToJson,
  isolatedNodeId = null,
  onToggleIsolateNode,
  matchingChunkIndices = null,
  activeMatchChunkIndex = null,
  filterMatches = false,
  focusRequest = null,
}) {
  const [filterMode, setFilterMode] = useState('focus');
  const [showBundles, setShowBundlesState] = useState(DEFAULT_MAP_SHOW_BUNDLES);
  const [showInternals, setShowInternals] = useState(false);
  const [showNoise, setShowNoise] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [transform, setTransform] = useState({ x: 24, y: 16, scale: 1 });
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 520 });
  const [isPanning, setIsPanning] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState('');

  const canvasRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });
  const hasMeasuredViewportRef = useRef(false);
  const hasUserToggledBundlesRef = useRef(false);
  const exportFeedbackTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (exportFeedbackTimerRef.current) {
        clearTimeout(exportFeedbackTimerRef.current);
      }
    },
    []
  );

  const flashExportFeedback = useCallback((label) => {
    setExportFeedback(label);
    if (exportFeedbackTimerRef.current) {
      clearTimeout(exportFeedbackTimerRef.current);
    }
    exportFeedbackTimerRef.current = setTimeout(() => {
      setExportFeedback('');
    }, 1800);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadBundlesPreference = async () => {
      try {
        const stored = await getMapShowBundles();
        if (mounted && !hasUserToggledBundlesRef.current) {
          setShowBundlesState(Boolean(stored));
        }
      } catch {
        // Keep default hidden bundles if storage is unavailable
      }
    };
    loadBundlesPreference();
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleBundles = useCallback(() => {
    hasUserToggledBundlesRef.current = true;
    setShowBundlesState((prev) => {
      const next = !prev;
      Promise.resolve(setMapShowBundles(next)).catch(() => {});
      return next;
    });
  }, []);

  const layout = useMemo(
    () =>
      layoutChunkGraph(graph, {
        filterMode,
        showBundles,
        showNoise: filterMode === 'all' ? true : showNoise,
        showInternals: filterMode === 'all' ? true : showInternals,
        isolatedNodeId,
        heavyThresholdBytes: HEAVY_CHUNK_BYTES,
        matchingChunkIndices,
        filterMatches,
      }),
    [
      graph,
      filterMode,
      showBundles,
      showNoise,
      showInternals,
      isolatedNodeId,
      matchingChunkIndices,
      filterMatches,
    ]
  );

  const activeFocusId = selectedNodeId || hoveredNodeId;
  const connectedSubgraph = useMemo(
    () => (activeFocusId ? getConnectedSubgraph(graph, activeFocusId) : null),
    [graph, activeFocusId]
  );

  const selectedNode = useMemo(
    () => (selectedNodeId && graph?.nodeById ? graph.nodeById.get(selectedNodeId) || null : null),
    [graph, selectedNodeId]
  );

  const fitToView = useCallback(
    (targetLayout = layout, explicitViewport = null) => {
      const el = canvasRef.current;
      const vw = explicitViewport?.width || el?.clientWidth || viewportSize.width || 960;
      const vh = explicitViewport?.height || el?.clientHeight || viewportSize.height || 520;
      const gw = Math.max(1, targetLayout.width);
      const gh = Math.max(1, targetLayout.height);

      const padTop = 14;
      const padBottom = 56;
      const padX = 16;
      const availW = Math.max(240, vw - padX * 2);
      const availH = Math.max(200, vh - padTop - padBottom);
      const fitBoth = Math.min(availW / gw, availH / gh, 1.02);
      const nextScale = clamp(Number(fitBoth.toFixed(2)), MIN_AUTO_FIT_ZOOM, 1.02);
      const nextX = Math.max(padX, Math.round(padX + (availW - gw * nextScale) / 2));
      const nextY = padTop;

      setTransform({ x: nextX, y: nextY, scale: nextScale });
    },
    [layout, viewportSize.width, viewportSize.height]
  );

  const centerOnNode = useCallback(
    (nodeId) => {
      const target = layout.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      const el = canvasRef.current;
      const vw = el?.clientWidth || viewportSize.width || 960;
      const vh = el?.clientHeight || viewportSize.height || 520;
      // Account for the slide-over inspector drawer width when centering a selected node
      const effectiveW = selectedNodeId && vw > 560 ? vw - 310 : vw;
      setTransform((prev) => {
        const nextScale = clamp(prev.scale < 0.7 ? 0.85 : prev.scale, MIN_ZOOM, MAX_ZOOM);
        const cx = target.x + target.width / 2;
        const cy = target.y + target.height / 2;
        return {
          scale: nextScale,
          x: Math.round(effectiveW / 2 - cx * nextScale),
          y: Math.round(vh / 2 - cy * nextScale),
        };
      });
    },
    [layout.nodes, viewportSize.width, viewportSize.height, selectedNodeId]
  );

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;

    const updateSize = () => {
      if (!canvasRef.current) return;
      const w = canvasRef.current.clientWidth;
      const h = canvasRef.current.clientHeight;
      if (w > 0 && h > 0) {
        setViewportSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
        if (!hasMeasuredViewportRef.current && layout.nodes.length > 0) {
          hasMeasuredViewportRef.current = true;
          fitToView(layout, { width: w, height: h });
        }
      }
    };

    updateSize();

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [layout, fitToView]);

  useEffect(() => {
    if (layout.nodes.length === 0) return;
    fitToView(layout);
  }, [graph, filterMode, showBundles, showNoise, showInternals, isolatedNodeId]);

  useEffect(() => {
    if (!focusRequest?.nodeId) return;
    const nodeInLayout = layout.nodes.find((n) => n.id === focusRequest.nodeId);
    if (!nodeInLayout) {
      if (filterMode !== 'all') {
        setFilterMode('all');
      }
      if (isolatedNodeId && isolatedNodeId !== focusRequest.nodeId) {
        onToggleIsolateNode?.(null);
      }
      return;
    }
    centerOnNode(focusRequest.nodeId);
  }, [focusRequest, layout.nodes, filterMode, isolatedNodeId, onToggleIsolateNode, centerOnNode]);

  useEffect(() => {
    if (activeMatchChunkIndex === null || activeMatchChunkIndex === undefined) return;
    const matchNodeId = `chunk-${activeMatchChunkIndex}`;
    if (layout.nodes.some((n) => n.id === matchNodeId)) {
      centerOnNode(matchNodeId);
    }
  }, [activeMatchChunkIndex, layout.nodes, centerOnNode]);

  const handleZoomBy = useCallback(
    (delta) => {
      const el = canvasRef.current;
      const vw = el?.clientWidth || viewportSize.width || 960;
      const vh = el?.clientHeight || viewportSize.height || 520;
      const cx = vw / 2;
      const cy = vh / 2;

      setTransform((prev) => {
        const nextScale = clamp(Number((prev.scale + delta).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
        if (nextScale === prev.scale) return prev;
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: Math.round(cx - (cx - prev.x) * ratio),
          y: Math.round(cy - (cy - prev.y) * ratio),
        };
      });
    },
    [viewportSize.width, viewportSize.height]
  );

  const handleWheel = useCallback((event) => {
    const el = canvasRef.current;
    if (!el) return;
    // Allow normal scrolling inside the slide-over node inspector drawer
    if (event.target.closest('[data-map-drawer="true"]')) return;
    event.preventDefault();
    const rect = el.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const delta = event.deltaY < 0 ? 0.1 : -0.1;

    setTransform((prev) => {
      const nextScale = clamp(Number((prev.scale + delta).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
      if (nextScale === prev.scale) return prev;
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: Math.round(px - (px - prev.x) * ratio),
        y: Math.round(py - (py - prev.y) * ratio),
      };
    });
  }, []);

  const handlePointerDown = useCallback(
    (event) => {
      if (event.button !== 0) return;
      if (
        event.target.closest(
          'button, input, [data-map-interactive="true"], [data-map-drawer="true"]'
        )
      ) {
        return;
      }
      dragRef.current = {
        active: true,
        startX: event.clientX,
        startY: event.clientY,
        originX: transform.x,
        originY: transform.y,
        moved: false,
      };
      setIsPanning(true);
    },
    [transform.x, transform.y]
  );

  const handlePointerMove = useCallback((event) => {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragRef.current.moved = true;
    }
    setTransform((prev) => ({
      ...prev,
      x: Math.round(dragRef.current.originX + dx),
      y: Math.round(dragRef.current.originY + dy),
    }));
  }, []);

  const handlePointerUp = useCallback(() => {
    if (!dragRef.current.active) return;
    const wasClickOnBackdrop = !dragRef.current.moved;
    dragRef.current.active = false;
    setIsPanning(false);
    if (wasClickOnBackdrop && selectedNodeId) {
      onSelectNode?.(null);
    }
  }, [selectedNodeId, onSelectNode]);

  const handleCanvasKeyDown = useCallback(
    (event) => {
      if (event.key === 'Escape') {
        if (isolatedNodeId) {
          onToggleIsolateNode?.(null);
        } else if (selectedNodeId) {
          onSelectNode?.(null);
        }
      } else if (event.key === '+' || event.key === '=') {
        handleZoomBy(ZOOM_STEP);
      } else if (event.key === '-') {
        handleZoomBy(-ZOOM_STEP);
      } else if (event.key === '0') {
        fitToView();
      }
    },
    [isolatedNodeId, selectedNodeId, onToggleIsolateNode, onSelectNode, handleZoomBy, fitToView]
  );

  const handleNodeClick = useCallback(
    (node) => {
      onSelectNode?.(node.id === selectedNodeId ? null : node.id);
    },
    [onSelectNode, selectedNodeId]
  );

  const handleNodeDoubleClick = useCallback(
    (node) => {
      if (node.nodeType === 'chunk' && node.hotspot) {
        onJumpToJson?.(node.hotspot);
      }
    },
    [onJumpToJson]
  );

  const handleSelectNeighborInDrawer = useCallback(
    (nodeId) => {
      if (!nodeId) return;
      onSelectNode?.(nodeId);
      centerOnNode(nodeId);
    },
    [onSelectNode, centerOnNode]
  );

  const handleToggleHeadlinePath = useCallback(() => {
    const focusId = graph?.insights?.headline?.focusNodeId;
    if (!focusId) return;
    if (filterMode === 'heaviest') {
      setFilterMode('focus');
      onToggleIsolateNode?.(null);
      if (selectedNodeId === focusId) {
        onSelectNode?.(null);
      }
      return;
    }
    setFilterMode('heaviest');
    onToggleIsolateNode?.(null);
    onSelectNode?.(focusId);
  }, [
    graph?.insights?.headline?.focusNodeId,
    filterMode,
    selectedNodeId,
    onToggleIsolateNode,
    onSelectNode,
  ]);

  const handleMinimapClick = useCallback(
    (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const clickX = event.clientX - rect.left;
      const clickY = event.clientY - rect.top;
      const mapScale = Math.min(
        (MINIMAP_WIDTH - 12) / Math.max(1, layout.width),
        (MINIMAP_HEIGHT - 12) / Math.max(1, layout.height)
      );
      const graphX = (clickX - 6) / mapScale;
      const graphY = (clickY - 6) / mapScale;
      const vw = canvasRef.current?.clientWidth || viewportSize.width || 960;
      const vh = canvasRef.current?.clientHeight || viewportSize.height || 520;
      setTransform((prev) => ({
        ...prev,
        x: Math.round(vw / 2 - graphX * prev.scale),
        y: Math.round(vh / 2 - graphY * prev.scale),
      }));
    },
    [layout.width, layout.height, viewportSize.width, viewportSize.height]
  );

  const counts = graph?.counts || {
    all: 0,
    chunks: 0,
    appChunks: 0,
    client: 0,
    appClient: 0,
    heavy: 0,
    stream: 0,
    noise: 0,
    internals: 0,
    bundles: 0,
  };

  const headline = graph?.insights?.headline || null;
  const duplicateSummary = graph?.duplicateSummary || null;
  const showDuplicateBannerHint = Boolean(
    duplicateSummary && duplicateSummary.totalWastedBytes >= DUPLICATE_BANNER_MIN_BYTES
  );
  const topDuplicateNodeId = graph?.duplicateProps?.[0]?.clients?.[0]?.nodeId || null;
  const canFocusHeadlinePath = Boolean(headline?.focusNodeId && headline?.tone !== 'ok');

  const handleCopyMermaid = useCallback(async () => {
    const mermaid = exportChunkMapToMermaid(layout, graph);
    const copied = await copyToClipboard(mermaid);
    setExportMenuOpen(false);
    flashExportFeedback(copied ? 'Copied' : 'Copy failed');
  }, [layout, graph, flashExportFeedback]);

  const handleDownloadSvg = useCallback(() => {
    const colors = resolveExportThemeColors(canvasRef.current);
    const svg = exportChunkMapToSvg(layout, graph, colors);
    downloadSvgFile(svg);
    setExportMenuOpen(false);
    flashExportFeedback('SVG saved');
  }, [layout, graph, flashExportFeedback]);

  const handleDownloadPng = useCallback(async () => {
    const colors = resolveExportThemeColors(canvasRef.current);
    const svg = exportChunkMapToSvg(layout, graph, colors);
    setExportMenuOpen(false);
    const ok = await downloadPngFromSvg(svg, layout.width, layout.height);
    flashExportFeedback(ok ? 'PNG saved' : 'PNG failed');
  }, [layout, graph, flashExportFeedback]);
  const isFocusingHeadlinePath = filterMode === 'heaviest';
  const isolatedNode = isolatedNodeId ? graph?.nodeById?.get(isolatedNodeId) || null : null;
  const hasActiveFocus = Boolean(activeFocusId && connectedSubgraph?.nodeIds?.size > 0);
  const totalMatchesOnMap = matchingChunkIndices ? matchingChunkIndices.size : 0;
  const isSearchFiltered = Boolean(filterMatches && totalMatchesOnMap > 0);
  const matchingNodeIdSet = useMemo(() => {
    if (!isSearchFiltered) return null;
    const set = new Set();
    matchingChunkIndices.forEach((idx) => set.add(`chunk-${idx}`));
    return set;
  }, [isSearchFiltered, matchingChunkIndices]);
  const visibleChunkCount = useMemo(
    () => layout.nodes.filter((n) => n.nodeType === 'chunk').length,
    [layout.nodes]
  );
  const showInternalsHiddenLink =
    filterMode !== 'all' && !showInternals && layout.hiddenInternalsCount > 0;
  const showInternalsShownLink = filterMode !== 'all' && showInternals && counts.internals > 0;

  const showMinimap = !selectedNode && layout.nodes.length >= MINIMAP_NODE_THRESHOLD;
  const minimapScale = Math.min(
    (MINIMAP_WIDTH - 12) / Math.max(1, layout.width),
    (MINIMAP_HEIGHT - 12) / Math.max(1, layout.height)
  );
  const vpRectX = clamp((-transform.x / transform.scale) * minimapScale + 6, 2, MINIMAP_WIDTH - 16);
  const vpRectY = clamp(
    (-transform.y / transform.scale) * minimapScale + 6,
    2,
    MINIMAP_HEIGHT - 12
  );
  const vpRectW = clamp(
    (viewportSize.width / transform.scale) * minimapScale,
    14,
    MINIMAP_WIDTH - 4
  );
  const vpRectH = clamp(
    (viewportSize.height / transform.scale) * minimapScale,
    10,
    MINIMAP_HEIGHT - 4
  );

  if (!graph || !Array.isArray(graph.chunkNodes) || graph.chunkNodes.length === 0) {
    return (
      <div className={styles.empty} data-testid="chunk-map-empty">
        <p className={styles.emptytitle}>No RSC Flight chunks available to map.</p>
        <p className={styles.emptysub}>
          Chunk Map visualizes App Router Flight payloads, client boundaries, and browser JS
          bundles.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      {/* Separate Top Diagnosis Callout Bar */}
      {headline && (
        <div
          className={classNames(styles.insightstrip, styles[`insight${headline.tone}`])}
          data-testid="chunk-map-insight-banner"
        >
          <div className={styles.insightcopy}>
            <span
              className={classNames(styles.insightbadge, styles[`insightbadge${headline.tone}`])}
            >
              {headline.badge}
            </span>
            <span className={styles.insighttext}>{headline.message}</span>
            {showDuplicateBannerHint && (
              <button
                type="button"
                className={styles.duphintpill}
                data-testid="chunk-map-duplicate-hint"
                onClick={() => {
                  if (topDuplicateNodeId) {
                    onSelectNode?.(topDuplicateNodeId);
                  }
                }}
                title="Jump to top duplicated client component"
              >
                ~{formatSize(duplicateSummary.totalWastedBytes)} duplicate props (
                {duplicateSummary.groupCount})
              </button>
            )}
          </div>
          {canFocusHeadlinePath && (
            <button
              type="button"
              className={classNames(
                styles.insightcta,
                isFocusingHeadlinePath && styles.insightctaactive
              )}
              aria-pressed={isFocusingHeadlinePath}
              onClick={handleToggleHeadlinePath}
            >
              {isFocusingHeadlinePath ? 'Exit focus ×' : 'Focus path →'}
            </button>
          )}
        </div>
      )}

      {/* Dedicated Map View & Layer Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarleft}>
          <div className={styles.controlgroup} role="group" aria-label="Chunk map views">
            <span className={styles.grouplabel}>View</span>
            <div className={styles.segmented}>
              <Tooltip
                content={
                  layout.foldedMinorCount > 0
                    ? `Top highest-impact chunks (${layout.foldedMinorCount} minor chunks hidden — switch to All to view everything)`
                    : 'Top highest-impact chunks from Server to Browser JS'
                }
                position={Position.BOTTOM_START}
              >
                <button
                  type="button"
                  className={classNames(styles.segbtn, filterMode === 'focus' && styles.segactive)}
                  aria-pressed={filterMode === 'focus'}
                  onClick={() => {
                    setFilterMode('focus');
                    onToggleIsolateNode?.(null);
                  }}
                >
                  Key Flow
                </button>
              </Tooltip>

              {(counts.appClient > 0 || counts.client > 0) && (
                <Tooltip
                  content='Only "use client" components sorted by serialized props'
                  position={Position.BOTTOM_START}
                >
                  <button
                    type="button"
                    className={classNames(
                      styles.segbtn,
                      filterMode === 'client' && styles.segactive
                    )}
                    aria-pressed={filterMode === 'client'}
                    onClick={() => {
                      setFilterMode((prev) => (prev === 'client' ? 'focus' : 'client'));
                      onToggleIsolateNode?.(null);
                    }}
                  >
                    Clients ({counts.appClient || counts.client})
                  </button>
                </Tooltip>
              )}

              {counts.stream > 0 && (
                <Tooltip
                  content="Only async Suspense and $@ streamed chunks"
                  position={Position.BOTTOM}
                >
                  <button
                    type="button"
                    className={classNames(
                      styles.segbtn,
                      filterMode === 'stream' && styles.segactive
                    )}
                    aria-pressed={filterMode === 'stream'}
                    onClick={() => {
                      setFilterMode((prev) => (prev === 'stream' ? 'focus' : 'stream'));
                      onToggleIsolateNode?.(null);
                    }}
                  >
                    Streams ({counts.stream})
                  </button>
                </Tooltip>
              )}

              <Tooltip
                content="Every raw Flight chunk, including minor and Next.js internal chunks"
                position={Position.BOTTOM}
              >
                <button
                  type="button"
                  className={classNames(styles.segbtn, filterMode === 'all' && styles.segactive)}
                  aria-pressed={filterMode === 'all'}
                  onClick={() => {
                    setFilterMode('all');
                    onToggleIsolateNode?.(null);
                  }}
                >
                  All ({counts.chunks})
                </button>
              </Tooltip>
            </div>
          </div>

          {counts.bundles > 0 && (
            <>
              <span className={styles.toolbardivider} aria-hidden="true" />
              <Tooltip
                content="Show or hide the Browser JS bundle column (Section 4)"
                position={Position.BOTTOM}
              >
                <button
                  type="button"
                  className={classNames(styles.layertoggle, showBundles && styles.layertoggleon)}
                  aria-pressed={showBundles}
                  onClick={handleToggleBundles}
                >
                  <span
                    className={classNames(styles.layercheck, showBundles && styles.layercheckon)}
                    aria-hidden="true"
                  >
                    {showBundles ? '✓' : ''}
                  </span>
                  <span>JS Bundles ({counts.bundles})</span>
                </button>
              </Tooltip>
            </>
          )}

          {showInternalsHiddenLink && (
            <Tooltip
              content="Reveal folded Next.js internal router and layout boundary chunks"
              position={Position.BOTTOM}
            >
              <button
                type="button"
                className={styles.statuslink}
                onClick={() => setShowInternals(true)}
              >
                <span>+{layout.hiddenInternalsCount} Next.js internals hidden</span>
                <span className={styles.statuslinkcta}>Show</span>
              </button>
            </Tooltip>
          )}

          {showInternalsShownLink && (
            <Tooltip
              content="Fold Next.js internal router and layout boundary chunks again"
              position={Position.BOTTOM}
            >
              <button
                type="button"
                className={styles.statuslink}
                onClick={() => setShowInternals(false)}
              >
                <span>+{counts.internals} Next.js internals shown</span>
                <span className={styles.statuslinkcta}>Hide</span>
              </button>
            </Tooltip>
          )}

          {isolatedNode && (
            <button
              type="button"
              className={styles.isolatedpill}
              onClick={() => onToggleIsolateNode?.(null)}
              title="Exit subgraph isolation (Esc)"
            >
              <span>
                Isolated:{' '}
                {isolatedNode.nodeType === 'chunk'
                  ? `#${isolatedNode.key}`
                  : isolatedNode.shortName}
              </span>
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>

        <div className={styles.summarymeta}>
          {totalMatchesOnMap > 0 && (
            <span
              className={classNames(
                styles.matchsummary,
                isSearchFiltered && styles.matchsummaryfiltered
              )}
              data-testid="chunk-map-match-count"
            >
              {isSearchFiltered
                ? `Filtered: ${totalMatchesOnMap} ${totalMatchesOnMap === 1 ? 'match' : 'matches'}`
                : `${totalMatchesOnMap} ${totalMatchesOnMap === 1 ? 'chunk match' : 'chunk matches'}`}
            </span>
          )}
          <span className={styles.totalmeta} data-testid="chunk-map-visible-summary">
            {visibleChunkCount < counts.chunks
              ? `${visibleChunkCount}/${counts.chunks} chunks · `
              : `${counts.chunks} chunks · `}
            {formatSize(graph.totalPayloadBytes)} RSC
            {graph.totalBundleBytes > 0 ? ` · ${formatSize(graph.totalBundleBytes)} JS` : ''}
          </span>
          <Popover
            open={exportMenuOpen}
            onClose={() => setExportMenuOpen(false)}
            align="right"
            ariaLabel="Export chunk map"
            trigger={
              <button
                type="button"
                className={classNames(styles.exportbtn, exportMenuOpen && styles.exportbtnopen)}
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                onClick={() => setExportMenuOpen((prev) => !prev)}
              >
                <span>{exportFeedback || 'Export'}</span>
                <span className={styles.exportcaret} aria-hidden="true">
                  ▾
                </span>
              </button>
            }
          >
            <div className={styles.exportmenu}>
              <button
                type="button"
                role="menuitem"
                className={styles.exportitem}
                onClick={handleCopyMermaid}
              >
                <span className={styles.exportitemtitle}>Copy Mermaid</span>
                <span className={styles.exportitemmeta}>flowchart LR</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.exportitem}
                onClick={handleDownloadSvg}
              >
                <span className={styles.exportitemtitle}>Download SVG</span>
                <span className={styles.exportitemmeta}>Vector</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.exportitem}
                onClick={handleDownloadPng}
              >
                <span className={styles.exportitemtitle}>Download PNG</span>
                <span className={styles.exportitemmeta}>2× Retina</span>
              </button>
            </div>
          </Popover>
        </div>
      </div>

      {/* Interactive Pan/Zoom Dot-Grid Canvas */}
      <div
        ref={canvasRef}
        className={classNames(styles.canvas, isPanning && styles.panning)}
        data-testid="chunk-map-canvas"
        role="region"
        aria-label="RSC Chunk Map"
        tabIndex={0}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onKeyDown={handleCanvasKeyDown}
      >
        {layout.nodes.length === 0 ? (
          <div className={styles.filterempty} data-map-interactive="true">
            <p className={styles.emptytitle}>No chunks match this view.</p>
            <button
              type="button"
              className={styles.resetbtn}
              onClick={() => {
                setFilterMode('all');
                setShowInternals(true);
                setShowNoise(true);
                onToggleIsolateNode?.(null);
              }}
            >
              Show full graph
            </button>
          </div>
        ) : (
          <div
            className={styles.stage}
            style={{
              width: `${layout.width}px`,
              height: `${layout.height}px`,
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            }}
          >
            {/* Prominent 4 Architectural Swimlane Sections */}
            <div className={styles.sectionsLayer} aria-hidden="true">
              {(layout.sections || []).map((section) => (
                <div
                  key={section.id}
                  data-section-role={section.role}
                  className={classNames(styles.sectionlane, styles[`sectionlane${section.tone}`])}
                  style={{
                    left: `${section.x}px`,
                    top: `${section.y}px`,
                    width: `${section.width}px`,
                    height: `${section.height}px`,
                  }}
                >
                  <div
                    className={classNames(
                      styles.sectionheader,
                      styles[`sectionheader${section.tone}`]
                    )}
                  >
                    <span
                      className={classNames(
                        styles.sectionstep,
                        styles[`sectionstep${section.tone}`]
                      )}
                    >
                      {section.step}
                    </span>
                    <span className={styles.sectiontitles}>
                      <span className={styles.sectiontitle}>{section.title}</span>
                      <span className={styles.sectionsub}>{section.subtitle}</span>
                    </span>
                    <span className={styles.sectioncount}>
                      {section.count}
                      {section.totalBytes > 0
                        ? ` · ${formatSize(section.totalBytes)}${section.bytesSuffix ? ` ${section.bytesSuffix}` : ''}`
                        : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* SVG Layer 1 (Below cards): Server -> Client Boundary divider & Bezier curves */}
            <svg
              className={styles.svglayer}
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              aria-hidden="true"
            >
              <defs>
                <marker
                  id="cm-arrow-direct"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" className={styles.arrowdirect} />
                </marker>
                <marker
                  id="cm-arrow-client"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" className={styles.arrowclient} />
                </marker>
                <marker
                  id="cm-arrow-stream"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" className={styles.arrowstream} />
                </marker>
                <marker
                  id="cm-arrow-bundle"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" className={styles.arrowbundle} />
                </marker>
              </defs>

              {layout.boundaryX !== null && (
                <g className={styles.boundarygroup}>
                  <line
                    x1={layout.boundaryX}
                    y1={18}
                    x2={layout.boundaryX}
                    y2={layout.height - 18}
                    className={styles.boundaryline}
                  />
                  <g
                    transform={`translate(${layout.boundaryX}, ${Math.min(
                      Math.max(150, layout.height * 0.45),
                      layout.height - 96
                    )}) rotate(-90)`}
                  >
                    <rect
                      x={-88}
                      y={-10}
                      width={176}
                      height={20}
                      rx={10}
                      className={styles.boundarypillbg}
                    />
                    <text x={0} y={3.5} textAnchor="middle" className={styles.boundarypilltext}>
                      SERVER → CLIENT BOUNDARY
                    </text>
                  </g>
                </g>
              )}

              {layout.edges.map((edge) => {
                const isHighlighted = hasActiveFocus && connectedSubgraph.edgeIds.has(edge.id);
                const isSearchUnrelatedEdge =
                  isSearchFiltered &&
                  !matchingNodeIdSet.has(edge.source) &&
                  !matchingNodeIdSet.has(edge.target);
                const isDimmed = hasActiveFocus ? !isHighlighted : isSearchUnrelatedEdge;
                const markerId =
                  edge.refType === 'client'
                    ? 'url(#cm-arrow-client)'
                    : edge.refType === 'stream'
                      ? 'url(#cm-arrow-stream)'
                      : edge.refType === 'bundle'
                        ? 'url(#cm-arrow-bundle)'
                        : 'url(#cm-arrow-direct)';

                return (
                  <g
                    key={edge.id}
                    className={classNames(
                      styles.edgegroup,
                      edge.refType === 'bundle' && !isHighlighted && styles.edgebundlesoft,
                      isHighlighted && styles.edgehighlighted,
                      isDimmed && styles.edgedimmed
                    )}
                  >
                    <path
                      d={edge.path}
                      className={classNames(styles.edgepath, getEdgeStrokeClass(edge.refType))}
                      markerEnd={markerId}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Interactive HTML Nodes Layer */}
            <div className={styles.nodeslayer}>
              {layout.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const isConnected = hasActiveFocus && connectedSubgraph.nodeIds.has(node.id);
                const isSearchMatch =
                  node.nodeType === 'chunk' && Boolean(matchingChunkIndices?.has(node.index));
                const isDimmed = hasActiveFocus ? !isConnected : isSearchFiltered && !isSearchMatch;
                const isActiveMatch =
                  node.nodeType === 'chunk' && activeMatchChunkIndex === node.index;
                const maxDupCount = Array.isArray(node.duplicateProps)
                  ? node.duplicateProps.reduce((max, item) => Math.max(max, item.count || 0), 0)
                  : 0;
                const heatPercent =
                  node.nodeType === 'chunk'
                    ? Math.max(8, Math.min(100, Math.round(node.percentage * 2.2)))
                    : 0;
                const durationLabel =
                  node.nodeType === 'bundle' ? formatDurationShort(node.duration) : null;

                if (node.nodeType === 'bundle') {
                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-node-id={node.id}
                      data-node-kind="bundle"
                      data-dimmed={isDimmed ? 'true' : undefined}
                      aria-pressed={isSelected}
                      className={classNames(
                        styles.node,
                        styles.bundlenode,
                        isSelected && styles.nodeselected,
                        isConnected && !isSelected && styles.nodeconnected,
                        isDimmed && styles.nodedimmed
                      )}
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.width}px`,
                        height: `${node.height}px`,
                      }}
                      onClick={() => handleNodeClick(node)}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() =>
                        setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                      }
                      title={`${node.pathname}${node.ownBytes > 0 ? ` · ${formatSize(node.ownBytes)}` : ''}`}
                    >
                      <span className={styles.jsbadge}>JS</span>
                      <span className={styles.bundlebody}>
                        <span className={styles.bundletitle}>{node.shortName}</span>
                        <span className={styles.bundlemeta}>
                          {node.ownBytes > 0 ? formatSize(node.ownBytes) : 'Declared in Flight'}
                          {durationLabel ? ` · ${durationLabel}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={node.id}
                    type="button"
                    data-node-id={node.id}
                    data-node-kind={node.kind}
                    data-chunk-key={node.key}
                    data-dimmed={isDimmed ? 'true' : undefined}
                    aria-pressed={isSelected}
                    className={classNames(
                      styles.node,
                      node.kind === 'client' && styles.nodeclient,
                      (node.kind === 'stream' || node.kind === 'suspense') && styles.nodestream,
                      node.severity === 'critical' && styles.nodecritical,
                      isSelected && styles.nodeselected,
                      isConnected && !isSelected && styles.nodeconnected,
                      isDimmed && styles.nodedimmed,
                      isSearchMatch && styles.nodematch,
                      isActiveMatch && styles.nodeactivematch
                    )}
                    style={{
                      left: `${node.x}px`,
                      top: `${node.y}px`,
                      width: `${node.width}px`,
                      height: `${node.height}px`,
                    }}
                    onClick={() => handleNodeClick(node)}
                    onDoubleClick={() => handleNodeDoubleClick(node)}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() =>
                      setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                    }
                    title={`Chunk #${node.key} (${node.roleLabel || node.chunkType}) · ${formatSize(node.ownBytes)} — Click to inspect, double-click for Raw JSON`}
                  >
                    <span className={styles.nodetop}>
                      <span className={styles.nodeid}>
                        #{node.key} · {node.roleLabel || node.chunkType}
                      </span>
                      <span className={styles.nodebadges}>
                        {isSearchMatch && <span className={styles.matchpill}>MATCH</span>}
                        {maxDupCount >= 2 && (
                          <span
                            className={styles.duppill}
                            title={`Duplicated prop serialized ${maxDupCount}× (~${formatSize(node.duplicateWastedBytes)} wasted)`}
                          >
                            DUP ×{maxDupCount}
                          </span>
                        )}
                        {node.severity === 'critical' && (
                          <span className={styles.criticalpill}>HEAVY</span>
                        )}
                        {node.crossesClientBoundary && node.severity !== 'critical' && (
                          <span
                            className={styles.boundarytag}
                            title="Serialized across $L client boundary"
                          >
                            → Client
                          </span>
                        )}
                      </span>
                    </span>

                    <span className={styles.nodetitle}>{node.title}</span>

                    {node.kind === 'client' && node.propsSignature && (
                      <span className={styles.nodesubtitle}>{node.propsSignature}</span>
                    )}

                    <span className={styles.nodefooter}>
                      <span className={styles.nodesize}>
                        {node.kind === 'client' && node.propsBytes > 0
                          ? `${formatSize(node.propsBytes)} props`
                          : formatSize(node.ownBytes)}
                        {node.kind === 'client' && node.bundleBytes > 0
                          ? ` + ${formatSize(node.bundleBytes)} JS`
                          : node.kind === 'client' && node.bundleCount > 0
                            ? ` · ${node.bundleCount} JS`
                            : node.percentage >= 5
                              ? ` (${node.percentage}%)`
                              : ''}
                      </span>
                      <span className={styles.heattrack} aria-hidden="true">
                        <span
                          className={classNames(styles.heatfill, getHeatToneClass(node.severity))}
                          style={{ width: `${heatPercent}%` }}
                        />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* SVG Layer 2 (Above cards): Edge labels rendered ONLY on the active hovered/selected path */}
            {hasActiveFocus && (
              <svg
                className={styles.svglabelslayer}
                width={layout.width}
                height={layout.height}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                aria-hidden="true"
              >
                {layout.edges.map((edge) => {
                  if (edge.refType === 'bundle' || !connectedSubgraph.edgeIds.has(edge.id)) {
                    return null;
                  }
                  const labelText = edge.displayLabel || edge.refLabel;
                  if (!labelText) return null;
                  const pillW = Math.max(44, labelText.length * 6.4 + 14);
                  return (
                    <g
                      key={`lbl-${edge.id}`}
                      transform={`translate(${edge.labelX}, ${edge.labelY})`}
                    >
                      <rect
                        x={-pillW / 2}
                        y={-9.5}
                        width={pillW}
                        height={19}
                        rx={9.5}
                        className={classNames(styles.edgelabelbg, getEdgeLabelClass(edge.refType))}
                      />
                      <text x={0} y={3.5} textAnchor="middle" className={styles.edgelabeltext}>
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        )}

        {/* Built-in Slide-Over Node Inspector Drawer */}
        {selectedNode && (
          <aside
            className={styles.nodedrawer}
            data-map-drawer="true"
            aria-label={`Details for ${selectedNode.title}`}
          >
            <ChunkNodeInspector
              graph={graph}
              node={selectedNode}
              isIsolated={isolatedNodeId === selectedNode.id}
              onClearSelection={() => onSelectNode?.(null)}
              onSelectNode={handleSelectNeighborInDrawer}
              onToggleIsolate={onToggleIsolateNode}
              onJumpToJson={onJumpToJson}
            />
          </aside>
        )}

        {/* Bottom-Left Zoom Controls & Plain-Language Legend */}
        <div className={styles.bottomleft} data-map-interactive="true">
          <div className={styles.zoombar} role="group" aria-label="Map zoom controls">
            <button
              type="button"
              className={styles.zoombtn}
              onClick={() => handleZoomBy(-ZOOM_STEP)}
              aria-label="Zoom out"
              title="Zoom out (-)"
            >
              −
            </button>
            <span className={styles.zoomvalue} data-testid="chunk-map-zoom">
              {Math.round(transform.scale * 100)}%
            </span>
            <button
              type="button"
              className={styles.zoombtn}
              onClick={() => handleZoomBy(ZOOM_STEP)}
              aria-label="Zoom in"
              title="Zoom in (+)"
            >
              +
            </button>
            <button
              type="button"
              className={styles.fitbtn}
              onClick={() => fitToView()}
              title="Fit graph to view (0)"
            >
              Fit
            </button>
          </div>

          <div className={styles.legend} aria-label="Edge legend">
            <span className={styles.legenditem}>
              <span className={classNames(styles.legendswatch, styles.legenddirect)} />
              <span>Server ref</span>
            </span>
            <span className={styles.legenditem}>
              <span className={classNames(styles.legendswatch, styles.legendclient)} />
              <span>Props to Client ($L)</span>
            </span>
            <span className={styles.legenditem}>
              <span className={classNames(styles.legendswatch, styles.legendstream)} />
              <span>Async Stream ($@)</span>
            </span>
            {showBundles && counts.bundles > 0 && (
              <span className={styles.legenditem}>
                <span className={classNames(styles.legendswatch, styles.legendbundle)} />
                <span>Browser JS</span>
              </span>
            )}
          </div>
        </div>

        {/* Bottom-Right Interactive Minimap */}
        {showMinimap && (
          <div
            className={styles.minimap}
            data-map-interactive="true"
            data-testid="chunk-map-minimap"
            role="button"
            tabIndex={0}
            aria-label="Chunk map minimap — click to pan"
            onClick={handleMinimapClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fitToView();
              }
            }}
          >
            <svg width={MINIMAP_WIDTH} height={MINIMAP_HEIGHT} aria-hidden="true">
              {layout.edges.map((edge) => (
                <line
                  key={`mm-e-${edge.id}`}
                  x1={edge.x1 * minimapScale + 6}
                  y1={edge.y1 * minimapScale + 6}
                  x2={edge.x2 * minimapScale + 6}
                  y2={edge.y2 * minimapScale + 6}
                  className={styles.minimapedge}
                />
              ))}
              {layout.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const isMatch =
                  node.nodeType === 'chunk' && Boolean(matchingChunkIndices?.has(node.index));
                return (
                  <rect
                    key={`mm-n-${node.id}`}
                    x={node.x * minimapScale + 6}
                    y={node.y * minimapScale + 6}
                    width={Math.max(4, node.width * minimapScale)}
                    height={Math.max(3, node.height * minimapScale)}
                    rx={1.5}
                    className={classNames(
                      styles.minimapnode,
                      node.kind === 'client' && styles.minimapnodeclient,
                      node.kind === 'bundle' && styles.minimapnodebundle,
                      node.severity === 'critical' && styles.minimapnodecritical,
                      (isSelected || isMatch) && styles.minimapnodeselected
                    )}
                  />
                );
              })}
              <rect
                x={vpRectX}
                y={vpRectY}
                width={vpRectW}
                height={vpRectH}
                rx={2}
                className={styles.minimapviewport}
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChunkMap;
