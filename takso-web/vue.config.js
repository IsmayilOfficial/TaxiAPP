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
  chainWebpack: (config) => {
    config.module
      .rule('transpile-modern-deps')
      .test(/\.m?js$/)
      .include.add(/(@firebase|firebase|@googlemaps)/)
      .end()
      .use('babel-loader')
      .loader(require.resolve('babel-loader', { paths: [__dirname, rootNodeModules, bunNodeModules] }))
      .options({ sourceType: 'unambiguous' })
      .end();
  },
  configureWebpack: {
    resolve: {
      modules: ['node_modules', rootNodeModules, bunNodeModules],
      alias: {
        'firebase/app': path.resolve(rootNodeModules, 'firebase/app/dist/esm/index.esm.js'),
        'firebase/auth': path.resolve(rootNodeModules, 'firebase/auth/dist/esm/index.esm.js'),
        '@googlemaps/js-api-loader': path.resolve(rootNodeModules, '@googlemaps/js-api-loader/dist/index.js'),
        'socket.io-client': path.resolve(rootNodeModules, 'socket.io-client/dist/socket.io.js')
      }
    },
    resolveLoader: {
      modules: ['node_modules', rootNodeModules, bunNodeModules]
    }
  }
};
