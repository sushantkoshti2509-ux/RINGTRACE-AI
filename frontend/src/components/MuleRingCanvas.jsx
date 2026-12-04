import React, { useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import MuleNode from './MuleNode';
import { formatBankName } from '../constants/banks';

const nodeTypes = {
  muleNode: MuleNode,
};

// Stretch 6-10 nodes horizontally across the canvas from Left (Feeder) -> Middle (Choke-Point) -> Right (Downstream)
function layoutLeftToRight(nodes) {
  const pos = {};
  const tiers = {};
  nodes.forEach((n) => {
    const t = Number.isFinite(n.tier) ? n.tier : 0;
    if (!tiers[t]) tiers[t] = [];
    tiers[t].push(n);
  });

  const sortedTiers = Object.keys(tiers)
    .map(Number)
    .sort((a, b) => a - b);

  const colCount = Math.max(1, sortedTiers.length);
  const colSpacing = colCount <= 2 ? 430 : colCount === 3 ? 340 : 275;
  const canvasHeight = 400;

  sortedTiers.forEach((tierKey, colIdx) => {
    const group = tiers[tierKey];
    const rowSpacing = group.length >= 4 ? 105 : 132;
    const totalH = (group.length - 1) * rowSpacing;
    const startY = Math.max(20, (canvasHeight - totalH) / 2 - 42);

    group.forEach((node, rowIdx) => {
      pos[node.id] = {
        x: 40 + colIdx * colSpacing,
        y: startY + rowIdx * rowSpacing,
      };
    });
  });

  return pos;
}

export default function MuleRingCanvas({
  rings = [],
  activeRingId = '',
  onChangeRing = () => {},
  nodesData = [],
  edgesData = [],
  chokePointId = null,
  selectedNodeId = null,
  onSelectNode = () => {},
  targetNodeId = null,
  neutralizedNodes = [],
  severedEdges = [],
  isPostDisruption = false,
}) {
  const displayNodes = useMemo(() => nodesData.slice(0, 10), [nodesData]);

  const displayEdges = useMemo(() => {
    const visibleIds = new Set(displayNodes.map((n) => n.id));
    return edgesData.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
  }, [edgesData, displayNodes]);

  const nodePositions = useMemo(() => layoutLeftToRight(displayNodes), [displayNodes]);

  const flowNodes = useMemo(() => {
    return displayNodes.map((node) => {
      const isRecommended = Boolean(node.is_choke_point || node.id === chokePointId || node.id === targetNodeId);
      const isNeutralized = isPostDisruption && neutralizedNodes.includes(node.id);
      const pos = nodePositions[node.id] || { x: 60, y: 80 };

      return {
        id: node.id,
        type: 'muleNode',
        position: pos,
        data: {
          ...node,
          isChokePoint: isRecommended,
          isTarget: node.id === targetNodeId,
          badgeLabel: isRecommended ? 'Recommended Hold Point' : undefined,
          isNeutralized,
        },
        selected: node.id === selectedNodeId,
      };
    });
  }, [displayNodes, nodePositions, chokePointId, targetNodeId, selectedNodeId, neutralizedNodes, isPostDisruption]);

  const flowEdges = useMemo(() => {
    return displayEdges.map((e) => {
      const isSevered =
        isPostDisruption &&
        severedEdges.some(
          ([u, v]) => (u === e.source && v === e.target) || (u === e.target && v === e.source)
        );

      if (isSevered) {
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: 'right',
          targetHandle: 'left',
          type: 'smoothstep',
          pathOptions: { borderRadius: 14 },
          animated: false,
          style: {
            stroke: '#94a3b8',
            strokeWidth: 2,
            strokeDasharray: '6 4',
            opacity: 0.85,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: '#94a3b8',
            width: 15,
            height: 15,
          },
          label: e.amount ? `Stopped · ₹${Math.round(e.amount).toLocaleString('en-IN')}` : 'Stopped',
          labelStyle: { fill: '#64748b', fontWeight: 700, fontSize: 10 },
          labelBgStyle: {
            fill: '#f8fafc',
            fillOpacity: 0.96,
            stroke: '#cbd5e1',
            strokeWidth: 1,
            rx: 6,
            ry: 6,
          },
        };
      }

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'smoothstep',
        pathOptions: { borderRadius: 14 },
        animated: true,
        style: {
          stroke: '#e11d48',
          strokeWidth: 2.2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: '#e11d48',
          width: 16,
          height: 16,
        },
        label: e.amount ? `₹${Math.round(e.amount).toLocaleString('en-IN')}` : undefined,
        labelStyle: { fill: '#9f1239', fontWeight: 700, fontSize: 11 },
        labelBgStyle: {
          fill: '#ffffff',
          fillOpacity: 0.98,
          stroke: '#fda4af',
          strokeWidth: 1.2,
          rx: 6,
          ry: 6,
        },
      };
    });
  }, [displayEdges, severedEdges, isPostDisruption]);

  const flowSubtitle = useMemo(() => {
    const banks = [...new Set(
      [...displayNodes]
        .sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0))
        .map((n) => formatBankName(n.bank))
    )];
    return banks.length > 0
      ? `Left-to-right flow across ${banks.join(' → ')} (${displayNodes.length} connected accounts)`
      : 'Source Account → Bridge / Choke-Point → Downstream Mule Accounts';
  }, [displayNodes]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      {/* Clean Header without Layout Pills */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Selected Mule Ring Flow
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {flowSubtitle}
          </p>
        </div>

        {rings.length > 0 && (
          <div className="flex items-center gap-2.5">
            <label htmlFor="hold-ring-select" className="text-xs font-bold text-slate-600">
              Active Mule Ring:
            </label>
            <select
              id="hold-ring-select"
              value={activeRingId}
              onChange={(e) => onChangeRing(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {rings.slice(0, 15).map((r, idx) => (
                <option key={r.ring_id} value={r.ring_id}>
                  {`Mule Ring #${idx + 1} (${Math.min(8, r.mule_count || 6)} accounts · ₹${Math.round(r.total_volume || 0).toLocaleString('en-IN')})`}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Left-to-Right Choke-Point Flow Canvas */}
      <div className="relative w-full h-[420px] bg-slate-50/70">
        {flowNodes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs font-semibold text-slate-500">
            Loading mule ring flow...
          </div>
        ) : (
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => onSelectNode(node.id)}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.4}
            maxZoom={1.5}
            proOptions={{ hideAttribution: true }}
            className="bg-slate-50/70"
          >
            <Background color="#e2e8f0" gap={24} size={1} />
            <Controls
              showInteractive={false}
              className="!bg-white !border !border-slate-200 !text-slate-700 !rounded-xl !overflow-hidden !shadow-xs"
            />
          </ReactFlow>
        )}
      </div>
    </div>
  );
}
