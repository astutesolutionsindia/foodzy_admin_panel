import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useContext } from 'react';
import { AuthProvider, AuthContext } from './context/AuthContext';
import Login from './pages/Login';
import Layout from './components/Layout';
import CommandCenter from './pages/CommandCenter';
import Leaderboard from './pages/Leaderboard';
import ReviewsHub from './pages/ReviewsHub';
import MenuManager from './pages/MenuManager';
import KYCDesk from './pages/KYCDesk';
import LiveOrders from './pages/LiveOrders';
import Directory from './pages/Directory';
import Promotions from './pages/Promotions';
import CMS from './pages/CMS';
import Finance from './pages/Finance';
import FinancialArchive from './pages/FinancialArchive';
import Team from './pages/Team';
import PackagingStore from './pages/PackagingStore';
import NotificationsPush from './pages/NotificationsPush';
import SupportDesk from './pages/SupportDesk';
import ControlTower from './pages/ControlTower';
import PartnerLedgerDetail from './pages/PartnerLedgerDetail';
import FinancialPulseDetail from './pages/FinancialPulseDetail';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useContext(AuthContext);

  if (loading) {
    return (
      <div className="min-h-screen bg-dark flex items-center justify-center text-white">
        <span className="animate-pulse font-bold text-xl">Loading Foodzy Super Admin...</span>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  return <Layout>{children}</Layout>;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<ProtectedRoute><CommandCenter /></ProtectedRoute>} />
      <Route path="/leaderboard" element={<ProtectedRoute><Leaderboard /></ProtectedRoute>} />
      <Route path="/reviews" element={<ProtectedRoute><ReviewsHub /></ProtectedRoute>} />
      <Route path="/menu-manager" element={<ProtectedRoute><MenuManager /></ProtectedRoute>} />
      <Route path="/kyc" element={<ProtectedRoute><KYCDesk /></ProtectedRoute>} />
      <Route path="/control-tower" element={<ProtectedRoute><ControlTower /></ProtectedRoute>} />
      <Route path="/orders" element={<ProtectedRoute><LiveOrders /></ProtectedRoute>} />
      <Route path="/finance/ledger/:role/:id" element={<ProtectedRoute><PartnerLedgerDetail /></ProtectedRoute>} />
      <Route path="/directory" element={<ProtectedRoute><Directory /></ProtectedRoute>} />
      <Route path="/promotions" element={<ProtectedRoute><Promotions /></ProtectedRoute>} />
      <Route path="/cms" element={<ProtectedRoute><CMS /></ProtectedRoute>} />
      <Route path="/finance/gmv" element={<ProtectedRoute><FinancialPulseDetail metric="gmv" /></ProtectedRoute>} />
      <Route path="/finance/pending-payouts" element={<ProtectedRoute><FinancialPulseDetail metric="pending-payouts" /></ProtectedRoute>} />
      <Route path="/finance/platform-fees" element={<ProtectedRoute><FinancialPulseDetail metric="platform-fees" /></ProtectedRoute>} />
      <Route path="/finance/gst-collected" element={<ProtectedRoute><FinancialPulseDetail metric="gst-collected" /></ProtectedRoute>} />
      <Route path="/finance/onboarding-fees" element={<ProtectedRoute><FinancialPulseDetail metric="onboarding-fees" /></ProtectedRoute>} />
      <Route path="/finance" element={<ProtectedRoute><Finance /></ProtectedRoute>} />
      <Route path="/finance-archive" element={<ProtectedRoute><FinancialArchive /></ProtectedRoute>} />
      <Route path="/packaging" element={<ProtectedRoute><PackagingStore /></ProtectedRoute>} />
      <Route path="/push-notifications" element={<ProtectedRoute><NotificationsPush /></ProtectedRoute>} />
      <Route path="/support-desk" element={<ProtectedRoute><SupportDesk /></ProtectedRoute>} />
      <Route path="/team" element={<ProtectedRoute><Team /></ProtectedRoute>} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
