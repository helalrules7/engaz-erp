// PowerSync on native and on web from one Expo app (pattern from the PowerSync react-native-web demo).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Needed so package exports such as `@powersync/web/umd` resolve.
config.resolver.unstable_enablePackageExports = true;
// Expo drops the react-native export condition on web; the PowerSync web SDK needs it.
config.resolver.unstable_conditionsByPlatform.web.push('react-native-web');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === '@powersync/react-native') return { type: 'empty' };
  if (platform !== 'web' && moduleName === '@powersync/web') return { type: 'empty' };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
