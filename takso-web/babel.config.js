const path = require('path');

const resolvePaths = [
  __dirname,
  path.resolve(__dirname, '../node_modules'),
  path.resolve(__dirname, '../node_modules/.bun/node_modules')
];

module.exports = {
  sourceType: 'unambiguous',
  presets: [
    require.resolve('@vue/babel-preset-app', {
      paths: resolvePaths
    })
  ],
  plugins: [
    require.resolve('@babel/plugin-proposal-optional-chaining', {
      paths: resolvePaths
    }),
    require.resolve('@babel/plugin-proposal-nullish-coalescing-operator', {
      paths: resolvePaths
    })
  ]
};
