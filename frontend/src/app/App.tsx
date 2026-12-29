import { QueryClientProvider } from "@tanstack/react-query";
import { lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { JobsProvider } from "../api/jobs";
import { useSettings } from "../api/queries";
import { ThemeProvider } from "../lib/theme";
import { Layout } from "./Layout";
import { OldPlayGoalsPage, OldSkillsPage, StartPage } from "./redirects";
import { makeQueryClient } from "./queryClient";

const ReplaysPage = lazy(() => import("../pages/ReplaysPage"));
const CheckPage = lazy(() => import("../pages/CheckPage"));
const OverviewPage = lazy(() => import("../pages/OverviewPage"));
const ProgressPage = lazy(() => import("../pages/ProgressPage"));
const AimPage = lazy(() => import("../pages/AimPage"));
const TappingPage = lazy(() => import("../pages/TappingPage"));
const SlidersReadingPage = lazy(() => import("../pages/SlidersReadingPage"));
const PracticePage = lazy(() => import("../pages/PracticePage"));
const GoalsPage = lazy(() => import("../pages/GoalsPage"));
const GearPage = lazy(() => import("../pages/SetupTipsPage"));
const MapPoolPracticePage = lazy(() => import("../pages/MapPoolPracticePage"));
const SettingsPage = lazy(() => import("../pages/SettingsPage"));
const NotFoundPage = lazy(() => import("../pages/NotFoundPage"));

const queryClient = makeQueryClient();

function TournamentPage() {
  const settings = useSettings();
  if (!settings.data) return null;
  return settings.data.tournament_settings ? <MapPoolPracticePage /> : <Navigate to="/settings" replace />;
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <JobsProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<StartPage />} />
                <Route path="replays" element={<ReplaysPage />} />
                <Route path="check" element={<CheckPage />} />
                <Route path="overview" element={<OverviewPage />} />
                <Route path="progress" element={<ProgressPage />} />
                <Route path="aim" element={<AimPage />} />
                <Route path="tapping" element={<TappingPage />} />
                <Route path="sliders-reading" element={<SlidersReadingPage />} />
                <Route path="practice" element={<PracticePage />} />
                <Route path="goals" element={<GoalsPage />} />
                <Route path="gear" element={<GearPage />} />
                <Route path="map-pool-practice" element={<TournamentPage />} />
                <Route path="settings" element={<SettingsPage />} />
                {/* the pages before the redesign: their addresses still lead somewhere sensible */}
                <Route path="maps" element={<Navigate to="/practice" replace />} />
                <Route path="tips" element={<Navigate to="/practice" replace />} />
                <Route path="setup" element={<Navigate to="/gear" replace />} />
                <Route path="skills" element={<OldSkillsPage />} />
                <Route path="play-goals" element={<OldPlayGoalsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </JobsProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
