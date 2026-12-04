import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../api';
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import MuleNode from './MuleNode';
import { ShieldAlert } from 'lucide-react';
import { formatBankName } from '../constants/banks';

const nodeTypes = {
  muleNode: MuleNode,
};

// Flat 2D Left-to-Right hierarchical layout (strictly 6-8 nodes max)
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

  const canvasHeight = 420;
  const colSpacing = 320;

  sortedTiers.forEach((tierKey, colIdx) => {
    const group = tiers[tierKey];
    const rowSpacing = 128;
    const totalH = (group.length - 1) * rowSpacing;
    const startY = Math.max(24, (canvasHeight - totalH) / 2 - 45);

    group.forEach((node, rowIdx) => {
      pos[node.id] = {
        x: 50 + colIdx * colSpacing,
        y: startY + rowIdx * rowSpacing,
      };
    });
  });

  return pos;
}

export default function GNNGraphDashboard({ onTestHold = () => {} }) {
  const [rings, setRings] = useState([]);
  const [selectedRingId, setSelectedRingId] = useState('');
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [chokePointId, setChokePointId] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  // Load discovered RBIH candidate rings for the selector dropdown
  useEffect(() => {
    apiFetch('/api/v1/interception/rings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = data?.rings || [];
        // Prefer rings with 3+ linked accounts at the top while keeping numbered order
        const sorted = [...list].sort((a, b) => (b.mule_count >= 3 ? 1 : 0) - (a.mule_count >= 3 ? 1 : 0));
        setRings(sorted);
        if (sorted.length > 0) {
          setSelectedRingId(sorted[0].ring_id);
        }
      })
      .catch((e) => console.warn('Failed to load mule rings:', e));
  }, []);

  // Load focused 2D ring flow (max 8 nodes) whenever selected ring changes
  useEffect(() => {
    if (!selectedRingId) return;
    setIsLoading(true);
    apiFetch(`/api/v1/interception/topology?ring_id=${encodeURIComponent(selectedRingId)}&mode=ring&max_nodes=8`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.nodes)) {
          const limitedNodes = data.nodes.slice(0, 8);
          const nodeIds = new Set(limitedNodes.map((n) => n.id));
          const limitedEdges = (data.edges || []).filter(
            (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
          );
          setNodes(limitedNodes);
          setEdges(limitedEdges);
          setChokePointId(
            data.choke_point_id ||
              limitedNodes.find((n) => n.is_choke_point)?.id ||
              data.bottlenecks?.[0]?.node_id ||
              null
          );
        }
      })
      .catch((e) => console.warn('Failed to load ring flow:', e))
      .finally(() => setIsLoading(false));
  }, [selectedRingId]);

  const nodePositions = useMemo(() => layoutLeftToRight(nodes), [nodes]);

  const flowNodes = useMemo(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: 'muleNode',
        position: nodePositions[node.id] || { x: 60, y: 80 },
        data: {
          ...node,
          isChokePoint: Boolean(node.is_choke_point || node.id === chokePointId),
          isTarget: false,
          isNeutralized: false,
        },
      })),
    [nodes, nodePositions, chokePointId]
  );

  const flowEdges = useMemo(
    () =>
      edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'smoothstep',
        pathOptions: { borderRadius: 14 },
        style: {
          stroke: '#64748b',
          strokeWidth: 2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: '#475569',
          width: 16,
          height: 16,
        },
        label: e.amount ? `₹${Math.round(e.amount).toLocaleString('en-IN')}` : undefined,
        labelStyle: { fill: '#0f172a', fontWeight: 700, fontSize: 11 },
        labelBgStyle: {
          fill: '#ffffff',
          fillOpacity: 0.96,
          stroke: '#cbd5e1',
          strokeWidth: 1,
          rx: 6,
          ry: 6,
        },
      })),
    [edges]
  );

  const bankChainSummary = useMemo(() => {
    const ordered = [...nodes]
      .sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0))
      .map((n) => formatBankName(n.bank));
    return [...new Set(ordered)].join(' → ');
  }, [nodes]);

  const chokeNode = useMemo(
    () => nodes.find((n) => n.is_choke_point || n.id === chokePointId) || nodes[0],
    [nodes, chokePointId]
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      {/* Simple Header + Ring Selector Dropdown */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Mule Ring Transfer Flow
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {bankChainSummary
              ? `Flow path: ${bankChainSummary} (${nodes.length} linked accounts)`
              : 'Left-to-right money flow across connected RBIH accounts'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ring-selector" className="text-xs font-bold text-slate-600">
            Select Mule Ring:
          </label>
          <select
            id="ring-selector"
            value={selectedRingId}
            onChange={(e) => setSelectedRingId(e.target.value)}
            className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-600"
          >
            {rings.slice(0, 15).map((r, idx) => (
              <option key={r.ring_id} value={r.ring_id}>
                {`Mule Ring #${idx + 1} (${Math.min(8, r.mule_count || 6)} accounts shown · ₹${Math.round(r.total_volume || 0).toLocaleString('en-IN')})`}
              </option>
            ))}
          </select>

          {chokeNode && (
            <button
              onClick={() => onTestHold(chokeNode.id)}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Test Hold on Choke-Point</span>
            </button>
          )}
        </div>
      </div>

      {/* Flat 2D Left-to-Right Flow Canvas */}
      <div className="relative w-full h-[430px] bg-slate-50/70">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-xs font-semibold text-slate-500">
            Loading mule ring diagram...
          </div>
        ) : flowNodes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs font-semibold text-slate-500">
            No linked mule ring accounts available.
          </div>
        ) : (
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => onTestHold(node.id)}
            fitView
            fitViewOptions={{ padding: 0.22 }}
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
