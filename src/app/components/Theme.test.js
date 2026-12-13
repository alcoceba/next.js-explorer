import { render } from '@testing-library/react';
import Theme from './Theme';
import { Context } from '../context/context';
import { THEME } from '../../helpers/constants';
import useTheme from '../hooks/useTheme';

jest.mock('../hooks/useTheme', () => {
  return jest.fn();
});

describe('Theme Component', () => {
  const mockDispatch = jest.fn();
  const mockContextValue = {
    theme: THEME.System,
    showSizes: false,
    isCollapsed: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render children and invoke useTheme hook', () => {
    const { container } = render(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <Theme>
          <div data-testid="theme-child">Test Child</div>
        </Theme>
      </Context.Provider>
    );

    expect(useTheme).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="theme-child"]')).toBeInTheDocument();
  });

  it('should pass through multiple children', () => {
    const { container } = render(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <Theme>
          <div>
            <span data-testid="child1">First</span>
            <span data-testid="child2">Second</span>
          </div>
        </Theme>
      </Context.Provider>
    );

    expect(container.querySelector('[data-testid="child1"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="child2"]')).toBeInTheDocument();
  });

  it('should render children properly with preset theme context', () => {
    const { container } = render(
      <Context.Provider value={[{ ...mockContextValue, theme: THEME.Gruvbox }, mockDispatch]}>
        <Theme>
          <div data-testid="child">Content</div>
        </Theme>
      </Context.Provider>
    );

    expect(useTheme).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="child"]')).toBeInTheDocument();
  });
});
