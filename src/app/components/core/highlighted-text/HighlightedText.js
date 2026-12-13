import PropTypes from 'prop-types';
import React, { memo, useMemo } from 'react';
import { compileSearchRegex } from '../flat-tree/utils';

function HighlightedText({ text, search, useRegex = false }) {
  const result = useMemo(() => {
    if (!search || !text) return text;

    if (useRegex) {
      const { regex } = compileSearchRegex(search, { global: true });
      if (!regex) return text;

      const parts = [];
      let lastIndex = 0;
      let keyCounter = 0;
      let match;

      while ((match = regex.exec(text)) !== null) {
        // Guard against zero-length matches (^, $, .*, a*) to prevent infinite loops or empty <mark> tags
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          if (regex.lastIndex > text.length) break;
          continue;
        }

        if (match.index > lastIndex) {
          parts.push(text.slice(lastIndex, match.index));
        }
        parts.push(<mark key={keyCounter++}>{match[0]}</mark>);
        lastIndex = match.index + match[0].length;
      }

      if (parts.length === 0) return text;

      if (lastIndex < text.length) {
        parts.push(text.slice(lastIndex));
      }

      return parts;
    }

    const textLower = text.toLowerCase();
    const searchLower = search.toLowerCase();

    const firstIndex = textLower.indexOf(searchLower);
    if (firstIndex === -1) return text;

    const parts = [];
    let lastIndex = 0;
    let index = firstIndex;
    const searchLen = search.length;
    let keyCounter = 0;

    while (index !== -1) {
      if (index > lastIndex) {
        parts.push(text.slice(lastIndex, index));
      }
      parts.push(<mark key={keyCounter++}>{text.slice(index, index + searchLen)}</mark>);
      lastIndex = index + searchLen;
      index = textLower.indexOf(searchLower, lastIndex);
    }

    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }

    return parts;
  }, [text, search, useRegex]);

  return result;
}

HighlightedText.displayName = 'HighlightedText';

HighlightedText.propTypes = {
  search: PropTypes.string,
  text: PropTypes.string,
  useRegex: PropTypes.bool,
};

export default memo(HighlightedText);
