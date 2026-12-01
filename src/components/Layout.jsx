import { useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FileCheck, Map, Users, Trophy, Star, Sparkles, UtensilsCrossed,
  Image as ImageIcon, BadgeDollarSign, Archive, ShieldAlert, LogOut, Package,
  BellRing, LifeBuoy, Radio, ChevronDown, ChevronRight, MapPin
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { initSocket } from '../config/socket';
import api from '../config/api';

export default function Layout({ children }) {
  const { user, logout } = useContext(AuthContext);
  const location = useLocation();
  const [pendingPriceCount, setPendingPriceCount] = useState(0);
  const [openIssuesCount, setOpenIssuesCount] = useState(0);
  const [namedZones, setNamedZones] = useState([]);
  const [selectedZoneScope, setSelectedZoneScope] = useState(() => localStorage.getItem('adminSelectedZone') || 'ALL');

  const fetchBadges = useCallback(async () => {
    if (!user) return;
    try {
      const [res, issuesRes, geoRes] = await Promise.all([
        api.get('/admin/menu/pending-prices').catch(() => ({ data: [] })),
        api.get('/support/issues').catch(() => ({ data: [] })),
        api.get('/admin/geofence').catch(() => ({ data: { service_zones: [] } }))
      ]);
      const zonesList = Array.isArray(geoRes.data?.service_zones) ? geoRes.data.service_zones : [];
      setNamedZones(zonesList);
      const issuesList = Array.isArray(issuesRes.data) ? issuesRes.data : [];
      setOpenIssuesCount(issuesList.filter((i) => String(i.status || 'OPEN').toUpperCase() !== 'RESOLVED').length);
      const list = Array.isArray(res.data) ? res.data : (res.data?.items || []);
      setPendingPriceCount(list.length);
    } catch {
      // Graceful fallback
    }
  }, [user]);

  useEffect(() => {
    fetchBadges();
    const timer = setInterval(fetchBadges, 25000);

    const socket = initSocket();
    if (socket) {
      socket.on('menuPriceApprovalRequested', fetchBadges);
      socket.on('menuUpdated', fetchBadges);
    }

    const handleCustomRefresh = () => fetchBadges();
    window.addEventListener('foodzyMenuApprovalUpdated', handleCustomRefresh);

    return () => {
      clearInterval(timer);
      if (socket) {
        socket.off('menuPriceApprovalRequested', fetchBadges);
        socket.off('menuUpdated', fetchBadges);
      }
      window.removeEventListener('foodzyMenuApprovalUpdated', handleCustomRefresh);
    };
  }, [fetchBadges]);

  const ALL_ADMINS = [
    'SUPER_ADMIN', 'FINANCE_ADMIN', 'FIELD_ADMIN', 'TECH_SUPPORT',
    'ZONE_MANAGER', 'OPS_DISPATCHER', 'SUPPORT_AGENT'
  ];
  const OPS_ROLES = ['SUPER_ADMIN', 'FIELD_ADMIN', 'ZONE_MANAGER', 'OPS_DISPATCHER', 'TECH_SUPPORT'];
  const SUPPORT_ROLES = ['SUPER_ADMIN', 'FIELD_ADMIN', 'ZONE_MANAGER', 'OPS_DISPATCHER', 'SUPPORT_AGENT', 'TECH_SUPPORT'];
  const PARTNER_MGMT_ROLES = ['SUPER_ADMIN', 'FIELD_ADMIN', 'ZONE_MANAGER', 'TECH_SUPPORT'];
  const GROWTH_ROLES = ['SUPER_ADMIN', 'FIELD_ADMIN', 'ZONE_MANAGER'];
  const FINANCE_ROLES = ['SUPER_ADMIN', 'FINANCE_ADMIN'];

  const navSections = useMemo(
    () => [
      {
        id: 'overview',
        label: 'Overview',
        collapsible: false,
        items: [
          { name: 'Command Center', path: '/', icon: LayoutDashboard, roles: ALL_ADMINS }
        ]
      },
      {
        id: 'operations',
        label: 'Live Operations',
        collapsible: true,
        items: [
          { name: 'Fleet Control Tower', path: '/control-tower', icon: Radio, roles: OPS_ROLES },
          { name: 'Live Orders', path: '/orders', icon: Map, roles: SUPPORT_ROLES },
          { name: 'Issue Resolution Desk', path: '/support-desk', icon: LifeBuoy, roles: SUPPORT_ROLES, badge: openIssuesCount }
        ]
      },
      {
        id: 'partners',
        label: 'Partners & Catalog',
        collapsible: true,
        items: [
          { name: 'Directory & Edit', path: '/directory', icon: Users, roles: PARTNER_MGMT_ROLES },
          { name: 'KYC Desk', path: '/kyc', icon: FileCheck, roles: PARTNER_MGMT_ROLES },
          { name: 'Menu & Price Control', path: '/menu-manager', icon: UtensilsCrossed, roles: PARTNER_MGMT_ROLES, badge: pendingPriceCount },
          { name: 'Reviews & Ratings', path: '/reviews', icon: Star, roles: SUPPORT_ROLES },
          { name: 'Top-5 Leaderboard', path: '/leaderboard', icon: Trophy, roles: PARTNER_MGMT_ROLES }
        ]
      },
      {
        id: 'growth',
        label: 'Growth & Storefront',
        collapsible: true,
        items: [
          { name: 'App CMS & Zones', path: '/cms', icon: ImageIcon, roles: GROWTH_ROLES },
          { name: 'Promotions', path: '/promotions', icon: Sparkles, roles: GROWTH_ROLES },
          { name: 'Push Notifications', path: '/push-notifications', icon: BellRing, roles: GROWTH_ROLES },
          { name: 'Packaging Store', path: '/packaging', icon: Package, roles: [...GROWTH_ROLES, 'FINANCE_ADMIN'] }
        ]
      },
      {
        id: 'finance',
        label: 'Finance & Governance',
        collapsible: true,
        items: [
          { name: 'Finance Console', path: '/finance', icon: BadgeDollarSign, roles: FINANCE_ROLES },
          { name: 'Financial Archive', path: '/finance-archive', icon: Archive, roles: FINANCE_ROLES },
          { name: 'Super Admin Team', path: '/team', icon: ShieldAlert, roles: ['SUPER_ADMIN'] }
        ]
      }
    ],
    [openIssuesCount, pendingPriceCount]
  );

  const [openGroups, setOpenGroups] = useState({
    operations: true,
    partners: false,
    growth: false,
    finance: true
  });

  // Auto-expand the domain containing the current active route
  useEffect(() => {
    const activeSection = navSections.find((sec) =>
      sec.items.some((item) => item.path === location.pathname)
    );
    if (activeSection && activeSection.collapsible) {
      setOpenGroups((prev) => (prev[activeSection.id] ? prev : { ...prev, [activeSection.id]: true }));
    }
  }, [location.pathname, navSections]);

  const toggleGroup = (id) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex h-screen bg-light">
      <div className="w-64 bg-dark text-white flex flex-col shrink-0">
        {/* Brand Header */}
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <img
            src="/foodzy-logo.png"
            alt="Foodzy Logo"
            className="w-11 h-11 object-contain rounded-xl bg-white/10 p-1 shrink-0"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <div className="min-w-0">
            <h1 className="text-xl font-black text-white tracking-tight leading-none">
              foodzy <span className="text-emerald-400">admin</span>
            </h1>
            <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-widest font-bold truncate">
              {user?.role_type?.replaceAll('_', ' ') || 'SUPER ADMIN'}
            </p>
          </div>
        </div>

        {/* Zone Scope Selector (Super Admin Switcher / Locked Staff Zone) */}
        <div className="px-3 pt-3">
          {user?.role_type === 'SUPER_ADMIN' ? (
            <div className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-2">
              <label className="text-[9.5px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1 mb-1">
                <MapPin className="w-3 h-3 text-emerald-400" /> Active Zone View
              </label>
              <select
                value={selectedZoneScope}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedZoneScope(val);
                  if (val === 'ALL') localStorage.removeItem('adminSelectedZone');
                  else localStorage.setItem('adminSelectedZone', val);
                  window.location.reload();
                }}
                className="w-full bg-dark text-white text-xs font-bold rounded-lg px-2 py-1.5 border border-white/15 outline-none cursor-pointer"
              >
                <option value="ALL">All Service Zones (Global)</option>
                {namedZones.map((z) => (
                  <option key={z.id} value={z.name}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
          ) : Array.isArray(user?.assigned_zones) && user.assigned_zones.length > 0 ? (
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2 text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Zone: {user.assigned_zones.join(', ')}</span>
            </div>
          ) : null}
        </div>

        {/* Domain-Grouped Navigation */}
        <nav className="flex-1 px-3 py-3 space-y-3 overflow-y-auto">
          {navSections.map((section) => {
            const visibleItems = section.items.filter((item) =>
              item.roles.includes(user?.role_type)
            );
            if (visibleItems.length === 0) return null;

            const isExpanded = !section.collapsible || Boolean(openGroups[section.id]);
            const sectionBadgeTotal = visibleItems.reduce(
              (sum, it) => sum + Number(it.badge || 0),
              0
            );

            return (
              <div key={section.id} className="space-y-1">
                {section.collapsible && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-gray-400 hover:text-gray-200 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
                      )}
                      {section.label}
                    </span>
                    {!isExpanded && sectionBadgeTotal > 0 && (
                      <span className="px-1.5 py-0.5 text-[9.5px] font-black rounded-full bg-red-500 text-white">
                        {sectionBadgeTotal}
                      </span>
                    )}
                  </button>
                )}

                {isExpanded && (
                  <div className="space-y-1">
                    {visibleItems.map((item) => {
                      const isActive = location.pathname === item.path;
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.name}
                          to={item.path}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-all ${
                            isActive
                              ? 'bg-brand text-white font-semibold shadow-lg shadow-brand/25'
                              : 'text-gray-300/80 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center min-w-0">
                            <Icon className="w-4 h-4 mr-2.5 shrink-0" />
                            <span className="truncate">{item.name}</span>
                          </div>
                          {item.badge > 0 && (
                            <span className="ml-2 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-red-500 text-white animate-pulse shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sign Out */}
        <div className="p-3 border-t border-white/10">
          <button
            onClick={logout}
            className="flex items-center w-full px-3.5 py-2.5 text-sm text-gray-400 hover:text-red-400 hover:bg-white/5 rounded-xl transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4 mr-3" />
            Sign Out
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-6 lg:p-8">
        {children}
      </div>
    </div>
  );
}
