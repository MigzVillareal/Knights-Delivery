import { useState, useEffect, useCallback, useMemo } from 'react';
import { CATS, STATUS_UI, formatOrderId } from '../../data.js';
import { getStoredToken } from '../../api/client.js';
import { fetchRequests } from '../../api/requests.js';
import { fetchOpenQueue, fetchAssignedQueue } from '../../api/runner.js';
import {
  KNOWN_RIDERS,
  SEED_ADMIN_ORDERS,
  getAdminOverrides,
  saveAdminOverride,
  loadCachedLocalOrders,
} from './adminData.js';
import './AdminPage.css';

const STATUS_FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'finding', label: 'Finding Rider' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function AdminPage({ adminSession, dark, onToggleDark, onSignOut }) {
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'transactions' | 'directory'
  const [statusFilter, setStatusFilter] = useState('all');
  const [txnFilter, setTxnFilter] = useState('all'); // 'all' | 'settled' | 'pending' | 'voided'
  const [paymentFilter, setPaymentFilter] = useState('all'); // 'all' | 'Cash' | 'E-Wallet'
  const [search, setSearch] = useState('');
  const [apiOrders, setApiOrders] = useState([]);
  const [overrides, setOverrides] = useState(() => getAdminOverrides());
  const [loading, setLoading] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [editStatus, setEditStatus] = useState('finding');
  const [editRiderId, setEditRiderId] = useState('');
  const [editReviewed, setEditReviewed] = useState(false);
  const [editNote, setEditNote] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  function showAdminToast(msg) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  }

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const token = getStoredToken();
      let live = [];
      if (token) {
        const [mine, openQ, assignedQ] = await Promise.all([
          fetchRequests({ limit: 50 }).catch(() => []),
          fetchOpenQueue({ limit: 50 }).catch(() => []),
          fetchAssignedQueue({ limit: 50 }).catch(() => []),
        ]);
        const mergedMap = new Map();
        [...(Array.isArray(mine) ? mine : []), ...(Array.isArray(openQ) ? openQ : []), ...(Array.isArray(assignedQ) ? assignedQ : [])].forEach(o => {
          if (o?.id) mergedMap.set(o.id, o);
        });
        live = Array.from(mergedMap.values());
      }
      setApiOrders(live);
      setOverrides(getAdminOverrides());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Merge live API orders + local cached session orders + seed operations orders + admin overrides
  const orders = useMemo(() => {
    const map = new Map();
    SEED_ADMIN_ORDERS.forEach(o => map.set(o.id, { ...o }));
    loadCachedLocalOrders().forEach(o => {
      const prev = map.get(o.id) || {};
      map.set(o.id, { ...prev, ...o });
    });
    apiOrders.forEach(o => {
      const prev = map.get(o.id) || {};
      map.set(o.id, {
        ...prev,
        ...o,
        fee: o.fee ?? prev.fee ?? 25,
        tip: o.tip ?? prev.tip ?? 0,
        payment: o.payment || prev.payment || 'Cash',
        date: o.date || prev.date || 'Live',
        studentEmail: o.studentEmail || prev.studentEmail || '',
        courierId: o.courierId || o.runnerId || prev.courierId || null,
        courierPhone: o.courierPhone || prev.courierPhone || '',
      });
    });

    return Array.from(map.values()).map(order => {
      const ov = overrides[order.id];
      if (!ov) return order;
      return { ...order, ...ov };
    });
  }, [apiOrders, overrides]);

  // KPI metrics
  const kpis = useMemo(() => {
    const total = orders.length;
    const active = orders.filter(o => ['finding', 'accepted', 'picked', 'in_progress', 'on_way', 'arriving'].includes(o.status)).length;
    const completed = orders.filter(o => o.status === 'delivered' || o.status === 'completed').length;
    const pendingReview = orders.filter(o => !o.reviewed).length;
    const volume = orders
      .filter(o => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (Number(o.fee) || 0) + (Number(o.tip) || 0), 0);
    return { total, active, completed, pendingReview, volume };
  }, [orders]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter(o => {
      if (statusFilter !== 'all') {
        if (statusFilter === 'in_progress') {
          if (!['in_progress', 'on_way', 'arriving', 'picked'].includes(o.status)) return false;
        } else if (o.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (o.shortId || formatOrderId(o.id)).toLowerCase().includes(q) ||
        (o.items || '').toLowerCase().includes(q) ||
        (o.student || '').toLowerCase().includes(q) ||
        (o.courierName || '').toLowerCase().includes(q) ||
        (o.pickup || '').toLowerCase().includes(q) ||
        (o.dropoff || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  // Transaction History rows derived from orders
  const transactions = useMemo(() => {
    return orders.map(o => {
      const fee = Number(o.fee) || 0;
      const tip = Number(o.tip) || 0;
      const total = fee + tip;
      const settlement =
        o.status === 'delivered' || o.status === 'completed'
          ? 'settled'
          : o.status === 'cancelled'
          ? 'voided'
          : 'pending';
      return {
        txnId: `TXN-${(o.shortId || formatOrderId(o.id)).replace('#', '')}`,
        orderId: o.id,
        shortId: o.shortId || formatOrderId(o.id),
        date: `${o.date || 'Today'} · ${o.time || 'Recent'}`,
        customer: o.student || 'Student',
        customerPhone: o.phone || '—',
        rider: o.courierName || 'Unassigned',
        payment: o.payment || 'Cash',
        fee,
        tip,
        total,
        settlement,
      };
    });
  }, [orders]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter(t => {
      if (txnFilter !== 'all' && t.settlement !== txnFilter) return false;
      if (paymentFilter !== 'all' && t.payment !== paymentFilter) return false;
      if (!q) return true;
      return (
        t.txnId.toLowerCase().includes(q) ||
        t.shortId.toLowerCase().includes(q) ||
        t.customer.toLowerCase().includes(q) ||
        t.rider.toLowerCase().includes(q)
      );
    });
  }, [transactions, txnFilter, paymentFilter, search]);

  // Customer directory aggregated from orders
  const customerDirectory = useMemo(() => {
    const byName = new Map();
    orders.forEach(o => {
      const name = o.student || 'Student';
      const existing = byName.get(name) || {
        name,
        email: o.studentEmail || 'ADNU Student',
        phone: o.phone || 'No phone provided',
        orderCount: 0,
        spent: 0,
      };
      existing.orderCount += 1;
      if (o.status !== 'cancelled') {
        existing.spent += (Number(o.fee) || 0) + (Number(o.tip) || 0);
      }
      if (!existing.phone && o.phone) existing.phone = o.phone;
      byName.set(name, existing);
    });
    return Array.from(byName.values());
  }, [orders]);

  const selectedOrder = useMemo(
    () => orders.find(o => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  function openReviewModal(order) {
    setSelectedOrderId(order.id);
    setEditStatus(order.status || 'finding');
    const matchedRider = KNOWN_RIDERS.find(r => r.id === order.courierId || r.name === order.courierName);
    setEditRiderId(matchedRider ? matchedRider.id : '');
    setEditReviewed(Boolean(order.reviewed));
    setEditNote(order.adminNote || '');
  }

  function handleSaveReview(e) {
    e.preventDefault();
    if (!selectedOrder) return;

    const chosenRider = KNOWN_RIDERS.find(r => r.id === editRiderId) || null;
    const nextOverrides = saveAdminOverride(selectedOrder.id, {
      status: editStatus,
      courierId: chosenRider ? chosenRider.id : (editRiderId === '' ? null : selectedOrder.courierId),
      courierName: chosenRider ? chosenRider.name : (editRiderId === '' ? null : selectedOrder.courierName),
      courierPhone: chosenRider ? chosenRider.phone : (editRiderId === '' ? '' : selectedOrder.courierPhone),
      reviewed: editReviewed,
      adminNote: editNote.trim(),
    });
    setOverrides(nextOverrides);
    setSelectedOrderId(null);
    showAdminToast(`Order ${selectedOrder.shortId || formatOrderId(selectedOrder.id)} updated.`);
  }

  function handleQuickAction(order, patch, message) {
    const nextOverrides = saveAdminOverride(order.id, patch);
    setOverrides(nextOverrides);
    showAdminToast(message);
  }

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
            <small>Operations, Dispatch &amp; Transaction Oversight</small>
          </div>
        </div>

        <div className="admin-topbar-right">
          <span className="admin-user-pill">
            <span className="dot"><i className="fa-solid fa-user-shield" /></span>
            <span>{adminSession?.username || 'admin1'} · {adminSession?.role || 'Admin'}</span>
          </span>

          <button className="admin-btn-sm" type="button" onClick={refreshData} disabled={loading}>
            <i className={`fa-solid fa-rotate-right${loading ? ' fa-spin' : ''}`} />
            Refresh
          </button>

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
        {/* Toast notification */}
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

        {/* KPI Cards */}
        <div className="admin-kpi-grid">
          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--navy-tint)', color: 'var(--navy-soft)' }}>
              <i className="fa-solid fa-boxes-stacked" />
            </div>
            <div>
              <b>{kpis.total}</b>
              <small>Total Orders</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'rgba(59,130,246,0.12)', color: '#2563eb' }}>
              <i className="fa-solid fa-person-running" />
            </div>
            <div>
              <b>{kpis.active}</b>
              <small>Active Deliveries</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>
              <i className="fa-solid fa-circle-check" />
            </div>
            <div>
              <b>{kpis.completed}</b>
              <small>Completed</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'var(--yellow-pale)', color: 'var(--yellow-ink)' }}>
              <i className="fa-solid fa-peso-sign" />
            </div>
            <div>
              <b>₱{kpis.volume}</b>
              <small>Transaction Volume</small>
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-icon" style={{ background: 'rgba(245,158,11,0.14)', color: '#d97706' }}>
              <i className="fa-solid fa-clipboard-check" />
            </div>
            <div>
              <b>{kpis.pendingReview}</b>
              <small>Pending Review</small>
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
                  placeholder="Search order ID, item, customer, rider..."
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
                    <th>Route</th>
                    <th>Status</th>
                    <th>Review</th>
                    <th>Admin Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No orders match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(order => {
                      const st = STATUS_UI[order.status] || { label: order.status, cls: 'st-finding' };
                      const cat = CATS[order.cat];
                      return (
                        <tr key={order.id}>
                          <td>
                            <b>{order.shortId || formatOrderId(order.id)}</b> · {cat?.name || 'Order'}
                            <span className="admin-subtext">{order.items}</span>
                            <span className="admin-subtext">₱{(Number(order.fee) || 0) + (Number(order.tip) || 0)} · {order.payment || 'Cash'}</span>
                          </td>
                          <td>
                            <b>{order.student || 'Student'}</b>
                            <span className="admin-subtext">
                              <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                              {order.phone || 'No phone'}
                            </span>
                            {order.studentEmail && (
                              <span className="admin-subtext">{order.studentEmail}</span>
                            )}
                          </td>
                          <td>
                            {order.courierName ? (
                              <>
                                <b>{order.courierName}</b>
                                <span className="admin-subtext">{order.courierId || 'Assigned Rider'}</span>
                                {order.courierPhone && (
                                  <span className="admin-subtext">
                                    <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                                    {order.courierPhone}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="admin-subtext" style={{ color: '#d97706', fontWeight: 800 }}>
                                Unassigned
                              </span>
                            )}
                          </td>
                          <td>
                            <b>{order.pickup}</b>
                            <span className="admin-subtext">→ {order.dropoff}</span>
                          </td>
                          <td>
                            <span className={`status ${st.cls}`}>{st.label}</span>
                          </td>
                          <td>
                            <span className={`admin-review-pill ${order.reviewed ? 'reviewed' : 'pending'}`}>
                              <i className={`fa-solid ${order.reviewed ? 'fa-check-double' : 'fa-clock'}`} />
                              {order.reviewed ? 'Reviewed' : 'Needs Review'}
                            </span>
                          </td>
                          <td>
                            <div className="admin-actions-cell">
                              <button
                                type="button"
                                className="admin-btn-sm primary"
                                onClick={() => openReviewModal(order)}
                              >
                                <i className="fa-solid fa-sliders" /> Manage
                              </button>
                              {!order.reviewed && (
                                <button
                                  type="button"
                                  className="admin-btn-sm"
                                  onClick={() =>
                                    handleQuickAction(
                                      order,
                                      { reviewed: true },
                                      `Order ${order.shortId || formatOrderId(order.id)} marked as reviewed.`
                                    )
                                  }
                                >
                                  <i className="fa-solid fa-check" /> Approve
                                </button>
                              )}
                              {order.status !== 'cancelled' && order.status !== 'delivered' && (
                                <button
                                  type="button"
                                  className="admin-btn-sm danger"
                                  onClick={() =>
                                    handleQuickAction(
                                      order,
                                      { status: 'cancelled', reviewed: true },
                                      `Order ${order.shortId || formatOrderId(order.id)} cancelled by admin.`
                                    )
                                  }
                                >
                                  Cancel
                                </button>
                              )}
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
                {['all', 'settled', 'pending', 'voided'].map(f => (
                  <button
                    key={f}
                    type="button"
                    className={`filterchip${txnFilter === f ? ' active' : ''}`}
                    onClick={() => setTxnFilter(f)}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
                {['all', 'Cash', 'E-Wallet'].map(pm => (
                  <button
                    key={pm}
                    type="button"
                    className={`filterchip${paymentFilter === pm ? ' active' : ''}`}
                    onClick={() => setPaymentFilter(pm)}
                  >
                    {pm === 'all' ? 'All Methods' : pm}
                  </button>
                ))}
              </div>
              <div className="admin-search">
                <i className="fa-solid fa-magnifying-glass" />
                <input
                  type="text"
                  placeholder="Search TXN ID, customer, rider..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Transaction ID</th>
                    <th>Order</th>
                    <th>Date &amp; Time</th>
                    <th>Customer</th>
                    <th>Rider</th>
                    <th>Method</th>
                    <th>Fee / Tip</th>
                    <th>Total</th>
                    <th>Settlement</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No transactions found.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map(t => (
                      <tr key={t.txnId}>
                        <td><b>{t.txnId}</b></td>
                        <td>{t.shortId}</td>
                        <td><span className="admin-subtext" style={{ marginTop: 0 }}>{t.date}</span></td>
                        <td>
                          <b>{t.customer}</b>
                          <span className="admin-subtext">{t.customerPhone}</span>
                        </td>
                        <td>{t.rider}</td>
                        <td>
                          <span className="badge bg-info">
                            <i className={`fa-solid ${t.payment === 'E-Wallet' ? 'fa-wallet' : 'fa-money-bill-wave'}`} />
                            {t.payment}
                          </span>
                        </td>
                        <td>₱{t.fee} + ₱{t.tip}</td>
                        <td><b>₱{t.total}</b></td>
                        <td>
                          <span
                            className={`status ${
                              t.settlement === 'settled'
                                ? 'st-delivered'
                                : t.settlement === 'voided'
                                ? 'st-cancelled'
                                : 'st-finding'
                            }`}
                          >
                            {t.settlement.charAt(0).toUpperCase() + t.settlement.slice(1)}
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
                <h2>Authorized Customer Records ({customerDirectory.length})</h2>
              </div>
              {customerDirectory.map(c => (
                <div key={c.name} className="mrowz">
                  <div className="avatar" style={{ width: 42, height: 42, fontSize: 13 }}>
                    {c.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="grow">
                    <b>{c.name}</b>
                    <small>{c.email} · {c.phone}</small>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <b style={{ fontSize: 13 }}>{c.orderCount} orders</b>
                    <small style={{ display: 'block', color: 'var(--muted)' }}>₱{c.spent} total</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>Registered Knight Riders ({KNOWN_RIDERS.length})</h2>
              </div>
              {KNOWN_RIDERS.map(r => (
                <div key={r.id} className="mrowz">
                  <div className="avatar" style={{ width: 42, height: 42, fontSize: 13, background: 'var(--navy)', color: 'var(--yellow)' }}>
                    {r.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="grow">
                    <b>{r.name} <span style={{ fontSize: 11, color: 'var(--muted)' }}>({r.id})</span></b>
                    <small>{r.email} · {r.phone}</small>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span className={`status ${r.status === 'Online' ? 'st-delivered' : r.status === 'Busy' ? 'st-accepted' : 'st-cancelled'}`}>
                      {r.status}
                    </span>
                    <small style={{ display: 'block', color: 'var(--muted)', marginTop: 3 }}>{r.trips} trips</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ORDER REVIEW & MANAGEMENT MODAL */}
      {selectedOrder && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedOrderId(null)}>
          <div className="admin-modal" onClick={e => e.stopPropagation()}>
            <div className="admin-modal-head">
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase' }}>
                  Order Review &amp; Dispatch Control
                </span>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, marginTop: 2 }}>
                  {selectedOrder.shortId || formatOrderId(selectedOrder.id)} · {selectedOrder.items}
                </h2>
              </div>
              <button className="admin-btn-sm" type="button" onClick={() => setSelectedOrderId(null)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="admin-info-grid">
              <div className="admin-info-box">
                <h4>Customer Information</h4>
                <b>{selectedOrder.student || 'Student'}</b>
                <span className="admin-subtext">{selectedOrder.studentEmail || 'No email on file'}</span>
                <span className="admin-subtext">{selectedOrder.phone || 'No phone provided'}</span>
              </div>

              <div className="admin-info-box">
                <h4>Assigned Rider Information</h4>
                <b>{selectedOrder.courierName || 'Unassigned'}</b>
                <span className="admin-subtext">{selectedOrder.courierId || 'No rider ID'}</span>
                <span className="admin-subtext">{selectedOrder.courierPhone || 'No rider phone'}</span>
              </div>
            </div>

            <div className="admin-info-box" style={{ marginBottom: 16 }}>
              <h4>Route &amp; Order Notes</h4>
              <div><b>Pickup:</b> {selectedOrder.pickup} &nbsp;→&nbsp; <b>Drop-off:</b> {selectedOrder.dropoff}</div>
              <div style={{ marginTop: 6, fontSize: 13, color: 'var(--muted)' }}>
                <b>Student Notes:</b> {selectedOrder.notes || 'None'}
              </div>
            </div>

            <form onSubmit={handleSaveReview}>
              <div className="admin-info-grid">
                <div className="field" style={{ marginTop: 0 }}>
                  <label>Order Status</label>
                  <select
                    className="input"
                    value={editStatus}
                    onChange={e => setEditStatus(e.target.value)}
                  >
                    <option value="finding">Finding Rider (Open)</option>
                    <option value="accepted">Courier Accepted</option>
                    <option value="in_progress">In Progress / On the Way</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="field" style={{ marginTop: 0 }}>
                  <label>Assign / Reassign Rider</label>
                  <select
                    className="input"
                    value={editRiderId}
                    onChange={e => setEditRiderId(e.target.value)}
                  >
                    <option value="">-- Unassigned --</option>
                    {KNOWN_RIDERS.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label>Admin Review Note</label>
                <textarea
                  className="input"
                  rows={2}
                  placeholder="Add verification or dispute resolution notes..."
                  value={editNote}
                  onChange={e => setEditNote(e.target.value)}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editReviewed}
                  onChange={e => setEditReviewed(e.target.checked)}
                />
                Mark this order as reviewed &amp; verified by Admin
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="admin-btn-sm" onClick={() => setSelectedOrderId(null)}>
                  Close
                </button>
                <button type="submit" className="admin-btn-sm primary" style={{ padding: '10px 18px', fontSize: 13 }}>
                  <i className="fa-solid fa-floppy-disk" /> Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
