import { formatSize } from './object';

const DEFAULT_THEME_COLORS = {
  bg: '#0d1117',
  surface: '#161b22',
  surfaceAlt: '#1c2128',
  border: '#30363d',
  borderStrong: '#484f58',
  text: '#e6edf3',
  textMuted: '#8b949e',
  accent: '#f59e0b',
  info: '#38bdf8',
  primary: '#34d399',
  danger: '#f87171',
  warn: '#fbbf24',
};

const CSS_VAR_MAP = {
  bg: '--color-bg-editor',
  surface: '--color-bg-secondary',
  surfaceAlt: '--color-bg-tertiary',
  border: '--color-border',
  borderStrong: '--color-border-strong',
  text: '--color-text',
  textMuted: '--color-text-muted',
  accent: '--color-accent',
  info: '--color-info',
  primary: '--color-primary',
  danger: '--color-critical',
  warn: '--color-warn',
};

const FONT_SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export const escapeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const sanitizeMermaidLabel = (value) =>
  String(value ?? '')
    .replace(/<([^<>]+?)\s*\/>/g, '$1')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ') // eslint-disable-line no-control-regex
    .replace(/%%/g, '%')
    .replace(/\|/g, '/')
    .replace(/"/g, "'")
    .replace(/[[\]<>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const sanitizeMermaidId = (id) => String(id ?? 'node').replace(/[^a-zA-Z0-9_]/g, '_');

const truncateText = (value, maxChars) => {
  const str = String(value ?? '');
  if (str.length <= maxChars) return str;
  return `${str.slice(0, Math.max(1, maxChars - 1))}…`;
};

const resolveNodeSizeLabel = (node) => {
  if (node.nodeType === 'bundle') {
    return node.ownBytes > 0 ? formatSize(node.ownBytes) : 'JS';
  }
  if (node.kind === 'client' && node.propsBytes > 0) {
    return `${formatSize(node.propsBytes)} props`;
  }
  return formatSize(node.ownBytes || 0);
};

export function resolveExportThemeColors(rootEl = null) {
  const resolved = { ...DEFAULT_THEME_COLORS };
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return resolved;
  }

  const target =
    rootEl || (typeof document !== 'undefined' ? document.documentElement || document.body : null);
  if (!target) return resolved;

  try {
    const style = window.getComputedStyle(target);
    Object.entries(CSS_VAR_MAP).forEach(([key, cssVar]) => {
      const val = style.getPropertyValue(cssVar)?.trim();
      if (val && !val.includes('var(--')) {
        resolved[key] = val;
      }
    });
  } catch {
    return resolved;
  }

  return resolved;
}

export function exportChunkMapToMermaid(layout, graph) {
  const nodes = Array.isArray(layout?.nodes) ? layout.nodes : [];
  const edges = Array.isArray(layout?.edges) ? layout.edges : [];
  const sections = Array.isArray(layout?.sections) ? layout.sections : [];
  const columns = Array.isArray(layout?.columns) ? layout.columns : [];

  const lines = ['flowchart LR'];
  if (graph?.totalPayloadBytes > 0) {
    lines.push(`  %% Next.js Explorer Chunk Map (${formatSize(graph.totalPayloadBytes)} RSC)`);
  }

  const roleByColumnIndex = new Map();
  columns.forEach((col) => roleByColumnIndex.set(col.index, col.role));

  const nodesByRole = new Map();
  nodes.forEach((node) => {
    const role = roleByColumnIndex.get(node.columnIndex) || 'server';
    if (!nodesByRole.has(role)) nodesByRole.set(role, []);
    nodesByRole.get(role).push(node);
  });

  const emittedNodeIds = new Set();
  const formatNodeLine = (node) => {
    const mId = sanitizeMermaidId(node.id);
    const prefix = node.nodeType === 'bundle' ? 'JS' : `#${node.key}`;
    const rawTitle = node.nodeType === 'bundle' ? node.shortName : node.title;
    const label = sanitizeMermaidLabel(`${prefix} ${rawTitle} (${resolveNodeSizeLabel(node)})`);
    return `    ${mId}["${label}"]`;
  };

  sections.forEach((section) => {
    const groupNodes = nodesByRole.get(section.role) || [];
    if (groupNodes.length === 0) return;
    const subId = sanitizeMermaidId(section.id || `section_${section.role}`);
    const subTitle = sanitizeMermaidLabel(`${section.step}. ${section.title}`);
    lines.push(`  subgraph ${subId}["${subTitle}"]`);
    groupNodes.forEach((node) => {
      lines.push(formatNodeLine(node));
      emittedNodeIds.add(node.id);
    });
    lines.push('  end');
  });

  nodes.forEach((node) => {
    if (!emittedNodeIds.has(node.id)) {
      lines.push(formatNodeLine(node).trimStart().replace(/^/, '  '));
    }
  });

  edges.forEach((edge) => {
    const src = sanitizeMermaidId(edge.source);
    const tgt = sanitizeMermaidId(edge.target);
    const arrow = edge.refType === 'client' ? '==>' : edge.refType === 'stream' ? '-.->' : '-->';
    const rawLabel = edge.displayLabel || edge.refLabel || '';
    const cleanLabel = sanitizeMermaidLabel(rawLabel);
    if (cleanLabel) {
      lines.push(`  ${src} ${arrow}|"${cleanLabel}"| ${tgt}`);
    } else {
      lines.push(`  ${src} ${arrow} ${tgt}`);
    }
  });

  return `${lines.join('\n')}\n`;
}

const getSectionAccent = (tone, colors) => {
  if (tone === 'client') return colors.accent;
  if (tone === 'bundles') return colors.primary;
  if (tone === 'server') return colors.info;
  return colors.borderStrong;
};

const getEdgeColor = (refType, colors) => {
  if (refType === 'client') return colors.accent;
  if (refType === 'stream') return colors.info;
  if (refType === 'bundle') return colors.primary;
  return colors.textMuted;
};

export function exportChunkMapToSvg(layout, graph, themeColors = null) {
  const colors = themeColors || resolveExportThemeColors();
  const width = Math.max(640, Math.ceil(layout?.width || 640));
  const height = Math.max(320, Math.ceil(layout?.height || 320));
  const sections = Array.isArray(layout?.sections) ? layout.sections : [];
  const nodes = Array.isArray(layout?.nodes) ? layout.nodes : [];
  const edges = Array.isArray(layout?.edges) ? layout.edges : [];

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  );
  parts.push('<defs>');
  [
    ['direct', colors.textMuted],
    ['client', colors.accent],
    ['stream', colors.info],
    ['bundle', colors.primary],
  ].forEach(([type, fill]) => {
    parts.push(
      `<marker id="exp-arrow-${type}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${escapeXml(fill)}" /></marker>`
    );
  });
  parts.push('</defs>');

  parts.push(
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(colors.bg)}" />`
  );

  // Swimlane sections
  sections.forEach((section) => {
    const stroke = getSectionAccent(section.tone, colors);
    const metaText =
      section.totalBytes > 0
        ? `${section.count} · ${formatSize(section.totalBytes)}${section.bytesSuffix ? ` ${section.bytesSuffix}` : ''}`
        : String(section.count);

    parts.push(
      `<g>`,
      `<rect x="${section.x}" y="${section.y}" width="${section.width}" height="${section.height}" rx="10" fill="${escapeXml(colors.surface)}" stroke="${escapeXml(stroke)}" stroke-opacity="0.45" stroke-width="1" />`,
      `<rect x="${section.x}" y="${section.y}" width="${section.width}" height="44" rx="10" fill="${escapeXml(colors.surfaceAlt)}" />`,
      `<rect x="${section.x + 12}" y="${section.y + 11}" width="22" height="22" rx="6" fill="${escapeXml(colors.bg)}" stroke="${escapeXml(stroke)}" stroke-width="1" />`,
      `<text x="${section.x + 23}" y="${section.y + 26}" text-anchor="middle" fill="${escapeXml(stroke)}" font-family="${FONT_MONO}" font-size="11" font-weight="700">${escapeXml(section.step)}</text>`,
      `<text x="${section.x + 42}" y="${section.y + 21}" fill="${escapeXml(colors.text)}" font-family="${FONT_SANS}" font-size="12" font-weight="700">${escapeXml(section.title)}</text>`,
      `<text x="${section.x + 42}" y="${section.y + 35}" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_SANS}" font-size="10">${escapeXml(section.subtitle)}</text>`,
      `<text x="${section.x + section.width - 12}" y="${section.y + 26}" text-anchor="end" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_MONO}" font-size="10">${escapeXml(metaText)}</text>`,
      `</g>`
    );
  });

  // Server -> Client boundary line
  if (layout?.boundaryX !== null && layout?.boundaryX !== undefined) {
    parts.push(
      `<line x1="${layout.boundaryX}" y1="18" x2="${layout.boundaryX}" y2="${height - 18}" stroke="${escapeXml(colors.accent)}" stroke-width="1.5" stroke-dasharray="6 4" stroke-opacity="0.7" />`
    );
  }

  // Edges
  edges.forEach((edge) => {
    const stroke = getEdgeColor(edge.refType, colors);
    const dash = edge.refType === 'stream' ? ' stroke-dasharray="5 4"' : '';
    const strokeWidth = edge.refType === 'client' ? '2' : '1.4';
    const markerType = ['client', 'stream', 'bundle'].includes(edge.refType)
      ? edge.refType
      : 'direct';
    parts.push(
      `<path d="${escapeXml(edge.path)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${strokeWidth}" stroke-opacity="0.8"${dash} marker-end="url(#exp-arrow-${markerType})" />`
    );
  });

  // Nodes
  nodes.forEach((node) => {
    if (node.nodeType === 'bundle') {
      parts.push(
        `<g>`,
        `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="8" fill="${escapeXml(colors.surfaceAlt)}" stroke="${escapeXml(colors.primary)}" stroke-opacity="0.55" stroke-width="1" />`,
        `<text x="${node.x + 12}" y="${node.y + 24}" fill="${escapeXml(colors.primary)}" font-family="${FONT_MONO}" font-size="10" font-weight="700">JS</text>`,
        `<text x="${node.x + 34}" y="${node.y + 24}" fill="${escapeXml(colors.text)}" font-family="${FONT_SANS}" font-size="11.5" font-weight="600">${escapeXml(truncateText(node.shortName, 22))}</text>`,
        `<text x="${node.x + 34}" y="${node.y + 41}" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_MONO}" font-size="10">${escapeXml(resolveNodeSizeLabel(node))}</text>`,
        `</g>`
      );
      return;
    }

    const borderColor =
      node.severity === 'critical'
        ? colors.danger
        : node.kind === 'client'
          ? colors.accent
          : node.kind === 'stream' || node.kind === 'suspense'
            ? colors.info
            : colors.borderStrong;
    const headerLabel = `#${node.key} · ${node.roleLabel || node.chunkType}`;
    const maxDupCount = Array.isArray(node.duplicateProps)
      ? node.duplicateProps.reduce((max, item) => Math.max(max, item.count || 0), 0)
      : 0;

    parts.push(
      `<g>`,
      `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="9" fill="${escapeXml(colors.surfaceAlt)}" stroke="${escapeXml(borderColor)}" stroke-width="1.2" />`,
      `<text x="${node.x + 12}" y="${node.y + 21}" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_MONO}" font-size="10">${escapeXml(truncateText(headerLabel, 24))}</text>`,
      `<text x="${node.x + 12}" y="${node.y + 44}" fill="${escapeXml(colors.text)}" font-family="${FONT_SANS}" font-size="12.5" font-weight="700">${escapeXml(truncateText(node.title, 26))}</text>`,
      `<text x="${node.x + 12}" y="${node.y + node.height - 14}" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_MONO}" font-size="10.5">${escapeXml(resolveNodeSizeLabel(node))}</text>`
    );

    if (maxDupCount >= 2) {
      const badgeText = `DUP ×${maxDupCount}`;
      parts.push(
        `<rect x="${node.x + node.width - 66}" y="${node.y + 9}" width="56" height="16" rx="8" fill="${escapeXml(colors.warn)}" fill-opacity="0.2" stroke="${escapeXml(colors.warn)}" stroke-width="1" />`,
        `<text x="${node.x + node.width - 38}" y="${node.y + 20}" text-anchor="middle" fill="${escapeXml(colors.warn)}" font-family="${FONT_MONO}" font-size="9" font-weight="700">${escapeXml(badgeText)}</text>`
      );
    }

    parts.push(`</g>`);
  });

  if (graph?.totalPayloadBytes > 0) {
    parts.push(
      `<text x="${width - 14}" y="${height - 8}" text-anchor="end" fill="${escapeXml(colors.textMuted)}" font-family="${FONT_MONO}" font-size="9.5">Next.js Explorer · ${escapeXml(formatSize(graph.totalPayloadBytes))} RSC</text>`
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

const triggerBlobDownload = (blob, filename) => {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function downloadSvgFile(svgString, filename = 'nextjs-chunk-map.svg') {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

export function downloadPngFromSvg(
  svgString,
  width,
  height,
  filename = 'nextjs-chunk-map.png',
  scale = 2
) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(false);
      return;
    }

    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(false);
          return;
        }
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);

        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((pngBlob) => {
            if (pngBlob) {
              triggerBlobDownload(pngBlob, filename);
              resolve(true);
            } else {
              resolve(false);
            }
          }, 'image/png');
        } else {
          resolve(false);
        }
      } catch {
        URL.revokeObjectURL(url);
        resolve(false);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };

    img.src = url;
  });
}
