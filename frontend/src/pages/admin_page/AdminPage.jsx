import { useState, useEffect, useCallback, useMemo } from 'react';
import { CATS, FIXED_DELIVERY_FEE, STATUS_UI, formatOrderId } from '../../data.js';
import {
  fetchOperationsSummary,
  fetchOperationsRequests,
  fetchOperationsCodCollections,
  fetchOperationsCourierCuts,
  resetOperationsCourierCut,
} from '../../api/operations.js';
import { computeMenuSubtotal, getCachedOrder } from '../../api/requests.js';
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

function getOrderPricing(order) {
  const feeMinor = FIXED_DELIVERY_FEE * 100;
  const estimateMinor = Number(order?.customerEstimateMinor ?? 0);
  if (estimateMinor > feeMinor) {
    return { totalMinor: estimateMinor, itemMinor: estimateMinor - feeMinor, feeMinor };
  }
  const cached = order?.requestId ? getCachedOrder(order.requestId) : null;
  const itemText = order?.itemDetails || cached?.items || '';
  const pickupText = order?.pickupAddress || cached?.pickup || '';
  const itemTotalPhp = Number(cached?.itemTotal || 0) || computeMenuSubtotal(itemText, pickupText);
  if (itemTotalPhp > 0) {
    const itemMinor = Math.round(itemTotalPhp * 100);
    return { totalMinor: itemMinor + feeMinor, itemMinor, feeMinor };
  }
  return { totalMinor: feeMinor, itemMinor: 0, feeMinor };
}

