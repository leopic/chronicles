import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { SortOption } from '@/utils/sort';
import { headerSortMenu, type SortChoice } from './headerSortMenu';

type Props = {
  choices: SortChoice[];
  selected: SortOption;
  onSelect: (option: SortOption) => void;
};

// A native bar with only the Sort By menu (see sortMenuInHeader): the place lists.
export default function SortToolbar({ choices, selected, onSelect }: Props) {
  const { t } = useTranslation();
  return (
    <Stack.Toolbar placement="right">
      {headerSortMenu({ title: t('sort.menuTitle'), choices, selected, onSelect })}
    </Stack.Toolbar>
  );
}
