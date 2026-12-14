import { lazy } from 'react';
import { createBrowserRouter, Link } from 'react-router';
import { AppLayout } from '@/layouts/AppLayout';
import { EmptyState } from '@/components/shared/States';

const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const C = lazy(load);
  return <C />;
};

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: page(() => import('@/pages/OverviewPage')) },
      { path: 'globe', element: page(() => import('@/pages/GlobePage')) },
      { path: 'map', element: page(() => import('@/pages/MapPage')) },
      { path: 'analytics', element: page(() => import('@/pages/AnalyticsPage')) },
      { path: 'countries', element: page(() => import('@/pages/CountryPage')) },
      { path: 'countries/:code', element: page(() => import('@/pages/CountryPage')) },
      { path: 'replay', element: page(() => import('@/pages/ReplayPage')) },
      { path: 'anomalies', element: page(() => import('@/pages/AnomaliesPage')) },
      { path: 'alerts', element: page(() => import('@/pages/AlertsPage')) },
      { path: 'health', element: page(() => import('@/pages/HealthPage')) },
      { path: 'settings', element: page(() => import('@/pages/SettingsPage')) },
      {
        path: '*',
        element: (
          <EmptyState title="Page not found" className="h-full">
            <Link to="/" className="text-primary hover:underline">Back to overview</Link>
          </EmptyState>
        ),
      },
    ],
  },
]);
