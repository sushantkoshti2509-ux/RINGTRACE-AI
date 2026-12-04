import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Shield, AlertTriangle, CheckCircle, Lock, ArrowRight, Ban } from 'lucide-react';
import { formatBankName } from '../constants/banks';

const bankColors = {
  BANK_A: {
    bg: 'bg-white',
    border: 'border-cyan-400',
    badge: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    dot: 'bg-cyan-500',
    accentText: 'text-cyan-700',
  },
  BANK_B: {
    bg: 'bg-white',
    border: 'border-emerald-400',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    accentText: 'text-emerald-700',
  },
  BANK_C: {
    bg: 'bg-white',
    border: 'border-purple-400',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
    dot: 'bg-purple-500',
    accentText: 'text-purple-700',
  },
  BANK_D: {
    bg: 'bg-white',
    border: 'border-amber-400',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    accentText: 'text-amber-700',
  },
  BANK_E: {
    bg: 'bg-white',
    border: 'border-blue-400',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
    dot: 'bg-blue-500',
    accentText: 'text-blue-700',
  },
};

export const ROLE_LABELS = {
  'Laundering Originator & Return Node': 'Origin & return account',
  'Dispersion Distributor Account': 'Splits funds across accounts',
  'Inter-Bank Transit Conduit': 'Forwards funds between banks',
  'Smurfing Feeder Account': 'Sends small split deposits',
  'Cooperative Settlement Bridge': 'Cross-bank relay account',
  'Central Mule Collector & Aggregator': 'Collects incoming transfers',
  'Wealth Remittance Relay Node': 'Forwards remittance funds',
  'Cash-Out Exit Mule Account': 'Final cash-out account',
};

function formatBank(bank) {
  return formatBankName(bank);
}

function MuleNode({ data, selected }) {
  const isChokePoint = Boolean(data.isChokePoint || data.is_choke_point);
  const isTarget = Boolean(data.isTarget);
  const isNeutralized = Boolean(data.isNeutralized);
  const isHighlightedRed = isChokePoint || isTarget;
  const bStyle = bankColors[data.bank] || bankColors.BANK_A;
  const friendlyRole = ROLE_LABELS[data.role] || data.role || 'Linked account';

  return (
    <div
      className={`relative min-w-[215px] max-w-[240px] rounded-xl p-3.5 cursor-pointer bg-white transition-all ${
        isHighlightedRed
          ? 'border-2 border-rose-600 shadow-md ring-2 ring-rose-500/20'
          : isNeutralized
          ? 'bg-slate-100 border border-slate-300 opacity-60'
          : selected
          ? 'border-2 border-blue-600 shadow-md ring-2 ring-blue-500/20'
          : 'border border-slate-300 hover:border-blue-500 shadow-xs'
      }`}
    >
      {/* Input Handle (Left) */}
      <Handle
        type="target"
        id="left"
        position={Position.Left}
        className={`!w-2.5 !h-2.5 !border-2 !border-white !rounded-full -left-1.5 ${
          isHighlightedRed ? '!bg-rose-600' : '!bg-blue-600'
        }`}
      />

      {/* Top Header Badge: Bank & Choke-Point Label */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <span className={`text-[11px] px-2 py-0.5 rounded-md font-bold border ${bStyle.badge}`}>
          {formatBank(data.bank)}
        </span>

        {isHighlightedRed ? (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-rose-600 text-white font-bold">
            {data.badgeLabel || 'Choke-Point'}
          </span>
        ) : isNeutralized ? (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 border border-slate-300 flex items-center gap-1 font-bold">
            <Lock className="w-3 h-3" /> Blocked
          </span>
        ) : null}
      </div>

      {/* Customer Name & Masked Account */}
      <div className="text-sm font-extrabold text-slate-900 truncate">
        {data.customer_name || data.account_code || data.masked_id}
      </div>
      <div className="text-xs text-slate-500 font-mono font-semibold mt-0.5 truncate">
        {data.masked_id || data.account_code}
      </div>

      {/* Role */}
      {!isHighlightedRed && (
        <div className="text-[11px] text-slate-500 font-medium mt-1 truncate">
          {friendlyRole}
        </div>
      )}

      {/* Output Handle (Right) */}
      <Handle
        type="source"
        id="right"
        position={Position.Right}
        className={`!w-2.5 !h-2.5 !border-2 !border-white !rounded-full -right-1.5 ${
          isHighlightedRed ? '!bg-rose-600' : '!bg-blue-600'
        }`}
      />
    </div>
  );
}

export default memo(MuleNode);
