const path = require('path');

module.exports = {
  presets: [
    require.resolve('@vue/babel-preset-app', {
      paths: [
        __dirname,
        path.resolve(__dirname, '../node_modules'),
        path.resolve(__dirname, '../node_modules/.bun/node_modules')
      ]
    })
  ]
};
