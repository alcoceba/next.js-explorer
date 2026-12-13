import { render } from '@testing-library/react';
import BookOpenIcon from './BookOpenIcon';
import BrandLogo from './BrandLogo';
import CheckIcon from './CheckIcon';
import ChevronDownIcon from './ChevronDownIcon';
import CollapseIcon from './CollapseIcon';
import CopyIcon from './CopyIcon';
import DownloadIcon from './DownloadIcon';
import ExpandIcon from './ExpandIcon';
import ExternalLinkIcon from './ExternalLinkIcon';
import FilterIcon from './FilterIcon';
import GitHubIcon from './GitHubIcon';
import HelpCircleIcon from './HelpCircleIcon';
import InfoIcon from './InfoIcon';
import MoonIcon from './MoonIcon';
import PaletteIcon from './PaletteIcon';
import PanelRightIcon from './PanelRightIcon';
import PinIcon from './PinIcon';
import RefreshIcon from './RefreshIcon';
import RegexIcon from './RegexIcon';
import SearchIcon from './SearchIcon';
import SizesIcon from './SizesIcon';
import SortIcon from './SortIcon';
import SparklesIcon from './SparklesIcon';
import SunIcon from './SunIcon';
import ToolsIcon from './ToolsIcon';

const uiIcons = [
  ['BookOpenIcon', BookOpenIcon],
  ['CheckIcon', CheckIcon],
  ['ChevronDownIcon', ChevronDownIcon],
  ['CollapseIcon', CollapseIcon],
  ['CopyIcon', CopyIcon],
  ['DownloadIcon', DownloadIcon],
  ['ExpandIcon', ExpandIcon],
  ['ExternalLinkIcon', ExternalLinkIcon],
  ['FilterIcon', FilterIcon],
  ['GitHubIcon', GitHubIcon],
  ['HelpCircleIcon', HelpCircleIcon],
  ['InfoIcon', InfoIcon],
  ['MoonIcon', MoonIcon],
  ['PaletteIcon', PaletteIcon],
  ['PanelRightIcon', PanelRightIcon],
  ['PinIcon', PinIcon],
  ['RefreshIcon', RefreshIcon],
  ['RegexIcon', RegexIcon],
  ['SearchIcon', SearchIcon],
  ['SizesIcon', SizesIcon],
  ['SortIcon', SortIcon],
  ['SparklesIcon', SparklesIcon],
  ['SunIcon', SunIcon],
  ['ToolsIcon', ToolsIcon],
];

describe('UI Icon System', () => {
  test.each(uiIcons)(
    '%s renders normalized 18x18 SVG with aria-hidden and prop overrides',
    (_, Icon) => {
      const { container, rerender } = render(<Icon />);
      const svg = container.querySelector('svg');

      expect(svg).toHaveAttribute('width', '18');
      expect(svg).toHaveAttribute('height', '18');
      expect(svg).toHaveAttribute('viewBox', '0 0 18 18');
      expect(svg).toHaveAttribute('fill', 'none');
      expect(svg).toHaveAttribute('aria-hidden', 'true');

      rerender(<Icon width="24" height="24" aria-label="Custom icon" aria-hidden="false" />);
      expect(svg).toHaveAttribute('width', '24');
      expect(svg).toHaveAttribute('height', '24');
      expect(svg).toHaveAttribute('aria-label', 'Custom icon');
    }
  );

  it('PinIcon toggles fill with filled prop', () => {
    const { container, rerender } = render(<PinIcon />);
    expect(container.querySelector('path')).toHaveAttribute('fill', 'none');

    rerender(<PinIcon filled />);
    expect(container.querySelector('path')).toHaveAttribute('fill', 'currentColor');
  });

  it('BrandLogo renders 24x24 viewBox with default 19x19 dimensions', () => {
    const { container, rerender } = render(<BrandLogo />);
    const svg = container.querySelector('svg');

    expect(svg).toHaveAttribute('width', '19');
    expect(svg).toHaveAttribute('height', '19');
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('aria-hidden', 'true');

    rerender(<BrandLogo width="32" height="32" />);
    expect(svg).toHaveAttribute('width', '32');
    expect(svg).toHaveAttribute('height', '32');
  });
});
