import React, { useState, useEffect } from 'react';
import { apiFetch } from '../api';
import { formatBankName } from '../constants/banks';
import { Eye, RefreshCw, X } from 'lucide-react';

function maskAccount(acc) {
  if (!acc) return '••••0000';
  const s = String(acc);
  return `••••${s.slice(-4)}`;
}

function formatAlertDate(alt) {
  const candidates = [alt.timestamp, alt.created_at, alt.updated_at];
  for (const val of candidates) {
    if (val && val !== 'None' && val !== 'null') {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      }
    }
  }
  return 'Recent';
}

function formatBank(bank) {
  return formatBankName(bank);
}

function formatReason(reason) {
  if (!reason) return 'Rapid transfers across multiple banks';
  return String(reason)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function AlertsView() {
  const [alerts, setAlerts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [statusNote, setStatusNote] = useState('');

  const fetchAlerts = async (bypassCache = false) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      let url = '/api/v1/alerts?limit=50';
      if (statusFilter !== 'ALL') url += `&status=${encodeURIComponent(statusFilter)}`;
      const res = await apiFetch(url, bypassCache ? { noCache: true } : {});
      if (res.ok) {
        const data = await res.json();
        setAlerts(Array.isArray(data) ? data : (data.alerts || []));
      } else {
        setErrorMsg('Could not load alerts.');
      }
    } catch (err) {
      console.error('Failed to fetch alerts:', err);
      setErrorMsg('Connection error while loading alerts.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setErrorMsg('');
      try {
        let url = '/api/v1/alerts?limit=50';
        if (statusFilter !== 'ALL') url += `&status=${encodeURIComponent(statusFilter)}`;
        const res = await apiFetch(url);
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setAlerts(Array.isArray(data) ? data : (data.alerts || []));
            setErrorMsg('');
          }
        } else {
          setErrorMsg('Could not load alerts.');
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to fetch alerts:', err);
          setErrorMsg('Connection error while loading alerts.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [statusFilter]);

  const updateAlertStatus = async (alertId, newStatus) => {
    setIsUpdating(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/v1/alerts/${encodeURIComponent(alertId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          notes: statusNote.trim() || `Marked as ${newStatus}`,
        }),
      });
      if (res.ok) {
        await fetchAlerts(true);
        setSelectedAlert(null);
        setStatusNote('');
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(errData.detail || `Failed to update alert (${res.status})`);
      }
    } catch (err) {
      console.error('Failed to update alert:', err);
      setErrorMsg('Network error while updating alert.');
    } finally {
      setIsUpdating(false);
    }
  };

  const getStatusBadge = (status) => {
    if (status === 'Resolved') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    if (status === 'Under Review') return 'bg-amber-50 text-amber-700 border border-amber-200';
    if (status === 'Escalated') return 'bg-purple-50 text-purple-700 border border-purple-200';
    return 'bg-rose-50 text-rose-700 border border-rose-200';
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold text-slate-600">
          {alerts.length} {alerts.length === 1 ? 'alert' : 'alerts'} shown
        </span>

        <div className="flex items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-600 shadow-xs cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Under Review">Under Review</option>
            <option value="Resolved">Resolved</option>
            <option value="Escalated">Escalated</option>
          </select>

          <button
            onClick={() => fetchAlerts(true)}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Alert Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {alerts.length === 0 ? (
          <div className="col-span-full py-16 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
            {isLoading ? 'Loading alerts...' : 'No alerts match this filter.'}
          </div>
        ) : (
          alerts.map((alt, idx) => {
            const prob = alt.fraud_probability ?? alt.composite_score ?? 0.85;
            const accountDisplay = alt.masked_account || `${formatBank(alt.bank_id)}: ${maskAccount(alt.sender_account)}`;
            const reasonText = formatReason(alt.trigger_reasons?.[0] || alt.reasons?.[0]);

            return (
              <div
                key={alt.alert_id || idx}
                onClick={() => {
                  setErrorMsg('');
                  setSelectedAlert(alt);
                }}
                className="card-3d rounded-2xl p-5 cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono font-bold text-blue-700 text-xs truncate">
                      {alt.alert_id || `ALT-${idx + 101}`}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${getStatusBadge(alt.status)}`}>
                      {alt.status || 'Pending'}
                    </span>
                  </div>

                  <div className="text-slate-900 font-mono font-extrabold text-lg mt-1">
                    ₹{(alt.amount || 0).toLocaleString()}
                  </div>

                  <div className="text-xs text-slate-700 mt-2.5 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Account:</span>
                      <span className="font-mono font-bold text-slate-900">{accountDisplay}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Risk Score:</span>
                      <span className="font-mono text-rose-600 font-bold">{Math.round(prob * 100)}%</span>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 truncate">
                    {reasonText}
                  </div>
                </div>

                <div className="mt-4 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>{formatAlertDate(alt)}</span>
                  <span className="text-blue-700 flex items-center gap-1 font-bold">
                    Review <Eye className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Review Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-mono">
                  Alert {selectedAlert.alert_id}
                </h3>
                <span className="text-xs text-slate-500">
                  {formatBank(selectedAlert.bank_id)} · Current status: {selectedAlert.status || 'Pending'}
                </span>
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                <span className="text-slate-600 font-semibold">Amount</span>
                <span className="font-extrabold text-slate-900 font-mono text-base">
                  ₹{(selectedAlert.amount || 0).toLocaleString()}
                </span>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">Notes</label>
                <textarea
                  rows="3"
                  placeholder="Write review notes here..."
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  disabled={isUpdating}
                  onClick={() => updateAlertStatus(selectedAlert.alert_id, 'Under Review')}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Mark Under Review
                </button>
                <button
                  disabled={isUpdating}
                  onClick={() => updateAlertStatus(selectedAlert.alert_id, 'Resolved')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Mark Resolved
                </button>
                <button
                  onClick={() => setSelectedAlert(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs ml-auto cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
