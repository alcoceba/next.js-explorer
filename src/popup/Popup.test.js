import React from 'react';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Popup from './Popup';

describe('Popup Component', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders message and close button', () => {
    render(<Popup message="No Next.js detected" />);
    const root = screen.getByTestId('popup-root');
    expect(root).toBeInTheDocument();
    expect(screen.getByText('No Next.js detected')).toBeInTheDocument();
    expect(screen.getByText('×')).toBeInTheDocument();
  });

  it('calls onClose when close button is clicked', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(<Popup message="Notice" onClose={onClose} />);

    await user.click(screen.getByText('×'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose only after timeout plus exit animation delay', () => {
    jest.useFakeTimers();
    const onClose = jest.fn();
    render(<Popup message="Auto close" timeout={1000} onClose={onClose} />);

    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(250);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
