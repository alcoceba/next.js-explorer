import PaletteIcon from './PaletteIcon';

export default {
  title: 'Icons/PaletteIcon',
  component: PaletteIcon,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
};

export const Default = { args: {} };

export const Large = {
  args: {
    width: '24',
    height: '24',
  },
};
