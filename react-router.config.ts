import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // Behind an HTTPS proxy the app itself sees plain HTTP, so the built-in comparison would refuse every form.
  // checkOrigin() in server/auth.ts compares each change with APP_URL instead.
  allowedActionOrigins: ["**"],
} satisfies Config;
