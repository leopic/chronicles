// Android redraws the home screen widgets every hour. expo-widgets writes each widget's
// res/xml/<name>_info.xml with updatePeriodMillis="0" (never), and Android widgets have no
// timeline: the app hands over the next days at once and the layout picks today's when it's
// drawn (src/widgets/androidSnapshot.ts). Without a redraw, "On this day" keeps yesterday's
// concert until the app opens. Android's floor is 30 minutes; an hour is close enough to
// midnight and to the 2-hour step through a day's concerts.
//
// A config plugin's mods run last-added first, so this plugin must come BEFORE expo-widgets in
// app.config.js: then it runs after expo-widgets has written the files.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const REFRESH_MS = 60 * 60 * 1000;

/** The widget info XML with Android's redraw period set to `ms`. */
function withUpdatePeriod(xml, ms = REFRESH_MS) {
  return xml.replace(/android:updatePeriodMillis="\d+"/, `android:updatePeriodMillis="${ms}"`);
}

/** @type {import('expo/config-plugins').ConfigPlugin<{ widgets: string[] }>} */
const withWidgetRefresh = (config, { widgets }) =>
  withDangerousMod(config, [
    'android',
    (config) => {
      const xmlDirectory = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      for (const name of widgets) {
        const file = path.join(xmlDirectory, `${name}_info.xml`);
        if (!fs.existsSync(file)) {
          throw new Error(
            `withWidgetRefresh: ${file} is missing; list this plugin before expo-widgets`,
          );
        }
        const xml = fs.readFileSync(file, 'utf8');
        const updated = withUpdatePeriod(xml);
        // expo-widgets wrote no updatePeriodMillis: Android would never redraw the widget.
        if (!/android:updatePeriodMillis="\d+"/.test(xml)) {
          throw new Error(`withWidgetRefresh: ${file} has no android:updatePeriodMillis to set`);
        }
        fs.writeFileSync(file, updated);
      }
      return config;
    },
  ]);

module.exports = withWidgetRefresh;
module.exports.withUpdatePeriod = withUpdatePeriod;
module.exports.REFRESH_MS = REFRESH_MS;
