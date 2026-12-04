import React, { useState, useEffect } from 'react';
import { apiFetch } from '../api';
import {
  Search,
  Users,
  Activity,
  ShieldAlert,
  RefreshCw,
  AlertTriangle,
  Check,
  X,
  ArrowRight,
} from 'lucide-react';

const INITIAL_ACCOUNTS = [
  { account_id: 'BNK_A_MULE_00100', masked_id: 'BANK_A:••••0100', bank: 'BANK_A', gnn_score: 0.9842, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_B_MULE_00140', masked_id: 'BANK_B:••••0140', bank: 'BANK_B', gnn_score: 0.9621, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_D_MULE_00045', masked_id: 'BANK_D:••••0045', bank: 'BANK_D', gnn_score: 0.9418, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_A_MULE_00102', masked_id: 'BANK_A:••••0102', bank: 'BANK_A', gnn_score: 0.9250, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_C_MULE_00104', masked_id: 'BANK_C:••••0104', bank: 'BANK_C', gnn_score: 0.8934, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_B_MULE_00138', masked_id: 'BANK_B:••••0138', bank: 'BANK_B', gnn_score: 0.8872, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_C_MULE_00106', masked_id: 'BANK_C:••••0106', bank: 'BANK_C', gnn_score: 0.8519, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_A_MULE_00108', masked_id: 'BANK_A:••••0108', bank: 'BANK_A', gnn_score: 0.8145, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_D_MULE_00048', masked_id: 'BANK_D:••••0048', bank: 'BANK_D', gnn_score: 0.7720, risk_tier: 'CRITICAL', is_flagged: true },
  { account_id: 'BNK_B_ACC_00002',  masked_id: 'BANK_B:••••0002', bank: 'BANK_B', gnn_score: 0.4210, risk_tier: 'MEDIUM', is_flagged: false },
  { account_id: 'BNK_C_ACC_00003',  masked_id: 'BANK_C:••••0003', bank: 'BANK_C', gnn_score: 0.2840, risk_tier: 'MEDIUM', is_flagged: false },
  { account_id: 'BNK_A_ACC_00001',  masked_id: 'BANK_A:••••0001', bank: 'BANK_A', gnn_score: 0.1230, risk_tier: 'LOW', is_flagged: false },
  { account_id: 'BNK_D_ACC_00004',  masked_id: 'BANK_D:••••0004', bank: 'BANK_D', gnn_score: 0.0840, risk_tier: 'LOW', is_flagged: false },
];

const INITIAL_TRANSACTIONS = [
  { transaction_id: 'GNN_TX_00001', masked_sender: 'BANK_A:••••0100', masked_receiver: 'BANK_B:••••0140', corridor: 'Bank A → Bank B', amount: 142500, gnn_fraud_prob: 0.982, risk_tier: 'HIGH' },
  { transaction_id: 'GNN_TX_00002', masked_sender: 'BANK_B:••••0140', masked_receiver: 'BANK_C:••••0104', corridor: 'Bank B → Bank C', amount: 139000, gnn_fraud_prob: 0.965, risk_tier: 'HIGH' },
  { transaction_id: 'GNN_TX_00003', masked_sender: 'BANK_C:••••0104', masked_receiver: 'BANK_D:••••0045', corridor: 'Bank C → Bank D', amount: 135800, gnn_fraud_prob: 0.951, risk_tier: 'HIGH' },
  { transaction_id: 'GNN_TX_00004', masked_sender: 'BANK_D:••••0045', masked_receiver: 'BANK_A:••••0102', corridor: 'Bank D → Bank A', amount: 128900, gnn_fraud_prob: 0.934, risk_tier: 'HIGH' },
  { transaction_id: 'GNN_TX_00005', masked_sender: 'BANK_A:••••0001', masked_receiver: 'BANK_B:••••0002', corridor: 'Bank A → Bank B', amount: 4500,   gnn_fraud_prob: 0.082, risk_tier: 'NORMAL' },
];

function formatBank(bank) {
  if (!bank) return 'Bank A';
  return bank.replace(/BANK_/gi, 'Bank ').replace(/BNK_/gi, 'Bank ');
}

function formatPattern(pattern) {
  const p = (pattern || '').toUpperCase();
  if (p.includes('CIRCULAR')) return 'Circular Loop';
  if (p.includes('FAN_IN')) return 'Split Deposits In';
  if (p.includes('FAN_OUT')) return 'Split Payouts Out';
  if (p.includes('LAYER')) return 'Multi-Hop Chain';
  return 'Linked Group';
}

