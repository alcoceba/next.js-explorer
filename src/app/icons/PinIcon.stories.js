import PinIcon from './PinIcon';

export default {
  title: 'Icons/PinIcon',
  component: PinIcon,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
};

export const Unpinned = { args: { filled: false } };
export const Pinned = { args: { filled: true } };
