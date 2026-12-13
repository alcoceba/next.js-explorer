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
