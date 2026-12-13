import FlatTree from './FlatTree';

export default {
  title: 'Core/FlatTree',
  component: FlatTree,
  tags: ['autodocs'],
  argTypes: {
    data: {
      control: 'object',
      description: 'Data object to display as a tree',
    },
    search: {
      control: 'text',
      description: 'Search query string',
    },
    searchType: {
      control: 'select',
      options: ['keys', 'values', 'both'],
      description: 'Type of search to perform',
    },
    filterMatches: {
      control: 'boolean',
      description: 'When true, hide non-matching branches; when false, highlight in full tree',
    },
    expandedPaths: {
      control: false,
      description: 'Set of expanded paths',
    },
    onTogglePath: {
      action: 'toggled',
      description: 'Toggle expansion handler',
    },
    showSizes: {
      control: 'boolean',
      description: 'Show object/string sizes',
    },
    onCopy: {
      action: 'copied',
      description: 'Copy value handler',
    },
    onCopyPath: {
      action: 'copiedPath',
      description: 'Copy JSONPath handler',
    },
    copyableTypes: {
      control: 'object',
      description: 'Value types that display the Copy value button',
    },
    rowHeight: {
      control: 'number',
      description: 'Fixed row height in pixels used for virtualization',
    },
    overscan: {
      control: 'number',
      description: 'Extra rows rendered above and below the visible viewport',
    },
    activeMatchIndex: {
      control: 'number',
      description: 'Zero-based index of the currently focused search match',
    },
    sortMode: {
      control: 'select',
      options: ['original', 'size', 'alpha'],
      description: 'Display sort order for object keys (arrays always preserve index order)',
    },
  },
  decorators: [
    (Story) => (
      <div style={{ height: '320px' }}>
        <Story />
      </div>
    ),
  ],
};

const sampleData = {
  user: {
    id: 1,
    name: 'John Doe',
    email: 'john@example.com',
    address: {
      street: '123 Main St',
      city: 'New York',
      zip: '10001',
    },
    tags: ['admin', 'user', 'verified'],
  },
  settings: {
    theme: 'dark',
    notifications: true,
    language: 'en',
  },
};

const complexData = {
  response: {
    status: 200,
    data: {
      items: [
        { id: 1, name: 'Item 1', active: true },
        { id: 2, name: 'Item 2', active: false },
        { id: 3, name: 'Item 3', active: true },
      ],
      total: 3,
      page: 1,
    },
    meta: {
      timestamp: '2024-01-25T10:30:00Z',
      version: '1.0',
      requestId: 'abc123def456',
    },
  },
};

export const Default = {
  args: {
    data: sampleData,
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(),
  },
};

export const WithExpandedPaths = {
  args: {
    data: sampleData,
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(['user', 'user.address']),
  },
};

export const WithSizes = {
  args: {
    data: sampleData,
    search: '',
    searchType: 'both',
    showSizes: true,
    expandedPaths: new Set(['user']),
  },
};

export const SearchResults = {
  args: {
    data: sampleData,
    search: 'john',
    searchType: 'values',
    showSizes: false,
    expandedPaths: new Set(['user']),
  },
};

export const ComplexData = {
  args: {
    data: complexData,
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(['response', 'response.data', 'response.data.items']),
  },
};

export const SearchInKeys = {
  args: {
    data: sampleData,
    search: 'address',
    searchType: 'keys',
    showSizes: false,
    expandedPaths: new Set(['user']),
  },
};

export const EmptyData = {
  args: {
    data: {},
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(),
  },
};

const largeDataset = {
  catalog: Array.from({ length: 1000 }, (_, i) => ({
    id: i + 1,
    sku: `SKU-${i + 1}`,
    active: i % 2 === 0,
  })),
};

export const LargeVirtualized = {
  args: {
    data: largeDataset,
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(['catalog']),
    rowHeight: 22,
    overscan: 15,
  },
};

export const SearchAutoExpandAndActiveMatch = {
  args: {
    data: sampleData,
    search: 'john',
    searchType: 'both',
    filterMatches: false,
    showSizes: false,
    expandedPaths: new Set(),
    activeMatchIndex: 1,
  },
};

export const SearchFilteredMode = {
  args: {
    data: sampleData,
    search: 'john',
    searchType: 'both',
    filterMatches: true,
    showSizes: false,
    expandedPaths: new Set(),
    activeMatchIndex: 0,
  },
};

const getStorySize = (value) => new TextEncoder().encode(JSON.stringify(value) ?? '').length;

export const SortedBySize = {
  args: {
    data: sampleData,
    search: '',
    searchType: 'both',
    showSizes: true,
    sortMode: 'size',
    getSize: getStorySize,
    expandedPaths: new Set(['user']),
  },
};

export const SortedAlphabetically = {
  args: {
    data: sampleData,
    search: '',
    searchType: 'both',
    showSizes: false,
    sortMode: 'alpha',
    getSize: getStorySize,
    expandedPaths: new Set(['user']),
  },
};

export const ReadabilityAndLinks = {
  args: {
    data: {
      pageProps: {
        docs: 'https://nextjs.org/docs/app',
        asset: 'https://cdn.example.com/hero.webp',
        collapsedObject: { a: 1, b: 2, c: 3, d: 4 },
        collapsedList: ['one', 'two', 'three'],
        singleItemList: ['only'],
      },
    },
    search: '',
    searchType: 'both',
    showSizes: false,
    expandedPaths: new Set(['pageProps']),
  },
};
