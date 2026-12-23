import { index, layout, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  route("sign-in", "routes/sign-in.tsx"),
  route("sign-out", "routes/sign-out.ts"),
  route("healthz", "routes/healthz.ts"),
  route("renders/:id/video", "routes/video.ts"),
  route("videos/:id/files/*", "routes/video-file.ts"),
  route("connections/pack", "routes/connections.pack.ts"),
  route("settings/voice/:id", "routes/connections.voice.ts"),
  layout("routes/shell.tsx", [
    index("routes/videos.tsx"),
    route("videos/:id", "routes/video-project.tsx"),
    route("connections", "routes/connections.tsx"),
    route("settings", "routes/settings.tsx"),
    route("renders", "routes/renders.tsx"),
    route("renders/:id", "routes/render.tsx"),
    route("people", "routes/people.tsx"),
    route("account", "routes/account.tsx"),
  ]),
] satisfies RouteConfig;
