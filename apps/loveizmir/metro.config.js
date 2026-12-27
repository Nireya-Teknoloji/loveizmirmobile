const { getDefaultConfig } = require("expo/metro-config");

const { requireReleaseBase } = require("./lib/apiBase");

const config = getDefaultConfig(__dirname);

// Native archives and Expo exports can bypass scripts/build.js.
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = (entries, options, getDependencies) => {
  if (!options.dev && (options.platform === "ios" || options.platform === "android")) {
    requireReleaseBase(process.env.EXPO_PUBLIC_API_BASE_URL);
    if (["1", "true"].includes(process.env.EXPO_NO_CLIENT_ENV)) {
      throw new Error("Native releases require Expo public environment inlining.");
    }
  }
  return getTransformOptions(entries, options, getDependencies);
};

config.resolver.blockList = [
  /node_modules\/.*expo-crypto.*_tmp.*/,
  /node_modules\/.*\.cache\/openid-client\/.*/,
  /node_modules\/.*_tmp_\d+.*/,
];

module.exports = config;
