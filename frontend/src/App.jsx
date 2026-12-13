import { useState, useEffect, useCallback } from 'react';
import { DEFAULT_STATE, formatOrderId } from './data.js';
import {
  login as apiLogin,
  signup as apiSignup,
  logout as apiLogout,
} from './api/auth.js';
import { setStoredToken, getStoredToken } from './api/client.js';
import { getAuthErrorMessage } from './utils/authError.js';
import { getProfile, updateProfile } from './api/profile.js';
import {
  fetchRequests,
  createRequest,
  fetchRequestEvents,
  cacheOrderDetails,
  getCachedOrder,
} from './api/requests.js';
import {
  fetchOpenQueue,
  fetchAssignedQueue,
  fetchOwnCourierCutReset,
  acceptRequest,
  updateLifecycle,
  verifyDeliveryPin,
} from './api/runner.js';

// Modular Page Components
import GatePage from './pages/gate_page/GatePage.jsx';
import HomePage from './pages/home_page/HomePage.jsx';
import CreatePage from './pages/create_page/CreatePage.jsx';
import RequestsPage from './pages/requests_page/RequestsPage.jsx';
import ActivityPage from './pages/activity_page/ActivityPage.jsx';
import TrackingPage from './pages/tracking_page/TrackingPage.jsx';
import ProfilePage from './pages/profile_page/ProfilePage.jsx';
import CourierPage from './pages/courier_page/CourierPage.jsx';
import AdminLoginPage, { getStoredAdminSession, setStoredAdminSession } from './pages/admin_page/AdminLoginPage.jsx';
import AdminPage from './pages/admin_page/AdminPage.jsx';

// Dynamic Navigation & Responsive Chrome
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import BottomNav from './components/BottomNav.jsx';
import NotifsDrawer from './components/NotifsDrawer.jsx';

const SESSION_STORAGE_KEY = 'knights_delivery_session';

const READ_NOTIFS_KEY = 'knights_read_notifs';

function getReadNotifIds() {
  try {
    const raw = localStorage.getItem(READ_NOTIFS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveReadNotifIds(ids) {
  try {
    localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify(Array.from(ids).slice(-100)));
  } catch {
    // ignore storage errors
  }
}

function buildOrderNotifications(orders = []) {
  const readIds = getReadNotifIds();
  return (Array.isArray(orders) ? orders : [])
    .filter(o => o && o.id)
    .slice(0, 20)
    .map(order => {
      const shortId = order.shortId || formatOrderId(order.id);
      const itemText = order.items || 'your order';
      const courierName = order.courierName || order.runnerName || 'A Knight Courier';
      const notifId = `${order.id}:${order.status}`;

      let type = 'order';
      let title = `Order ${shortId} updated`;
      let body = itemText;

      if (order.status === 'delivered' || order.status === 'completed') {
        type = 'ok';
        title = `Order ${shortId} delivered`;
        body = `${itemText} was delivered to ${order.dropoff || 'your drop-off'}.`;
      } else if (order.status === 'cancelled') {
        type = 'cancel';
        title = `Order ${shortId} cancelled`;
        body = `${itemText} was cancelled.`;
      } else if (order.status === 'in_progress' || order.status === 'picked' || order.status === 'on_way' || order.status === 'arriving') {
        type = 'order';
        title = `Order ${shortId} is on the way`;
        body = `${courierName} picked up ${itemText} and is heading to ${order.dropoff || 'drop-off'}.`;
      } else if (order.status === 'accepted') {
        type = 'order';
        title = `Order ${shortId} accepted`;
        body = `${courierName} accepted your order and is heading to ${order.pickup || 'pickup'}.`;
      } else {
        type = 'order';
        title = `Order ${shortId} posted`;
        body = `Finding a courier for ${itemText}.`;
      }

      return {
        id: notifId,
        orderId: order.id,
        type,
        title,
        body,
        time: order.time || 'Just now',
        read: readIds.has(notifId),
      };
    });
}

function getInitialState() {
  const base = DEFAULT_STATE();
  const token = getStoredToken();
  if (!token) return base;

  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.user) {
        return {
          ...base,
          loggedIn: true,
          user: saved.user,
          role: saved.role || base.role,
          courierSubTab: saved.courierSubTab || base.courierSubTab,
          activeCourierOrderId: saved.activeCourierOrderId || null,
        };
      }
    }
  } catch {
    // fallback
  }

  return { ...base, loggedIn: true };
}

