import { useCallback, useEffect, useState } from 'react';
import { AdminLayout } from './components/AdminLayout';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CoursesExamsView } from './components/views/CoursesExamsView';
import { LeaderboardsView } from './components/views/LeaderboardsView';
import { OverviewView } from './components/views/OverviewView';
import { SettingsView } from './components/views/SettingsView';
import { SourcesView } from './components/views/SourcesView';
import { UsersView } from './components/views/UsersView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider, useToast } from './contexts/ToastContext';
import {
  fetchAllUsers,
  fetchContentSources,
  fetchExamControls,
  fetchExamCourseCatalog,
  fetchGlobalConfig,
} from './services/memorizerService';
import {
  DEFAULT_CONTENT_SOURCES,
  DEFAULT_GLOBAL_CONFIG,
  type AdminSection,
  type ContentSourcesConfig,
  type ExamControlItem,
  type ExamCourseCatalogItem,
  type GlobalAppConfig,
  type UserProfile,
} from './types/memorizer';

function DashboardShell() {
  const { isAuthorizedAdmin } = useAuth();
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [courses, setCourses] = useState<ExamCourseCatalogItem[]>([]);
  const [examControls, setExamControls] = useState<ExamControlItem[]>([]);
  const [sources, setSources] = useState<ContentSourcesConfig>(DEFAULT_CONTENT_SOURCES);
  const [globalConfig, setGlobalConfig] = useState<GlobalAppConfig>(DEFAULT_GLOBAL_CONFIG);

  const loadAllData = useCallback(
    async (manual = false) => {
      if (!isAuthorizedAdmin) return;
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const results = await Promise.allSettled([
        fetchAllUsers(),
        fetchExamCourseCatalog(),
        fetchExamControls(),
        fetchContentSources(),
        fetchGlobalConfig(),
      ]);

      const errors: string[] = [];

      if (results[0].status === 'fulfilled') setUsers(results[0].value);
      else errors.push(results[0].reason?.message || 'Users');

      if (results[1].status === 'fulfilled') setCourses(results[1].value);
      else errors.push(results[1].reason?.message || 'Exam Course Catalog');

      if (results[2].status === 'fulfilled') setExamControls(results[2].value);
      else errors.push(results[2].reason?.message || 'Exam Controls');

      if (results[3].status === 'fulfilled') setSources(results[3].value);
      else errors.push(results[3].reason?.message || 'Content Sources');

      if (results[4].status === 'fulfilled') setGlobalConfig(results[4].value);
      else errors.push(results[4].reason?.message || 'Global Config');

      if (errors.length > 0) {
        showToast('Some Firestore collections failed to load', 'error', errors[0]);
      } else if (manual) {
        showToast('Synced with Firestore', 'success');
      }

      setLoading(false);
      setRefreshing(false);
    },
    [isAuthorizedAdmin, showToast]
  );

  useEffect(() => {
    if (isAuthorizedAdmin) {
      loadAllData(false);
    }
  }, [isAuthorizedAdmin, loadAllData]);

  return (
    <AdminLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      onRefreshAll={() => loadAllData(true)}
      isRefreshing={refreshing}
    >
      {activeSection === 'overview' && (
        <OverviewView
          loading={loading}
          users={users}
          courses={courses}
          examControls={examControls}
          sources={sources}
          globalConfig={globalConfig}
          onNavigate={setActiveSection}
          onGlobalConfigUpdated={setGlobalConfig}
        />
      )}

      {activeSection === 'users' && (
        <UsersView loading={loading} users={users} onUsersChange={setUsers} />
      )}

      {activeSection === 'courses' && (
        <CoursesExamsView
          loading={loading}
          courses={courses}
          examControls={examControls}
          onCoursesChange={setCourses}
          onExamControlsChange={setExamControls}
        />
      )}

      {activeSection === 'leaderboards' && (
        <LeaderboardsView courses={courses} examControls={examControls} />
      )}

      {activeSection === 'sources' && (
        <SourcesView
          loading={loading}
          sources={sources}
          onSourcesChange={setSources}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsView
          loading={loading}
          globalConfig={globalConfig}
          onGlobalConfigChange={setGlobalConfig}
        />
      )}
    </AdminLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AuthGate>
            <DashboardShell />
          </AuthGate>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
