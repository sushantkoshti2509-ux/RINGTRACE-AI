import React from 'react';

export default function KPIMetricsBar({ summary = {} }) {
  const totalTx = Number(summary.total_transactions || 0);
  const flaggedMules = Number(
    summary.confirmed_mule_accounts || summary.suspicious_transactions || 0
  );
  const activeRings = Number(summary.active_mule_rings || 0);
  const potentialLoss = Number(summary.potential_loss_prevented || 0);

  const cards = [
    {
      label: 'Total RBIH Transactions',
      value: totalTx > 0 ? totalTx.toLocaleString('en-IN') : '—',
      valueClass: 'text-slate-900',
    },
    {
      label: 'Flagged Mule Accounts',
      value: flaggedMules > 0 ? flaggedMules.toLocaleString('en-IN') : '—',
      valueClass: 'text-rose-600',
    },
    {
      label: 'Active Mule Rings',
      value: activeRings > 0 ? activeRings.toLocaleString('en-IN') : '—',
      valueClass: 'text-slate-900',
    },
    {
      label: 'Potential Loss Prevented',
      value: potentialLoss > 0 ? `₹${Math.round(potentialLoss).toLocaleString('en-IN')}` : '—',
      valueClass: 'text-emerald-600',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="bg-white rounded-2xl border border-slate-200 px-6 py-5 shadow-xs flex flex-col justify-between"
        >
          <span className="text-xs font-bold text-slate-500">
            {card.label}
          </span>
          <div className={`text-2xl xl:text-3xl font-extrabold font-mono mt-2 tracking-tight ${card.valueClass}`}>
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}
