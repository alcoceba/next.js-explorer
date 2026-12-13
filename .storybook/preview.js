import { THEME, THEME_OPTIONS } from '../src/helpers/constants';
import '../src/app/index.css';

const THEME_TOOLBAR_ITEMS = THEME_OPTIONS.filter((option) => option.id !== THEME.System).map(
  (option) => ({
    value: option.id,
    title: option.label,
  })
);

/** @type { import('@storybook/react-webpack5').Preview } */
const preview = {
  globalTypes: {
    theme: {
      description: 'Global color theme for components',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: THEME_TOOLBAR_ITEMS,
        dynamicTitle: true,
      },
    },
  },

  initialGlobals: {
    theme: THEME.Dark,
  },

  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      disable: true,
    },
  },

  decorators: [
    (Story, context) => {
      const theme = context.globals.theme || THEME.Dark;
      if (typeof document !== 'undefined') {
        document.body.dataset.theme = theme;
      }
      return (
        <div
          data-theme={theme}
          style={{
            padding: '1rem',
            backgroundColor: 'var(--color-bg-primary)',
            color: 'var(--color-text)',
            minHeight: '100%',
          }}
        >
          <Story />
        </div>
      );
    },
  ],

  tags: ['autodocs'],
};

export default preview;
