import { Activity, Bell, ChartLine, Earth, Gauge, History, LayoutDashboard, Map, Radar, Settings } from 'lucide-react';

export const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/globe', label: 'Threat Globe', icon: Earth },
  { to: '/map', label: 'Threat Map', icon: Map },
  { to: '/analytics', label: 'Analytics', icon: ChartLine },
  { to: '/countries', label: 'Country Intelligence', icon: Radar },
  { to: '/replay', label: 'Historical Replay', icon: History },
  { to: '/anomalies', label: 'Anomalies', icon: Activity },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/health', label: 'System Health', icon: Gauge },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;
