import type { ReactNode } from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { SortOption } from '@/utils/sort';
import { headerSortMenu, type SortChoice } from './headerSortMenu';

type Props = {
  choices: SortChoice[];
  selected: SortOption;
  onSelect: (option: SortOption) => void;
  // Other bar buttons, left of the menu (the Cities and Countries maps).
  children?: ReactNode;
};

// A native bar with the Sort By menu (see sortMenuInHeader): the place lists.
export default function SortToolbar({ choices, selected, onSelect, children }: Props) {
  const { t } = useTranslation();
  return (
    <Stack.Toolbar placement="right">
      {children}
      {headerSortMenu({ title: t('sort.menuTitle'), choices, selected, onSelect })}
    </Stack.Toolbar>
  );
}
