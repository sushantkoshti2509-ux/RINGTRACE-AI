"""
FastAPI REST API router for Mule Ring Interception & ROI Simulation.
Provides endpoints for topology exploration, choke point bottleneck analysis,
and graduated countermeasure simulation.
"""

from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Query, HTTPException, status
from pydantic import BaseModel
import networkx as nx

from src.interception.interception_engine import MuleInterceptionEngine

router = APIRouter(prefix="/api/v1/interception", tags=["Interception & ROI Simulation"])

engine = MuleInterceptionEngine()


class InterceptionRequest(BaseModel):
    ring_id: str
    target_node: str
    strategy_key: str = "COOLING_OFF_DELAY"
    delay_minutes: int = 60
    officer_id: str = "COMPLIANCE-OFFICER-402"
    max_nodes: int = 8


def _extract_focused_ring(
    selected_ring: Dict[str, Any],
    max_nodes_val: int = 8,
    preferred_target: Optional[str] = None,
):
    """Extracts a crisp 6-10 node Left-to-Right subgraph centered on the top Choke-Point or preferred target."""
    G, ring_txs = engine.build_ring_subgraph(selected_ring)
    bottlenecks = engine.analyze_bottlenecks(G)

    choke_node_id = None
    if preferred_target and preferred_target in G:
        choke_node_id = preferred_target
    if choke_node_id is None:
        for b in bottlenecks:
            nid = b["node_id"]
            if G.in_degree(nid) >= 1 and G.out_degree(nid) >= 1:
                choke_node_id = nid
                break
    if choke_node_id is None and bottlenecks:
        choke_node_id = bottlenecks[0]["node_id"]

    if G.number_of_nodes() > max_nodes_val and choke_node_id in G:
        choke_bank = G.nodes[choke_node_id].get("bank_id", "BANK_A")
        in_nbrs = sorted(
            list(G.predecessors(choke_node_id)),
            key=lambda n: (
                int(G.nodes[n].get("bank_id", "") != choke_bank),
                float(G.edges[n, choke_node_id].get("amount", 0.0)),
            ),
            reverse=True,
        )[:3]
        out_nbrs = sorted(
            list(G.successors(choke_node_id)),
            key=lambda n: (
                int(G.nodes[n].get("bank_id", "") != choke_bank),
                float(G.edges[choke_node_id, n].get("amount", 0.0)),
            ),
            reverse=True,
        )[:3]
        focus_nodes = list(dict.fromkeys([choke_node_id] + in_nbrs + out_nbrs))
        for seed in list(in_nbrs) + list(out_nbrs):
            if len(focus_nodes) >= max_nodes_val:
                break
            for nxt in list(G.successors(seed)) + list(G.predecessors(seed)):
                if nxt not in focus_nodes:
                    focus_nodes.append(nxt)
                    if len(focus_nodes) >= max_nodes_val:
                        break
        G = G.subgraph(focus_nodes[:max_nodes_val]).copy()
        bottlenecks = engine.analyze_bottlenecks(G)
        if choke_node_id not in G and bottlenecks:
            choke_node_id = bottlenecks[0]["node_id"]

    sub_txs = [
        {
            "transaction_id": str(d.get("transaction_id", "")),
            "sender": u,
            "receiver": v,
            "amount": float(d.get("amount", 0.0)),
            "timestamp": str(d.get("timestamp", "")),
            "is_cross_bank": bool(d.get("is_cross_bank", False)),
        }
        for u, v, d in G.edges(data=True)
    ]
    return G, sub_txs, bottlenecks, choke_node_id


@router.get("/rings", summary="List discovered mule rings for interception")
def get_candidate_rings():
    import config
    rings = engine.get_candidate_rings()
    summaries = []
    for idx, r in enumerate(rings):
        banks = r.get("banks_involved") or [r.get("primary_bank", "BANK_A")]
        bank_labels = [config.BANK_METADATA.get(b, {}).get("code", b) for b in banks]
        summaries.append({
            "ring_id": r.get("candidate_ring_id"),
            "display_number": idx + 1,
            "mule_count": r.get("size", r.get("mule_count", len(r.get("member_accounts", [])))),
            "total_volume": float(r.get("total_volume", 0.0)),
            "risk_score": float(r.get("ring_risk_score", r.get("composite_risk_score", 0.85))),
            "pattern_type": r.get("topology_type", r.get("pattern_type", "CROSS_BANK_CHAIN")),
            "primary_bank": banks[0] if banks else "BANK_A",
            "banks_involved": banks,
            "corridor_label": " → ".join(bank_labels[:4]),
        })
    return {"rings": summaries}


