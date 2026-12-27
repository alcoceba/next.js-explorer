import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ValuePreviewModal from './ValuePreviewModal';

describe('ValuePreviewModal', () => {
  it('returns null when preview is null', () => {
    const { container } = render(<ValuePreviewModal preview={null} onClose={jest.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders JWT decoded header/payload and triggers copy', async () => {
    const user = userEvent.setup();
    const onCopy = jest.fn();

    render(
      <ValuePreviewModal
        preview={{
          path: 'pageProps.token',
          value: 'aaa.bbb.ccc',
          info: {
            kind: 'jwt',
            label: 'JWT',
            header: { alg: 'HS256' },
            payload: { sub: 'u1' },
            expiresAt: '2027-01-01T00:00:00.000Z',
          },
        }}
        onClose={jest.fn()}
        onCopy={onCopy}
      />
    );

    expect(screen.getByRole('dialog', { name: 'Value preview' })).toBeInTheDocument();
    expect(screen.getByText('JWT')).toBeInTheDocument();
    expect(screen.getByText(/HS256/)).toBeInTheDocument();
    expect(screen.getByText(/u1/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy previewed value' }));
    expect(onCopy).toHaveBeenCalledWith({ value: 'aaa.bbb.ccc' });
  });

  it('renders image, timestamp, and text previews', () => {
    const { rerender } = render(
      <ValuePreviewModal
        preview={{
          path: 'pageProps.avatar',
          value: 'data:image/png;base64,AA==',
          info: {
            kind: 'image',
            label: 'Image',
            mime: 'image/png',
            bytes: 26,
            dataUrl: 'data:image/png;base64,AA==',
          },
        }}
        onClose={jest.fn()}
      />
    );

    expect(screen.getByAltText('pageProps.avatar')).toBeInTheDocument();

    rerender(
      <ValuePreviewModal
        preview={{
          path: 'pageProps.createdAt',
          value: '2026-06-15T10:30:00.000Z',
          info: {
            kind: 'timestamp',
            label: 'ISO Date',
            iso: '2026-06-15T10:30:00.000Z',
            utc: 'Mon, 15 Jun 2026 10:30:00 GMT',
            epochMs: 1781519400000,
          },
        }}
        onClose={jest.fn()}
      />
    );

    expect(screen.getByText('2026-06-15T10:30:00.000Z')).toBeInTheDocument();

    rerender(
      <ValuePreviewModal
        preview={{
          path: 'pageProps.body',
          value: 'long text',
          info: {
            kind: 'text',
            label: 'Text',
            bytes: 300,
            charCount: 300,
            excerpt: 'long text',
            truncated: false,
          },
        }}
        onClose={jest.fn()}
      />
    );

    expect(screen.getByText('long text')).toBeInTheDocument();
  });
});
