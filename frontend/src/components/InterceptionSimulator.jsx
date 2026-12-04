import React, { useState } from 'react';
import { ShieldAlert, Zap, Award } from 'lucide-react';

export default function InterceptionSimulator({
  bottlenecks = [],
  selectedTargetNode,
  onSelectTargetNode,
  onRunSimulation,
  simulationResult,
  isLoading,
}) {
  const [strategyKey, setStrategyKey] = useState('COOLING_OFF_DELAY');
  const [delayMinutes, setDelayMinutes] = useState(60);

  const handleSimulate = () => {
    onRunSimulation({
      target_account_id: selectedTargetNode,
      strategy_key: strategyKey,
      delay_minutes: delayMinutes,
    });
  };

  return (
    <div className="panel-3d rounded-2xl p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-white shrink-0 icon-3d">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Account Hold Tester
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Choose an account and test how a temporary hold affects linked transfers
            </p>
          </div>
        </div>
      </div>

      {/* Control Inputs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Target Account
          </label>
          <select
            value={selectedTargetNode || ''}
            onChange={(e) => onSelectTargetNode(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-mono font-semibold focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {bottlenecks.map((b, idx) => (
              <option key={b.node_id} value={b.node_id}>
                #{idx + 1} {b.masked_id} ({(b.bank_id || '').replace('BANK_', 'Bank ')})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Hold Type
          </label>
          <select
            value={strategyKey}
            onChange={(e) => setStrategyKey(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            <option value="COOLING_OFF_DELAY">
              Temporary Transfer Delay (30–120 min)
            </option>
            <option value="STEP_UP_BIOMETRIC">
              Extra OTP / Biometric Check
            </option>
            <option value="DUAL_BANK_HOLD">
              Two-Bank Inward Hold
            </option>
          </select>
        </div>

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <label className="text-xs font-bold text-slate-700">
              Duration
            </label>
            <span className="text-xs font-mono font-bold text-blue-700">
              {delayMinutes} min
            </span>
          </div>
          <input
            type="range"
            min="15"
            max="120"
            step="15"
            value={delayMinutes}
            onChange={(e) => setDelayMinutes(Number(e.target.value))}
            className="w-full accent-blue-600 cursor-pointer mt-2"
          />
        </div>
      </div>

      {/* Action Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>Tests a reversible hold without permanently locking normal customers</span>
        </div>

        <button
          onClick={handleSimulate}
          disabled={isLoading}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs btn-3d disabled:opacity-50 cursor-pointer"
        >
          {isLoading ? 'Running Test...' : 'Run Hold Test'}
        </button>
      </div>

      {/* Results */}
      {simulationResult && (
        <div className="mt-2 p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <Award className="w-4 h-4 text-blue-600" />
              Test Impact
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card-3d p-4 rounded-xl border-b-[3px] border-b-emerald-500">
              <div className="text-xs font-bold text-slate-500">Funds Protected</div>
              <div className="text-xl font-extrabold text-emerald-700 font-mono mt-1">
                ₹{(simulationResult.funds_intercepted_inr || 0).toLocaleString()}
              </div>
              <div className="text-xs text-emerald-700 mt-0.5 font-medium">
                {simulationResult.interception_rate_pct}% of ring amount stopped
              </div>
            </div>

            <div className="card-3d p-4 rounded-xl border-b-[3px] border-b-blue-500">
              <div className="text-xs font-bold text-slate-500">Accounts Stopped</div>
              <div className="text-xl font-extrabold text-blue-700 font-mono mt-1">
                {simulationResult.downstream_accounts_neutralized} / {simulationResult.total_ring_accounts}
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-medium">
                {simulationResult.severed_edges_count} linked transfers blocked
              </div>
            </div>

            <div className="card-3d p-4 rounded-xl border-b-[3px] border-b-amber-500">
              <div className="text-xs font-bold text-slate-500">Review Window</div>
              <div className="text-xl font-extrabold text-amber-700 font-mono mt-1">
                +{simulationResult.ncrp_time_advantage_minutes} min
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-medium">
                Extra time gained to review
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
