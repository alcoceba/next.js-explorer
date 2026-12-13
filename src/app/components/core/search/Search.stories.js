import React, { useState } from 'react';
import Search from './Search';

export default {
  title: 'Core/Search',
  component: Search,
  argTypes: {
    value: { control: 'text' },
    placeholder: { control: 'text' },
    totalResults: { control: 'number' },
    activeMatchIndex: { control: 'number' },
    onNextMatch: { action: 'nextMatch' },
    onPrevMatch: { action: 'prevMatch' },
    filterMatches: { control: 'boolean' },
    useRegex: { control: 'boolean' },
    searchError: { control: 'text' },
    isSearching: { control: 'boolean' },
  },
};

const Template = (args) => {
  const [value, setValue] = useState(args.value || '');
  return <Search {...args} value={value} onChange={setValue} />;
};

export const Default = Template.bind({});
Default.args = {
  value: '',
  placeholder: 'Search...',
};

export const WithValue = Template.bind({});
WithValue.args = {
  value: 'example search',
  placeholder: 'Search...',
};

export const WithResults = Template.bind({});
WithResults.args = {
  value: 'query',
  totalResults: 42,
  placeholder: 'Search items...',
};

export const SingleResult = Template.bind({});
SingleResult.args = {
  value: 'unique',
  totalResults: 1,
  placeholder: 'Search...',
};

export const NoResults = Template.bind({});
NoResults.args = {
  value: 'nothing',
  totalResults: 0,
  placeholder: 'Search...',
};

export const IsSearching = Template.bind({});
IsSearching.args = {
  value: 'loading',
  isSearching: true,
  placeholder: 'Search...',
};

const FilterTemplate = (args) => {
  const [value, setValue] = useState(args.value || '');
  const [filterValue, setFilterValue] = useState(args.filterValue || 'both');
  const [filterMatches, setFilterMatches] = useState(args.filterMatches || false);
  const [useRegex, setUseRegex] = useState(args.useRegex || false);
  return (
    <Search
      {...args}
      value={value}
      onChange={setValue}
      filterValue={filterValue}
      onFilterChange={setFilterValue}
      filterMatches={filterMatches}
      onFilterMatchesChange={setFilterMatches}
      useRegex={useRegex}
      onUseRegexChange={setUseRegex}
    />
  );
};

export const WithFilters = FilterTemplate.bind({});
WithFilters.args = {
  value: 'zapa',
  totalResults: 137,
  activeMatchIndex: 0,
  filterOptions: [
    { value: 'both', label: 'All', tooltip: 'Search keys and values' },
    { value: 'keys', label: 'Keys', tooltip: 'Search keys only' },
    { value: 'values', label: 'Values', tooltip: 'Search values only' },
  ],
  filterValue: 'both',
  filterMatches: false,
};

export const CustomPlaceholder = Template.bind({});
CustomPlaceholder.args = {
  value: '',
  placeholder: 'Find users by name or email...',
};

const MatchNavTemplate = (args) => {
  const [value, setValue] = useState(args.value || 'match');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const total = Math.max(0, args.totalResults ?? 5);
  return (
    <Search
      {...args}
      value={value}
      onChange={setValue}
      totalResults={total}
      activeMatchIndex={total > 0 ? activeMatchIndex : undefined}
      onNextMatch={() => {
        if (total > 0) setActiveMatchIndex((prev) => (prev + 1) % total);
      }}
      onPrevMatch={() => {
        if (total > 0) setActiveMatchIndex((prev) => (prev - 1 + total) % total);
      }}
    />
  );
};

export const WithMatchNavigation = MatchNavTemplate.bind({});
WithMatchNavigation.args = {
  value: 'match',
  totalResults: 5,
  placeholder: 'Search keys and values...',
};

export const RegexActive = FilterTemplate.bind({});
RegexActive.args = {
  value: '^user_\\d+$',
  totalResults: 4,
  activeMatchIndex: 0,
  filterOptions: [
    { value: 'both', label: 'All', tooltip: 'Search keys and values' },
    { value: 'keys', label: 'Keys', tooltip: 'Search keys only' },
    { value: 'values', label: 'Values', tooltip: 'Search values only' },
  ],
  filterValue: 'both',
  filterMatches: false,
  useRegex: true,
};

export const InvalidRegexError = FilterTemplate.bind({});
InvalidRegexError.args = {
  value: '[unclosed',
  totalResults: 0,
  filterOptions: [
    { value: 'both', label: 'All', tooltip: 'Search keys and values' },
    { value: 'keys', label: 'Keys', tooltip: 'Search keys only' },
    { value: 'values', label: 'Values', tooltip: 'Search values only' },
  ],
  filterValue: 'both',
  filterMatches: false,
  useRegex: true,
  searchError: 'Invalid regular expression: /[unclosed/i: Unterminated character class',
};
