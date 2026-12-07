import { useState, useEffect, useCallback, useMemo } from 'react';
import { CATS, STATUS_UI, formatOrderId } from '../../data.js';
import { login as apiLogin } from '../../api/auth.js';
import { setStoredToken } from '../../api/client.js';
import {
  fetchOperationsSummary,
  fetchOperationsRequests,
  fetchOperationsCodCollections,
  reportOrderIssue,
} from '../../api/operations.js';
import { fetchRequestEvents } from '../../api/requests.js';
import { acceptRequest, updateLifecycle } from '../../api/runner.js';
import './AdminPage.css';

const STATUS_FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatPhpMinor(minor) {
  if (minor === null || minor === undefined || Number.isNaN(Number(minor))) return '—';
  return `₱${(Number(minor) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

export default function AdminPage({ adminSession, dark, onToggleDark, onSignOut }) {
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'transactions' | 'directory'
  const [statusFilter, setStatusFilter] = useState('all');
  const [txnFilter, setTxnFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState(null);
  const [orders, setOrders] = useState([]);
  const [codCollections, setCodCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderEvents, setOrderEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [issueReason, setIssueReason] = useState('other');
  const [issueDescription, setIssueDescription] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  function showAdminToast(msg) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  }

  const loadOperationsData = useCallback(async () => {
    setLoading(true);
    setApiError('');
    try {
      const [summaryRes, requestsRes, codRes] = await Promise.all([
        fetchOperationsSummary(),
        fetchOperationsRequests({ limit: 100 }),
        fetchOperationsCodCollections({ limit: 100 }),
      ]);
      setSummary(summaryRes || null);
      setOrders(Array.isArray(requestsRes) ? requestsRes : []);
      setCodCollections(Array.isArray(codRes) ? codRes : []);
    } catch (err) {
      const rawMsg = err?.message || '';
      const cleanMsg = /supabase/i.test(rawMsg)
        ? 'Unable to reach the operations service right now. Please try again.'
        : (rawMsg || 'Failed to load operations data.');
      setApiError(cleanMsg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOperationsData();
  }, [loadOperationsData]);

  async function handleConnectBackendAdmin(e) {
    e.preventDefault();
    if (!authEmail.trim() || !authPassword) return;
    setAuthLoading(true);
    try {
      const result = await apiLogin({ email: authEmail.trim(), password: authPassword });
      if (result?.access_token) {
        setStoredToken(result.access_token);
      }
      setAuthPassword('');
      await loadOperationsData();
      showAdminToast('Connected to Operations API.');
    } catch (err) {
      const rawMsg = err?.message || '';
      const cleanMsg = /supabase/i.test(rawMsg)
        ? 'Admin sign-in failed. Please check your credentials.'
        : (rawMsg || 'Admin sign-in failed.');
      setApiError(cleanMsg);
    } finally {
      setAuthLoading(false);
    }
  }

  // Open order review modal and fetch real lifecycle events
  async function openReviewModal(order) {
    setSelectedOrder(order);
    setOrderEvents([]);
    setIssueReason('other');
    setIssueDescription('');
    setLoadingEvents(true);
    try {
      const events = await fetchRequestEvents(order.requestId);
      setOrderEvents(Array.isArray(events) ? events : []);
    } catch {
      setOrderEvents([]);
    } finally {
      setLoadingEvents(false);
    }
  }

  async function handleLifecycleAction(order, action) {
    setSubmittingAction(true);
    try {
      if (action === 'accept') {
        await acceptRequest(order.requestId);
      } else {
        await updateLifecycle(order.requestId, action);
      }
      showAdminToast(`Order ${formatOrderId(order.requestId)} updated.`);
      setSelectedOrder(null);
      await loadOperationsData();
    } catch (err) {
      showAdminToast(err.message || 'Could not update order.');
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleSubmitIssue(e) {
    e.preventDefault();
    if (!selectedOrder || !issueDescription.trim()) return;
    setSubmittingAction(true);
    try {
      await reportOrderIssue(selectedOrder.requestId, {
        reason: issueReason,
        description: issueDescription.trim(),
      });
      showAdminToast(`Issue logged for ${formatOrderId(selectedOrder.requestId)}.`);
      setIssueDescription('');
      const events = await fetchRequestEvents(selectedOrder.requestId).catch(() => []);
      setOrderEvents(Array.isArray(events) ? events : []);
    } catch (err) {
      showAdminToast(err.message || 'Could not submit issue.');
    } finally {
      setSubmittingAction(false);
    }
  }

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter(o => {
      if (statusFilter !== 'all') {
        if (statusFilter === 'open') {
          if (!['open', 'finding', 'awaiting_policy'].includes(o.status)) return false;
        } else if (statusFilter === 'in_progress') {
          if (!['in_progress', 'on_way', 'arriving', 'picked'].includes(o.status)) return false;
        } else if (o.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        formatOrderId(o.requestId).toLowerCase().includes(q) ||
        (o.requestId || '').toLowerCase().includes(q) ||
        (o.category || '').toLowerCase().includes(q) ||
        (o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer?.phone || '').toLowerCase().includes(q) ||
        (o.courier?.name || '').toLowerCase().includes(q) ||
        (o.courier?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  // Filtered COD Collections (Transaction History)
  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return codCollections.filter(t => {
      if (txnFilter !== 'all' && (t.status || '').toLowerCase() !== txnFilter) return false;
      if (!q) return true;
      return (
        formatOrderId(t.requestId).toLowerCase().includes(q) ||
        (t.id || '').toLowerCase().includes(q) ||
        (t.customer?.name || '').toLowerCase().includes(q) ||
        (t.courier?.name || '').toLowerCase().includes(q)
      );
    });
  }, [codCollections, txnFilter, search]);

  // Aggregated Customer & Rider Directory from real backend records
  const { customers, riders } = useMemo(() => {
    const custMap = new Map();
    const riderMap = new Map();

    orders.forEach(o => {
      if (o.customer?.id) {
        const prev = custMap.get(o.customer.id) || {
          id: o.customer.id,
          name: o.customer.name || 'Student',
          phone: o.customer.phone || 'No phone provided',
          orderCount: 0,
        };
        prev.orderCount += 1;
        if (!prev.phone && o.customer.phone) prev.phone = o.customer.phone;
        custMap.set(o.customer.id, prev);
      }

      if (o.courier?.id) {
        const prev = riderMap.get(o.courier.id) || {
          id: o.courier.id,
          name: o.courier.name || 'Knight Rider',
          phone: o.courier.phone || 'No phone provided',
          tripCount: 0,
          deliveredCount: 0,
        };
        prev.tripCount += 1;
        if (o.status === 'delivered') prev.deliveredCount += 1;
        if (!prev.phone && o.courier.phone) prev.phone = o.courier.phone;
        riderMap.set(o.courier.id, prev);
      }
    });

    return {
      customers: Array.from(custMap.values()),
      riders: Array.from(riderMap.values()),
    };
  }, [orders]);

  return (
    <div className="admin-shell">
      {/* Topbar */}
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          <div className="brandmark" style={{ width: 42, height: 42, borderRadius: 13, fontSize: 18 }}>
            <i className="fa-solid fa-shield-halved" />
          </div>
          <div>
            <h1>Knights Delivery · Admin</h1>
          </div>
        </div>

        <div className="admin-topbar-right">
          <span className="admin-user-pill">
            <span className="dot"><i className="fa-solid fa-user-shield" /></span>
            <span>{adminSession?.username || 'admin1'} · {adminSession?.role || 'Admin'}</span>
          </span>

          <button className="admin-btn-sm" type="button" onClick={onToggleDark} aria-label="Toggle theme">
            <i className={`fa-solid ${dark ? 'fa-sun' : 'fa-moon'}`} />
          </button>

          <button className="admin-btn-sm danger" type="button" onClick={onSignOut}>
            <i className="fa-solid fa-right-from-bracket" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="admin-main">
        {toastMsg && (
          <div
            style={{
              background: 'var(--navy)',
              color: '#fff',
              padding: '10px 16px',
              borderRadius: 14,
              marginBottom: 16,
              fontSize: 13.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <i className="fa-solid fa-circle-check" style={{ color: 'var(--yellow)' }} />
            <span>{toastMsg}</span>
          </div>
        )}

        {apiError && (
          <div className="admin-error-box" style={{ marginBottom: 18, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fa-solid fa-triangle-exclamation" />
              <span>{apiError} — Sign in with an authorized admin account below to load live data.</span>
            </div>
            <form onSubmit={handleConnectBackendAdmin} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="email"
                className="input"
                placeholder="Authorized admin email"
                value={authEmail}
                onChange={e => setAuthEmail(e.target.value)}
                style={{ flex: 1, minWidth: 200, padding: '8px 12px', fontSize: 13 }}
                required
              />
              <input
                type="password"
                className="input"
                placeholder="Password"
                value={authPassword}
                onChange={e => setAuthPassword(e.target.value)}
                style={{ flex: 1, minWidth: 160, padding: '8px 12px', fontSize: 13 }}
                required
              />
              <button type="submit" className="admin-btn-sm primary" disabled={authLoading}>
                <i className="fa-solid fa-key" /> {authLoading ? 'Connecting...' : 'Connect Backend Admin'}
              </button>
            </form>
          </div>
        )}

        {/* KPI Cards */}
        <div className="admin-kpi-grid">
          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--navy-tint)', color: 'var(--navy-soft)' }}>
              <i className="fa-solid fa-boxes-stacked" />
            </div>
            <div>
              <b>{summary ? summary.requestCount : orders.length}</b>
              <small>Total Orders</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'rgba(245,158,11,0.14)', color: '#d97706' }}>
              <i className="fa-solid fa-clock" />
            </div>
            <div>
              <b>{summary ? summary.openRequestCount : '—'}</b>
              <small>Open Requests</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'rgba(59,130,246,0.12)', color: '#2563eb' }}>
              <i className="fa-solid fa-person-running" />
            </div>
            <div>
              <b>{summary ? summary.activeRequestCount : '—'}</b>
              <small>Active Deliveries</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>
              <i className="fa-solid fa-circle-check" />
            </div>
            <div>
              <b>{summary ? summary.deliveredRequestCount : '—'}</b>
              <small>Delivered</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--yellow-pale)', color: 'var(--yellow-ink)' }}>
              <i className="fa-solid fa-peso-sign" />
            </div>
            <div>
              <b>{summary ? formatPhpMinor(summary.codCollectedMinor) : '₱0'}</b>
              <small>COD Collected ({summary?.codCollectionCount ?? 0})</small>
            </div>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="admin-nav-tabs">
          <button
            type="button"
            className={`admin-nav-tab${activeTab === 'orders' ? ' active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            <i className="fa-solid fa-list-check" /> Orders &amp; Operations
          </button>
          <button
            type="button"
            className={`admin-nav-tab${activeTab === 'transactions' ? ' active' : ''}`}
            onClick={() => setActiveTab('transactions')}
          >
            <i className="fa-solid fa-receipt" /> Transaction History
          </button>
          <button
            type="button"
            className={`admin-nav-tab${activeTab === 'directory' ? ' active' : ''}`}
            onClick={() => setActiveTab('directory')}
          >
            <i className="fa-solid fa-users" /> Customers &amp; Riders
          </button>
        </div>

        {/* ORDERS & OPERATIONS TAB */}
        {activeTab === 'orders' && (
          <>
            <div className="admin-toolbar">
              <div className="tabs" style={{ marginBottom: 0 }}>
                {STATUS_FILTER_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`filterchip${statusFilter === opt.id ? ' active' : ''}`}
                    onClick={() => setStatusFilter(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="admin-search">
                <i className="fa-solid fa-magnifying-glass" />
                <input
                  type="text"
                  placeholder="Search order ID, category, customer, rider..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer Info</th>
                    <th>Rider Info</th>
                    <th>Fee / COD</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }} />
                        Loading orders from backend...
                      </td>
                    </tr>
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No orders found.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(order => {
                      const normalizedStatus = order.status === 'open' ? 'finding' : order.status;
                      const st = STATUS_UI[normalizedStatus] || { label: order.status, cls: 'st-finding' };
                      const cat = CATS[order.category];
                      const quoteMinor = order.quote?.amountMinor;
                      return (
                        <tr key={order.requestId}>
                          <td>
                            <b>{formatOrderId(order.requestId)}</b>
                            <span className="admin-subtext">{cat?.name || order.category}</span>
                          </td>
                          <td>
                            <b>{order.customer?.name || 'Student'}</b>
                            <span className="admin-subtext">
                              <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                              {order.customer?.phone || 'No phone'}
                            </span>
                            <span className="admin-subtext" style={{ fontSize: 11 }}>{order.customer?.id || ''}</span>
                          </td>
                          <td>
                            {order.courier ? (
                              <>
                                <b>{order.courier.name || 'Assigned Rider'}</b>
                                <span className="admin-subtext">
                                  <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                                  {order.courier.phone || 'No phone'}
                                </span>
                                <span className="admin-subtext" style={{ fontSize: 11 }}>{order.courier.id}</span>
                              </>
                            ) : (
                              <span className="admin-subtext" style={{ color: '#d97706', fontWeight: 800 }}>
                                Unassigned
                              </span>
                            )}
                          </td>
                          <td>
                            <b>{quoteMinor !== undefined ? formatPhpMinor(quoteMinor) : '—'}</b>
                            <span className="admin-subtext">COD: {order.codStatus || 'not_collected'}</span>
                          </td>
                          <td>
                            <span className={`status ${st.cls}`}>{st.label}</span>
                          </td>
                          <td>
                            <span className="admin-subtext" style={{ marginTop: 0 }}>
                              {formatDateTime(order.createdAt)}
                            </span>
                          </td>
                          <td>
                            <div className="admin-actions-cell">
                              <button
                                type="button"
                                className="admin-btn-sm primary"
                                onClick={() => openReviewModal(order)}
                              >
                                <i className="fa-solid fa-sliders" /> Review
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TRANSACTION HISTORY TAB */}
        {activeTab === 'transactions' && (
          <>
            <div className="admin-toolbar">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['all', 'collected', 'pending', 'settled'].map(f => (
                  <button
                    key={f}
                    type="button"
                    className={`filterchip${txnFilter === f ? ' active' : ''}`}
                    onClick={() => setTxnFilter(f)}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
              <div className="admin-search">
                <i className="fa-solid fa-magnifying-glass" />
                <input
                  type="text"
                  placeholder="Search collection ID, request ID, customer, rider..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Collection ID</th>
                    <th>Order</th>
                    <th>Collected At</th>
                    <th>Customer</th>
                    <th>Rider</th>
                    <th>Amount</th>
                    <th>Courier Share</th>
                    <th>Platform Share</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }} />
                        Loading transactions from backend...
                      </td>
                    </tr>
                  ) : filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No COD collection transactions found.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map(t => (
                      <tr key={t.id}>
                        <td><b>{formatOrderId(t.id)}</b></td>
                        <td>{formatOrderId(t.requestId)}</td>
                        <td><span className="admin-subtext" style={{ marginTop: 0 }}>{formatDateTime(t.collectedAt)}</span></td>
                        <td><b>{t.customer?.name || 'Student'}</b></td>
                        <td>{t.courier?.name || '—'}</td>
                        <td><b>{formatPhpMinor(t.amountMinor)}</b></td>
                        <td>{formatPhpMinor(t.courierShareMinor)}</td>
                        <td>{formatPhpMinor(t.platformShareMinor)}</td>
                        <td>
                          <span className={`status ${t.status === 'collected' || t.status === 'settled' ? 'st-delivered' : 'st-finding'}`}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* CUSTOMERS & RIDERS DIRECTORY TAB */}
        {activeTab === 'directory' && (
          <div className="admin-directory-grid">
            <div className="panel">
              <div className="panel-head">
                <h2>Customers ({customers.length})</h2>
              </div>
              {customers.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 13.5, padding: '12px 0' }}>No customer records loaded.</p>
              ) : (
                customers.map(c => (
                  <div key={c.id} className="mrowz">
                    <div className="avatar" style={{ width: 42, height: 42, fontSize: 13 }}>
                      {c.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="grow">
                      <b>{c.name}</b>
                      <small>{c.phone} · {c.id}</small>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <b style={{ fontSize: 13 }}>{c.orderCount} orders</b>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>Riders ({riders.length})</h2>
              </div>
              {riders.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 13.5, padding: '12px 0' }}>No rider records loaded.</p>
              ) : (
                riders.map(r => (
                  <div key={r.id} className="mrowz">
                    <div className="avatar" style={{ width: 42, height: 42, fontSize: 13, background: 'var(--navy)', color: 'var(--yellow)' }}>
                      {r.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="grow">
                      <b>{r.name}</b>
                      <small>{r.phone} · {r.id}</small>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <b style={{ fontSize: 13 }}>{r.tripCount} assigned</b>
                      <small style={{ display: 'block', color: 'var(--muted)' }}>{r.deliveredCount} delivered</small>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* ORDER REVIEW & MANAGEMENT MODAL */}
      {selectedOrder && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <div className="admin-modal" onClick={e => e.stopPropagation()}>
            <div className="admin-modal-head">
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase' }}>
                  Order Review
                </span>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, marginTop: 2 }}>
                  {formatOrderId(selectedOrder.requestId)} · {CATS[selectedOrder.category]?.name || selectedOrder.category}
                </h2>
              </div>
              <button className="admin-btn-sm" type="button" onClick={() => setSelectedOrder(null)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="admin-info-grid">
              <div className="admin-info-box">
                <h4>Customer Information</h4>
                <b>{selectedOrder.customer?.name || 'Student'}</b>
                <span className="admin-subtext">{selectedOrder.customer?.phone || 'No phone provided'}</span>
                <span className="admin-subtext">{selectedOrder.customer?.id || '—'}</span>
              </div>

              <div className="admin-info-box">
                <h4>Assigned Rider Information</h4>
                <b>{selectedOrder.courier?.name || 'Unassigned'}</b>
                <span className="admin-subtext">{selectedOrder.courier?.phone || 'No rider phone'}</span>
                <span className="admin-subtext">{selectedOrder.courier?.id || '—'}</span>
              </div>
            </div>

            {/* Lifecycle Controls */}
            <div className="admin-info-box" style={{ marginBottom: 16 }}>
              <h4>Order Controls</h4>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {selectedOrder.status === 'open' && (
                  <button
                    type="button"
                    className="admin-btn-sm primary"
                    disabled={submittingAction}
                    onClick={() => handleLifecycleAction(selectedOrder, 'accept')}
                  >
                    <i className="fa-solid fa-check" /> Accept Order
                  </button>
                )}
                {selectedOrder.status === 'accepted' && (
                  <button
                    type="button"
                    className="admin-btn-sm primary"
                    disabled={submittingAction}
                    onClick={() => handleLifecycleAction(selectedOrder, 'start')}
                  >
                    <i className="fa-solid fa-person-running" /> Start Delivery
                  </button>
                )}
                {selectedOrder.status === 'in_progress' && (
                  <button
                    type="button"
                    className="admin-btn-sm primary"
                    disabled={submittingAction}
                    onClick={() => handleLifecycleAction(selectedOrder, 'mark_delivered')}
                  >
                    <i className="fa-solid fa-circle-check" /> Mark Delivered
                  </button>
                )}
                {!['open', 'accepted', 'in_progress'].includes(selectedOrder.status) && (
                  <span className="admin-subtext" style={{ marginTop: 0 }}>
                    Current status: <b>{selectedOrder.status}</b> (COD: {selectedOrder.codStatus || 'not_collected'})
                  </span>
                )}
              </div>
            </div>

            {/* Event History */}
            <div className="admin-info-box" style={{ marginBottom: 16 }}>
              <h4>Order Timeline</h4>
              {loadingEvents ? (
                <span className="admin-subtext">Loading events...</span>
              ) : orderEvents.length === 0 ? (
                <span className="admin-subtext">No events recorded.</span>
              ) : (
                orderEvents.map(ev => (
                  <div key={ev.id} style={{ fontSize: 12.5, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
                    <b>{ev.eventType}</b> ({ev.fromStatus || '—'} → {ev.toStatus || '—'})
                    <span className="admin-subtext" style={{ marginTop: 0 }}>{formatDateTime(ev.createdAt)}</span>
                  </div>
                ))
              )}
            </div>

            {/* Report / Flag Issue */}
            <form onSubmit={handleSubmitIssue}>
              <div className="field" style={{ marginTop: 0 }}>
                <label>Flag / Report Order Issue</label>
                <select
                  className="input"
                  value={issueReason}
                  onChange={e => setIssueReason(e.target.value)}
                  style={{ marginBottom: 8 }}
                >
                  <option value="delay">Delivery Delay</option>
                  <option value="wrong_item">Wrong Item</option>
                  <option value="damaged_item">Damaged Item</option>
                  <option value="customer_unreachable">Customer Unreachable</option>
                  <option value="runner_no_show">Rider No Show</option>
                  <option value="other">Other</option>
                </select>
                <textarea
                  className="input"
                  rows={2}
                  placeholder="Describe the review or issue note..."
                  value={issueDescription}
                  onChange={e => setIssueDescription(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <button type="button" className="admin-btn-sm" onClick={() => setSelectedOrder(null)}>
                  Close
                </button>
                <button type="submit" className="admin-btn-sm primary" disabled={submittingAction}>
                  <i className="fa-solid fa-flag" /> Submit Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
