import { useEffect, useState } from 'react';
import { CATS, formatOrderId } from '../../data.js';
import ConfirmHandoffModal from '../../components/ConfirmHandoffModal.jsx';
import gcashQrImg from '../../image/gcash-qr.jpg';

function getOrderDescription(order) {
  if (!order) return 'Delivery Order';
  const cand = order.items && !order.items.startsWith('Request in ')
    ? order.items
    : (order.title && !order.title.startsWith('Request in ') ? order.title : null);
  if (cand) return cand;
  const cat = order.cat ? (order.cat.charAt(0).toUpperCase() + order.cat.slice(1)) : 'Food';
  return `${cat} Delivery Order`;
}

export default function CourierPage({ state, onUpdate, onAccept, onAdvance, onVerifyPin, onNavigate, onRefreshQueue }) {
  const subTab = state.courierSubTab || 'available';
  const { courierOnline = false, courierTrips = 0, availableOrders = [], courierTripsLog = [], courierCutResetAt = null } = state;
  const [handoffOrderId, setHandoffOrderId] = useState(null);

  const cutResetMs = courierCutResetAt ? new Date(courierCutResetAt).getTime() : 0;
  const unpaidTrips = courierTripsLog.filter(t => {
    if (!cutResetMs) return true;
    const rawCreated = t?.raw?.created_at || t?.raw?.createdAt || t?.createdAt;
    if (!rawCreated) return true;
    return new Date(rawCreated).getTime() > cutResetMs;
  });

  const completedCount = courierTripsLog.length || courierTrips || 0;
  const unpaidCount = courierTripsLog.length > 0 ? unpaidTrips.length : (cutResetMs ? 0 : completedCount);
  const platformCutDue = courierTripsLog.length > 0
    ? unpaidTrips.reduce((sum, t) => sum + Math.round((Number(t.fee) || 20) * 0.2), 0)
    : unpaidCount * 4;
  const totalDeliveryFees = courierTripsLog.length > 0
    ? courierTripsLog.reduce((sum, t) => sum + (Number(t.fee) || 20), 0)
    : completedCount * 20;
  const totalPlatformCutAll = courierTripsLog.length > 0
    ? courierTripsLog.reduce((sum, t) => sum + Math.round((Number(t.fee) || 20) * 0.2), 0)
    : completedCount * 4;
  const courierNetEarnings = totalDeliveryFees - totalPlatformCutAll;
  const unpaidNetEarnings = courierTripsLog.length > 0
    ? unpaidTrips.reduce((sum, t) => sum + ((Number(t.fee) || 20) - Math.round((Number(t.fee) || 20) * 0.2)), 0)
    : unpaidCount * 16;

  const courierUser = state.user || {};
  const courierName = courierUser.fullName || courierUser.first || 'Knight Courier';
  const courierInitials = (courierName || 'KC')
    .split(' ')
    .filter(Boolean)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'KC';

  function toggleOnline() {
    if (onUpdate) onUpdate({ courierOnline: !courierOnline });
  }

  function handleAccept(orderId) {
    if (onAccept) {
      onAccept(orderId);
    } else if (onUpdate) {
      onUpdate({
        activeCourierOrderId: orderId,
        availableOrders: availableOrders.map(o => o?.id === orderId ? { ...o, status: 'accepted', stage: 1 } : o),
      });
      onNavigate('courier', 'active');
    }
  }

  function handleDecline(orderId) {
    if (onUpdate) {
      onUpdate({ availableOrders: availableOrders.filter(o => o?.id !== orderId) });
    }
  }

  const ACTIVE_COURIER_STATUSES = ['accepted', 'picked', 'in_progress', 'on_way', 'arriving'];
  const activeOrders = (availableOrders || []).filter(o => o && ACTIVE_COURIER_STATUSES.includes(o.status));
  const handoffOrder = handoffOrderId ? activeOrders.find(o => o.id === handoffOrderId) || null : null;

  useEffect(() => {
    if (handoffOrderId && !activeOrders.some(o => o.id === handoffOrderId)) {
      setHandoffOrderId(null);
    }
  }, [handoffOrderId, activeOrders]);

  const myOrderIds = new Set((state.orders || []).map(o => o?.id));
  const openOrders = (availableOrders || []).filter(o => {
    if (!o || o.status !== 'finding') return false;
    if (myOrderIds.has(o.id)) return false;
    if (courierUser?.id && o.customerId && o.customerId === courierUser.id) return false;
    return true;
  });
  const openCount = openOrders.length;

  return (
    <section className="page active" id="page-courier">
      {/* Hero card */}
      <div className="courier-hero-card">
        <div className="courier-topline">
          <div className="courier-id">
            <div className="avatar" style={{ width: 52, height: 52, background: 'var(--yellow)', color: 'var(--navy)', fontSize: 18, fontWeight: 800 }}>
              {courierInitials}
              <span className="vbadge"><i className="fa-solid fa-check" /></span>
            </div>
            <div>
              <h2>{courierName}</h2>
              <p>Knight Courier · Ateneo de Naga</p>
            </div>
          </div>
          <button
            className={`courier-status-btn${courierOnline ? ' online' : ''}`}
            onClick={toggleOnline}
            type="button"
            role="switch"
            aria-checked={courierOnline}
            aria-label="Toggle courier availability"
          >
            <span className="pulse-dot" aria-hidden="true" />
            <span>{courierOnline ? 'Online · Receiving Orders' : 'Offline'}</span>
            <span className="courier-status-switch" aria-hidden="true">
              <span className="courier-status-knob" />
            </span>
          </button>
        </div>

        <div className="courier-stat-grid">
          {[
            { label: 'Your Earnings', val: `₱${courierNetEarnings}`, sub: `${completedCount} runs × ₱16 (80%)` },
            { label: 'Platform Cut Due', val: `₱${platformCutDue}`, sub: `${completedCount} runs × ₱4 (20%)` },
            { label: 'Deliveries', val: completedCount, sub: 'Completed' },
            { label: 'Available Nearby', val: openCount, sub: 'orders waiting' },
          ].map(s => (
            <div key={s.label} className="c-stat-box">
              <small>{s.label}</small>
              <b>{s.val}</b>
              <span className="c-sub">{s.sub}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="courier-tabs" id="courierSubTabs">
        <button className={`courier-tab${subTab === 'available' ? ' active' : ''}`} onClick={() => onNavigate('courier', 'available')} type="button">
          <i className="fa-solid fa-star" /> Available Orders
          {openCount > 0 && <span className="c-badge">{openCount}</span>}
        </button>
        <button className={`courier-tab${subTab === 'active' ? ' active' : ''}`} onClick={() => onNavigate('courier', 'active')} type="button">
          <i className="fa-solid fa-person-running" /> Active Delivery
          {activeOrders.length > 0 && <span className="c-badge">{activeOrders.length}</span>}
        </button>
        <button className={`courier-tab${subTab === 'earnings' ? ' active' : ''}`} onClick={() => onNavigate('courier', 'earnings')} type="button">
          <i className="fa-solid fa-receipt" /> Earnings &amp; History
        </button>
        <button className={`courier-tab${subTab === 'remittance' ? ' active' : ''}`} onClick={() => onNavigate('courier', 'remittance')} type="button">
          <i className="fa-solid fa-qrcode" /> Platform Cut
          {platformCutDue > 0 && <span className="c-badge">₱{platformCutDue}</span>}
        </button>
      </div>

      {/* Available orders panel */}
      {subTab === 'available' && (
        <div id="cpanel-available">
          <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: 'var(--ink)' }}>Campus Radar</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 700 }}>Orders ready for pickup around ADNU campus</p>
            </div>
            {onRefreshQueue && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={onRefreshQueue}
                type="button"
                style={{ borderRadius: 10, padding: '6px 12px', fontSize: 13 }}
              >
                <i className="fa-solid fa-rotate-right" /> Refresh
              </button>
            )}
          </div>
          <div id="c-available-list">
            {state.loadingCourierQueue ? (
              <div className="emptydesk" style={{ padding: '48px 20px' }}>
                <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 32, color: 'var(--yellow-ink)', marginBottom: 14 }} />
                <h3>Scanning campus radar...</h3>
                <p>Checking for open delivery orders</p>
              </div>
            ) : state.courierQueueError ? (
              <div className="emptydesk">
                <div className="esi" style={{ background: '#fee2e2' }}>
                  <i className="fa-solid fa-triangle-exclamation" style={{ color: '#ef4444' }} />
                </div>
                <h3>Unable to load queue</h3>
                <p>{state.courierQueueError}</p>
                {onRefreshQueue && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={onRefreshQueue}
                    type="button"
                    style={{ marginTop: 14, borderRadius: 10 }}
                  >
                    Try Again
                  </button>
                )}
              </div>
            ) : openOrders.length === 0 ? (
              <div className="emptydesk">
                <div className="esi"><i className="fa-solid fa-radar" style={{ fontSize: 28 }} /></div>
                <h3>No orders nearby</h3>
                <p>New requests will appear here automatically. Stay online to receive them.</p>
              </div>
            ) : (
              openOrders.map(order => {
                const cat = CATS[order.cat] || CATS.food;
                const fee = order.fee === null || order.fee === undefined ? null : Number(order.fee);
                const itemTotal = Number(order.itemTotal) || 0;
                const totalAmount = order.totalAmount ? Number(order.totalAmount) : (fee === null ? null : fee + itemTotal);
                return (
                  <div key={order.id} className="order-accept-card">
                    <div className="order-card-header">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>{order.shortId || formatOrderId(order.id)} · {order.time}</span>
                          <span className={`badge b-${cat.cls}`}>
                            <i className={cat.icon} />
                            {cat.drinksIcon && <i className={cat.drinksIcon} />}
                            {cat.name}
                          </span>
                        </div>
                        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 17, color: 'var(--ink)', marginTop: 4 }}>{getOrderDescription(order)}</h3>
                      </div>
                      <div className="order-payout">
                        {totalAmount === null ? (
                          <span className="earn-breakdown">Payout not configured</span>
                        ) : (
                          <span className="earn-val">₱{totalAmount}</span>
                        )}
                      </div>
                    </div>

                    <div className="route-container">
                      <div className="route-step">
                        <span className="route-dot pickup"><i className="fa-solid fa-circle-dot" style={{ fontSize: 7 }} /></span>
                        <small>Pickup</small>
                        <b>{order.pickup || 'Location not specified'}</b>
                      </div>
                      <div className="route-step">
                        <span className="route-dot drop"><i className="fa-solid fa-location-dot" style={{ fontSize: 8 }} /></span>
                        <small>Drop-off</small>
                        <b>{order.dropoff || 'Location not specified'}</b>
                      </div>
                    </div>

                    <div className="order-items-snippet">
                      <i className="fa-solid fa-box" />
                      {getOrderDescription(order)}
                    </div>

                    <div className="order-accept-actions">
                      <button className="btn-accept" onClick={() => handleAccept(order.id)} type="button">
                        <i className="fa-solid fa-check" /> Accept Order
                      </button>
                      <button className="btn-decline" onClick={() => handleDecline(order.id)} type="button">Decline</button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Active delivery panel */}
      {subTab === 'active' && (
        <div id="cpanel-active">
          {activeOrders.length === 0 ? (
            <div className="emptydesk">
              <div className="esi"><i className="fa-solid fa-person-running" /></div>
              <h3>No active delivery</h3>
              <p>Accept an available order to start a delivery run.</p>
            </div>
          ) : (
            activeOrders.map(activeOrder => {
              const activeCat = CATS[activeOrder.cat] || CATS.food;
              const courierStage = {
                accepted: { label: 'Courier heading to pick up the order', detail: `Pickup location: ${activeOrder.pickup || 'Not specified'}` },
                in_progress: { label: 'Order picked up · heading to drop-off', detail: `Drop-off location: ${activeOrder.dropoff || 'Not specified'}` },
              }[activeOrder.status] || null;
              return (
                <div key={activeOrder.id} style={{ background: 'var(--surface)', borderRadius: 24, border: '2px solid var(--navy-soft)', boxShadow: 'var(--shadow-card)', padding: 24, marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18, paddingBottom: 16, borderBottom: '1.5px solid var(--line)' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 800 }}>{activeOrder.shortId || formatOrderId(activeOrder.id)} · ACTIVE</span>
                        <span className={`badge b-${activeCat.cls}`}>
                          <i className={activeCat.icon} />
                          {activeCat.drinksIcon && <i className={activeCat.drinksIcon} />}
                          {activeCat.name}
                        </span>
                      </div>
                      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: 'var(--ink)', marginTop: 4 }}>{getOrderDescription(activeOrder)}</h2>
                    </div>
                    <div className="order-payout">
                      {activeOrder.fee === null || activeOrder.fee === undefined ? (
                        <span className="earn-breakdown">Payout not configured</span>
                      ) : (
                        <span className="earn-val">₱{activeOrder.totalAmount || activeOrder.fee}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ background: 'var(--bg-soft)', borderRadius: 18, padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <b style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>{activeOrder.student || 'Student'}</b>
                      <small style={{ display: 'block', color: 'var(--muted)', fontWeight: 700 }}>{activeOrder.phone || 'No phone provided'}</small>
                    </div>
                  </div>
                  <div className="route-container">
                    <div className="route-step">
                      <span className="route-dot pickup"><i className="fa-solid fa-circle-dot" style={{ fontSize: 7 }} /></span>
                      <small>Pickup</small><b>{activeOrder.pickup}</b>
                    </div>
                    <div className="route-step">
                      <span className="route-dot drop"><i className="fa-solid fa-location-dot" style={{ fontSize: 8 }} /></span>
                      <small>Drop-off</small><b>{activeOrder.dropoff}</b>
                    </div>
                  </div>
                  {activeOrder.notes && (
                    <div style={{ background: 'var(--yellow-pale)', borderRadius: 14, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: 'var(--yellow-ink)', fontWeight: 700 }}>
                      <i className="fa-solid fa-note-sticky" /> {activeOrder.notes}
                    </div>
                  )}
                  <div>
                    {courierStage && (
                      <div className="courier-stage-banner" aria-live="polite">
                        <i className={`fa-solid ${activeOrder.status === 'in_progress' ? 'fa-box' : 'fa-person-running'}`} />
                        <div>
                          <b>{courierStage.label}</b>
                          <small>{courierStage.detail}</small>
                        </div>
                      </div>
                    )}
                    {activeOrder.status === 'accepted' ? (
                      <button
                        className="btn btn-primary"
                        type="button"
                        onClick={() => onAdvance && onAdvance(activeOrder.id, 'start')}
                        style={{ width: '100%', borderRadius: 14, fontSize: 14, padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                      >
                        <i className="fa-solid fa-box" /> Mark picked up &amp; start delivery
                      </button>
                    ) : (
                      <button
                        className="btn btn-primary"
                        type="button"
                        onClick={() => setHandoffOrderId(activeOrder.id)}
                        disabled={!onVerifyPin}
                        style={{ width: '100%', borderRadius: 14, fontSize: 14, padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                      >
                        <i className="fa-solid fa-shield-halved" /> Confirm handoff
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {handoffOrder && onVerifyPin && (
            <ConfirmHandoffModal
              order={handoffOrder}
              onClose={() => setHandoffOrderId(null)}
              onVerify={onVerifyPin}
            />
          )}
        </div>
      )}

      {/* Earnings panel */}
      {subTab === 'earnings' && (
        <div id="cpanel-earnings">
          <div className="panel">
            <div className="panel-head"><h2>Today's Completed Trips</h2></div>
            <div id="c-earnings-list">
              {courierTripsLog.length === 0 ? (
                <div className="emptydesk" style={{ padding: '36px 16px' }}>
                  <div className="esi"><i className="fa-solid fa-receipt" style={{ fontSize: 24 }} /></div>
                  <h3>No completed deliveries today</h3>
                  <p>Completed deliveries and earnings will show up here.</p>
                </div>
              ) : (
                courierTripsLog.map(trip => {
                  const cat = CATS[trip.cat] || CATS.food;
                  return (
                    <div key={trip.id} className="listrow">
                      <div className={`tile t-${cat?.cls || 'neutral'}`} style={{ width: 44, height: 44 }}>
                        <i className={`fa-solid fa-${cat?.desktop_icon || 'box'}`} style={{ fontSize: 18 }} />
                      </div>
                      <div className="tcell">
                        <b>{trip.title || trip.items}</b>
                        <small>{trip.dropoff}</small>
                      </div>
                      <span className="rdate">{trip.time}</span>
                      <div style={{ textAlign: 'right' }}>
                        {(() => {
                          const fee = Number(trip.fee) || 20;
                          const cut = Math.round(fee * 0.2);
                          const net = fee - cut;
                          return (
                            <>
                              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, color: 'var(--ok)', fontSize: 15, display: 'block' }}>
                                ₱{net}
                              </span>
                              <small style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>
                                ₱{fee} fee · ₱{cut} cut
                              </small>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Platform Cut Remittance panel */}
      {subTab === 'remittance' && (
        <div id="cpanel-remittance">
          <div className="panel">
            <div className="panel-head">
              <h2>Platform Cut Remittance</h2>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                padding: '14px 16px',
                borderRadius: 16,
                background: 'var(--bg-soft)',
                border: '1.5px solid var(--line)',
                marginBottom: 14,
              }}
            >
              <div>
                <small style={{ display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>
                  Total Platform Cut to Send (20%)
                </small>
                <b style={{ fontFamily: 'var(--font-display)', fontSize: 26, color: 'var(--ink)' }}>
                  ₱{platformCutDue}
                </b>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', fontWeight: 700, marginTop: 2 }}>
                  {unpaidCount} unpaid {unpaidCount === 1 ? 'order' : 'orders'} × ₱4 · You keep ₱16 per ₱20 delivery fee
                </span>
                {courierCutResetAt && (
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--ok)', fontWeight: 700, marginTop: 4 }}>
                    Last verified &amp; reset: {new Date(courierCutResetAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </span>
                )}
              </div>
              <div>
                <small style={{ display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase' }}>
                  Your Take-Home (80%)
                </small>
                <b style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: 'var(--ok)' }}>
                  ₱{unpaidNetEarnings}
                </b>
              </div>
            </div>

            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                background: '#fef3c7',
                border: '1.5px solid #f59e0b',
                color: '#92400e',
                fontSize: 13,
                fontWeight: 700,
                marginBottom: 16,
              }}
            >
              <i className="fa-solid fa-triangle-exclamation" style={{ fontSize: 16, marginTop: 2, color: '#d97706' }} />
              <span>
                Weekly Remittance Reminder: Please send your accumulated platform cut every <b>Sunday</b> via GCash.
              </span>
            </div>

            <div style={{ textAlign: 'center', padding: '10px 8px 4px' }}>
              <img
                src={gcashQrImg}
                alt="GCash QR code for platform cut remittance"
                style={{
                  width: '100%',
                  maxWidth: 260,
                  borderRadius: 18,
                  border: '1.5px solid var(--line)',
                  boxShadow: 'var(--shadow-card)',
                  display: 'inline-block',
                }}
              />
              <p style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 700, marginTop: 10 }}>
                Scan this GCash QR code manually to send <b>₱{platformCutDue}</b>.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
