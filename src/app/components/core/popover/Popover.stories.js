import React from 'react';
import Popover from './Popover';
import Button from '../button/Button';

export default {
  title: 'Core/Popover',
  component: Popover,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  argTypes: {
    align: {
      control: 'select',
      options: ['left', 'right'],
    },
  },
};

function PopoverDemo(args) {
  const [open, setOpen] = React.useState(true);
  return (
    <div style={{ minHeight: '220px', paddingTop: '1rem' }}>
      <Popover
        {...args}
        open={open}
        onClose={() => setOpen(false)}
        trigger={
          <Button
            onClick={() => setOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={open}
          >
            Tools ▾
          </Button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <button type="button" role="menuitem" onClick={() => setOpen(false)}>
            Refresh data
          </button>
          <button type="button" role="menuitem" onClick={() => setOpen(false)}>
            Copy full JSON
          </button>
        </div>
      </Popover>
    </div>
  );
}

export const Default = {
  args: {
    align: 'right',
    ariaLabel: 'Tools menu',
  },
  render: (args) => <PopoverDemo {...args} />,
};
