import { useState, useEffect, useContext, useCallback } from 'react';
import { AuthContext } from '../context/AuthContext';
import {
  ShieldAlert, UserPlus, Trash2, Clock, XCircle, ShieldCheck,
  RefreshCw, ChevronDown, ChevronUp, Activity, MapPin, Edit2
} from 'lucide-react';
import api from '../config/api';

const ROLE_OPTIONS = [
  { value: 'ZONE_MANAGER', label: 'Zone Manager (Zone Ops, KYC, Menus, CMS & Promotions)' },
  { value: 'OPS_DISPATCHER', label: 'Ops Dispatcher (Fleet Control Tower, Live Orders & Issue Desk)' },
  { value: 'SUPPORT_AGENT', label: 'Support Agent (Issue Desk, Reviews & Live Orders)' },
  { value: 'FINANCE_ADMIN', label: 'Finance Admin (Finance Console, Weekly Payouts & Archive)' },
  { value: 'SUPER_ADMIN', label: 'Super Admin (Full Global Access Across All Zones)' },
  { value: 'FIELD_ADMIN', label: 'Field Admin (Legacy Operations Role)' },
  { value: 'TECH_SUPPORT', label: 'Tech Support (Legacy Support Role)' }
];

const ROLE_COLORS = {
  SUPER_ADMIN: 'bg-purple-100 text-purple-700 border-purple-200',
  FINANCE_ADMIN: 'bg-blue-100 text-blue-700 border-blue-200',
  ZONE_MANAGER: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  OPS_DISPATCHER: 'bg-teal-100 text-teal-800 border-teal-200',
  SUPPORT_AGENT: 'bg-amber-100 text-amber-800 border-amber-200',
  FIELD_ADMIN: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TECH_SUPPORT: 'bg-orange-100 text-orange-800 border-orange-200'
};

