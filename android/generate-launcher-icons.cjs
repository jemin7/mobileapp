const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const { expo: config } = require("../app.json");
const { getAdaptiveIcon, getIcon, setIconAsync } = require(
  "@expo/prebuild-config/build/plugins/icons/withAndroidIcons",
);

const adaptiveIcon = getAdaptiveIcon(config);
const resolveAsset = (asset) => asset ? path.resolve(projectRoot, asset) : null;

setIconAsync(path.resolve(process.argv[2]), {
  icon: resolveAsset(getIcon(config)),
  foregroundImage: resolveAsset(adaptiveIcon.foregroundImage),
  backgroundColor: adaptiveIcon.backgroundColor,
  backgroundImage: resolveAsset(adaptiveIcon.backgroundImage),
  monochromeImage: resolveAsset(adaptiveIcon.monochromeImage),
  isAdaptive: Boolean(config.android?.adaptiveIcon),
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