export default function GNNIntelligenceView() {
  const [activeTab, setActiveTab] = useState('accounts'); // 'accounts' | 'transactions' | 'networks'
  const [accounts, setAccounts] = useState(INITIAL_ACCOUNTS);
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS);
  const [networks, setNetworks] = useState([]);
  const [modalAccount, setModalAccount] = useState(null);
  const [explanation, setExplanation] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [bankFilter, setBankFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [isExplaining, setIsExplaining] = useState(false);

  const fetchData = async (bypassCache = false) => {
    setIsLoading(true);
    try {
      const opts = bypassCache ? { noCache: true } : {};
      const [accRes, txRes, netRes] = await Promise.all([
        apiFetch('/api/v1/gnn/predictions/accounts?limit=80', opts),
        apiFetch('/api/v1/gnn/predictions/transactions?limit=80', opts),
        apiFetch('/api/v1/gnn/predictions/networks', opts),
      ]);

      if (accRes && accRes.ok) {
        const accData = await accRes.json();
        if (accData.predictions?.length > 0) setAccounts(accData.predictions);
      }

      if (txRes && txRes.ok) {
        const txData = await txRes.json();
        if (txData.predictions?.length > 0) setTransactions(txData.predictions);
      }

      if (netRes && netRes.ok) {
        const netData = await netRes.json();
        if (netData.networks?.length > 0) setNetworks(netData.networks);
      }
    } catch (err) {
      console.warn('Risk list load fallback:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const openAccountDetails = async (acc) => {
    setModalAccount(acc);
    setExplanation(null);
    setIsExplaining(true);
    try {
      const res = await apiFetch('/api/v1/gnn/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id: acc.account_id }),
      });
      if (res.ok) {
        const data = await res.json();
        setExplanation(data);
      }
    } catch (err) {
      console.error('Failed to load account connections:', err);
    } finally {
      setIsExplaining(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const displayAccounts = accounts.length > 0 ? accounts : INITIAL_ACCOUNTS;
  const filteredAccounts = displayAccounts.filter((acc) => {
    if (bankFilter !== 'ALL') {
      const bNorm = (acc.bank || '').toUpperCase();
      if (!bNorm.includes(bankFilter.toUpperCase())) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toUpperCase();
      return (acc.account_id || '').toUpperCase().includes(q) || (acc.masked_id || '').toUpperCase().includes(q);
    }
    return true;
  });

  const getBankBadge = (bank) => {
    const b = (bank || '').toUpperCase();
    if (b.includes('A')) return 'bg-cyan-50 text-cyan-800 border-cyan-200';
    if (b.includes('B')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (b.includes('C')) return 'bg-purple-50 text-purple-800 border-purple-200';
    if (b.includes('D')) return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Simple Tab Bar + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'accounts', label: 'Accounts', icon: Users },
            { id: 'transactions', label: 'Transfers', icon: Activity },
            { id: 'networks', label: 'Fraud Groups', icon: ShieldAlert },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSel = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer ${
                  isSel
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                }`}
              >
                <Icon className={`w-4 h-4 ${isSel ? 'text-white' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => fetchData(true)}
          disabled={isLoading}
          className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 flex items-center gap-1.5 shadow-xs cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* TAB 1: Accounts */}
      {activeTab === 'accounts' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 max-w-md bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-xs">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="Search account ID (e.g. 0100)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none font-mono"
              />
            </div>

            <select
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              className="bg-white border border-slate-200 text-xs font-bold rounded-xl px-3.5 py-2 text-slate-800 focus:outline-none shadow-xs"
            >
              <option value="ALL">All Banks</option>
              <option value="BANK_A">Bank A</option>
              <option value="BANK_B">Bank B</option>
              <option value="BANK_C">Bank C</option>
              <option value="BANK_D">Bank D</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 sticky top-0 border-b border-slate-200 text-xs uppercase font-bold text-slate-600">
                  <tr>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Bank</th>
                    <th className="py-3 px-4">Risk Score</th>
                    <th className="py-3 px-4">Risk Level</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-500">
                        No accounts match "{searchQuery}".
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.slice(0, 35).map((acc, idx) => {
                      const isMule = acc.gnn_score >= 0.5;
                      return (
                        <tr
                          key={idx}
                          onClick={() => openAccountDetails(acc)}
                          className="hover:bg-slate-50 transition-colors cursor-pointer bg-white"
                        >
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                            {acc.masked_id}
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getBankBadge(acc.bank)}`}>
                              {formatBank(acc.bank)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className={`font-bold font-mono ${isMule ? 'text-rose-600' : 'text-emerald-600'}`}>
                                {(acc.gnn_score * 100).toFixed(0)}%
                              </span>
                              <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className={`h-1.5 rounded-full ${isMule ? 'bg-rose-500' : 'bg-emerald-500'}`}
                                  style={{ width: `${acc.gnn_score * 100}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                acc.risk_tier === 'CRITICAL'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : acc.risk_tier === 'HIGH'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {acc.risk_tier === 'CRITICAL' ? 'Critical' : acc.risk_tier === 'HIGH' ? 'High' : acc.risk_tier === 'MEDIUM' ? 'Medium' : 'Low'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            {acc.is_flagged ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> Flagged
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                                <Check className="w-3 h-3" /> Normal
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openAccountDetails(acc);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 text-xs font-bold transition-colors inline-flex items-center gap-1"
                            >
                              <span>Inspect</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Transfers */}
      {activeTab === 'transactions' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 sticky top-0 border-b border-slate-200 text-xs uppercase font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Transaction ID</th>
                  <th className="py-3 px-4">From</th>
                  <th className="py-3 px-4">To</th>
                  <th className="py-3 px-4">Route</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Risk Score</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(transactions.length > 0 ? transactions : INITIAL_TRANSACTIONS).slice(0, 35).map((tx, idx) => {
                  const isSuspicious = tx.gnn_fraud_prob >= 0.5;
                  return (
                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900 font-mono">{tx.transaction_id}</td>
                      <td className="py-3.5 px-4 text-slate-700 font-mono">{tx.masked_sender}</td>
                      <td className="py-3.5 px-4 text-slate-700 font-mono">{tx.masked_receiver}</td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {formatBank(tx.corridor).replace('➔', '→')}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-900 font-bold font-mono">₹{tx.amount.toLocaleString()}</td>
                      <td className="py-3.5 px-4 font-mono font-bold">
                        <span className={isSuspicious ? 'text-rose-600' : 'text-emerald-600'}>
                          {(tx.gnn_fraud_prob * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            tx.risk_tier === 'HIGH'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {tx.risk_tier === 'HIGH' ? 'Flagged' : 'Normal'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Fraud Groups */}
      {activeTab === 'networks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {networks.length === 0 ? (
            <div className="col-span-full py-12 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
              No linked groups loaded yet.
            </div>
          ) : (
            networks.map((net, idx) => (
              <div key={idx} className="card-3d rounded-2xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono font-bold text-slate-900 text-xs">{net.network_id}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                      {formatPattern(net.topology_type)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100 text-xs">
                    <span className="text-slate-500">Risk Score:</span>
                    <span className="font-mono font-bold text-rose-600">
                      {(net.gnn_threat_score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100 text-xs">
                    <span className="text-slate-500">Total Amount:</span>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{(net.total_volume || 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100 text-xs">
                    <span className="text-slate-500">Banks:</span>
                    <span className="text-blue-700 font-semibold">
                      {(net.banks_involved || []).map(formatBank).join(', ')}
                    </span>
                  </div>
                </div>
                <div className="mt-4 pt-2 flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">
                    {net.member_count} Accounts
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                    {net.status === 'FLAGGED_FOR_INTERCEPTION' ? 'Flagged' : 'In Review'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Account Details & Connections Modal */}
      {modalAccount && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl flex flex-col gap-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-mono">
                  Account {modalAccount.masked_id}
                </h3>
                <span className="text-xs text-slate-500">
                  {formatBank(modalAccount.bank)} · Risk Score {(modalAccount.gnn_score * 100).toFixed(0)}%
                </span>
              </div>
              <button
                onClick={() => setModalAccount(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isExplaining ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Loading linked accounts and reasons...
              </div>
            ) : explanation ? (
              <div className="flex flex-col gap-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="font-bold text-slate-800 block mb-1">Summary</span>
                  <p className="text-slate-600 leading-relaxed">
                    {explanation.investigator_summary}
                  </p>
                </div>

                {explanation.subgraph?.nodes?.length > 0 && (
                  <div>
                    <span className="font-bold text-slate-800 block mb-2">
                      Connected Accounts ({explanation.subgraph.nodes.length})
                    </span>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {explanation.subgraph.nodes.slice(0, 8).map((n, i) => (
                        <div
                          key={i}
                          className={`p-2.5 rounded-xl border flex items-center justify-between ${
                            n.is_target ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">{n.masked_id}</span>
                            <span className="text-slate-500">({formatBank(n.bank)})</span>
                          </div>
                          <span className="font-mono font-bold text-rose-600">
                            {(n.gnn_risk * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {explanation.top_feature_attributions?.length > 0 && (
                  <div>
                    <span className="font-bold text-slate-800 block mb-2">Top Risk Factors</span>
                    <div className="space-y-2">
                      {explanation.top_feature_attributions.slice(0, 4).map((f, i) => (
                        <div key={i} className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                          <span className="font-medium text-slate-700">{f.feature}</span>
                          <span className="font-mono font-bold text-blue-700">{Math.round((f.importance || f.score || 0.2) * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500">
                Could not load extra connection details.
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setModalAccount(null)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
