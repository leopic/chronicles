import { LargeTitleTabStack } from '@/components/TabStack';
import { APP_NAME } from '@/utils/appName';

export default function HomeLayout() {
  return <LargeTitleTabStack title={APP_NAME} />;
}

// A link into this tab (the home screen widget's chronicles:///concert/<id>) builds the stack on
// the Dashboard, so back from the concert leads home.
export const unstable_settings = { anchor: 'index' };
