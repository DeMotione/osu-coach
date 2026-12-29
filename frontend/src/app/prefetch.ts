const loaders: Record<string, () => Promise<unknown>> = {
  "/replays": () => import("../pages/ReplaysPage"),
  "/check": () => import("../pages/CheckPage"),
  "/overview": () => import("../pages/OverviewPage"),
  "/progress": () => import("../pages/ProgressPage"),
  "/aim": () => import("../pages/AimPage"),
  "/tapping": () => import("../pages/TappingPage"),
  "/sliders-reading": () => import("../pages/SlidersReadingPage"),
  "/practice": () => import("../pages/PracticePage"),
  "/goals": () => import("../pages/GoalsPage"),
  "/gear": () => import("../pages/SetupTipsPage"),
  "/map-pool-practice": () => import("../pages/MapPoolPracticePage"),
  "/settings": () => import("../pages/SettingsPage"),
};

/** Starts loading a page's code before it is opened; the module cache makes repeats free. */
export function prefetchPage(path: string) {
  void loaders[path]?.().catch(() => undefined);
}
