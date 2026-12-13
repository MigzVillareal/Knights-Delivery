import { useState } from 'react';
import { CATS } from '../../data.js';

const STATUS_GROUPS = {
  ongoing: ['awaiting_policy', 'finding', 'accepted', 'picked', 'in_progress', 'on_way', 'arriving'],
  completed: ['delivered', 'completed'],
  cancelled: ['cancelled'],
};

const STATUS_LABEL = {
  awaiting_policy: 'Pending service policy',
  finding:     'Finding courier',
  accepted:    'Heading to pickup',
  picked:      'Order picked up',
  in_progress: 'Picked up · heading to drop-off',
  on_way:      'Picked up · heading to drop-off',
  arriving:    'Picked up · heading to drop-off',
  delivered:   'Delivered',
  completed:   'Delivered',
  cancelled:   'Cancelled',
};

const STATUS_CLS = {
  awaiting_policy: 'st-finding',
  finding:     'st-finding',
  accepted:    'st-accepted',
  picked:      'st-onway',
  in_progress: 'st-onway',
  on_way:      'st-onway',
  arriving:    'st-onway',
  delivered:   'st-delivered',
  completed:   'st-delivered',
  cancelled:   'st-cancelled',
};

export default function RequestsPage({ state, onNavigate, onCancel, onRefresh }) {
  const [tab, setTab] = useState('ongoing');
  const [cancellingOrderId, setCancellingOrderId] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const orders = state.orders || [];

  const filtered = orders.filter(o => STATUS_GROUPS[tab]?.includes(o.status));

  async function handleCancel(order) {
    const feeWarning = order.status === 'accepted'
      ? ' A ₱10 cancellation fee may apply after a courier accepts your request.'
      : '';
    if (!window.confirm(`Cancel this request? You can only cancel before the courier picks it up.${feeWarning}`)) return;

    setCancellingOrderId(order.id);
    setCancelError(null);
    try {
      await onCancel(order.id);
    } catch (error) {
      setCancelError({
        orderId: order.id,
        message: error.message || 'Could not cancel this request. Please try again.',
      });
    } finally {
      setCancellingOrderId(null);
    }
  }

  return (
    <section className="page active" id="page-requests">
      <div className="tabs" id="reqTabs">
        {['ongoing', 'completed', 'cancelled'].map(t => (
          <button key={t} className={`filterchip${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <div className="panel" id="reqList">
        {state.loadingRequests ? (
          <div className="emptydesk" style={{ padding: '48px 20px' }}>
            <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 32, color: 'var(--yellow-ink)', marginBottom: 14 }} />
            <h3>Loading requests...</h3>
            <p>Fetching your latest delivery updates</p>
          </div>
        ) : state.requestsError ? (
          <div className="emptydesk">
            <div className="esi" style={{ background: '#fee2e2' }}>
              <i className="fa-solid fa-triangle-exclamation" style={{ color: '#ef4444' }} />
            </div>
            <h3>Unable to connect</h3>
            <p>{state.requestsError}</p>
            {onRefresh && (
              <button className="btn btn-primary btn-sm" onClick={onRefresh} style={{ marginTop: 14 }} type="button">
                <i className="fa-solid fa-rotate-right" /> Retry
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="emptydesk">
            <div className="esi">
              <i className={`fa-solid ${tab === 'ongoing' ? 'fa-box-open' : tab === 'completed' ? 'fa-circle-check' : 'fa-circle-xmark'}`} />
            </div>
            <h3>No {tab} requests</h3>
            <p>
              {tab === 'ongoing'
                ? 'Create your first request to get started.'
                : `Your ${tab} orders will appear here.`}
            </p>
          </div>
        ) : (
          filtered.map(order => {
            const cat = CATS[order.cat];
            return (
              <div key={order.id} className="listrow" onClick={() => onNavigate('tracking', order.id)}>
                <div className={`tile t-${cat?.cls || 'neutral'}`} style={{ width: 48, height: 48 }}>
                  <i className={`fa-solid fa-${cat?.desktop_icon || 'box'}`} style={{ fontSize: 20 }} />
                </div>
                <div className="tcell">
                  <b>{order.items}</b>
                  <small>{order.dropoff}</small>
                </div>
                <span className={`status ${STATUS_CLS[order.status]}`}>
                  {STATUS_LABEL[order.status]}
                </span>
                <span className="rdate">{order.time}</span>
                  <div className="row-actions">
                    <button
                      className={`minibtn${tab === 'ongoing' ? ' primary' : ''}`}
                      type="button"
                      onClick={e => { e.stopPropagation(); onNavigate('tracking', order.id); }}
                    >
                      {tab === 'ongoing' ? 'Track' : 'View Journey'}
                    </button>
                    {tab === 'ongoing' && ['awaiting_policy', 'finding', 'accepted'].includes(order.status) && (
                      <button
                        className="minibtn danger"
                        type="button"
                        disabled={cancellingOrderId === order.id}
                        onClick={event => {
                          event.stopPropagation();
                          handleCancel(order);
                        }}
                      >
                        {cancellingOrderId === order.id
                          ? <><i className="fa-solid fa-spinner fa-spin" /> Cancelling</>
                          : <><i className="fa-solid fa-xmark" /> Cancel</>}
                      </button>
                    )}
                  </div>
                {cancelError?.orderId === order.id && (
                  <span role="alert" style={{ gridColumn: '1 / -1', color: 'var(--danger)', fontSize: 12, fontWeight: 700 }}>
                    {cancelError.message}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
