module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Needed by PowerSync watched queries on React Native.
    plugins: ['@babel/plugin-transform-async-generator-functions'],
  };
};
