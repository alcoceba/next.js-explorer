import React from 'react';
import Drawer from './Drawer';

export default {
  title: 'Core/Drawer',
  component: Drawer,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs'],
  argTypes: {
    open: { control: 'boolean' },
    title: { control: 'text' },
    width: { control: 'number' },
    closeLabel: { control: 'text' },
    resizable: { control: 'boolean' },
    minWidth: { control: 'number' },
    maxWidth: { control: 'number' },
    defaultWidth: { control: 'number' },
  },
};

function DockedDesktopDemo(args) {
  const [open, setOpen] = React.useState(args.open ?? true);
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        height: '420px',
        background: 'var(--color-bg-editor)',
      }}
    >
      <div style={{ flex: 1, padding: '1rem', color: 'var(--color-text)' }}>
        <button type="button" onClick={() => setOpen((prev) => !prev)}>
          {open ? 'Close Drawer' : 'Open Drawer'}
        </button>
        <p>Main JSON tree content stays interactive alongside the docked drawer.</p>
      </div>
      <Drawer {...args} open={open} onClose={() => setOpen(false)}>
        <p>Payload: 148.2 KB</p>
        <p>Chunks: 64</p>
      </Drawer>
    </div>
  );
}

export const DockedDesktop = {
  args: {
    open: true,
    title: 'RSC Inspector',
    width: 340,
  },
  render: (args) => <DockedDesktopDemo {...args} />,
};

function PermanentResizableDemo(args) {
  const [width, setWidth] = React.useState(args.width ?? 340);
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        height: '420px',
        background: 'var(--color-bg-editor)',
      }}
    >
      <div style={{ flex: 1, padding: '1rem', color: 'var(--color-text)' }}>
        <p>Permanent docked inspector ({width}px wide).</p>
        <p>Drag the left edge, double-click it to reset, or use ArrowLeft / ArrowRight / Home.</p>
      </div>
      <Drawer
        {...args}
        open
        resizable
        width={width}
        onWidthChange={setWidth}
        onWidthCommit={setWidth}
      >
        <p>Payload: 148.2 KB</p>
        <p>Chunks: 64</p>
      </Drawer>
    </div>
  );
}

export const PermanentResizable = {
  args: {
    open: true,
    title: 'Page Inspector',
    width: 340,
    minWidth: 240,
    maxWidth: 640,
    defaultWidth: 340,
    resizable: true,
  },
  render: (args) => <PermanentResizableDemo {...args} />,
};

function CustomHeaderTabsDemo(args) {
  const [tab, setTab] = React.useState('inspector');
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        height: '420px',
        background: 'var(--color-bg-editor)',
      }}
    >
      <div style={{ flex: 1, padding: '1rem', color: 'var(--color-text)' }}>
        <p>Drawer with custom headerContent rendering accessible tabs.</p>
      </div>
      <Drawer
        {...args}
        open
        headerContent={
          <div role="tablist" aria-label="Inspector views" style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'inspector'}
              onClick={() => setTab('inspector')}
            >
              Inspector
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'guide'}
              onClick={() => setTab('guide')}
            >
              Guide
            </button>
          </div>
        }
      >
        {tab === 'inspector' ? <p>Payload: 148.2 KB</p> : <p>Built-in Next.js Explorer Guide</p>}
      </Drawer>
    </div>
  );
}

export const WithHeaderContent = {
  args: {
    open: true,
    title: 'RSC Inspector',
    width: 340,
  },
  render: (args) => <CustomHeaderTabsDemo {...args} />,
};