function getInitialPage() {
  const token = getStoredToken();
  if (!token) return 'home';

  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.page) return saved.page;
    }
  } catch {
    // fallback
  }
  return 'home';
}

export default function App() {
  const previewCategory = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get('preview')
    : null;

  if (previewCategory === 'errands' || previewCategory === 'supplies') {
    return <LocalCreatePreview category={previewCategory} />;
  }

  return <AuthenticatedApp />;
}

function LocalCreatePreview({ category }) {
  return (
    <div className="app-root">
      <div className="shell" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <div className="main">
          <main className="viewport">
            <p role="status" className="create-field-note" style={{ textAlign: 'center', marginBottom: 16 }}>
              Local preview only. Sign-in and request submission are disabled.
            </p>
            <CreatePage initialCategory={category} previewOnly onSubmit={() => {}} />
          </main>
        </div>
      </div>
    </div>
  );
}

function AuthenticatedApp() {
  const [adminSession, setAdminSession] = useState(() => getStoredAdminSession());
  const [adminMode, setAdminMode] = useState(() => Boolean(getStoredAdminSession()));
  const [state, setState] = useState(() => getInitialState());
  const [page, setPage] = useState(() => getInitialPage());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifsOpen, setNotifsOpen] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', icon: 'fa-circle-check' });

  // Sync dark mode class on document body
  useEffect(() => {
    document.body.classList.toggle('dark', !!state.dark);
  }, [state.dark]);

  useEffect(() => {
    if (page !== 'courier' && state.courierOnline) {
      setState(current => current.courierOnline
        ? { ...current, courierOnline: false }
        : current);
    }
  }, [page, state.courierOnline]);

  // Persist session to survive page refreshes
  useEffect(() => {
    if (!state.loggedIn) {
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch { }
      return;
    }
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        user: state.user,
        role: state.role,
        page,
        courierSubTab: state.courierSubTab,
        activeCourierOrderId: state.activeCourierOrderId,
      }));
    } catch {
      // storage unavailable
    }
  }, [state.loggedIn, state.user, state.role, state.courierSubTab, state.activeCourierOrderId, page]);

  // Verify session on mount
  useEffect(() => {
    if (adminMode) return;
    const token = getStoredToken();
    if (!token) return;

    let isCancelled = false;
    getProfile()
      .then(profile => {
        if (isCancelled || !profile) return;
        setState(s => {
          const displayName = profile.displayName || profile.display_name || s.user?.fullName || 'Student';
          return {
            ...s,
            loggedIn: true,
            user: {
              ...s.user,
              id: profile.id || s.user?.id || null,
              fullName: displayName,
              first: displayName.split(' ')[0],
              phone: profile.phone || s.user?.phone || '',
            },
          };
        });
      })
      .catch(err => {
        if (err?.status === 401) {
          handleSignOut();
        }
      });

    return () => { isCancelled = true; };
  }, []);

  // ── Toast ──────────────────────────────────────────────────────────────────
  function showToast(message, icon = 'fa-circle-check') {
    setToast({ show: true, message, icon });
    setTimeout(() => setToast(t => ({ ...t, show: false })), 3200);
  }

  // ── Navigation ─────────────────────────────────────────────────────────────
  function handleNavigate(targetPage, subTab) {
    setPage(targetPage);
    if (targetPage === 'courier' && subTab) {
      setState(s => ({ ...s, courierSubTab: subTab }));
    } else if (targetPage === 'tracking' && subTab) {
      setState(s => ({ ...s, trackingOrderId: subTab }));
    } else if (targetPage === 'create') {
      setState(s => ({ ...s, createCategory: subTab || '' }));
    }
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Role Switch ────────────────────────────────────────────────────────────
  function handleRoleSwitch(newRole) {
    setState(s => ({ ...s, role: newRole }));
    if (newRole === 'courier') {
      setPage('courier');
      showToast('Switched to Courier View ', 'fa-motorcycle');
      loadCourierQueue();
    } else {
      setPage('home');
      showToast('Switched to Student View ', 'fa-graduation-cap');
    }
    setSidebarOpen(false);
  }

  // ── Dark Mode ──────────────────────────────────────────────────────────────
  function handleThemeToggle() {
    setState(s => ({ ...s, dark: !s.dark }));
    showToast(!state.dark ? 'Dark mode enabled ' : 'Light mode enabled ', 'fa-circle-half-stroke');
  }

  // ── Auth: Login ────────────────────────────────────────────────────────────
  async function handleLogin(credentials) {
    setState(s => ({ ...s, loadingProfile: true }));
    try {
      const result = await apiLogin({ email: credentials.email, password: credentials.password });
      const token = result.access_token;
      if (token) setStoredToken(token);

      // Fetch real profile from backend
      let profile = null;
      try {
        profile = await getProfile();
      } catch {
        // profile endpoint optional during initial setup
      }

      const metaName = result?.user?.user_metadata?.full_name || '';
      const metaPhone = result?.user?.user_metadata?.phone || '';
      const serverName = profile?.displayName || profile?.display_name || '';
      const serverPhone = profile?.phone || '';
      const resolvedName = serverName || metaName || credentials.name || credentials.email.split('@')[0];
      const resolvedPhone = serverPhone || metaPhone || '';

      // Backfill public.profiles if display_name or phone is missing on the server
      if (token && (!serverName || (!serverPhone && metaPhone))) {
        try {
          const synced = await updateProfile({
            displayName: resolvedName,
            phone: resolvedPhone || null,
          });
          if (synced) profile = synced;
        } catch {
          // non-fatal if profile sync fails
        }
      }

      const displayName = profile?.displayName || profile?.display_name || resolvedName;
      const userId = result?.user?.id || profile?.id || null;
      setState(s => ({
        ...s,
        loggedIn: true,
        loadingProfile: false,
        user: {
          id: userId,
          fullName: displayName,
          first: displayName.split(' ')[0],
          email: credentials.email,
          phone: profile?.phone || resolvedPhone || '',
          sid: '',
        },
      }));
      setPage('home');
      showToast(`Welcome back, ${displayName.split(' ')[0]}! `, 'fa-circle-check');
    } catch (err) {
      setState(s => ({ ...s, loadingProfile: false }));
      showToast(getAuthErrorMessage(err, 'login'), 'fa-triangle-exclamation');
      throw err;
    }
  }

  // ── Auth: Signup ───────────────────────────────────────────────────────────
  async function handleSignup(credentials) {
    setState(s => ({ ...s, loadingProfile: true }));
    try {
      const result = await apiSignup({
        email: credentials.email,
        password: credentials.password,
        fullName: credentials.name,
        phone: credentials.phone,
      });
      if (result.requiresEmailConfirmation) {
        setState(s => ({ ...s, loadingProfile: false }));
        return result;
      }

      const token = result.access_token;
      if (token) setStoredToken(token);

      const displayName = credentials.name || credentials.email.split('@')[0];
      if (token) {
        try {
          await updateProfile({
            displayName,
            phone: credentials.phone || null,
          });
        } catch {
          // non-fatal if email confirmation is required before token can update profile
        }
      }
      const userId = result?.user?.id || null;
      setState(s => ({
        ...s,
        loggedIn: true,
        loadingProfile: false,
        user: {
          id: userId,
          fullName: displayName,
          first: displayName.split(' ')[0],
          email: credentials.email,
          phone: credentials.phone,
          sid: '',
        },
      }));
      setPage('home');
      showToast(`Welcome to Knights Delivery, ${displayName.split(' ')[0]}! `, 'fa-circle-check');
    } catch (err) {
      setState(s => ({ ...s, loadingProfile: false }));
      showToast(getAuthErrorMessage(err, 'signup'), 'fa-triangle-exclamation');
      throw err;
    }
  }

  // ── Auth: Sign Out ─────────────────────────────────────────────────────────
  function handleSignOut() {
    apiLogout();
    try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch { }
    setState(DEFAULT_STATE());
    setPage('home');
    showToast('Signed out of Knights Delivery', 'fa-arrow-right-from-bracket');
  }

  // ── Fetch Student Requests ─────────────────────────────────────────────────
  const loadRequests = useCallback(async () => {
    setState(s => ({ ...s, loadingRequests: true, requestsError: null }));
    try {
      const orders = await fetchRequests();
      const nextOrders = Array.isArray(orders) ? orders : [];
      setState(s => ({
        ...s,
        orders: nextOrders,
        notifs: buildOrderNotifications(nextOrders),
        loadingRequests: false,
      }));
    } catch (err) {
      setState(s => ({
        ...s,
        loadingRequests: false,
        requestsError: err.message || 'Could not load requests.',
      }));
    }
  }, []);

  // ── Fetch Courier Open & Assigned Queue ────────────────────────────────────
  const loadCourierQueue = useCallback(async () => {
    setState(s => ({ ...s, loadingCourierQueue: true, courierQueueError: null }));
    try {
      const [openQueue, assignedQueue, cutResetAt] = await Promise.all([
        fetchOpenQueue().catch(() => []),
        fetchAssignedQueue().catch(() => []),
        fetchOwnCourierCutReset().catch(() => null),
      ]);

      setState(s => {
        const myOrderIds = new Set((s.orders || []).map(o => o?.id));
        const filteredOpen = (Array.isArray(openQueue) ? openQueue : []).filter(o => {
          if (!o) return false;
          if (myOrderIds.has(o.id)) return false;
          if (s.user?.id && o.customerId && o.customerId === s.user.id) return false;
          return true;
        }).map(o => {
          const cached = getCachedOrder(o.id);
          const resolvedItems = (o.items && !o.items.startsWith('Request in '))
            ? o.items
            : (cached?.items || o.items);
          const resolvedTitle = (o.title && !o.title.startsWith('Request in '))
            ? o.title
            : (cached?.title || resolvedItems);
          const resolvedStudent = (o.student && o.student !== 'Student')
            ? o.student
            : (cached?.customerName || o.student || 'Student');
          const resolvedPhone = o.phone || cached?.customerPhone || '';
          return {
            ...o,
            pickup: (!o.pickup || o.pickup === 'Campus Pickup') && cached?.pickup ? cached.pickup : o.pickup,
            dropoff: (!o.dropoff || o.dropoff.startsWith('Campus Drop')) && cached?.dropoff ? cached.dropoff : o.dropoff,
            items: resolvedItems,
            title: resolvedTitle,
            student: resolvedStudent,
            phone: resolvedPhone,
          };
        });

        const allAssigned = Array.isArray(assignedQueue) ? assignedQueue : [];

        // 1. Any assigned request that is actively being delivered
        const activeAssigned = allAssigned
          .filter(o => o && ['accepted', 'picked', 'in_progress', 'on_way', 'arriving'].includes(o.status))
          .map(o => {
            const cached = getCachedOrder(o.id);
            const resolvedItems = (o.items && !o.items.startsWith('Request in '))
              ? o.items
              : (cached?.items || o.items);
            const resolvedTitle = (o.title && !o.title.startsWith('Request in '))
              ? o.title
              : (cached?.title || resolvedItems);
            const resolvedStudent = (o.student && o.student !== 'Student')
              ? o.student
              : (cached?.customerName || o.student || 'Student');
            const resolvedPhone = o.phone || cached?.customerPhone || '';
            return {
              ...o,
              pickup: (!o.pickup || o.pickup === 'Campus Pickup') && cached?.pickup ? cached.pickup : o.pickup,
              dropoff: (!o.dropoff || o.dropoff.startsWith('Campus Drop')) && cached?.dropoff ? cached.dropoff : o.dropoff,
              items: resolvedItems,
              title: resolvedTitle,
              student: resolvedStudent,
              phone: resolvedPhone,
            };
          });

        // 2. Completed / delivered requests for Earnings & History from the database
        const deliveredAssigned = allAssigned
          .filter(o => o && o.status === 'delivered')
          .map(o => {
            const cached = getCachedOrder(o.id);
            const resolvedItems = (o.items && !o.items.startsWith('Request in '))
              ? o.items
              : (cached?.items || o.items);
            const resolvedTitle = (o.title && !o.title.startsWith('Request in '))
              ? o.title
              : (cached?.title || resolvedItems);
            return {
              ...o,
              pickup: (!o.pickup || o.pickup === 'Campus Pickup') && cached?.pickup ? cached.pickup : o.pickup,
              dropoff: (!o.dropoff || o.dropoff.startsWith('Campus Drop')) && cached?.dropoff ? cached.dropoff : o.dropoff,
              items: resolvedItems,
              title: resolvedTitle,
            };
          });

        const totalTrips = deliveredAssigned.length;
        const totalEarnings = deliveredAssigned.reduce(
          (sum, o) => sum + (Number(o.fee) || 20) + (Number(o.tip) || 0),
          0
        );

        // 3. ONLY keep activeCourierOrderId if user was explicitly already delivering it
        // NEVER auto-assign an order from the database if activeCourierOrderId was null!
        const currentActive = s.activeCourierOrderId;
        const matchingAssigned = currentActive ? activeAssigned.find(o => o.id === currentActive) : null;
        const resolvedActiveId = matchingAssigned ? matchingAssigned.id : null;

        const combinedOrders = [...activeAssigned, ...filteredOpen];

        return {
          ...s,
          availableOrders: combinedOrders,
          activeCourierOrderId: resolvedActiveId,
          courierTrips: totalTrips,
          courierEarnings: totalEarnings,
          courierTripsLog: deliveredAssigned,
          courierCutResetAt: cutResetAt ?? s.courierCutResetAt ?? null,
          loadingCourierQueue: false,
        };
      });
    } catch (err) {
      setState(s => ({
        ...s,
        loadingCourierQueue: false,
        courierQueueError: err.message || 'Could not load delivery queue.',
      }));
    }
  }, []);

  // ── Fetch on login & page visit ────────────────────────────────────────────
  useEffect(() => {
    if (adminMode || !state.loggedIn) return;
    loadRequests();
  }, [adminMode, state.loggedIn, loadRequests]);

  useEffect(() => {
    if (adminMode || !state.loggedIn) return;
    if (page === 'requests' || page === 'activity' || page === 'tracking') loadRequests();
    if (page === 'courier') loadCourierQueue();
  }, [adminMode, state.loggedIn, page, loadRequests, loadCourierQueue]);

  // Live polling for tracking updates
  useEffect(() => {
    if (adminMode || !state.loggedIn || page !== 'tracking') return;
    const interval = setInterval(() => {
      loadRequests();
    }, 4000);
    return () => clearInterval(interval);
  }, [adminMode, state.loggedIn, page, loadRequests]);

  // ── Create Order ───────────────────────────────────────────────────────────
  async function handleCreateOrder(orderData) {
    setState(s => ({ ...s, loadingRequests: true }));
    try {
      const pickupLoc = orderData.pickup || orderData.pickupAddress || "Bam-Bam's Canteen";
      const dropLocation = orderData.drop || orderData.dropoff || orderData.dropoffAddress || "Phelan";
      const dropDetails = [
        orderData.dropFloor?.trim() ? `Floor: ${orderData.dropFloor.trim()}` : '',
        orderData.dropRoom?.trim() ? `Room: ${orderData.dropRoom.trim()}` : '',
      ].filter(Boolean);
      const dropLoc = [dropLocation, ...dropDetails].join(', ');

      const created = await createRequest({
        category: orderData.cat,
        itemDetails: orderData.items,
        pickupAddress: pickupLoc,
        pickupInstructions: orderData.pickupInstructions || null,
        dropoffAddress: dropLoc,
        dropoffInstructions: orderData.dropInstructions || null,
        handoffNote: orderData.notes || null,
        customerEstimate: {
          amountMinor: (orderData.totalAmount || orderData.fee || 20) * 100,
          currency: 'PHP',
        },
      });

      const studentName = state.user?.fullName || state.user?.first || 'Student';
      const studentPhone = state.user?.phone || '';

      if (created) {
        created.pickup = pickupLoc;
        created.dropoff = dropLoc;
        created.items = orderData.items;
        created.title = orderData.items;
        created.student = studentName;
        created.phone = studentPhone;
        created.itemTotal = Number(orderData.itemTotal) || 0;
        created.totalAmount = created.itemTotal > 0 ? created.itemTotal + (created.fee || 20) : (created.fee || 20);
        if (state.user?.id) created.customerId = state.user.id;
        cacheOrderDetails(created.id, {
          pickup: pickupLoc,
          dropoff: dropLoc,
          items: orderData.items,
          title: orderData.items,
          cat: orderData.cat,
          itemTotal: created.itemTotal,
          customerId: state.user?.id,
          customerName: studentName,
          customerPhone: studentPhone,
        });
      }

      setState(s => {
        const updatedOrders = [created, ...(s.orders || [])];
        const updatedMyIds = new Set(updatedOrders.map(o => o?.id));
        return {
          ...s,
          trackingOrderId: created.id,
          orders: updatedOrders,
          availableOrders: (s.availableOrders || []).filter(o => !updatedMyIds.has(o?.id)),
          loadingRequests: false,
          notifs: buildOrderNotifications(updatedOrders),
        };
      });

      showToast(`Request ${created.shortId || formatOrderId(created.id)} posted! Finding a courier...`, 'fa-box');
      setPage('requests');
    } catch (err) {
      setState(s => ({ ...s, loadingRequests: false }));
      showToast(err.message || 'Failed to post request. Try again.', 'fa-triangle-exclamation');
    }
  }

  // ── Courier: Accept Order ──────────────────────────────────────────────────
  async function handleAcceptOrder(orderId) {
    try {
      const updated = await acceptRequest(orderId);
      const cached = getCachedOrder(orderId);
      const resolvedStudent = (updated?.student && updated.student !== 'Student')
        ? updated.student
        : (cached?.customerName || 'Student');
      const resolvedPhone = updated?.phone || cached?.customerPhone || '';
      const resolvedItems = (updated?.items && !updated.items.startsWith('Request in '))
        ? updated.items
        : (cached?.items || updated?.items);
      const resolvedTitle = (updated?.title && !updated.title.startsWith('Request in '))
        ? updated.title
        : (cached?.title || resolvedItems);

      const resolved = {
        ...updated,
        student: resolvedStudent,
        phone: resolvedPhone,
        items: resolvedItems,
        title: resolvedTitle,
      };

      setState(s => ({
        ...s,
        activeCourierOrderId: orderId,
        courierSubTab: 'active',
        availableOrders: s.availableOrders.map(o => o.id === orderId ? resolved : o),
      }));
      showToast(`Order ${formatOrderId(orderId)} accepted! Head to the pickup now.`, 'fa-motorcycle');
      handleNavigate('courier', 'active');
    } catch (err) {
      showToast(err.message || 'Could not accept order. Someone may have taken it.', 'fa-triangle-exclamation');
    }
  }

  // ── Courier: Advance Delivery Stage ───────────────────────────────────────
  async function handleAdvanceDelivery(orderId, action) {
    try {
      const updated = await updateLifecycle(orderId, action);
      const cached = getCachedOrder(orderId);
      const resolvedStudent = (updated?.student && updated.student !== 'Student')
        ? updated.student
        : (cached?.customerName || 'Student');
      const resolvedPhone = updated?.phone || cached?.customerPhone || '';
      const resolvedItems = (updated?.items && !updated.items.startsWith('Request in '))
        ? updated.items
        : (cached?.items || updated?.items);
      const resolvedTitle = (updated?.title && !updated.title.startsWith('Request in '))
        ? updated.title
        : (cached?.title || resolvedItems);

      const isDelivered = action === 'mark_delivered';
      const resolved = {
        ...updated,
        status: isDelivered ? 'delivered' : updated?.status,
        stage: isDelivered ? 3 : (updated?.stage ?? (action === 'start' ? 2 : 1)),
        student: resolvedStudent,
        phone: resolvedPhone,
        items: resolvedItems,
        title: resolvedTitle,
      };

      if (isDelivered) {
        cacheOrderDetails(orderId, {
          status: 'delivered',
          stage: 3,
        });
      }

      setState(s => {
        const earned = (Number(resolved?.fee) || 20) + (Number(resolved?.tip) || 0);
        return {
          ...s,
          orders: (s.orders || []).map(o => o.id === orderId ? resolved : o),
          availableOrders: (s.availableOrders || []).map(o => o.id === orderId ? resolved : o),
          courierTrips: isDelivered ? (s.courierTrips || 0) + 1 : s.courierTrips,
          courierEarnings: isDelivered ? (s.courierEarnings || 0) + earned : s.courierEarnings,
          courierTripsLog: isDelivered ? [resolved, ...(s.courierTripsLog || [])] : (s.courierTripsLog || []),
          activeCourierOrderId: isDelivered ? null : s.activeCourierOrderId,
          courierSubTab: isDelivered ? 'earnings' : s.courierSubTab,
        };
      });
      if (action === 'mark_delivered') {
        showToast('Delivery completed! Great work 🎉', 'fa-circle-check');
        handleNavigate('courier', 'earnings');
      } else {
        showToast('Status updated!', 'fa-person-running');
      }
    } catch (err) {
      showToast(err.message || 'Could not update delivery stage.', 'fa-triangle-exclamation');
    }
  }

  // ── Courier: Verify Delivery PIN ──────────────────────────────────────────
  async function handleVerifyDeliveryPin(orderId, pin) {
    const updated = await verifyDeliveryPin(orderId, pin);
    const cached = getCachedOrder(orderId);
    const resolvedStudent = (updated?.student && updated.student !== 'Student')
      ? updated.student
      : (cached?.customerName || 'Student');
    const resolvedPhone = updated?.phone || cached?.customerPhone || '';
    const resolvedItems = (updated?.items && !updated.items.startsWith('Request in '))
      ? updated.items
      : (cached?.items || updated?.items);
    const resolvedTitle = (updated?.title && !updated.title.startsWith('Request in '))
      ? updated.title
      : (cached?.title || resolvedItems);

    const resolved = {
      ...updated,
      student: resolvedStudent,
      phone: resolvedPhone,
      items: resolvedItems,
      title: resolvedTitle,
    };

    cacheOrderDetails(orderId, {
      status: 'delivered',
      stage: 5,
    });

    setState(s => {
      const earned = Number(resolved?.fee) || 20;
      return {
        ...s,
        orders: (s.orders || []).map(o => o.id === orderId ? resolved : o),
        availableOrders: (s.availableOrders || []).map(o => o.id === orderId ? resolved : o),
        courierTrips: (s.courierTrips || 0) + 1,
        courierEarnings: (s.courierEarnings || 0) + earned,
        courierTripsLog: [resolved, ...(s.courierTripsLog || [])],
        activeCourierOrderId: s.activeCourierOrderId === orderId ? null : s.activeCourierOrderId,
        courierSubTab: 'earnings',
      };
    });

    showToast('Delivery completed! Great work 🎉', 'fa-circle-check');
    handleNavigate('courier', 'earnings');
  }

  // ── Courier: Generic patch (toggle online, etc.) ───────────────────────────
  function handleUpdateCourier(patch) {
    setState(s => ({ ...s, ...patch }));
  }

  // ── Profile Update ─────────────────────────────────────────────────────────
  async function handleUpdateUser(patch) {
    try {
      const updated = await updateProfile({
        displayName: patch.user?.fullName,
        phone: patch.user?.phone,
      });
      setState(s => ({
        ...s,
        user: {
          ...s.user,
          fullName: updated?.displayName || updated?.display_name || patch.user?.fullName || s.user.fullName,
          phone: updated?.phone || patch.user?.phone || s.user.phone,
        },
      }));
      showToast('Profile updated successfully!', 'fa-circle-check');
    } catch (err) {
      showToast(err.message || 'Profile update failed.', 'fa-triangle-exclamation');
    }
  }

  // ── Notifications ──────────────────────────────────────────────────────────
  function handleMarkAllNotifsRead() {
    setState(s => {
      const readIds = getReadNotifIds();
      (s.notifs || []).forEach(n => readIds.add(n.id));
      saveReadNotifIds(readIds);
      return { ...s, notifs: (s.notifs || []).map(n => ({ ...n, read: true })) };
    });
    showToast('All notifications marked as read', 'fa-check-double');
  }

  function handleSelectNotif(notif) {
    if (!notif) return;
    const readIds = getReadNotifIds();
    readIds.add(notif.id);
    saveReadNotifIds(readIds);
    setState(s => ({
      ...s,
      trackingOrderId: notif.orderId || s.trackingOrderId,
      notifs: (s.notifs || []).map(n => n.id === notif.id ? { ...n, read: true } : n),
    }));
    if (notif.orderId) {
      setPage('tracking');
    }
  }

  function handleAdminLogin(session) {
    setStoredAdminSession(session);
    setAdminSession(session);
    setAdminMode(true);
  }

  function handleAdminSignOut() {
    if (adminSession?.username?.includes('@')) {
      apiLogout();
    }
    setStoredAdminSession(null);
    setAdminSession(null);
    setAdminMode(false);
  }

  function handleBackToApp() {
    setAdminMode(false);
  }

  if (adminMode) {
    return (
      <div className="app-root">
        {!adminSession ? (
          <AdminLoginPage
            onLoginSuccess={handleAdminLogin}
            onBackToApp={handleBackToApp}
          />
        ) : (
          <AdminPage
            adminSession={adminSession}
            dark={state.dark}
            onToggleDark={handleThemeToggle}
            onSignOut={handleAdminSignOut}
          />
        )}
      </div>
    );
  }

  return (
    <div className="app-root">
      {/* Dynamic Toast Feedback */}
      <div className={`toast${toast.show ? ' show' : ''}`}>
        <i className={`fa-solid ${toast.icon}`} />
        <span>{toast.message}</span>
      </div>

      {!state.loggedIn ? (
        <GatePage
          onLogin={handleLogin}
          onSignup={handleSignup}
          onAdminClick={() => setAdminMode(true)}
          loading={state.loadingProfile}
        />
      ) : (
        <div className="shell">
          <Sidebar
            page={page}
            role={state.role}
            state={state}
            onNavigate={handleNavigate}
            onRoleSwitch={handleRoleSwitch}
            onThemeToggle={handleThemeToggle}
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />

          <div className="main">
            <Topbar
              page={page}
              role={state.role}
              state={state}
              onNavigate={handleNavigate}
              onRoleSwitch={handleRoleSwitch}
              onToggleSidebar={() => setSidebarOpen(s => !s)}
              onOpenNotifs={() => setNotifsOpen(true)}
            />

            <main className="viewport">
              {page === 'home' && <HomePage state={state} onNavigate={handleNavigate} />}

              {page === 'create' && (
                <CreatePage initialCategory={state.createCategory} onSubmit={handleCreateOrder} />
              )}

              {page === 'requests' && (
                <RequestsPage
                  state={state}
                  onNavigate={handleNavigate}
                  onRefresh={loadRequests}
                />
              )}

              {page === 'activity' && (
                <ActivityPage state={state} onNavigate={handleNavigate} />
              )}

              {page === 'tracking' && (
                <TrackingPage
                  state={state}
                  onSelectOrder={id => setState(s => ({ ...s, trackingOrderId: id }))}
                />
              )}

              {page === 'profile' && (
                <ProfilePage
                  state={state}
                  onUpdate={handleUpdateUser}
                  onSignOut={handleSignOut}
                />
              )}

              {page === 'courier' && (
                <CourierPage
                  state={state}
                  onUpdate={handleUpdateCourier}
                  onAccept={handleAcceptOrder}
                  onAdvance={handleAdvanceDelivery}
                  onVerifyPin={handleVerifyDeliveryPin}
                  onNavigate={handleNavigate}
                  onRefreshQueue={loadCourierQueue}
                />
              )}
            </main>

            <BottomNav
              page={page}
              role={state.role}
              state={state}
              onNavigate={handleNavigate}
              onRoleSwitch={handleRoleSwitch}
            />
          </div>

          <NotifsDrawer
            isOpen={notifsOpen}
            onClose={() => setNotifsOpen(false)}
            notifs={state.notifs}
            onMarkAllRead={handleMarkAllNotifsRead}
            onSelectNotif={handleSelectNotif}
          />
        </div>
      )}
    </div>
  );
}
