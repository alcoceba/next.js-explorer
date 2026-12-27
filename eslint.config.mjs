// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import globals from "globals";
import pluginJs from "@eslint/js";
import pluginReact from "eslint-plugin-react";


export default [{
  files: ["**/*.{js,mjs,cjs,jsx}"]
}, {
  languageOptions: {
    globals: {
      ...globals.browser,
      __E2E__: 'readonly',
    }
  }
}, {
  files: ["**/*.test.js", "**/*.spec.js", "**/setupTests.js", "src/__mocks__/**"],
  languageOptions: {
    globals: {
      ...globals.browser,
      ...globals.jest,
    }
  },
}, {
  files: ["e2e/**/*.js"],
  languageOptions: {
    globals: {
      ...globals.node,
      ...globals.browser,
      ...globals.jest,
    }
  },
}, pluginJs.configs.recommended, pluginReact.configs.flat.recommended, {
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    'react/react-in-jsx-scope': 'off',
    'react/prop-types': 'off',
    'no-use-before-define': ['error', { functions: false, classes: true, variables: true }],
  },
}, ...storybook.configs["flat/recommended"]];