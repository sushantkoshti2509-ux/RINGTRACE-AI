import React, { useState, useEffect } from 'react';
import { apiFetch } from '../api';
import GNNGraphDashboard from '../components/GNNGraphDashboard';
import { formatBankName } from '../constants/banks';

export default function MonitoringView({ onJumpToHoldTester = () => {} }) {
  const [flaggedTransfers, setFlaggedTransfers] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    apiFetch('/api/v1/dashboard/transactions?risk_level=High&sort_by=amount&limit=30')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const rawList = Array.isArray(data) ? data : data?.transactions || [];
        // Prefer distinct high-risk originating accounts so all 5 rows show varied flagged entities
        const seenAccounts = new Set();
        const topFive = [];
        for (const tx of rawList) {
          const acctKey = tx.sender_account || tx.sender_account_masked;
          if (!seenAccounts.has(acctKey)) {
            seenAccounts.add(acctKey);
            topFive.push(tx);
          }
          if (topFive.length >= 5) break;
        }
        // If fewer than 5 unique accounts exist, fill remaining up to 5
        if (topFive.length < 5) {
          for (const tx of rawList) {
            if (!topFive.includes(tx)) {
              topFive.push(tx);
              if (topFive.length >= 5) break;
            }
          }
        }
        setFlaggedTransfers(topFive.slice(0, 5));
      })
      .catch((err) => console.error('Failed to fetch top flagged transfers:', err))
      .finally(() => setIsLoading(false));
  }, []);

  const buildNodeId = (tx) => {
    const bank = tx.sender_bank || tx.bank_id || 'BANK_A';
    const rawAcc = tx.sender_account || '';
    if (rawAcc.includes(':')) return rawAcc;
    return rawAcc ? `${bank}:${rawAcc}` : bank;
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Section 2: Clean 2D Left-to-Right Flow Graph */}
      <GNNGraphDashboard onTestHold={onJumpToHoldTester} />

      {/* Section 3: Top Flagged Transfers (Strictly 5 Rows, 4 Columns) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-extrabold text-slate-900">
            Top Flagged Transfers
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3.5 px-6">Account (Masked)</th>
                <th className="py-3.5 px-6">Transfer Path</th>
                <th className="py-3.5 px-6">Amount</th>
                <th className="py-3.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan="4" className="py-8 text-center text-xs font-semibold text-slate-500">
                    Loading flagged transfers...
                  </td>
                </tr>
              ) : flaggedTransfers.length === 0 ? (
                <tr>
                  <td colSpan="4" className="py-8 text-center text-xs font-semibold text-slate-500">
                    No flagged transfers available.
                  </td>
                </tr>
              ) : (
                flaggedTransfers.map((tx, idx) => {
                  const masked =
                    tx.sender_account_masked ||
                    `${tx.sender_bank || 'BANK_A'}:••••${(tx.sender_account || '').slice(-4)}`;
                  const fromBank = formatBankName(tx.sender_bank_name || tx.sender_bank || tx.bank_id);
                  const toBank = formatBankName(tx.receiver_bank_name || tx.receiver_bank || tx.bank_id);

                  return (
                    <tr key={tx.transaction_id || idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-6 font-mono font-bold text-slate-900">
                        {masked}
                      </td>
                      <td className="py-3.5 px-6 text-slate-700 font-semibold">
                        {fromBank} → {toBank}
                      </td>
                      <td className="py-3.5 px-6 font-mono font-extrabold text-slate-900">
                        ₹{Math.round(tx.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          onClick={() => onJumpToHoldTester(buildNodeId(tx))}
                          className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          Test Hold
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
  );
}
