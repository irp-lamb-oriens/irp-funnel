// svelte.config.js
import adapter from "@sveltejs/adapter-netlify";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import sveltePreprocess from "svelte-preprocess";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: [
    vitePreprocess(),
    sveltePreprocess({
      scss: { includePaths: ["src"] },
      typescript: true,
    }),
  ],
  kit: {
    adapter: adapter(),
    prerender: {
      // Marketing pages are built once at deploy (see their +page.ts). A broken
      // link or a missing anchor on one of them is reported in the build log,
      // but it must not stop a deploy: before prerendering they were not checked.
      handleHttpError: "warn",
      handleMissingId: "warn",
    },
  },
  vite: {
    resolve: {
      alias: {
        "xmlhttprequest-ssl": "./node_modules/engine.io-client/lib/xmlhttprequest.js",
      },
    },
  },
};

export default config;
