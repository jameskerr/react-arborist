const path = require("path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  reactStrictMode: true,
  webpack(config) {
    /* Yarn workspaces installs a nested @dnd-kit/core under showcase while
       symlinked react-arborist resolves the hoisted root copy; alias both to
       one instance so shared <DndContext> pages share a single React context. */
    config.resolve.alias["@dnd-kit/core"] = path.dirname(
      require.resolve("@dnd-kit/core/package.json"),
    );
    return config;
  },
};

module.exports = nextConfig;
