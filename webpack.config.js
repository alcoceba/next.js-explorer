const path = require("path");
const webpack = require("webpack");
const HTMLPlugin = require("html-webpack-plugin");
const CopyPlugin = require("copy-webpack-plugin");

const Browser = process.env.DIST_BROWSER ?? "chrome";
const Environment = process.env.NODE_ENV ?? "development";
const IsE2E = process.env.E2E_TEST === "true";

const entry = {
  background: "./src/background/index.js",
  app: "./src/app/index.js",
};

if (IsE2E) {
  entry["e2e-bridge"] = "./e2e/bridge.js";
}

module.exports = {
  entry,
  mode: Environment,
  devtool: Environment === "production" ? false : "cheap-module-source-map",
  module: {
    rules: [
      {
        test: /\.?jsx?$/,
        exclude: /node_modules|\.test\.js|\.spec\.js/,
        use: {
          loader: "babel-loader",
          options: {
            presets: [
              "@babel/preset-env",
              ["@babel/preset-react", { runtime: "automatic" }],
            ],
          },
        },
      },
      {
        exclude: /node_modules/,
        test: /\.css$/i,
        use: ["style-loader", "css-loader"],
      },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      __E2E__: JSON.stringify(IsE2E),
    }),
    new CopyPlugin({
      patterns: [
        {
          from: `manifest.${Browser}.json`,
          to: "manifest.json",
          transform: IsE2E
            ? (content) => {
                const manifest = JSON.parse(content.toString());
                manifest.content_scripts = [
                  {
                    matches: ["<all_urls>"],
                    js: ["e2e-bridge.js"],
                  },
                ];
                return Buffer.from(JSON.stringify(manifest, null, 2));
              }
            : undefined,
        },
        { from: "public/**/*" },
      ],
    }),
    new HTMLPlugin({
      title: "Next.js Explorer",
      favicon: "./public/icons/favicon.ico",
      filename: "index.html",
      chunks: ["app"],
      inject: "body",
    }),
    new HTMLPlugin({
      title: "Next.js Explorer",
      favicon: "./public/icons/favicon.ico",
      filename: "sidepanel.html",
      chunks: ["app"],
      inject: "body",
    }),
  ],
  resolve: {
    extensions: [".tsx", ".ts", ".js"],
  },
  output: {
    path: path.join(__dirname, `dist/${Browser}`),
    filename: "[name].js",
  },
  performance: {
    hints: false,
  },
};