export default function AdminPage({ adminSession, dark, onToggleDark, onSignOut }) {
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'transactions' | 'directory'
  const [statusFilter, setStatusFilter] = useState('all');
  const [txnFilter, setTxnFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState(null);
  const [orders, setOrders] = useState([]);
  const [codCollections, setCodCollections] = useState([]);
  const [courierCutResets, setCourierCutResets] = useState({});
  const [resettingCourierId, setResettingCourierId] = useState(null);
  const [cutNotice, setCutNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const loadOperationsData = useCallback(async () => {
    setLoading(true);
    setApiError('');
    try {
      const [summaryResult, requestsResult, codResult, cutsResult] = await Promise.allSettled([
        fetchOperationsSummary(),
        fetchOperationsRequests({ limit: 100 }),
        fetchOperationsCodCollections({ limit: 100 }),
        fetchOperationsCourierCuts(),
      ]);

      const firstRejected = [summaryResult, requestsResult, codResult].find(r => r.status === 'rejected');

      if (summaryResult.status === 'fulfilled') {
        setSummary(summaryResult.value || null);
      }
      if (requestsResult.status === 'fulfilled') {
        setOrders(Array.isArray(requestsResult.value) ? requestsResult.value : []);
      }
      if (codResult.status === 'fulfilled') {
        setCodCollections(Array.isArray(codResult.value) ? codResult.value : []);
      }
      if (cutsResult.status === 'fulfilled' && Array.isArray(cutsResult.value)) {
        const nextMap = {};
        cutsResult.value.forEach(item => {
          if (item?.courierId && item?.cutResetAt) nextMap[item.courierId] = item.cutResetAt;
        });
        setCourierCutResets(nextMap);
      }

      if (firstRejected) {
        const err = firstRejected.reason;
        if (err?.status === 401 && onSignOut) {
          onSignOut();
          return;
        }
        const rawMsg = err?.message || '';
        const cleanMsg = /supabase/i.test(rawMsg)
          ? 'Unable to reach the operations service right now. Please try again.'
          : (rawMsg || 'Failed to load operations data.');
        setApiError(cleanMsg);
      }
    } finally {
      setLoading(false);
    }
  }, [onSignOut]);

  useEffect(() => {
    loadOperationsData();
  }, [loadOperationsData]);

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
        (o.itemDetails || '').toLowerCase().includes(q) ||
        (o.pickupAddress || '').toLowerCase().includes(q) ||
        (o.dropoffAddress || '').toLowerCase().includes(q) ||
        (o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer?.phone || '').toLowerCase().includes(q) ||
        (o.courier?.name || '').toLowerCase().includes(q) ||
        (o.courier?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  // Build Transaction History from real COD records + delivered/active orders
  const allTransactions = useMemo(() => {
    const byRequestId = new Map();
    const orderById = new Map(orders.map(o => [o.requestId, o]));

    codCollections.forEach(t => {
      const matchedOrder = orderById.get(t.requestId);
      const pricing = matchedOrder ? getOrderPricing(matchedOrder) : null;
      byRequestId.set(t.requestId, {
        ...t,
        amountMinor: pricing && pricing.totalMinor > Number(t.amountMinor || 0) ? pricing.totalMinor : t.amountMinor,
      });
    });

    orders.forEach(o => {
      if (byRequestId.has(o.requestId)) return;
      if (!['delivered', 'accepted', 'in_progress', 'picked', 'on_way', 'arriving'].includes(o.status)) return;
      const pricing = getOrderPricing(o);
      const platformShareMinor = Math.round(pricing.feeMinor * 0.2);
      const courierShareMinor = pricing.feeMinor - platformShareMinor;
      const isDelivered = o.status === 'delivered';
      byRequestId.set(o.requestId, {
        id: o.requestId,
        requestId: o.requestId,
        collectedAt: o.codCollectedAt || o.createdAt,
        customer: o.customer,
        courier: o.courier,
        amountMinor: pricing.totalMinor,
        courierShareMinor,
        platformShareMinor,
        status: isDelivered ? 'collected' : 'pending',
      });
    });

    return Array.from(byRequestId.values()).sort(
      (a, b) => new Date(b.collectedAt || 0).getTime() - new Date(a.collectedAt || 0).getTime()
    );
  }, [codCollections, orders]);

  const totalCollectedStats = useMemo(() => {
    const collected = allTransactions.filter(t => ['collected', 'settled'].includes((t.status || '').toLowerCase()));
    const totalMinor = collected.reduce((sum, t) => sum + (Number(t.platformShareMinor) || 0), 0);
    return { count: collected.length, totalMinor };
  }, [allTransactions]);

  // Filtered COD Collections (Transaction History)
  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTransactions.filter(t => {
      if (txnFilter !== 'all' && (t.status || '').toLowerCase() !== txnFilter) return false;
      if (!q) return true;
      return (
        formatOrderId(t.requestId).toLowerCase().includes(q) ||
        (t.id || '').toLowerCase().includes(q) ||
        (t.customer?.name || '').toLowerCase().includes(q) ||
        (t.courier?.name || '').toLowerCase().includes(q)
      );
    });
  }, [allTransactions, txnFilter, search]);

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
        if (prev.name === 'Student' && o.customer.name) prev.name = o.customer.name;
        if (prev.phone === 'No phone provided' && o.customer.phone) prev.phone = o.customer.phone;
        custMap.set(o.customer.id, prev);
      }

      if (o.courier?.id) {
        const cutResetAt = courierCutResets[o.courier.id] || null;
        const resetMs = cutResetAt ? new Date(cutResetAt).getTime() : 0;
        const prev = riderMap.get(o.courier.id) || {
          id: o.courier.id,
          name: o.courier.name || 'Knight Rider',
          phone: o.courier.phone || 'No phone provided',
          tripCount: 0,
          deliveredCount: 0,
          unpaidDeliveredCount: 0,
          unpaidCutMinor: 0,
          cutResetAt,
        };
        prev.tripCount += 1;
        if (o.status === 'delivered') {
          prev.deliveredCount += 1;
          const orderMs = o.createdAt ? new Date(o.createdAt).getTime() : 0;
          if (!resetMs || orderMs > resetMs) {
            prev.unpaidDeliveredCount += 1;
            prev.unpaidCutMinor += Math.round(FIXED_DELIVERY_FEE * 100 * 0.2);
          }
        }
        if (prev.name === 'Knight Rider' && o.courier.name) prev.name = o.courier.name;
        if (prev.phone === 'No phone provided' && o.courier.phone) prev.phone = o.courier.phone;
        riderMap.set(o.courier.id, prev);
      }
    });

    return {
      customers: Array.from(custMap.values()),
      riders: Array.from(riderMap.values()),
    };
  }, [orders, courierCutResets]);

  async function handleResetRiderCut(rider) {
    if (!rider?.id) return;
    const cutLabel = formatPhpMinor(rider.unpaidCutMinor);
    if (!window.confirm(`Verify GCash remittance of ${cutLabel} from ${rider.name} and reset their platform cut to ₱0?`)) {
      return;
    }
    setResettingCourierId(rider.id);
    setCutNotice('');
    setApiError('');
    try {
      const updated = await resetOperationsCourierCut(rider.id);
      setCourierCutResets(prev => ({
        ...prev,
        [rider.id]: updated?.cutResetAt || new Date().toISOString(),
      }));
      setCutNotice(`Verified & reset platform cut for ${rider.name} (${cutLabel} cleared).`);
    } catch (err) {
      setApiError(err?.message || 'Could not reset courier cut. Make sure the latest database migration is applied.');
    } finally {
      setResettingCourierId(null);
    }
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
        {apiError && (
          <div className="admin-error-box" style={{ marginBottom: 18 }}>
            <i className="fa-solid fa-triangle-exclamation" />
            <span>{apiError}</span>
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
              <b>{formatPhpMinor(totalCollectedStats.totalMinor)}</b>
              <small>Total Collected ({totalCollectedStats.count})</small>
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
            className={`admin-nav-tab${activeTab === 'cuts' ? ' active' : ''}`}
            onClick={() => setActiveTab('cuts')}
          >
            <i className="fa-solid fa-money-check-dollar" /> Platform Cuts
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
                    <th>Order Details</th>
                    <th>Customer Info</th>
                    <th>Rider Info</th>
                    <th>Order Price</th>
                    <th>Delivery Fee</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }} />
                        Loading orders from backend...
                      </td>
                    </tr>
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No orders found.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(order => {
                      const normalizedStatus = order.status === 'open' ? 'finding' : order.status;
                      const st = STATUS_UI[normalizedStatus] || { label: order.status, cls: 'st-finding' };
                      const cat = CATS[order.category];
                      const pricing = getOrderPricing(order);
                      const cached = order.requestId ? getCachedOrder(order.requestId) : null;
                      const orderDescription = order.itemDetails || cached?.items || '—';
                      const pickupText = order.pickupAddress || cached?.pickup || '';
                      const dropoffText = order.dropoffAddress || cached?.dropoff || '';
                      const noteText = order.handoffNote || cached?.notes || '';
                      return (
                        <tr key={order.requestId}>
                          <td>
                            <b>{formatOrderId(order.requestId)}</b>
                            <span className="admin-subtext">{cat?.name || order.category}</span>
                          </td>
                          <td style={{ maxWidth: 260 }}>
                            <b>{orderDescription}</b>
                            {(pickupText || dropoffText) && (
                              <span className="admin-subtext">
                                {pickupText || '—'} → {dropoffText || '—'}
                              </span>
                            )}
                            {noteText && (
                              <span className="admin-subtext">Note: {noteText}</span>
                            )}
                          </td>
                          <td>
                            <b>{order.customer?.name || 'Student'}</b>
                            <span className="admin-subtext">
                              <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                              {order.customer?.phone || 'No phone'}
                            </span>
                          </td>
                          <td>
                            {order.courier ? (
                              <>
                                <b>{order.courier.name || 'Assigned Rider'}</b>
                                <span className="admin-subtext">
                                  <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                                  {order.courier.phone || 'No phone'}
                                </span>
                              </>
                            ) : (
                              <span className="admin-subtext" style={{ color: '#d97706', fontWeight: 800 }}>
                                Unassigned
                              </span>
                            )}
                          </td>
                          <td>
                            <b>{pricing.itemMinor > 0 ? formatPhpMinor(pricing.itemMinor) : '—'}</b>
                          </td>
                          <td>
                            <b>{formatPhpMinor(pricing.feeMinor)}</b>
                          </td>
                          <td>
                            <b>{formatPhpMinor(pricing.totalMinor)}</b>
                          </td>
                          <td>
                            <span className={`status ${st.cls}`}>{st.label}</span>
                          </td>
                          <td>
                            <span className="admin-subtext" style={{ marginTop: 0 }}>
                              {formatDateTime(order.createdAt)}
                            </span>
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

        {/* PLATFORM CUTS VERIFICATION & RESET TAB */}
        {activeTab === 'cuts' && (
          <>
            {cutNotice && (
              <div
                style={{
                  background: 'var(--ok-bg)',
                  color: 'var(--ok)',
                  padding: '10px 14px',
                  borderRadius: 12,
                  marginBottom: 14,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                <i className="fa-solid fa-circle-check" style={{ marginRight: 8 }} />
                {cutNotice}
              </div>
            )}

            <div
              style={{
                background: 'var(--bg-soft)',
                border: '1.5px solid var(--line)',
                borderRadius: 14,
                padding: '12px 16px',
                marginBottom: 16,
                fontSize: 13,
                color: 'var(--muted)',
                fontWeight: 700,
              }}
            >
              <i className="fa-solid fa-circle-info" style={{ marginRight: 8, color: 'var(--navy-soft)' }} />
              Verify each rider&apos;s GCash payment against your GCash transactions, then click <b>Verify &amp; Reset Cut</b> every Sunday to reset their unpaid platform cut (₱4 per delivered order) to ₱0.
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Rider</th>
                    <th>Unpaid Deliveries</th>
                    <th>Total Delivered</th>
                    <th>Platform Cut Due</th>
                    <th>Last Verified / Reset</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }} />
                        Loading rider cuts...
                      </td>
                    </tr>
                  ) : riders.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)', fontWeight: 700 }}>
                        No riders found.
                      </td>
                    </tr>
                  ) : (
                    riders.map(r => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.name}</b>
                          <span className="admin-subtext">
                            <i className="fa-solid fa-phone" style={{ fontSize: 10, marginRight: 4 }} />
                            {r.phone}
                          </span>
                        </td>
                        <td><b>{r.unpaidDeliveredCount}</b></td>
                        <td>{r.deliveredCount}</td>
                        <td>
                          <b style={{ color: r.unpaidCutMinor > 0 ? '#d97706' : 'var(--ok)' }}>
                            {formatPhpMinor(r.unpaidCutMinor)}
                          </b>
                        </td>
                        <td>
                          <span className="admin-subtext" style={{ marginTop: 0 }}>
                            {r.cutResetAt ? formatDateTime(r.cutResetAt) : 'Never reset'}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`admin-btn-sm${r.unpaidCutMinor > 0 ? ' primary' : ''}`}
                            disabled={r.unpaidCutMinor === 0 || resettingCourierId === r.id}
                            onClick={() => handleResetRiderCut(r)}
                          >
                            {resettingCourierId === r.id
                              ? 'Resetting...'
                              : r.unpaidCutMinor > 0
                              ? 'Verify & Reset Cut'
                              : 'Settled'}
                          </button>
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
    </div>
  );
}
