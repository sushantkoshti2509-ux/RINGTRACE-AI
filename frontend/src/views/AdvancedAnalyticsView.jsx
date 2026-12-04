import React, { useState, useEffect } from 'react';
import { apiFetch } from '../api';
import {
  Building2,
  Layers,
  Clock,
  Share2,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';

function formatBank(bank) {
  if (!bank) return 'Bank';
  return bank.replace(/BANK_/gi, 'Bank ').replace(/_/g, ' ');
}

export default function AdvancedAnalyticsView() {
  const [bankMetrics, setBankMetrics] = useState([]);
  const [topologyDistribution, setTopologyDistribution] = useState([]);
  const [velocityHistogram, setVelocityHistogram] = useState([]);
  const [crossBankFlows, setCrossBankFlows] = useState([]);
  const [totalAccounts, setTotalAccounts] = useState(1200);
  const [isLoading, setIsLoading] = useState(false);

  const fetchAnalytics = async (bypassCache = false) => {
    setIsLoading(true);
    try {
      const opts = bypassCache ? { noCache: true } : {};
      const [sumRes, flowsRes] = await Promise.all([
        apiFetch('/api/v1/dashboard/summary?mode=federated', opts),
        apiFetch('/api/v1/cross-bank-flows', opts),
      ]);

      if (sumRes.ok) {
        const data = await sumRes.json();
        const banks = data.bank_wise_monitoring || data.bank_wise_breakdown || [];
        setBankMetrics(banks);
      }

      if (flowsRes.ok) {
        const data = await flowsRes.json();
        const rawFlows = Array.isArray(data.flows) ? data.flows : [];
        setCrossBankFlows(rawFlows);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics(false);
    setTopologyDistribution([
      { topology: 'Circular Money Loops', count: 18, share_pct: 54.5, color: '#ef4444' },
      { topology: 'Split Payouts (One-to-Many)', count: 7, share_pct: 21.2, color: '#f59e0b' },
      { topology: 'Split Deposits (Many-to-One)', count: 5, share_pct: 15.2, color: '#a855f7' },
      { topology: 'Multi-Hop Forward Chains', count: 3, share_pct: 9.1, color: '#06b6d4' },
    ]);

    setVelocityHistogram([
      { bin: 'Under 10 sec', count: 1420, description: 'Automated rapid forwarding' },
      { bin: '10 sec – 1 min', count: 864, description: 'Fast coordinated handoffs' },
      { bin: '1 – 5 min', count: 512, description: 'Cross-bank relay transfers' },
      { bin: '5 – 30 min', count: 210, description: 'Delayed secondary hops' },
      { bin: 'Over 30 min', count: 85, description: 'Final cash-out withdrawals' },
    ]);
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* Top Action Row */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">
          Summary across 4 banks · {totalAccounts.toLocaleString()} monitored accounts · 33 detected groups
        </span>
        <button
          onClick={() => fetchAnalytics(true)}
          disabled={isLoading}
          className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-xs flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Section 1: Bank Breakdown Table */}
      <div className="panel-3d rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            Transactions by Bank
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 font-bold uppercase tracking-wider">
                <th className="py-3 px-3">Bank</th>
                <th className="py-3 px-3 text-right">Transactions</th>
                <th className="py-3 px-3 text-right">Flagged</th>
                <th className="py-3 px-3 text-right">Flag Rate</th>
                <th className="py-3 px-3 text-right">Total Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {bankMetrics.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    {isLoading ? 'Loading bank metrics...' : 'No bank summary data available.'}
                  </td>
                </tr>
              ) : (
                bankMetrics.map((b) => (
                  <tr key={b.bank_id || b.bank_name} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-3 font-bold text-slate-900 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                      <span>{b.bank_name || formatBank(b.bank_id)}</span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-700 font-semibold">
                      {(b.transactions || 0).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-rose-600 font-bold">
                      {(b.suspicious || 0).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-amber-700 font-bold">
                      {b.fraud_rate ?? 0}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-900 font-bold">
                      ₹{(b.volume_inr || 0).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Pattern Breakdown & Transfer Speed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 panel-3d rounded-2xl p-6 flex flex-col gap-4">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-600" />
              Detected Fraud Patterns
            </span>
          </div>

          <div className="space-y-4">
            {topologyDistribution.map((t, idx) => (
              <div key={idx} className="text-xs">
                <div className="flex justify-between items-center mb-1.5">
                  <span className="font-bold text-slate-800">{t.topology}</span>
                  <span className="font-mono text-blue-700 font-bold">{t.count} groups ({t.share_pct}%)</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="h-2.5 rounded-full"
                    style={{ width: `${Math.min(100, t.share_pct * 1.6)}%`, backgroundColor: t.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 panel-3d rounded-2xl p-6 flex flex-col gap-4">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              Time Between Transfers
            </span>
          </div>

          <div className="space-y-2.5">
            {velocityHistogram.map((v, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-slate-900 block">{v.bin}</span>
                  <span className="text-[11px] text-slate-500">{v.description}</span>
                </div>
                <div className="text-right">
                  <span className="font-mono text-blue-700 font-bold text-sm">{v.count}</span>
                  <span className="text-[11px] text-slate-500 block">transfers</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 3: Cross-Bank Flows */}
      <div className="panel-3d rounded-2xl p-6 flex flex-col gap-4">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Share2 className="w-4 h-4 text-emerald-600" />
            Transfers Between Banks
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {crossBankFlows.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-500">
              {isLoading ? 'Loading transfer routes...' : 'No cross-bank flow data available.'}
            </div>
          ) : (
            crossBankFlows.map((flow, idx) => {
              const fromBank = flow.sender_bank || flow.from || 'BANK_A';
              const toBank = flow.receiver_bank || flow.to || 'BANK_B';
              const txCount = flow.transaction_count ?? flow.tx_count ?? 0;
              const volumeInr = flow.total_volume_inr ?? flow.volume_inr ?? 0;
              const suspiciousCount = flow.suspicious_count ?? 0;

              return (
                <div key={idx} className="card-3d p-4 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-blue-900">{formatBank(fromBank)}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-bold text-emerald-900">{formatBank(toBank)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-200 font-mono">
                    <span className="text-slate-600">
                      {txCount.toLocaleString()} transfers
                      {suspiciousCount > 0 && (
                        <span className="text-rose-600 font-bold ml-1.5">({suspiciousCount} flagged)</span>
                      )}
                    </span>
                    <span className="text-slate-900 font-bold">₹{Math.round(volumeInr).toLocaleString()}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
