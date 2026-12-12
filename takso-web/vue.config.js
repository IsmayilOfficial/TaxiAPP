const path = require('path');

const bunNodeModules = path.resolve(__dirname, '../node_modules/.bun/node_modules');
const rootNodeModules = path.resolve(__dirname, '../node_modules');

module.exports = {
  parallel: false,
  lintOnSave: false,
  css: {
    loaderOptions: {
      postcss: {
        config: {
          path: __dirname
        }
      }
    }
  },
  configureWebpack: {
    resolve: {
      modules: ['node_modules', rootNodeModules, bunNodeModules]
    },
    resolveLoader: {
      modules: ['node_modules', rootNodeModules, bunNodeModules]
    }
  }
};