@router.get("/strategies", summary="List regulatory disruption strategies")
def get_strategies():
    return {"strategies": engine.STRATEGIES}


@router.get("/topology", summary="Get directed graph topology for a mule ring or unified 5-bank ecosystem")
def get_ring_topology(
    ring_id: Optional[str] = Query(None, description="Candidate Ring ID, or omit/'UNIFIED_ECOSYSTEM' for unified network"),
    topology_type: Optional[str] = Query(None, description="One of: 'HYBRID', 'CIRCULAR', 'LAYERED', 'FAN_IN', 'FAN_OUT'"),
    mode: Optional[str] = Query(None, description="'unified' or 'ring'"),
    max_nodes: int = Query(8, ge=2, le=200, description="Max connected accounts to return for focused 2D ring flow"),
    target_node: Optional[str] = Query(None, description="Optional target node ID to center the ring slice around"),
):
    topo_type_val = topology_type if isinstance(topology_type, str) else None
    ring_id_val = ring_id if isinstance(ring_id, str) else None
    mode_val = mode if isinstance(mode, str) else None
    max_nodes_val = max_nodes if isinstance(max_nodes, int) else 8
    target_node_val = target_node if isinstance(target_node, str) else None

    valid_topo_keys = ["CIRCULAR", "LAYERED", "FAN_IN", "FAN_OUT", "HYBRID", "1", "2", "3", "4", "5"]
    is_topo_request = (
        topo_type_val is not None
        or (ring_id_val and any(k in ring_id_val.upper() for k in valid_topo_keys))
        or ring_id_val in [None, "", "UNIFIED_ECOSYSTEM", "ALL", "ECOSYSTEM"]
    ) and mode_val != "ring"

    if is_topo_request:
        import config
        has_real_tx = (config.PROCESSED_DATA_DIR / "transactions.csv").exists()
        if has_real_tx and topo_type_val is None and ring_id_val in [None, "", "UNIFIED_ECOSYSTEM", "ALL", "ECOSYSTEM", "HYBRID"]:
            G, ecosystem_txs, metadata = engine.build_unified_ecosystem_graph()
        else:
            chosen_type = topo_type_val or (ring_id_val if ring_id_val in valid_topo_keys else "HYBRID")
            G, ecosystem_txs, metadata = engine.build_relational_topology_graph(topology_type=chosen_type)
        bottlenecks = engine.analyze_bottlenecks(G)
        bottleneck_map = {b["node_id"]: b for b in bottlenecks}

        nodes = []
        for node in G.nodes():
            b_info = bottleneck_map.get(node, {})
            node_data = G.nodes[node]
            bank = node_data.get("bank_id", "BANK_A")
            b_meta = config.BANK_METADATA.get(bank, {})
            bank_name = node_data.get("bank_name") or b_meta.get("name", bank)
            bank_code = b_meta.get("code", bank)
            account_code = node_data.get("account_code") or node.split(":")[-1]
            role = node_data.get("role") or b_info.get("role", "Transit Relay Account")
            pat_type = node_data.get("pattern_type", "INTERBANK_CLEARING")
            is_mule = int(node_data.get("is_mule", 0))
            tier_map = {"BANK_A": 0, "BANK_B": 1, "BANK_C": 2, "BANK_D": 3, "BANK_E": 4}

            nodes.append({
                "id": node,
                "account_code": account_code,
                "label": f"{node_data.get('customer_name') or account_code} ({bank_code})",
                "customer_name": node_data.get("customer_name") or account_code,
                "masked_id": engine.mask_account_id(node),
                "bank": bank,
                "bank_name": bank_name,
                "ifsc": node_data.get("ifsc", ""),
                "role": role,
                "pattern_type": pat_type,
                "is_mule": is_mule,
                "tier": tier_map.get(bank, 0),
                "in_degree": G.in_degree(node),
                "out_degree": G.out_degree(node),
                "strategic_score": b_info.get("strategic_score", 0.5),
                "betweenness": b_info.get("betweenness_centrality", 0.0),
                "inbound_volume": b_info.get("inbound_volume", 0.0),
                "outbound_volume": b_info.get("outbound_volume", 0.0),
            })

        edges = []
        for u, v, data in G.edges(data=True):
            edges.append({
                "id": f"{u}->{v}",
                "source": u,
                "target": v,
                "amount": float(data.get("amount", 0.0)),
                "timestamp": str(data.get("timestamp", "")),
                "transaction_id": str(data.get("transaction_id", "")),
                "is_cross_bank": bool(data.get("is_cross_bank", False)),
                "sender_bank": str(data.get("sender_bank", "")),
                "receiver_bank": str(data.get("receiver_bank", "")),
                "is_suspicious": int(data.get("is_suspicious", 0)),
                "pattern_type": str(data.get("pattern_type", "")),
                "channel": str(data.get("channel", "UPI_P2P")),
            })

        return {
            "ring_id": metadata.get("topology_type", "UNIFIED_ECOSYSTEM"),
            "is_unified": True,
            "topology_type": metadata.get("topology_type", "HYBRID"),
            "title": metadata["title"],
            "badge": metadata.get("badge", "Unified Four-Bank Interconnected Mesh"),
            "flow_summary": metadata.get("flow_summary", ""),
            "what_is_happening": metadata.get("what_is_happening", ""),
            "gnn_learning": metadata.get("gnn_learning", ""),
            "disclaimer": metadata.get("disclaimer", "These are potential investigation patterns, not automatic proof of fraud."),
            "steps": metadata.get("steps", []),
            "banks_involved": metadata["banks_involved"],
            "total_volume": metadata["total_volume"],
            "suspicious_volume": metadata["suspicious_volume"],
            "risk_score": 0.88 if metadata.get("suspicious_volume", 0) > 0 else 0.12,
            "detected_patterns": metadata.get("detected_patterns", []),
            "nodes": nodes,
            "edges": edges,
            "bottlenecks": bottlenecks,
        }

    # Otherwise, handle specific candidate ring (with focused 6-8 account extraction for clarity)
    import config
    rings = engine.get_candidate_rings()
    selected_ring = None
    if ring_id_val:
        for r in rings:
            if r.get("candidate_ring_id") == ring_id_val:
                selected_ring = r
                break
    if not selected_ring and rings:
        selected_ring = rings[0]

    if target_node_val and not ring_id_val:
        raw_t = target_node_val.split(":")[-1]
        for r in rings:
            if any(str(m).endswith(raw_t) for m in r.get("member_accounts", [])):
                selected_ring = r
                break

    if not selected_ring:
        raise HTTPException(status_code=404, detail="No mule ring candidates available")

    G, ring_txs, bottlenecks, choke_node_id = _extract_focused_ring(
        selected_ring,
        max_nodes_val=max_nodes_val,
        preferred_target=target_node_val,
    )

    bottleneck_map = {b["node_id"]: b for b in bottlenecks}

    # Build Left-to-Right horizontal tiers centered on Choke-Point
    node_tiers: Dict[str, int] = {}
    if choke_node_id in G:
        preds = set(G.predecessors(choke_node_id))
        succs = set(G.successors(choke_node_id))
        if not preds:
            # Pure feeder/fan-out starter
            node_tiers[choke_node_id] = 0
            for n in G.nodes():
                if n != choke_node_id:
                    node_tiers[n] = 1 if n in succs else 2
        elif not succs:
            # Pure collector
            node_tiers[choke_node_id] = 1
            for n in G.nodes():
                if n != choke_node_id:
                    node_tiers[n] = 0
        else:
            node_tiers[choke_node_id] = 1
            for p in preds:
                node_tiers[p] = 0
            for s in succs:
                node_tiers[s] = 2
            for n in G.nodes():
                if n not in node_tiers:
                    has_edge_to_pred = any(G.has_edge(n, p) for p in preds)
                    node_tiers[n] = 0 if has_edge_to_pred else 3
    else:
        for i, n in enumerate(G.nodes()):
            node_tiers[n] = i % 3

    # Enrich account metadata (real customer name, bank name, IFSC)
    acc_meta = {}
    if engine.accounts is not None and not engine.accounts.empty:
        for _, row in engine.accounts.iterrows():
            acc_meta[str(row.get("account_id", ""))] = row.to_dict()

    nodes = []
    for node in G.nodes():
        b_info = bottleneck_map.get(node, {})
        node_data = G.nodes[node]
        raw_id = node_data.get("raw_id") or (node.split(":")[-1] if ":" in node else node)
        u_info = acc_meta.get(raw_id, acc_meta.get(node, {}))
        bank = node_data.get("bank_id") or u_info.get("bank_id") or "BANK_A"
        b_meta = config.BANK_METADATA.get(bank, {})
        bank_name = b_meta.get("name", bank)
        bank_code = b_meta.get("code", bank)
        is_cp = (node == choke_node_id)
        role = "Choke-Point" if is_cp else b_info.get("role", "Linked Mule Account")

        nodes.append({
            "id": node,
            "account_code": raw_id,
            "label": f"{u_info.get('customer_name') or raw_id} ({bank_code})",
            "customer_name": str(u_info.get("customer_name") or raw_id),
            "masked_id": engine.mask_account_id(node),
            "bank": bank,
            "bank_name": bank_name,
            "ifsc": str(u_info.get("ifsc", "")),
            "role": role,
            "is_choke_point": is_cp,
            "is_mule": int(node_data.get("is_mule", 1)),
            "tier": node_tiers.get(node, 0),
            "in_degree": G.in_degree(node),
            "out_degree": G.out_degree(node),
            "strategic_score": b_info.get("strategic_score", 0.5),
            "betweenness": b_info.get("betweenness_centrality", 0.0),
            "inbound_volume": b_info.get("inbound_volume", 0.0),
            "outbound_volume": b_info.get("outbound_volume", 0.0),
        })

    edges = []
    for u, v, data in G.edges(data=True):
        edges.append({
            "id": f"{u}->{v}",
            "source": u,
            "target": v,
            "amount": float(data.get("amount", 0.0)),
            "timestamp": str(data.get("timestamp", "")),
            "transaction_id": str(data.get("transaction_id", "")),
            "is_cross_bank": bool(data.get("is_cross_bank", False)),
            "sender_bank": str(data.get("sender_bank", G.nodes[u].get("bank_id", ""))),
            "receiver_bank": str(data.get("receiver_bank", G.nodes[v].get("bank_id", ""))),
            "is_suspicious": 1,
            "pattern_type": selected_ring.get("topology_type", "CIRCULAR_LAYERING"),
            "channel": "UPI / IMPS",
        })

    return {
        "ring_id": selected_ring.get("candidate_ring_id"),
        "is_unified": False,
        "choke_point_id": choke_node_id,
        "banks_involved": sorted({n["bank"] for n in nodes}),
        "total_volume": float(selected_ring.get("total_volume", 0.0)),
        "risk_score": float(selected_ring.get("ring_risk_score", selected_ring.get("composite_risk_score", 0.85))),
        "nodes": nodes,
        "edges": edges,
        "bottlenecks": bottlenecks,
    }


