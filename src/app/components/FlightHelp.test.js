import { render, screen } from '@testing-library/react';
import FlightHelp from './FlightHelp';

describe('FlightHelp Component', () => {
  it('renders explanations for Raw Flight and Resolved views', () => {
    render(<FlightHelp />);

    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('window.__next_f')).toBeInTheDocument();
    expect(screen.getByText(/payload size & serialization auditing/i)).toBeInTheDocument();
    expect(screen.getByText(/readable nested tree of props and components/i)).toBeInTheDocument();
  });

  it('renders the Flight token legend with all protocol tokens', () => {
    render(<FlightHelp />);

    expect(screen.getByText('Flight Token Legend')).toBeInTheDocument();
    expect(screen.getByText('Lazy chunk ref')).toBeInTheDocument();
    expect(screen.getByText('React element')).toBeInTheDocument();
    expect(screen.getByText('Streamed promise')).toBeInTheDocument();
    expect(screen.getByText('Client module')).toBeInTheDocument();
    expect(screen.getByText('Text chunk')).toBeInTheDocument();
    expect(screen.getByText('Preload hint')).toBeInTheDocument();
    expect(screen.getByText('$@')).toBeInTheDocument();
    expect(screen.getByText('HL')).toBeInTheDocument();
  });

  it('renders external documentation link with safe attributes', () => {
    render(<FlightHelp />);

    const link = screen.getByRole('link', {
      name: /learn more in next\.js server components docs/i,
    });
    expect(link).toHaveAttribute(
      'href',
      'https://nextjs.org/docs/app/building-your-application/rendering/server-components'
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(link.querySelector('svg')).toBeInTheDocument();
  });

  it('supports compact layout mode for the inspector drawer', () => {
    const { container } = render(<FlightHelp compact />);
    expect(container.firstChild).toHaveAttribute('data-compact', 'true');
    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
  });
});
