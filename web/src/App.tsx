import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { ProjectScope, StoreProvider } from './store';
import { Layout } from './components/AppShell';
import { OverviewPage } from './pages/Overview';
import { ProjectsPage, ProjectNotFound } from './pages/Projects';
import { TimelinePage } from './pages/Timeline';
import { ExperimentPage, ExperimentsPage, NewExperimentPage } from './pages/Experiments';
import { DatasetPage, DatasetsPage, MeetingPage, MeetingsPage, MemberPage, TeamPage } from './pages/Sections';
import { NotFound } from './pages/NotFound';
import { SettingsPage } from './pages/Settings';
import { ProjectSettingsPage } from './pages/ProjectSettings';

/** /p/<project>/… : every project page sits inside its project's scope. */
function ProjectRoute() {
  const { pid = '' } = useParams();
  return (
    <ProjectScope key={pid} pid={pid} fallback={<ProjectNotFound pid={pid} />}>
      <Layout />
    </ProjectScope>
  );
}

/** Links from before projects existed (#/experiments/Exp-04) open FlickerFree. */
function LegacyRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={`/p/flickerfree${pathname === '/' ? '' : pathname}${search}`} replace />;
}

/**
 * Version C. Same navigation model as Version A (a fixed sidebar of sections,
 * each a list, each item its own page), now inside a project: /p/<project>/….
 */
export default function App() {
  return (
    <HashRouter>
      <StoreProvider>
        <Routes>
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/p/:pid" element={<ProjectRoute />}>
            <Route index element={<OverviewPage />} />
            <Route path="timeline" element={<TimelinePage />} />
            <Route path="experiments" element={<ExperimentsPage />} />
            <Route path="experiments/new" element={<NewExperimentPage />} />
            <Route path="experiments/:id" element={<ExperimentPage />} />
            <Route path="datasets" element={<DatasetsPage />} />
            <Route path="datasets/:id" element={<DatasetPage />} />
            <Route path="meetings" element={<MeetingsPage />} />
            <Route path="meetings/:id" element={<MeetingPage />} />
            <Route path="team" element={<TeamPage />} />
            <Route path="team/:id" element={<MemberPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="project-settings" element={<ProjectSettingsPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<LegacyRedirect />} />
        </Routes>
      </StoreProvider>
    </HashRouter>
  );
}