@router.get("/ecosystem", summary="Get full 4-bank unified financial clearing and mule detection ecosystem")
def get_unified_ecosystem():
    return get_ring_topology(ring_id="UNIFIED_ECOSYSTEM", mode="unified")


@router.post("/simulate", summary="Simulate targeted interception countermeasure")
def simulate_countermeasure(payload: InterceptionRequest):
    import config
    if payload.ring_id in ("HYBRID", "UNIFIED_ECOSYSTEM"):
        has_real_tx = (config.PROCESSED_DATA_DIR / "transactions.csv").exists()
        G_hyb, ecosystem_txs, _ = (
            engine.build_unified_ecosystem_graph(max_suspicious_per_pattern=3, normal_samples_per_pair=1)
            if has_real_tx
            else engine.build_relational_topology_graph(topology_type="HYBRID")
        )
        hybrid_ring = {
            "candidate_ring_id": "HYBRID_ECOSYSTEM",
            "total_volume": sum(tx.get("amount", 0.0) for tx in ecosystem_txs),
            "member_accounts": list(G_hyb.nodes()),
        }
        result = engine.simulate_interception(
            ring=hybrid_ring,
            target_node=payload.target_node,
            strategy_key=payload.strategy_key,
            delay_minutes=payload.delay_minutes,
            officer_id=payload.officer_id,
            graph_override=G_hyb,
            txs_override=ecosystem_txs,
        )
    else:
        rings = engine.get_candidate_rings()
        selected_ring = None
        for r in rings:
            if r.get("candidate_ring_id") == payload.ring_id:
                selected_ring = r
                break
        if not selected_ring and rings:
            selected_ring = rings[0]

        if not selected_ring:
            raise HTTPException(status_code=404, detail="Mule ring candidate not found")

        G_focus, focus_txs, _, _ = _extract_focused_ring(
            selected_ring,
            max_nodes_val=max(2, payload.max_nodes),
            preferred_target=payload.target_node,
        )
        focused_ring_payload = {
            **selected_ring,
            "total_volume": sum(tx["amount"] for tx in focus_txs) or selected_ring.get("total_volume", 0.0),
            "member_accounts": list(G_focus.nodes()),
        }
        result = engine.simulate_interception(
            ring=focused_ring_payload,
            target_node=payload.target_node,
            strategy_key=payload.strategy_key,
            delay_minutes=payload.delay_minutes,
            officer_id=payload.officer_id,
            graph_override=G_focus,
            txs_override=focus_txs,
        )

    # Clean any internal sensitive keys if present
    if "audit_trail" in result and "rbi_directive_citation" in result["audit_trail"]:
        del result["audit_trail"]["rbi_directive_citation"]
    if "audit_trail" in result and "central_directive_citation" in result["audit_trail"]:
        del result["audit_trail"]["central_directive_citation"]

    return result
