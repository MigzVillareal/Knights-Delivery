import { CATS, STAGES, formatOrderId } from '../../data.js';
import DeliveryPinCard from '../../components/DeliveryPinCard.jsx';

export default function TrackingPage({ state, onSelectOrder }) {
  const orders = state.orders || [];
  const trackedId = state.trackingOrderId;
  const activeOrder = (trackedId ? orders.find(o => o.id === trackedId) : null)
    || orders.find(o => ['finding', 'accepted', 'picked', 'in_progress', 'on_way', 'arriving'].includes(o.status))
    || orders[0];

  if (!activeOrder) {
    return (
      <section className="page active" id="page-tracking">
        <div className="emptydesk" style={{ padding: '80px 20px' }}>
          <div className="esi"><i className="fa-solid fa-person-running" /></div>
          <h3>No active delivery</h3>
          <p>Create a request to start tracking your courier in real time.</p>
        </div>
      </section>
    );
  }

  const cat = CATS[activeOrder.cat];
  const isCancelled = activeOrder.status === 'cancelled';
  const isDelivered = !isCancelled && (activeOrder.status === 'delivered' || activeOrder.status === 'completed' || (activeOrder.stage !== undefined && activeOrder.stage >= 5));
  const stageIdx = isDelivered ? 5 : isCancelled ? 0 : (activeOrder.stage ?? 0);

  const courierAssigned = Boolean(activeOrder.runnerId || activeOrder.courierName || stageIdx > 0);
  const showDeliveryPin = !isCancelled && !isDelivered
    && ['accepted', 'picked', 'in_progress', 'on_way', 'arriving'].includes(activeOrder.status);
  const realCourierName = activeOrder.courierName || activeOrder.runnerName || null;
  const displayCourierName = realCourierName || (courierAssigned ? 'A Knight Courier' : isCancelled ? 'No courier assigned' : 'Finding a Courier...');
  const courierInitials = realCourierName
    ? (realCourierName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'KC')
    : 'KC';

  const STEP_ICONS = ['fa-inbox', 'fa-user', 'fa-person-running', 'fa-box', 'fa-location-dot', 'fa-circle-check'];

  return (
    <section className="page active" id="page-tracking">
      {orders.length > 1 && (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 10, marginBottom: 14 }}>
          {orders.map(o => {
            const isSel = o.id === activeOrder.id;
            const oCancelled = o.status === 'cancelled';
            const oDelivered = !oCancelled && (o.status === 'delivered' || o.status === 'completed');
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => onSelectOrder && onSelectOrder(o.id)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 800,
                  border: isSel ? '2px solid var(--navy)' : '1px solid var(--line)',
                  background: isSel ? 'var(--navy)' : 'var(--surface)',
                  color: isSel ? '#fff' : 'var(--ink)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>{o.shortId || formatOrderId(o.id)}</span>
                <span style={{ fontSize: 11, opacity: isSel ? 0.9 : 0.65 }}>
                  {oCancelled ? '✕ Cancelled' : oDelivered ? '✓ Delivered' : '• Live'}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="trackgrid">
        {/* Left column */}
        <div>
          <div className="trackcard" id="tr-hero">
            <div className="tk-top">
              <b>{activeOrder.shortId || formatOrderId(activeOrder.id)} · {cat?.name}</b>
              {isCancelled ? (
                <span className="livechip" style={{ background: '#fee2e2', color: '#b91c1c' }}>
                  <i className="fa-solid fa-circle-xmark" style={{ fontSize: 10, marginRight: 4 }} />
                  CANCELLED
                </span>
              ) : isDelivered ? (
                <span className="livechip" style={{ background: '#dcfce7', color: '#166534' }}>
                  <i className="fa-solid fa-check" style={{ fontSize: 10, marginRight: 4 }} />
                  DELIVERED
                </span>
              ) : (
                <span className="livechip">
                  <span className="pulse-dot" />
                  LIVE
                </span>
              )}
            </div>
            <div className="tk-eta">
              {isCancelled ? 'Cancelled' : isDelivered ? 'Delivered' : (STAGES[stageIdx]?.label || 'Finding a courier')}
            </div>
            <p className="tk-sub">
              {isCancelled
                ? `Order to ${activeOrder.dropoff} has been cancelled`
                : isDelivered
                ? `Successfully delivered to ${activeOrder.dropoff}`
                : stageIdx >= 4
                ? `Your order is on its way to ${activeOrder.dropoff}`
                : stageIdx >= 2
                ? `Pickup location: ${activeOrder.pickup}`
                : `Delivering to ${activeOrder.dropoff}`}
            </p>
            <div className="progress">
              <i style={{ width: isCancelled ? '0%' : isDelivered ? '100%' : `${((stageIdx + 1) / STAGES.length) * 100}%` }} />
            </div>
          </div>

          {showDeliveryPin && (
            <DeliveryPinCard
              key={`${activeOrder.id}:${activeOrder.runnerId || activeOrder.courierName || 'unassigned'}`}
              requestId={activeOrder.id}
            />
          )}

          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="jhead">
              <h2>Live journey</h2>
              {isCancelled ? (
                <span className="livechip" id="tr-livechip" style={{ background: '#fee2e2', color: '#b91c1c' }}>
                  <i className="fa-solid fa-circle-xmark" style={{ fontSize: 10, marginRight: 4 }} />
                  CANCELLED
                </span>
              ) : isDelivered ? (
                <span className="livechip" id="tr-livechip" style={{ background: '#dcfce7', color: '#166534' }}>
                  <i className="fa-solid fa-check" style={{ fontSize: 10, marginRight: 4 }} />
                  COMPLETED
                </span>
              ) : (
                <span className="livechip" id="tr-livechip">
                  <span className="pulse-dot" />
                  LIVE
                </span>
              )}
            </div>
            <div className="stepper" id="tr-steps" style={isCancelled ? { opacity: 0.55 } : undefined}>
              {STAGES.map((stage, i) => {
                const done = isCancelled ? false : isDelivered ? true : (i < stageIdx);
                const current = isCancelled ? false : isDelivered ? false : (i === stageIdx);
                return (
                  <div key={i} className={`step${done ? ' done' : current ? ' current' : ''}`}>
                    {i < STAGES.length - 1 && <div className="line" />}
                    <div className="dot">
                      <i className={`fa-solid ${STEP_ICONS[i]}`} />
                    </div>
                    <div className="sinfo">
                      <h4>{stage.label}</h4>
                      <p>
                        {stage.sub
                          .replace('A Knight Courier', realCourierName || 'A Knight Courier')
                          .replace('{courier}', realCourierName || 'A Knight Courier')
                          .replace('{pickup}', activeOrder.pickup)
                          .replace('{dropoff}', activeOrder.dropoff)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div
              className="feedline"
              id="tr-feed"
              style={
                isCancelled
                  ? { background: '#fee2e2', color: '#b91c1c' }
                  : isDelivered
                  ? { background: '#dcfce7', color: '#166534' }
                  : {}
              }
            >
              <i
                className={`fa-solid ${isCancelled ? 'fa-circle-xmark' : isDelivered ? 'fa-circle-check' : 'fa-bell'}`}
                style={isCancelled ? { color: '#dc2626' } : isDelivered ? { color: '#16a34a' } : {}}
              />
              <span>
                {isCancelled
                  ? 'This order has been cancelled.'
                  : isDelivered
                  ? 'Order delivered successfully! Thank you for using Knights Delivery.'
                  : stageIdx >= 4
                  ? `Courier is heading to ${activeOrder.dropoff}`
                  : stageIdx === 3
                  ? `Order picked up from ${activeOrder.pickup}. The courier is getting ready to head to ${activeOrder.dropoff}.`
                  : stageIdx === 2
                  ? `Courier is heading to pick up your order at ${activeOrder.pickup}`
                  : stageIdx === 1
                  ? `${realCourierName || 'A Knight Courier'} accepted your order and will head to ${activeOrder.pickup}`
                  : 'Finding an active student courier nearby'}
              </span>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div>
          <div className="panel" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="avatar" style={{ width: 56, height: 56, position: 'relative' }}>
                {courierAssigned ? courierInitials : <i className="fa-solid fa-person-running" style={{ fontSize: 20 }} />}
                {courierAssigned && (
                  <span className="vbadge"><i className="fa-solid fa-check" /></span>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 17, color: 'var(--ink)' }}>
                  {displayCourierName}
                </h3>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 700 }}>
                  {courierAssigned ? 'Verified Knight Courier' : isCancelled ? 'Order cancelled' : 'Awaiting assignment'}
                </p>
              </div>
            </div>
          </div>

          <div className="panel" id="tr-summary">
            <div className="panel-head"><h2>Order summary</h2></div>
            <div style={{ marginTop: 8 }}>
              {[
                { icon: 'fa-box', label: 'Items', val: activeOrder.items },
                { icon: 'fa-location-dot', label: 'Drop-off', val: activeOrder.dropoff },
                ...(activeOrder.itemTotal > 0
                  ? [
                      { icon: 'fa-mug-hot', label: 'Order subtotal', val: `₱${activeOrder.itemTotal}` },
                      { icon: 'fa-receipt', label: 'Delivery fee', val: `₱${activeOrder.fee || 20}` },
                      { icon: 'fa-peso-sign', label: 'Total amount', val: `₱${activeOrder.itemTotal + (activeOrder.fee || 20)}` },
                    ]
                  : [{ icon: 'fa-receipt', label: 'Delivery fee', val: `₱${activeOrder.fee || 20}` }]),
              ].map(row => (
                <div key={row.label} style={{ display: 'flex', gap: 12, padding: '12px 0', borderBottom: '1.5px dashed var(--line-2)', alignItems: 'flex-start' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--navy-tint)', color: 'var(--navy-soft)', display: 'grid', placeItems: 'center' }}>
                    <i className={`fa-solid ${row.icon}`} />
                  </div>
                  <div>
                    <small style={{ display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>{row.label}</small>
                    <b style={{ fontSize: 14, color: 'var(--text)' }}>{row.val}</b>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
