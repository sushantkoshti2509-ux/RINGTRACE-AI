import React, { useState } from 'react';
import { formatBankShort } from '../constants/banks';

const ACTION_OPTIONS = [
  {
    strategyKey: 'COOLING_OFF_DELAY',
    delayMinutes: 60,
    label: '60-Minute Cooling-Off Hold (Recommended)',
  },
  {
    strategyKey: 'DUAL_BANK_HOLD',
    delayMinutes: 90,
    label: 'Cross-Bank Freeze Alert',
  },
  {
    strategyKey: 'SILENT_OBSERVATION',
    delayMinutes: 60,
    label: 'Silent Police Observation (No Freeze)',
  },
];

export default function InterceptionSimulator({
  bottlenecks = [],
  selectedTargetNode,
  onSelectTargetNode,
  onRunSimulation,
  simulationResult,
  isLoading,
}) {
  const [selectedActionIdx, setSelectedActionIdx] = useState(0);

  const handleSimulate = () => {
    const chosen = ACTION_OPTIONS[selectedActionIdx] || ACTION_OPTIONS[0];
    onRunSimulation({
      target_account_id: selectedTargetNode,
      strategy_key: chosen.strategyKey,
      delay_minutes: chosen.delayMinutes,
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col gap-5">
      {/* Simple 2-Input Action Bar + Big Blue CTA Button */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-5">
          <label htmlFor="target-account-select" className="block text-xs font-bold text-slate-700 mb-1.5">
            Target Account
          </label>
          <select
            id="target-account-select"
            value={selectedTargetNode || ''}
            onChange={(e) => onSelectTargetNode(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {selectedTargetNode && !bottlenecks.some((b) => b.node_id === selectedTargetNode) && (
              <option key={selectedTargetNode} value={selectedTargetNode}>
                {selectedTargetNode} (Selected Flagged Account)
              </option>
            )}
            {bottlenecks.map((b, idx) => (
              <option key={b.node_id} value={b.node_id}>
                {idx === 0
                  ? `${b.customer_name || b.masked_id} (${formatBankShort(b.bank_id)}) — Choke-Point`
                  : `${b.customer_name || b.masked_id} (${formatBankShort(b.bank_id)})`}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label htmlFor="action-type-select" className="block text-xs font-bold text-slate-700 mb-1.5">
            Action Type
          </label>
          <select
            id="action-type-select"
            value={selectedActionIdx}
            onChange={(e) => setSelectedActionIdx(Number(e.target.value))}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {ACTION_OPTIONS.map((opt, idx) => (
              <option key={opt.strategyKey} value={idx}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <button
            onClick={handleSimulate}
            disabled={isLoading}
            className="w-full py-2.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? 'Testing...' : 'Test Hold Impact'}
          </button>
        </div>
      </div>

      {/* 3 Result Cards */}
      {simulationResult && (
        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-50 rounded-xl border border-slate-200 border-b-[3px] border-b-emerald-500 p-4">
            <div className="text-xs font-bold text-slate-500">Money Saved</div>
            <div className="text-2xl font-extrabold text-emerald-600 font-mono mt-1.5">
              ₹{Math.round(simulationResult.funds_intercepted_inr || 0).toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-600 mt-1 font-medium">
              {simulationResult.interception_rate_pct || 0}% of ring transfers stopped
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl border border-slate-200 border-b-[3px] border-b-blue-500 p-4">
            <div className="text-xs font-bold text-slate-500">Downstream Accounts Blocked</div>
            <div className="text-2xl font-extrabold text-blue-700 font-mono mt-1.5">
              {simulationResult.downstream_accounts_neutralized || 0} Accounts
            </div>
            <div className="text-xs text-slate-600 mt-1 font-medium">
              {simulationResult.severed_edges_count || 0} transfer paths halted
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl border border-slate-200 border-b-[3px] border-b-emerald-600 p-4">
            <div className="text-xs font-bold text-slate-500">Innocent Users Affected</div>
            <div className="text-2xl font-extrabold text-emerald-600 font-mono mt-1.5">
              {simulationResult.innocent_users_affected ?? 0}
            </div>
            <div className="text-xs text-slate-600 mt-1 font-medium">
              Zero false collateral damage
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