export default function Team() {
  const { user } = useContext(AuthContext);
  const [activeTab, setActiveTab] = useState('MEMBERS');
  const [isSyncing, setIsSyncing] = useState(true);
  const [expandedAdminId, setExpandedAdminId] = useState(null);
  const [availableZones, setAvailableZones] = useState([]);

  const [team, setTeam] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('adminTeamCache') || '{}');
      return Array.isArray(cached.team) ? cached.team : [];
    } catch {
      return [];
    }
  });

  const [logs, setLogs] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('adminTeamCache') || '{}');
      return Array.isArray(cached.logs) ? cached.logs : [];
    } catch {
      return [];
    }
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [customZoneInput, setCustomZoneInput] = useState('');
  const [formData, setFormData] = useState({
    fullName: '',
    phoneNumber: '+91',
    roleType: 'ZONE_MANAGER',
    assignedZones: []
  });

  const fetchData = useCallback(async () => {
    if (user?.role_type !== 'SUPER_ADMIN') return;
    try {
      setIsSyncing(true);
      const [teamRes, logsRes, geoRes] = await Promise.all([
        api.get('/admin/team'),
        api.get('/admin/audit-logs'),
        api.get('/admin/geofence').catch(() => ({ data: { service_zones: [] } }))
      ]);
      const nextTeam = teamRes.data || [];
      const nextLogs = logsRes.data || [];
      const nextZones = Array.isArray(geoRes.data?.service_zones) ? geoRes.data.service_zones : [];

      setTeam(nextTeam);
      setLogs(nextLogs);
      setAvailableZones(nextZones);
      localStorage.setItem('adminTeamCache', JSON.stringify({ team: nextTeam, logs: nextLogs }));
    } catch (err) {
      console.error('Failed to fetch Super Admin team data', err);
    } finally {
      setIsSyncing(false);
    }
  }, [user?.role_type]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openCreateModal = () => {
    setEditingMember(null);
    setCustomZoneInput('');
    setFormData({
      fullName: '',
      phoneNumber: '+91',
      roleType: 'ZONE_MANAGER',
      assignedZones: []
    });
    setIsModalOpen(true);
  };

  const openEditModal = (member) => {
    const existingZones = Array.isArray(member.assigned_zones) ? member.assigned_zones : [];
    setEditingMember(member);
    setCustomZoneInput('');
    setFormData({
      fullName: member.full_name || '',
      phoneNumber: member.phone_number || '+91',
      roleType: member.role_type || 'ZONE_MANAGER',
      assignedZones: existingZones
    });
    setIsModalOpen(true);
  };

  const toggleZoneSelection = (zoneName) => {
    setFormData((prev) => {
      const current = Array.isArray(prev.assignedZones) ? prev.assignedZones : [];
      const exists = current.some((z) => z.toLowerCase() === zoneName.toLowerCase());
      return {
        ...prev,
        assignedZones: exists
          ? current.filter((z) => z.toLowerCase() !== zoneName.toLowerCase())
          : [...current, zoneName]
      };
    });
  };

  const addCustomZoneTag = () => {
    const cleaned = customZoneInput.trim();
    if (!cleaned) return;
    setFormData((prev) => {
      const current = Array.isArray(prev.assignedZones) ? prev.assignedZones : [];
      if (current.some((z) => z.toLowerCase() === cleaned.toLowerCase())) return prev;
      return { ...prev, assignedZones: [...current, cleaned] };
    });
    setCustomZoneInput('');
  };

  const handleSaveAdmin = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/team', {
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber,
        roleType: formData.roleType,
        assignedZones: formData.roleType === 'SUPER_ADMIN' ? [] : formData.assignedZones
      });
      setIsModalOpen(false);
      setEditingMember(null);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save admin privileges.');
    }
  };

  const handleRevoke = async (id, name) => {
    if (
      !window.confirm(
        `WARNING: Revoke admin access for ${name}? They will immediately revert to a standard customer account.`
      )
    ) {
      return;
    }

    try {
      await api.delete(`/admin/team/${id}`);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to revoke access.');
    }
  };

  if (user?.role_type !== 'SUPER_ADMIN') {
    return (
      <div className="flex flex-col items-center justify-center mt-32 text-gray-500">
        <ShieldAlert className="w-16 h-16 text-red-400 mb-4" />
        <h2 className="text-2xl font-bold text-gray-800">Super Admin Access Required</h2>
        <p>You do not have clearance to view this module.</p>
      </div>
    );
  }

  const adminCards = team.map((member) => {
    const memberLogs = logs.filter(
      (l) => String(l.admin_id) === String(member.id) || l.admin_name === member.full_name
    );
    return {
      id: member.id,
      name: member.full_name,
      phone: member.phone_number,
      role: member.role_type || 'ADMIN',
      assignedZones: Array.isArray(member.assigned_zones) ? member.assigned_zones : [],
      logs: memberLogs,
      lastActive: memberLogs[0]?.created_at || null
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-gray-800">Super Admin Security &amp; Zone Team</h2>
            {isSyncing && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 animate-pulse">
                Syncing...
              </span>
            )}
          </div>
          <p className="text-gray-500 text-sm">
            Assign role-based permissions and lock staff to specific service zones for operational privacy.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchData}
            title="Refresh Team & Logs"
            className="p-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-gray-600 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-brand' : ''}`} />
          </button>
          <button
            onClick={openCreateModal}
            className="flex items-center px-4 py-2 bg-dark text-white rounded-xl hover:bg-dark/90 transition-colors cursor-pointer text-sm font-semibold"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Assign Admin / Zone Staff
          </button>
        </div>
      </div>

      <div className="flex space-x-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('MEMBERS')}
          className={`flex items-center pb-3 px-4 font-medium text-sm transition-colors cursor-pointer ${
            activeTab === 'MEMBERS'
              ? 'border-b-2 border-brand text-brand'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <ShieldCheck className="w-4 h-4 mr-2" />
          Active Team ({team.length})
        </button>
        <button
          onClick={() => setActiveTab('LOGS')}
          className={`flex items-center pb-3 px-4 font-medium text-sm transition-colors cursor-pointer ${
            activeTab === 'LOGS'
              ? 'border-b-2 border-brand text-brand'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <Clock className="w-4 h-4 mr-2" />
          Admin Audit Log Cards ({logs.length} Events)
        </button>
      </div>

      {activeTab === 'MEMBERS' && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-4 font-medium">Staff Member</th>
                  <th className="p-4 font-medium">Contact</th>
                  <th className="p-4 font-medium">Role &amp; Clearance</th>
                  <th className="p-4 font-medium">Assigned Zone(s)</th>
                  <th className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {team.map((member) => {
                  const zones = Array.isArray(member.assigned_zones) ? member.assigned_zones : [];
                  return (
                    <tr key={member.id} className="hover:bg-gray-50/50">
                      <td className="p-4 font-semibold text-gray-800">{member.full_name}</td>
                      <td className="p-4 text-gray-600">{member.phone_number}</td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded border text-xs font-semibold ${
                            ROLE_COLORS[member.role_type] || 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {member.role_type ? member.role_type.replaceAll('_', ' ') : 'ADMIN'}
                        </span>
                      </td>
                      <td className="p-4">
                        {member.role_type === 'SUPER_ADMIN' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700">
                            Global (All Zones)
                          </span>
                        ) : zones.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {zones.map((z) => (
                              <span
                                key={z}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                              >
                                <MapPin className="w-3 h-3" /> {z}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-gray-400">All Zones (Unrestricted)</span>
                        )}
                      </td>
                      <td className="p-4 text-right space-x-1">
                        {member.id !== user.id ? (
                          <>
                            <button
                              onClick={() => openEditModal(member)}
                              className="text-gray-600 hover:bg-gray-100 p-2 rounded-lg cursor-pointer transition-colors"
                              title="Edit Role & Assigned Zones"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleRevoke(member.id, member.full_name)}
                              className="text-red-500 hover:bg-red-50 p-2 rounded-lg cursor-pointer transition-colors"
                              title="Revoke Access"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-gray-400 italic">Current User</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'LOGS' && (
        <div className="space-y-4">
          {adminCards.map((ac) => {
            const isExpanded = expandedAdminId === ac.id;
            return (
              <div key={ac.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div
                  onClick={() => setExpandedAdminId(isExpanded ? null : ac.id)}
                  className="p-5 flex items-center justify-between cursor-pointer hover:bg-gray-50/60 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-dark text-white flex items-center justify-center font-black text-base">
                      {(ac.name || 'A').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-gray-800 text-base">{ac.name}</h4>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${ROLE_COLORS[ac.role] || 'bg-gray-100 text-gray-700'}`}>
                          {ac.role.replaceAll('_', ' ')}
                        </span>
                        {ac.assignedZones.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            Zones: {ac.assignedZones.join(', ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {ac.phone} &bull; {ac.lastActive ? `Last Action: ${new Date(ac.lastActive).toLocaleString('en-IN')}` : 'No actions recorded yet'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 font-bold text-xs flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" />
                      {ac.logs.length} Logged Actions
                    </span>
                    {isExpanded ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-gray-100 bg-gray-50/50 p-4">
                    {ac.logs.length > 0 ? (
                      <div className="overflow-x-auto bg-white rounded-xl border border-gray-100">
                        <table className="w-full text-left text-xs whitespace-nowrap">
                          <thead className="bg-gray-50 text-gray-500">
                            <tr>
                              <th className="p-3 font-bold">Time</th>
                              <th className="p-3 font-bold">Action Event</th>
                              <th className="p-3 font-bold">Target</th>
                              <th className="p-3 font-bold">Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {ac.logs.map((log) => (
                              <tr key={log.id}>
                                <td className="p-3 text-gray-500">{new Date(log.created_at).toLocaleString('en-IN')}</td>
                                <td className="p-3 font-mono font-bold text-blue-600">{log.action}</td>
                                <td className="p-3 text-gray-700">{log.target_type} #{log.target_id}</td>
                                <td className="p-3">
                                  <pre className="text-[10px] text-gray-500 bg-gray-50 p-1.5 rounded border border-gray-100 max-w-md overflow-hidden text-ellipsis">
                                    {JSON.stringify(log.details)}
                                  </pre>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-center text-xs text-gray-400 py-4">No audit actions logged for {ac.name} yet.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-bold text-xl text-gray-800">
                {editingMember ? 'Edit Staff Role & Zones' : 'Assign Admin / Zone Staff'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-800 cursor-pointer"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveAdmin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand"
                  placeholder="e.g. Rahul Sharma"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Phone Number (OTP Login ID)
                </label>
                <input
                  type="tel"
                  required
                  disabled={Boolean(editingMember)}
                  value={formData.phoneNumber}
                  onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand disabled:bg-gray-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Role &amp; Function Access
                </label>
                <select
                  value={formData.roleType}
                  onChange={(e) => setFormData({ ...formData, roleType: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand bg-white"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {formData.roleType !== 'SUPER_ADMIN' && (
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-800">
                      Restrict to Service Zone(s) (Transparency &amp; Secrecy)
                    </label>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Select one or more zones (e.g. Kishtwar). Leave empty only if this staff member should access all zones.
                    </p>
                  </div>

                  {availableZones.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {availableZones.map((z) => {
                        const checked = formData.assignedZones.some(
                          (item) => item.toLowerCase() === String(z.name).toLowerCase()
                        );
                        return (
                          <button
                            type="button"
                            key={z.id}
                            onClick={() => toggleZoneSelection(z.name)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                              checked
                                ? 'bg-brand text-white border-brand'
                                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                            }`}
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            {z.name}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                      No named zones saved in App CMS &amp; Zones yet. You can add a zone name below or draw named zones in App CMS.
                    </p>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customZoneInput}
                      onChange={(e) => setCustomZoneInput(e.target.value)}
                      placeholder="Or type zone name (e.g. Kishtwar)"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomZoneTag}
                      className="px-3 py-1.5 bg-gray-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  {formData.assignedZones.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {formData.assignedZones.map((z) => (
                        <span
                          key={z}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold"
                        >
                          {z}
                          <button
                            type="button"
                            onClick={() => toggleZoneSelection(z)}
                            className="hover:text-red-600 cursor-pointer ml-0.5"
                          >
                            x
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-4 border-t border-gray-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg cursor-pointer text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-dark text-white rounded-lg hover:bg-dark/90 cursor-pointer font-semibold text-sm"
                >
                  {editingMember ? 'Save Changes' : 'Grant Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
