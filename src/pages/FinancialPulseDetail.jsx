import { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Download, RefreshCw, Search, DollarSign, Wallet, Layers,
  Receipt, CheckCircle, XCircle, Building2, Bike, ExternalLink, Calendar, ShieldAlert
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { fmtMoney } from '../utils/formatMoney';
import api from '../config/api';

const PULSE_TABS = [
  { key: 'gmv', label: 'Gross Merchandise', path: '/finance/gmv', icon: DollarSign },
  { key: 'pending-payouts', label: 'Pending Payout', path: '/finance/pending-payouts', icon: Wallet },
  { key: 'platform-fees', label: 'Platform Fee', path: '/finance/platform-fees', icon: Layers },
  { key: 'gst-collected', label: 'GST Collected', path: '/finance/gst-collected', icon: Receipt },
  { key: 'onboarding-fees', label: 'Rider Kit Fees', path: '/finance/onboarding-fees', icon: Bike }
];

function formatMonthLabel(ym) {
  if (!ym || ym === 'ALL') return 'All Time (Lifetime)';
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function FinancialPulseDetail({ metric = 'gmv' }) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const isAllowed = ['SUPER_ADMIN', 'FINANCE_ADMIN'].includes(user?.role_type);

  const [selectedMonth, setSelectedMonth] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [pulseData, setPulseData] = useState(null);

  // Pending Payouts specific state
  const [partnerBalances, setPartnerBalances] = useState({ riders: [], restaurants: [], all: [] });
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [onboardingData, setOnboardingData] = useState({
    month: 'ALL',
    availableMonths: [],
    defaultKitFee: 500,
    totalCollected: 0,
    paidCount: 0,
    unpaidCount: 0,
    riders: []
  });
  const [onboardingMonth, setOnboardingMonth] = useState('ALL');
  const [feeStatusFilter, setFeeStatusFilter] = useState('ALL');
  const [settleTarget, setSettleTarget] = useState(null);
  const [settleForm, setSettleForm] = useState({ amount: '', periodLabel: '', note: '' });
  const [settling, setSettling] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAllowed) return;
    try {
      setLoading(true);
      if (metric === 'pending-payouts') {
        const res = await api.get('/admin/finance/partner-balances');
        setPartnerBalances(res.data || { riders: [], restaurants: [], all: [] });
      } else if (metric === 'onboarding-fees') {
        const res = await api.get('/admin/finance/onboarding-fees', {
          params: { month: onboardingMonth || 'ALL' }
        });
        setOnboardingData(
          res.data || { month: 'ALL', availableMonths: [], defaultKitFee: 500, totalCollected: 0, paidCount: 0, unpaidCount: 0, riders: [] }
        );
      } else {
        const params = selectedMonth ? { month: selectedMonth } : {};
        const res = await api.get('/admin/finance/pulse-breakdown', { params });
        setPulseData(res.data || null);
        if (!selectedMonth && res.data?.month) {
          setSelectedMonth(res.data.month);
        }
      }
    } catch (err) {
      console.error('Failed to load Financial Pulse detail:', err);
    } finally {
      setLoading(false);
    }
  }, [isAllowed, metric, selectedMonth, onboardingMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openSettleModal = (partner) => {
    const avail = Number(partner?.available_balance || 0);
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 6);
    const fmt = (d) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    setSettleTarget(partner);
    setSettleForm({
      amount: avail > 0 ? avail.toFixed(2) : '',
      periodLabel: `Weekly Settlement (${fmt(start)} - ${fmt(end)})`,
      note: ''
    });
  };

  const handleConfirmWeeklySettle = async (e) => {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = Number(settleForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      alert('Please enter a valid settlement amount.');
      return;
    }
    try {
      setSettling(true);
      await api.post('/admin/finance/payouts/settle-direct', {
        userId: settleTarget.user_id,
        roleType: settleTarget.role_type,
        amount: amt,
        periodLabel: settleForm.periodLabel.trim() || 'Weekly Settlement',
        transaction_note: settleForm.note.trim()
      });
      setSettleTarget(null);
      await loadData();
    } catch (err) {
      alert(err?.response?.data?.error || 'Failed to settle weekly payout.');
    } finally {
      setSettling(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const list = Array.isArray(pulseData?.orders) ? pulseData.orders : [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (o) =>
        String(o.id).includes(q) ||
        String(o.restaurant_name || '').toLowerCase().includes(q) ||
        String(o.customer_name || '').toLowerCase().includes(q) ||
        String(o.payment_channel || '').toLowerCase().includes(q)
    );
  }, [pulseData, searchQuery]);

  const filteredPartners = useMemo(() => {
    const src =
      roleFilter === 'RESTAURANT'
        ? partnerBalances.restaurants || []
        : roleFilter === 'RIDER'
        ? partnerBalances.riders || []
        : partnerBalances.all || [];
    const q = searchQuery.trim().toLowerCase();
    return src.filter((p) => {
      if (!q) return true;
      return (
        String(p.partner_name || '').toLowerCase().includes(q) ||
        String(p.phone_number || '').toLowerCase().includes(q) ||
        String(p.role_type || '').toLowerCase().includes(q)
      );
    });
  }, [partnerBalances, roleFilter, searchQuery]);

  const filteredOnboardingRiders = useMemo(() => {
    const list = Array.isArray(onboardingData?.riders) ? onboardingData.riders : [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((r) => {
      if (feeStatusFilter === 'PAID' && !r.fee_paid) return false;
      if (feeStatusFilter === 'UNPAID' && r.fee_paid) return false;
      if (!q) return true;
      return (
        String(r.full_name || '').toLowerCase().includes(q) ||
        String(r.phone_number || '').toLowerCase().includes(q) ||
        String(r.razorpay_payment_id || '').toLowerCase().includes(q)
      );
    });
  }, [onboardingData, feeStatusFilter, searchQuery]);

  const payoutTotals = useMemo(() => {
    const rests = partnerBalances.restaurants || [];
    const riders = partnerBalances.riders || [];
    const restPayable = rests.reduce((s, r) => s + Number(r.active_payable_debt || 0), 0);
    const riderPayable = riders.reduce((s, r) => s + Number(r.active_payable_debt || 0), 0);
    const pendingReqs = [...rests, ...riders].reduce((s, r) => s + Number(r.total_pending || 0), 0);
    const readyNow = [...rests, ...riders].reduce((s, r) => s + Number(r.available_balance || 0), 0);
    return {
      totalPayable: restPayable + riderPayable,
      restPayable,
      riderPayable,
      pendingReqs,
      readyNow
    };
  }, [partnerBalances]);

  const handleExportCsv = () => {
    const suffix = metric === 'pending-payouts' ? 'live' : (pulseData?.month || 'current');
    if (metric === 'gmv') {
      downloadCsv(
        `foodzy-gmv-${suffix}.csv`,
        ['Order ID', 'Date', 'Customer', 'Restaurant', 'Payment', 'Food Subtotal', 'Delivery Fee', 'Total GMV'],
        filteredOrders.map((o) => [
          `FZ-${o.id}`,
          new Date(o.created_at).toLocaleString('en-IN'),
          o.customer_name,
          o.restaurant_name,
          o.payment_channel,
          fmtMoney(o.food_subtotal),
          fmtMoney(o.delivery_fee),
          fmtMoney(o.total_amount)
        ])
      );
    } else if (metric === 'platform-fees') {
      downloadCsv(
        `foodzy-platform-fees-${suffix}.csv`,
        ['Order ID', 'Date', 'Restaurant', 'Food Base', 'Comm %', 'Rest Commission', 'Food Platform Fee', 'Delivery Platform Fee', 'Total Platform Fee'],
        filteredOrders.map((o) => [
          `FZ-${o.id}`,
          new Date(o.created_at).toLocaleString('en-IN'),
          o.restaurant_name,
          fmtMoney(o.food_subtotal),
          `${o.effective_comm_pct}%`,
          fmtMoney(o.rest_platform_fee),
          fmtMoney(o.food_platform_fee),
          fmtMoney(o.delivery_platform_fee),
          fmtMoney(o.total_platform_fee)
        ])
      );
    } else if (metric === 'gst-collected') {
      downloadCsv(
        `foodzy-gst-collected-${suffix}.csv`,
        ['Order ID', 'Date', 'Restaurant', 'Food Base', 'Food GST', 'Delivery GST', 'Platform Fee GST', 'Total GST', 'Rest TDS (1%)'],
        filteredOrders.map((o) => [
          `FZ-${o.id}`,
          new Date(o.created_at).toLocaleString('en-IN'),
          o.restaurant_name,
          fmtMoney(o.food_subtotal),
          fmtMoney(o.food_gst),
          fmtMoney(o.delivery_gst),
          fmtMoney(o.platform_fee_gst),
          fmtMoney(o.total_gst),
          fmtMoney(o.rest_tds)
        ])
      );
    } else if (metric === 'onboarding-fees') {
      downloadCsv(
        'foodzy-rider-equipment-fees.csv',
        ['Rider ID', 'Rider Name', 'Phone', 'KYC Status', 'Fee Status', 'Amount Paid', 'Razorpay Payment ID', 'Paid At'],
        filteredOnboardingRiders.map((r) => [
          r.rider_id,
          r.full_name || '',
          r.phone_number || '',
          r.approval_status || '',
          r.fee_paid ? 'PAID' : 'DUE',
          fmtMoney(r.amount_paid),
          r.razorpay_payment_id || '',
          r.fee_paid_at ? new Date(r.fee_paid_at).toLocaleString('en-IN') : ''
        ])
      );
    } else {
      downloadCsv(
        'foodzy-pending-payouts.csv',
        ['Partner', 'Role', 'Phone', 'Completed Orders', 'Lifetime Earned', 'Total Settled', 'Pending Request', 'Available Payable'],
        filteredPartners.map((p) => [
          p.partner_name,
          p.role_type,
          p.phone_number || '',
          p.completed_count || 0,
          fmtMoney(p.lifetime_earnings),
          fmtMoney(p.total_paid),
          fmtMoney(p.total_pending),
          fmtMoney(p.available_balance)
        ])
      );
    }
  };

  if (!isAllowed) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-10 text-center max-w-lg mx-auto mt-10">
        <ShieldAlert className="w-10 h-10 text-red-500 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-gray-900">Finance Access Required</h2>
        <p className="text-sm text-gray-500 mt-1">
          Only Super Admin and Finance Admin accounts can inspect detailed financial ledgers.
        </p>
      </div>
    );
  }

  const meta = {
    gmv: {
      title: 'Gross Merchandise Value (GMV)',
      subtitle: 'Complete order-level revenue ledger, Online vs. COD split, and restaurant GMV rankings',
      accent: 'text-green-700'
    },
    'pending-payouts': {
      title: 'Pending Partner Payouts',
      subtitle: 'Live unpaid Restaurant and Rider balances with one-click Admin Weekly Payout settlement',
      accent: 'text-emerald-700'
    },
    'platform-fees': {
      title: 'Platform Fee Breakdown',
      subtitle: 'Exact order-by-order split of Restaurant Commission, Customer Food Fee, and Rider Delivery Fee',
      accent: 'text-indigo-700'
    },
    'gst-collected': {
      title: 'GST & Tax Collected Ledger',
      subtitle: 'CA-ready breakdown of Food GST, Delivery GST, Platform Fee GST, and Restaurant TDS',
      accent: 'text-purple-700'
    },
    'onboarding-fees': {
      title: 'Rider Equipment & Kit Fees',
      subtitle: 'Complete ledger of onboarding & uniform/bag equipment fee collections from riders',
      accent: 'text-amber-700'
    }
  }[metric] || { title: 'Financial Pulse', subtitle: '', accent: 'text-emerald-700' };

  const sum = pulseData?.summary || {};
  const rates = pulseData?.rates || {};
  const restSummary = Array.isArray(pulseData?.restaurantSummary) ? pulseData.restaurantSummary : [];

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <button
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-800 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Command Center
          </button>
          <h2 className="text-2xl font-black text-gray-900">{meta.title}</h2>
          <p className="text-sm text-gray-500 mt-0.5">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {metric !== 'pending-payouts' && (
            <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-gray-400" />
              <select
                value={metric === 'onboarding-fees' ? onboardingMonth : (selectedMonth || pulseData?.month || '')}
                onChange={(e) =>
                  metric === 'onboarding-fees'
                    ? setOnboardingMonth(e.target.value)
                    : setSelectedMonth(e.target.value)
                }
                className="text-xs font-bold text-gray-800 bg-transparent outline-none cursor-pointer"
              >
                {((metric === 'onboarding-fees' ? onboardingData?.availableMonths : pulseData?.availableMonths) || []).map((ym) => (
                  <option key={ym} value={ym}>
                    {formatMonthLabel(ym)}
                  </option>
                ))}
                <option value="ALL">All Time (Lifetime)</option>
              </select>
            </div>
          )}

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-800 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>

          <button
            onClick={() => navigate('/finance')}
            className="px-3.5 py-2 bg-brand text-white hover:opacity-95 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Open Finance Console <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={loadData}
            className="p-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 text-gray-700 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Dedicated Pulse Switcher Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-gray-200 w-fit">
        {PULSE_TABS.map((t) => {
          const Icon = t.icon;
          const active = metric === t.key;
          return (
            <button
              key={t.key}
              onClick={() => {
                setSearchQuery('');
                navigate(t.path);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                active
                  ? 'bg-brand text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* KPI STRIP PER METRIC */}
      {metric === 'gmv' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Total GMV</p>
            <p className="text-2xl font-black text-green-700 mt-1">&#8377;{fmtMoney(sum.grossMerchandiseValue)}</p>
            <p className="text-xs text-gray-500 mt-1">{sum.completedOrders || 0} completed orders</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Online (Razorpay)</p>
            <p className="text-2xl font-black text-blue-700 mt-1">&#8377;{fmtMoney(sum.onlineGmv)}</p>
            <p className="text-xs text-gray-500 mt-1">Prepaid digital orders</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Cash on Delivery</p>
            <p className="text-2xl font-black text-amber-600 mt-1">&#8377;{fmtMoney(sum.codGmv)}</p>
            <p className="text-xs text-gray-500 mt-1">Collected by riders</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Avg Order Value</p>
            <p className="text-2xl font-black text-gray-900 mt-1">&#8377;{fmtMoney(sum.avgOrderValue)}</p>
            <p className="text-xs text-gray-500 mt-1">{formatMonthLabel(pulseData?.month)}</p>
          </div>
        </div>
      )}

      {metric === 'pending-payouts' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Total Net Payable</p>
            <p className="text-2xl font-black text-emerald-700 mt-1">&#8377;{fmtMoney(payoutTotals.totalPayable)}</p>
            <p className="text-xs text-gray-500 mt-1">Active unpaid partner debt</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Restaurants Due</p>
            <p className="text-2xl font-black text-red-600 mt-1">&#8377;{fmtMoney(payoutTotals.restPayable)}</p>
            <p className="text-xs text-gray-500 mt-1">{(partnerBalances.restaurants || []).length} kitchen accounts</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Riders Due</p>
            <p className="text-2xl font-black text-blue-700 mt-1">&#8377;{fmtMoney(payoutTotals.riderPayable)}</p>
            <p className="text-xs text-gray-500 mt-1">{(partnerBalances.riders || []).length} fleet accounts</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Ready to Settle Now</p>
            <p className="text-2xl font-black text-gray-900 mt-1">&#8377;{fmtMoney(payoutTotals.readyNow)}</p>
            <p className="text-xs text-amber-700 mt-1">
              {payoutTotals.pendingReqs > 0 ? `\u20B9${fmtMoney(payoutTotals.pendingReqs)} in pending requests` : 'No pending requests holding funds'}
            </p>
          </div>
        </div>
      )}

      {metric === 'platform-fees' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Total Platform Fees</p>
            <p className="text-2xl font-black text-indigo-700 mt-1">&#8377;{fmtMoney(sum.totalPlatformFees)}</p>
            <p className="text-xs text-gray-500 mt-1">{sum.completedOrders || 0} settled orders</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Restaurant Commission</p>
            <p className="text-2xl font-black text-gray-900 mt-1">&#8377;{fmtMoney(sum.monthRestPlatformFee)}</p>
            <p className="text-xs text-gray-500 mt-1">Default {rates.defaultCommPct ?? 10}% (or custom)</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Customer Food Fee</p>
            <p className="text-2xl font-black text-emerald-700 mt-1">&#8377;{fmtMoney(sum.totalFoodPlatformFee)}</p>
            <p className="text-xs text-gray-500 mt-1">{rates.foodFeePct ?? 5}% on food subtotal</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Delivery Platform Fee</p>
            <p className="text-2xl font-black text-blue-700 mt-1">&#8377;{fmtMoney(sum.totalDeliveryPlatformFee)}</p>
            <p className="text-xs text-gray-500 mt-1">{rates.delivFeePct ?? 5}% on delivery base</p>
          </div>
        </div>
      )}

      {metric === 'gst-collected' && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
            <p className="text-xs font-bold text-purple-500 uppercase">Total GST Collected</p>
            <p className="text-2xl font-black text-purple-700 mt-1">&#8377;{fmtMoney(sum.totalGst)}</p>
            <p className="text-xs text-gray-500 mt-1">Filing total ({formatMonthLabel(pulseData?.month)})</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Food GST ({rates.foodGstPct ?? 5}%)</p>
            <p className="text-2xl font-black text-gray-900 mt-1">&#8377;{fmtMoney(sum.monthFoodGst)}</p>
            <p className="text-xs text-gray-500 mt-1">Section 9(5) ECO food tax</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Delivery GST ({rates.delivGstPct ?? 18}%)</p>
            <p className="text-2xl font-black text-blue-700 mt-1">&#8377;{fmtMoney(sum.monthDeliveryGst)}</p>
            <p className="text-xs text-gray-500 mt-1">Delivery service tax</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Fee GST ({rates.platFeeGstPct ?? 18}%)</p>
            <p className="text-2xl font-black text-indigo-700 mt-1">&#8377;{fmtMoney(sum.monthPlatformFeeGst)}</p>
            <p className="text-xs text-gray-500 mt-1">On &#8377;{fmtMoney(sum.totalPlatformFees)} fees</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-sm">
            <p className="text-xs font-bold text-amber-600 uppercase">Rest. TDS ({rates.restTdsPct ?? 1}%)</p>
            <p className="text-2xl font-black text-amber-700 mt-1">&#8377;{fmtMoney(sum.totalRestTds)}</p>
            <p className="text-xs text-gray-500 mt-1">Sec 194-O reference</p>
          </div>
        </div>
      )}

      {metric === 'onboarding-fees' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-sm">
            <p className="text-xs font-bold text-amber-600 uppercase">Total Kit Fees Collected</p>
            <p className="text-2xl font-black text-amber-700 mt-1">&#8377;{fmtMoney(onboardingData.totalCollected)}</p>
            <p className="text-xs text-gray-500 mt-1">Non-order equipment revenue</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Riders Paid</p>
            <p className="text-2xl font-black text-emerald-700 mt-1">{onboardingData.paidCount || 0}</p>
            <p className="text-xs text-gray-500 mt-1">Onboarding fee verified</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Riders Pending Fee</p>
            <p className="text-2xl font-black text-red-600 mt-1">{onboardingData.unpaidCount || 0}</p>
            <p className="text-xs text-gray-500 mt-1">Awaiting kit submission</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs font-bold text-gray-400 uppercase">Configured Kit Fee</p>
            <p className="text-2xl font-black text-gray-900 mt-1">&#8377;{fmtMoney(onboardingData.defaultKitFee)}</p>
            <p className="text-xs text-gray-500 mt-1">Editable in Finance Console</p>
          </div>
        </div>
      )}

      {/* RESTAURANT SUMMARY STRIP FOR GMV / PLATFORM FEES / GST */}
      {metric !== 'pending-payouts' && metric !== 'onboarding-fees' && restSummary.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 bg-gray-50/70">
            <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brand" />
              Restaurant-Wise Summary ({restSummary.length} Kitchens)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-gray-50 text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="p-3.5">Restaurant</th>
                  <th className="p-3.5">Orders</th>
                  <th className="p-3.5">Food Subtotal</th>
                  <th className="p-3.5">Gross GMV</th>
                  <th className="p-3.5">Rest. Commission</th>
                  <th className="p-3.5">Total Platform Fee</th>
                  <th className="p-3.5">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {restSummary.map((r) => (
                  <tr key={r.restaurant_id} className="hover:bg-gray-50/70">
                    <td className="p-3.5 font-bold text-gray-900">{r.restaurant_name}</td>
                    <td className="p-3.5 font-semibold text-gray-700">{r.orders_count}</td>
                    <td className="p-3.5">&#8377;{fmtMoney(r.food_subtotal)}</td>
                    <td className="p-3.5 font-bold text-green-700">&#8377;{fmtMoney(r.gmv)}</td>
                    <td className="p-3.5 font-semibold text-indigo-700">&#8377;{fmtMoney(r.rest_platform_fee)}</td>
                    <td className="p-3.5 font-bold text-indigo-800">&#8377;{fmtMoney(r.total_platform_fee)}</td>
                    <td className="p-3.5 font-bold text-purple-700">&#8377;{fmtMoney(r.total_gst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MAIN SEARCH + FILTER + DETAILED TABLE */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50/60">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm text-gray-900">
              {metric === 'pending-payouts'
                ? `Partner Payable Ledger (${filteredPartners.length})`
                : metric === 'onboarding-fees'
                ? `Rider Equipment Fee Ledger (${filteredOnboardingRiders.length} Riders)`
                : `Order-Level Ledger (${filteredOrders.length} Completed Orders)`}
            </h3>
            {metric === 'pending-payouts' && (
              <div className="flex gap-1 ml-2">
                {['ALL', 'RESTAURANT', 'RIDER'].map((r) => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      roleFilter === r
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {r === 'ALL' ? 'All' : r === 'RESTAURANT' ? 'Restaurants' : 'Riders'}
                  </button>
                ))}
              </div>
            )}
            {metric === 'onboarding-fees' && (
              <div className="flex gap-1 ml-2">
                {['ALL', 'PAID', 'UNPAID'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setFeeStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      feeStatusFilter === st
                        ? 'bg-amber-600 text-white'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {st === 'ALL' ? 'All Riders' : st === 'PAID' ? 'Paid' : 'Pending'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                metric === 'pending-payouts'
                  ? 'Search partner name or phone...'
                  : metric === 'onboarding-fees'
                  ? 'Search rider name, phone or payment ID...'
                  : 'Search order #, restaurant, customer...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-gray-200 rounded-xl outline-none focus:border-brand"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {metric === 'onboarding-fees' ? (
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-gray-50 text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="p-4">Rider</th>
                  <th className="p-4">KYC Status</th>
                  <th className="p-4">Kit Fee Status</th>
                  <th className="p-4">Amount Collected</th>
                  <th className="p-4">Payment Reference</th>
                  <th className="p-4">Paid On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOnboardingRiders.map((r) => (
                  <tr key={r.rider_id} className="hover:bg-gray-50/60">
                    <td className="p-4">
                      <div className="font-bold text-gray-900">{r.full_name || `Rider #${r.rider_id}`}</div>
                      <div className="text-[11px] text-gray-500">{r.phone_number || 'No phone'}</div>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-bold text-[10px]">
                        {r.approval_status}
                      </span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${
                          r.fee_paid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.fee_paid ? 'ONBOARDING PAID' : 'FEE DUE'}
                      </span>
                    </td>
                    <td className="p-4 font-black text-sm text-amber-700">
                      &#8377;{fmtMoney(r.amount_paid)}
                    </td>
                    <td className="p-4 font-mono text-[11px] text-gray-600">
                      {r.razorpay_payment_id || (r.fee_paid ? 'Recorded / Manual' : '-')}
                    </td>
                    <td className="p-4 text-gray-500">
                      {r.fee_paid_at
                        ? new Date(r.fee_paid_at).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                        : r.fee_paid
                        ? 'Prior to timestamp log'
                        : '-'}
                    </td>
                  </tr>
                ))}
                {!loading && filteredOnboardingRiders.length === 0 && (
                  <tr>
                    <td colSpan="6" className="p-10 text-center text-gray-400">
                      No rider equipment fee records match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : metric === 'pending-payouts' ? (
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-gray-50 text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="p-4">Partner</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Completed</th>
                  <th className="p-4">Lifetime Earned</th>
                  <th className="p-4">Total Settled</th>
                  <th className="p-4">Net Payable</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredPartners.map((p) => {
                  const avail = Number(p.available_balance || 0);
                  return (
                    <tr key={`${p.role_type}-${p.user_id}`} className="hover:bg-gray-50/60">
                      <td className="p-4">
                        <div className="font-bold text-gray-900">{p.partner_name}</div>
                        <div className="text-[11px] text-gray-500">{p.phone_number || 'No phone'}</div>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] ${
                            p.role_type === 'RESTAURANT'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {p.role_type === 'RESTAURANT' ? <Building2 className="w-3 h-3" /> : <Bike className="w-3 h-3" />}
                          {p.role_type}
                        </span>
                      </td>
                      <td className="p-4 font-semibold text-gray-700">{p.completed_count || 0}</td>
                      <td className="p-4 font-semibold text-gray-800">&#8377;{fmtMoney(p.lifetime_earnings)}</td>
                      <td className="p-4 font-semibold text-blue-700">&#8377;{fmtMoney(p.total_paid)}</td>
                      <td className="p-4">
                        <div className={`font-black text-sm ${avail > 0 ? 'text-emerald-700' : 'text-gray-400'}`}>
                          &#8377;{fmtMoney(p.active_payable_debt)}
                        </div>
                        {Number(p.total_pending || 0) > 0 && (
                          <div className="text-[10px] text-amber-700 font-bold">
                            &#8377;{fmtMoney(p.total_pending)} pending request
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-right space-x-2">
                        <button
                          onClick={() => navigate(`/finance/ledger/${p.role_type}/${p.user_id}`)}
                          className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Statement
                        </button>
                        <button
                          disabled={avail <= 0}
                          onClick={() => openSettleModal(p)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                            avail > 0
                              ? 'bg-brand text-white hover:opacity-95 cursor-pointer'
                              : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          }`}
                        >
                          <CheckCircle className="w-3.5 h-3.5" /> Settle Weekly
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!loading && filteredPartners.length === 0 && (
                  <tr>
                    <td colSpan="7" className="p-10 text-center text-gray-400">
                      No partner balances match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-gray-50 text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="p-4">Order</th>
                  <th className="p-4">Date &amp; Time</th>
                  <th className="p-4">Restaurant</th>
                  {metric === 'gmv' && (
                    <>
                      <th className="p-4">Customer</th>
                      <th className="p-4">Payment</th>
                      <th className="p-4">Food Subtotal</th>
                      <th className="p-4">Delivery Fee</th>
                      <th className="p-4">Total GMV</th>
                    </>
                  )}
                  {metric === 'platform-fees' && (
                    <>
                      <th className="p-4">Food Base</th>
                      <th className="p-4">Comm %</th>
                      <th className="p-4">Rest. Comm</th>
                      <th className="p-4">Food Fee</th>
                      <th className="p-4">Delivery Fee</th>
                      <th className="p-4">Total Platform Fee</th>
                    </>
                  )}
                  {metric === 'gst-collected' && (
                    <>
                      <th className="p-4">Food Base</th>
                      <th className="p-4">Food GST</th>
                      <th className="p-4">Delivery GST</th>
                      <th className="p-4">Platform Fee GST</th>
                      <th className="p-4">Total GST</th>
                      <th className="p-4">Rest. TDS</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-gray-50/60">
                    <td className="p-4 font-bold text-gray-900">#FZ-{o.id}</td>
                    <td className="p-4 text-gray-500">
                      {o.created_at ? new Date(o.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'}
                    </td>
                    <td className="p-4 font-semibold text-gray-800">{o.restaurant_name}</td>

                    {metric === 'gmv' && (
                      <>
                        <td className="p-4 text-gray-700">{o.customer_name}</td>
                        <td className="p-4">
                          <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${o.payment_channel === 'ONLINE' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'}`}>
                            {o.payment_channel}
                          </span>
                        </td>
                        <td className="p-4">&#8377;{fmtMoney(o.food_subtotal)}</td>
                        <td className="p-4">&#8377;{fmtMoney(o.delivery_fee)}</td>
                        <td className="p-4 font-black text-green-700">&#8377;{fmtMoney(o.total_amount)}</td>
                      </>
                    )}

                    {metric === 'platform-fees' && (
                      <>
                        <td className="p-4">&#8377;{fmtMoney(o.food_subtotal)}</td>
                        <td className="p-4 font-semibold text-gray-600">{o.effective_comm_pct}%</td>
                        <td className="p-4 font-semibold">&#8377;{fmtMoney(o.rest_platform_fee)}</td>
                        <td className="p-4 font-semibold text-emerald-700">&#8377;{fmtMoney(o.food_platform_fee)}</td>
                        <td className="p-4 font-semibold text-blue-700">&#8377;{fmtMoney(o.delivery_platform_fee)}</td>
                        <td className="p-4 font-black text-indigo-700">&#8377;{fmtMoney(o.total_platform_fee)}</td>
                      </>
                    )}

                    {metric === 'gst-collected' && (
                      <>
                        <td className="p-4">&#8377;{fmtMoney(o.food_subtotal)}</td>
                        <td className="p-4 font-semibold">&#8377;{fmtMoney(o.food_gst)}</td>
                        <td className="p-4 font-semibold text-blue-700">&#8377;{fmtMoney(o.delivery_gst)}</td>
                        <td className="p-4 font-semibold text-indigo-700">&#8377;{fmtMoney(o.platform_fee_gst)}</td>
                        <td className="p-4 font-black text-purple-700">&#8377;{fmtMoney(o.total_gst)}</td>
                        <td className="p-4 font-semibold text-amber-700">&#8377;{fmtMoney(o.rest_tds)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {!loading && filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan="9" className="p-10 text-center text-gray-400">
                      No completed orders recorded for {formatMonthLabel(pulseData?.month)}. Switch the month selector to All Time to inspect historical orders.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Inline Weekly Settlement Modal (for Pending Payout page) */}
      {settleTarget && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="font-bold text-lg text-gray-900">Settle Weekly Payout</h3>
                <p className="text-xs text-gray-500">
                  {settleTarget.partner_name} ({settleTarget.role_type})
                </p>
              </div>
              <button onClick={() => setSettleTarget(null)} className="text-gray-400 hover:text-gray-700 cursor-pointer">
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 mb-4 flex justify-between items-center text-sm">
              <span className="text-emerald-800 font-semibold">Available Payable</span>
              <span className="text-emerald-900 font-black text-lg">&#8377;{fmtMoney(settleTarget.available_balance)}</span>
            </div>
            <form onSubmit={handleConfirmWeeklySettle} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Settlement Amount (&#8377;)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Number(settleTarget.available_balance || 0)}
                  required
                  value={settleForm.amount}
                  onChange={(e) => setSettleForm({ ...settleForm, amount: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Period Label</label>
                <input
                  type="text"
                  required
                  value={settleForm.periodLabel}
                  onChange={(e) => setSettleForm({ ...settleForm, periodLabel: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">UTR / Bank Reference (Optional)</label>
                <input
                  type="text"
                  value={settleForm.note}
                  onChange={(e) => setSettleForm({ ...settleForm, note: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  placeholder="e.g. IMPS UTR 433519284710"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={settling}
                  className="px-4 py-2 bg-brand text-white rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {settling ? 'Settling...' : 'Confirm Weekly Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
