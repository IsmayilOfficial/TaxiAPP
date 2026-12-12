const path = require('path');

const autoprefixerPath = require.resolve('autoprefixer', {
  paths: [
    __dirname,
    path.resolve(__dirname, '../node_modules'),
    path.resolve(__dirname, '../node_modules/.bun/node_modules')
  ]
});

module.exports = {
  plugins: [
    require(autoprefixerPath)
  ]
};
