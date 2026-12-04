import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../api';
import { Search, ShieldAlert, ArrowRight, CheckCircle2 } from 'lucide-react';
import { formatBankName } from '../constants/banks';

export default function GNNIntelligenceView({ onJumpToHoldTester = () => {} }) {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [explainData, setExplainData] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPill, setFilterPill] = useState('ALL'); // 'ALL' | 'HIGH' | 'CHOKE'
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    apiFetch('/api/v1/gnn/predictions/accounts?limit=200', { noCache: true })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = (data?.predictions || []).filter((acc) => acc.is_flagged || acc.risk_tier !== 'LOW');
        setAccounts(list);
        if (list.length > 0) {
          handleSelectAccount(list[0]);
        }
      })
      .catch((err) => console.warn('Failed to load flagged accounts:', err))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSelectAccount = (acc) => {
    setSelectedAccount(acc);
    setExplainData(null);
    setIsLoadingDetail(true);

    apiFetch('/api/v1/gnn/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_id: acc.account_id }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setExplainData(data);
      })
      .catch(() => {})
      .finally(() => setIsLoadingDetail(false));
  };

  const pillCounts = useMemo(() => {
    const high = accounts.filter((acc) => {
      const label =
        acc.risk_label ||
        (acc.risk_tier === 'CRITICAL' || acc.risk_tier === 'HIGH' ? 'High Risk' : 'Medium Risk');
      return label === 'High Risk';
    }).length;
    const choke = accounts.filter((acc) => Boolean(acc.is_choke_point)).length;
    return { all: accounts.length, high, choke };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const matched = accounts.filter((acc) => {
      const riskLabel =
        acc.risk_label ||
        (acc.risk_tier === 'CRITICAL' || acc.risk_tier === 'HIGH' ? 'High Risk' : 'Medium Risk');

      if (filterPill === 'HIGH' && riskLabel !== 'High Risk') return false;
      if (filterPill === 'CHOKE' && !acc.is_choke_point) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toUpperCase();
        const hay = [
          acc.masked_id,
          acc.account_id,
          acc.bank_name,
          acc.bank_tier,
          acc.ring_role,
        ]
          .filter(Boolean)
          .join(' ')
          .toUpperCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (filterPill === 'ALL') {
      // Spread High Risk & Medium Risk across top visible rows so All Flagged differs visibly from High Risk Only
      return [...matched].sort((a, b) => String(a.account_id).localeCompare(String(b.account_id)));
    }
    return matched;
  }, [accounts, filterPill, searchQuery]);

  // Keep right-hand detail panel synced if switching pills excludes the currently selected account
  useEffect(() => {
    if (filteredAccounts.length > 0) {
      const stillVisible = filteredAccounts.some((a) => a.account_id === selectedAccount?.account_id);
      if (!stillVisible) {
        handleSelectAccount(filteredAccounts[0]);
      }
    }
  }, [filterPill, filteredAccounts]);

  const activeReasons = useMemo(() => {
    if (explainData?.reason_codes?.length > 0) return explainData.reason_codes;
    if (selectedAccount?.reason_codes?.length > 0) return selectedAccount.reason_codes;
    return [];
  }, [explainData, selectedAccount]);

  const linkedAccounts = useMemo(() => {
    const nbrs = explainData?.important_neighbors || [];
    return nbrs.slice(0, 4);
  }, [explainData]);

  const buildTargetNodeId = (acc) => {
    if (!acc) return null;
    const raw = acc.account_id || '';
    const bank = acc.bank || 'BANK_A';
    return raw.includes(':') ? raw : `${bank}:${raw}`;
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Bar: 1 Search Box + 3 Simple Filter Pills */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-2.5 flex-1 min-w-[240px] max-w-md bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search masked account ID (e.g. ••••4821)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `All Flagged (${pillCounts.all})` },
            { id: 'HIGH', label: `High Risk (${pillCounts.high})` },
            { id: 'CHOKE', label: `Choke-Points Only (${pillCounts.choke})` },
          ].map((pill) => {
            const active = filterPill === pill.id;
            return (
              <button
                key={pill.id}
                onClick={() => setFilterPill(pill.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master-Detail Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Clean 5-Column Account Table */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto max-h-[580px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-5">Account ID (Masked)</th>
                  <th className="py-3.5 px-4">Bank Tier</th>
                  <th className="py-3.5 px-4">Risk Level</th>
                  <th className="py-3.5 px-4">Role in Ring</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500 font-semibold">
                      Loading flagged RBIH accounts...
                    </td>
                  </tr>
                ) : filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500 font-semibold">
                      No flagged accounts match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.slice(0, 100).map((acc) => {
                    const isSelected = selectedAccount?.account_id === acc.account_id;
                    const riskLabel =
                      acc.risk_label ||
                      (acc.risk_tier === 'CRITICAL' || acc.risk_tier === 'HIGH' ? 'High Risk' : 'Medium Risk');
                    const isHigh = riskLabel === 'High Risk';

                    return (
                      <tr
                        key={acc.account_id}
                        onClick={() => handleSelectAccount(acc)}
                        className={`transition-colors cursor-pointer ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-4 px-5">
                          <div className="font-mono font-bold text-slate-900 text-xs">
                            {acc.masked_id}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {acc.bank_name || formatBankName(acc.bank)}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-slate-700 font-semibold">
                          {acc.bank_tier || 'Commercial Bank'}
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                              isHigh
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {riskLabel}
                          </span>
                        </td>
                        <td className="py-4 px-4 font-semibold text-slate-800">
                          <span className={acc.is_choke_point ? 'text-rose-700 font-bold' : ''}>
                            {acc.ring_role || 'Linked Mule'}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAccount(acc);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            Inspect &amp; Hold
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

        {/* Right: Explanation Detail Panel */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col gap-5 sticky top-6">
          {!selectedAccount ? (
            <div className="py-16 text-center text-xs text-slate-500 font-medium">
              Select a flagged account from the list to inspect its banking behavior.
            </div>
          ) : (
            <>
              {/* Account Summary Header */}
              <div className="border-b border-slate-100 pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-base font-extrabold text-slate-900">
                      {selectedAccount.masked_id}
                    </div>
                    <div className="text-xs text-slate-600 font-semibold mt-1">
                      {selectedAccount.bank_name || formatBankName(selectedAccount.bank)} · {selectedAccount.bank_tier || 'Commercial Bank'}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                      selectedAccount.is_choke_point
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {selectedAccount.ring_role || 'Linked Account'}
                  </span>
                </div>
              </div>

              {/* Plain-English Behavioral Reasons */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Why This Account Was Flagged
                </h3>
                {isLoadingDetail && activeReasons.length === 0 ? (
                  <p className="text-xs text-slate-500">Loading banking activity summary...</p>
                ) : (
                  <ul className="space-y-2.5">
                    {activeReasons.map((reason, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 leading-relaxed font-medium"
                      >
                        <CheckCircle2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Connected Accounts */}
              {linkedAccounts.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Linked Accounts in Transfer Chain
                  </h3>
                  <div className="space-y-2">
                    {linkedAccounts.map((nbr, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                      >
                        <span className="font-mono font-bold text-slate-900">
                          {nbr.masked_account}
                        </span>
                        <span className="text-slate-600 font-semibold">
                          {formatBankName(nbr.bank)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Direct Action Button */}
              <div className="pt-2 border-t border-slate-100">
                <button
                  onClick={() => onJumpToHoldTester(buildTargetNodeId(selectedAccount))}
                  className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Simulate Hold in Hold Tester</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
