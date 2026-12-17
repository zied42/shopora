const { createApp } = require('../server/dist/app');
const { createStore } = require('../server/dist/store');

let appPromise;

function getApp() {
  if (!appPromise) {
    appPromise = createStore(true).then((store) => createApp(store));
  }
  return appPromise;
}

module.exports = async (req, res) => {
  const app = await getApp();
  return app(req, res);
};
