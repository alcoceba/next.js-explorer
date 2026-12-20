import BookOpenIcon from './BookOpenIcon';
import BrandLogo from './BrandLogo';
import CheckIcon from './CheckIcon';
import ChevronDownIcon from './ChevronDownIcon';
import CollapseIcon from './CollapseIcon';
import CopyIcon from './CopyIcon';
import DownloadIcon from './DownloadIcon';
import ExpandIcon from './ExpandIcon';
import ExternalLinkIcon from './ExternalLinkIcon';
import FeedbackIcon from './FeedbackIcon';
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

const icons = [
  { name: 'BookOpenIcon', component: BookOpenIcon, description: 'Documentation / guide' },
  { name: 'BrandLogo', component: BrandLogo, description: 'Next.js Explorer rocket brand mark' },
  { name: 'CheckIcon', component: CheckIcon, description: 'Selected / confirmed state' },
  { name: 'ChevronDownIcon', component: ChevronDownIcon, description: 'Dropdown chevron' },
  { name: 'CollapseIcon', component: CollapseIcon, description: 'Collapse tree nodes' },
  { name: 'CopyIcon', component: CopyIcon, description: 'Copy to clipboard' },
  { name: 'DownloadIcon', component: DownloadIcon, description: 'Export / download JSON' },
  { name: 'ExpandIcon', component: ExpandIcon, description: 'Expand tree nodes' },
  { name: 'ExternalLinkIcon', component: ExternalLinkIcon, description: 'Open external link' },
  { name: 'FeedbackIcon', component: FeedbackIcon, description: 'Anonymous feedback' },
  { name: 'FilterIcon', component: FilterIcon, description: 'Filter tree to matches only' },
  { name: 'GitHubIcon', component: GitHubIcon, description: 'GitHub link' },
  { name: 'HelpCircleIcon', component: HelpCircleIcon, description: 'Help / shortcuts' },
  { name: 'InfoIcon', component: InfoIcon, description: 'Information' },
  { name: 'MoonIcon', component: MoonIcon, description: 'Dark mode' },
  { name: 'PaletteIcon', component: PaletteIcon, description: 'Theme / appearance' },
  { name: 'PanelRightIcon', component: PanelRightIcon, description: 'Inspector drawer panel' },
  { name: 'PinIcon', component: PinIcon, description: 'Pin action to toolbar' },
  { name: 'RefreshIcon', component: RefreshIcon, description: 'Refresh page data' },
  { name: 'RegexIcon', component: RegexIcon, description: 'Regular expression search' },
  { name: 'SearchIcon', component: SearchIcon, description: 'Search' },
  { name: 'SizesIcon', component: SizesIcon, description: 'Show sizes' },
  { name: 'SortIcon', component: SortIcon, description: 'Sort options' },
  { name: 'SparklesIcon', component: SparklesIcon, description: 'Insights / highlights' },
  { name: 'SunIcon', component: SunIcon, description: 'Light mode' },
  { name: 'ToolsIcon', component: ToolsIcon, description: 'Tools menu' },
];

export default {
  title: 'Icons/Gallery',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Complete icon gallery showing all available icons in the application.',
      },
    },
  },
  tags: ['autodocs'],
};

const galleryStyles = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
  gap: '2rem',
  padding: '2rem',
  backgroundColor: 'var(--color-bg-primary)',
  minHeight: '100vh',
};

const iconCardStyles = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '1rem',
  padding: '1.5rem',
  backgroundColor: 'var(--color-bg-secondary)',
  borderRadius: '8px',
  border: '1px solid var(--color-border)',
};

const iconContainerStyles = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '60px',
  height: '60px',
  backgroundColor: 'var(--color-bg-tertiary)',
  borderRadius: '4px',
};

const nameStyles = {
  fontSize: '14px',
  fontWeight: 'bold',
  color: 'var(--color-text)',
  textAlign: 'center',
};

const descriptionStyles = {
  fontSize: '12px',
  color: 'var(--color-text)',
  opacity: 0.7,
  textAlign: 'center',
};

export const AllIcons = {
  render: () => (
    <div style={galleryStyles}>
      {icons.map(({ name, component: IconComponent, description }) => (
        <div key={name} style={iconCardStyles}>
          <div style={iconContainerStyles}>
            <IconComponent width="36" height="36" />
          </div>
          <div style={nameStyles}>{name}</div>
          <div style={descriptionStyles}>{description}</div>
        </div>
      ))}
    </div>
  ),
};

export const Sizes = {
  render: () => (
    <div style={{ padding: '2rem', backgroundColor: 'var(--color-bg-primary)' }}>
      <h3 style={{ color: 'var(--color-text)', marginBottom: '2rem' }}>Icon Sizes</h3>
      <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
        {[18, 24, 32].map((size) => (
          <div key={size} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ color: 'var(--color-text)' }}>
              {size}x{size}px
            </h4>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <div style={iconContainerStyles}>
                <SearchIcon width={String(size)} height={String(size)} />
              </div>
              <div style={iconContainerStyles}>
                <ExpandIcon width={String(size)} height={String(size)} />
              </div>
              <div style={iconContainerStyles}>
                <CopyIcon width={String(size)} height={String(size)} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  ),
};
