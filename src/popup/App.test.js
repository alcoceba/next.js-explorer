import React from 'react';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import browser from 'webextension-polyfill';
import App from './App';

jest.mock('webextension-polyfill', () => ({
  runtime: {
    onMessage: {
      addListener: jest.fn(),
    },
  },
}));

describe('Popup/App.js', () => {
  let messageListener;

  beforeEach(() => {
    jest.clearAllMocks();
    browser.runtime.onMessage.addListener.mockImplementation((fn) => {
      messageListener = fn;
    });
  });

  it('renders nothing initially and registers runtime message listener', () => {
    const { container } = render(<App />);
    expect(container.firstChild).toBeNull();
    expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });

  it('displays no-next message when receiving content show-message', () => {
    render(<App />);

    act(() => {
      messageListener({ to: 'content', action: 'show-message', data: 'no-next' });
    });

    expect(screen.getByText("This page doesn't appear to be using Next.js")).toBeInTheDocument();
  });

  it('ignores messages not addressed to content or with unknown actions', () => {
    const { container } = render(<App />);

    act(() => {
      messageListener({ to: 'background', action: 'show-message', data: 'no-next' });
      messageListener({ to: 'content', action: 'unknown-action', data: 'no-next' });
    });

    expect(container.firstChild).toBeNull();
  });

  it('hides popup when close button is clicked', async () => {
    const user = userEvent.setup();
    render(<App />);

    act(() => {
      messageListener({ to: 'content', action: 'show-message', data: 'no-next' });
    });

    const closeBtn = screen.getByText('×');
    await user.click(closeBtn);

    expect(screen.queryByTestId('popup-root')).not.toBeInTheDocument();
  });
});
