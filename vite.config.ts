import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // The dev server answers only to localhost and the host in APP_URL, for example a preview address.
  const { APP_URL } = loadEnv(mode, process.cwd(), "APP_URL");
  return {
    plugins: [reactRouter()],
    server: { allowedHosts: APP_URL ? [new URL(APP_URL).hostname] : [] },
  };
});
