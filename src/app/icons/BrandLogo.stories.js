import BrandLogo from './BrandLogo';

export default {
  title: 'Icons/BrandLogo',
  component: BrandLogo,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
};

export const Default = { args: {} };

export const Large = {
  args: {
    width: '36',
    height: '36',
  },
};
