export { default } from '@/components/TabStack';

// A link into this tab (the home screen widget's chronicles:///concert/<id>) builds the stack on
// the Dashboard, so back from the concert leads home.
export const unstable_settings = { initialRouteName: 'index' };
