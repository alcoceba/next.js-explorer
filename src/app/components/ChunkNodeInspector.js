import React from 'react';
import { classNames } from '../utils/classNames';
import { formatSize } from '../utils/object';
import * as styles from './ChunkNodeInspector.module.css';

const getBarClass = (bytes, percentage) => {
  if (bytes >= 60 * 1024 || percentage >= 55) return styles.barcritical;
  if (bytes >= 25 * 1024 || percentage >= 25) return styles.barwarn;
  return styles.barnormal;
};

const formatDuration = (ms) => {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 1) return '<1ms';
  return `${Math.round(ms)}ms`;
};

function ChunkNodeInspector({
  graph,
  node,
  isIsolated = false,
  onClearSelection,
  onSelectNode,
  onToggleIsolate,
  onJumpToJson,
}) {
  if (!node || !graph) return null;

  const isChunk = node.nodeType === 'chunk';
  const isClient = node.kind === 'client';
  const isBundle = node.nodeType === 'bundle';
  const roleLabel = node.roleLabel || (isBundle ? 'JS Bundle' : node.chunkType);

  const incomingNodes = node.incomingEdges
    .map((edge) => ({ edge, target: graph.nodeById.get(edge.source) }))
    .filter((item) => Boolean(item.target));

  const outgoingNodes = node.outgoingEdges
    .map((edge) => ({ edge, target: graph.nodeById.get(edge.target) }))
    .filter((item) => Boolean(item.target) && item.target.nodeType === 'chunk');

  const breakdownList = isClient ? node.propsBreakdown || [] : node.breakdown || [];
  const maxBundleDuration = Math.max(
    1,
    ...(node.bundles || []).map((b) => (Number.isFinite(b.duration) ? b.duration : 0))
  );

  const showBoundaryWarning =
    isChunk &&
    ((node.crossesClientBoundary && (node.severity !== 'normal' || node.percentage >= 15)) ||
      node.severity === 'critical');

  const primaryConsumer = node.clientConsumers?.[0] || null;

  return (
    <div className={styles.panel} data-testid="chunk-node-inspector">
      <div className={styles.breadcrumbbar}>
        <span className={styles.kindpill}>{roleLabel}</span>
        <button
          type="button"
          className={styles.closebtn}
          onClick={onClearSelection}
          aria-label="Close node details"
          title="Close (Esc)"
        >
          ×
        </button>
      </div>

      <div className={styles.header}>
        <div className={styles.eyebrow}>
          {isBundle ? 'Browser JS Bundle' : `Chunk #${node.key} · ${roleLabel}`}
        </div>
        <h3 className={styles.title}>{node.title}</h3>
        {isClient && node.moduleId && (
          <div className={styles.subtitle} title={node.moduleId}>
            Module: {node.moduleId}
          </div>
        )}
        {isBundle && node.pathname && (
          <div className={styles.subtitle} title={node.pathname}>
            {node.pathname}
          </div>
        )}
      </div>

      <div className={styles.actions}>
        {isChunk && node.hotspot && (
          <button
            type="button"
            className={styles.primarybtn}
            onClick={() => onJumpToJson?.(node.hotspot)}
          >
            <span className={styles.btnmono} aria-hidden="true">
              {'{}'}
            </span>
            <span>Jump to JSON</span>
          </button>
        )}
        <button
          type="button"
          className={classNames(styles.secondarybtn, isIsolated && styles.secondarybtnactive)}
          aria-pressed={isIsolated}
          onClick={() => onToggleIsolate?.(isIsolated ? null : node.id)}
        >
          {isIsolated ? 'Exit Isolation' : 'Isolate Path'}
        </button>
      </div>

      {showBoundaryWarning && (
        <div className={styles.warning} role="status">
          <span className={styles.warningicon} aria-hidden="true">
            ⚠
          </span>
          <span>
            {node.crossesClientBoundary && primaryConsumer
              ? `Oversized payload (${formatSize(node.ownBytes)}) serialized across $L${primaryConsumer.clientKey} client boundary (${primaryConsumer.clientTitle})`
              : `Heavy chunk accounts for ${node.percentage}% (${formatSize(node.ownBytes)}) of the Flight payload`}
          </span>
        </div>
      )}

      <div className={styles.metrics}>
        {isClient ? (
          <>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Props Payload</span>
              <span className={styles.metricvalue}>
                {node.propsBytes > 0 ? formatSize(node.propsBytes) : formatSize(node.ownBytes)}
              </span>
            </div>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Browser JS</span>
              <span className={styles.metricvalue}>
                {node.bundleBytes > 0
                  ? `${formatSize(node.bundleBytes)} (${node.bundleCount})`
                  : `${node.bundleCount} ${node.bundleCount === 1 ? 'file' : 'files'}`}
              </span>
            </div>
          </>
        ) : isBundle ? (
          <>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Transfer Size</span>
              <span className={styles.metricvalue}>
                {node.ownBytes > 0 ? formatSize(node.ownBytes) : 'Not recorded'}
              </span>
            </div>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Load Timing</span>
              <span className={styles.metricvalue}>
                {formatDuration(node.duration) || 'Declared'}
                {node.cacheStatus ? ` · ${node.cacheStatus}` : ''}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Own Size</span>
              <span className={styles.metricvalue}>
                {formatSize(node.ownBytes)} ({node.percentage}%)
              </span>
            </div>
            <div className={styles.metriccard}>
              <span className={styles.metriclabel}>Retained Subgraph</span>
              <span className={styles.metricvalue}>{formatSize(node.retainedBytes)}</span>
            </div>
          </>
        )}
      </div>

      {incomingNodes.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectiontitle}>
            {isBundle ? 'Imported By Client Components' : 'Used By (Upstream)'}
          </h4>
          <ul className={styles.reflist}>
            {incomingNodes.map(({ edge, target }) => (
              <li key={`in-${edge.id}`}>
                <button
                  type="button"
                  className={styles.refrow}
                  onClick={() => onSelectNode?.(target.id)}
                >
                  <span className={styles.refmain}>
                    <span className={styles.refkey}>
                      {target.nodeType === 'chunk' ? `#${target.key}` : target.shortName}
                    </span>
                    <span className={styles.reftitle}>{target.title}</span>
                  </span>
                  <span className={styles.refbadge}>
                    {edge.refLabel}
                    {edge.propName ? ` · ${edge.propName}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {outgoingNodes.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectiontitle}>Pulls In (Downstream)</h4>
          <ul className={styles.reflist}>
            {outgoingNodes.map(({ edge, target }) => (
              <li key={`out-${edge.id}`}>
                <button
                  type="button"
                  className={styles.refrow}
                  onClick={() => onSelectNode?.(target.id)}
                >
                  <span className={styles.refmain}>
                    <span className={styles.refkey}>#{target.key}</span>
                    <span className={styles.reftitle}>{target.title}</span>
                  </span>
                  <span className={styles.refbadge}>{edge.refLabel}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isClient && node.bundles.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectiontitle}>Loaded JS Chunks</h4>
          <ul className={styles.bundlelist}>
            {node.bundles.map((bundle) => {
              const durText = formatDuration(bundle.duration);
              const barPct =
                bundle.duration > 0
                  ? Math.max(12, Math.round((bundle.duration / maxBundleDuration) * 100))
                  : 20;
              return (
                <li key={bundle.id}>
                  <button
                    type="button"
                    className={styles.bundlerow}
                    onClick={() => onSelectNode?.(bundle.id)}
                  >
                    <div className={styles.bundlerowtop}>
                      <span className={styles.bundlename}>{bundle.shortName}</span>
                      <span className={styles.bundlemeta}>
                        {bundle.ownBytes > 0 ? formatSize(bundle.ownBytes) : 'declared'}
                        {durText ? ` · ${durText}` : ''}
                      </span>
                    </div>
                    <div className={styles.track} aria-hidden="true">
                      <div className={styles.bundlebar} style={{ width: `${barPct}%` }} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {isClient && node.duplicateProps?.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectiontitle}>Duplicated Props</h4>
          <ul className={styles.duplist}>
            {node.duplicateProps.map((dup) => {
              const siblings = dup.clients.filter((c) => c.nodeId !== node.id);
              return (
                <li key={dup.id} className={styles.dupcard}>
                  <div className={styles.duptop}>
                    <span className={styles.dupkey}>{dup.propKey}</span>
                    <span className={styles.dupwaste}>~{formatSize(dup.wastedBytes)} wasted</span>
                  </div>
                  <div className={styles.dupmeta}>
                    {formatSize(dup.bytes)} × {dup.count} serializations
                  </div>
                  {siblings.length > 0 && (
                    <div className={styles.dupsiblings}>
                      <span className={styles.dupsiblinglabel}>Also in:</span>
                      {siblings.map((client) => (
                        <button
                          key={client.nodeId}
                          type="button"
                          className={styles.dupsiblingbtn}
                          onClick={() => onSelectNode?.(client.nodeId)}
                        >
                          {client.title}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {breakdownList.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectiontitle}>
            {isClient ? 'Serialized Props Preview' : 'Largest Payload Branches'}
          </h4>
          <ul className={styles.breakdownlist}>
            {breakdownList.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  className={styles.breakdownrow}
                  onClick={() =>
                    onJumpToJson?.({
                      ...node.hotspot,
                      label: item.label,
                      pathSegments: item.pathSegments,
                      relativeSegments: item.relativeSegments || [],
                    })
                  }
                  title={`Jump to ${item.label} in Raw Flight JSON`}
                >
                  <div className={styles.breakdowntop}>
                    <span className={styles.breakdownkey}>{item.label}</span>
                    <span className={styles.breakdownmeta}>
                      <span>{formatSize(item.bytes)}</span>
                      <span className={styles.breakdownpct}>{item.percentage}%</span>
                    </span>
                  </div>
                  <div className={styles.breakdownbottom}>
                    <span className={styles.breakdownpreview}>{item.preview}</span>
                    <span className={styles.breakdowntrack} aria-hidden="true">
                      <span
                        className={classNames(
                          styles.breakdownfill,
                          getBarClass(item.bytes, item.percentage)
                        )}
                        style={{ width: `${Math.max(6, item.percentage)}%` }}
                      />
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default ChunkNodeInspector;
