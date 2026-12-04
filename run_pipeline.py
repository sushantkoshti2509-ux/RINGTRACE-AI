"""
RINGTRACE AI - End-to-End Real RBIH FIH26 Execution Pipeline.
Trains, tests, and evaluates all 4 Tabular ML models (Random Forest, XGBoost,
Logistic Regression, Isolation Forest) + Graph Neural Networks (EdgeAwareGNN, GATv2Net)
exclusively on the official RBIH FIH26 datasets (D1, D3, D4, S5) with zero synthetic fallback.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

import config
from src.data_sources.fih26_loader import FIH26DataPipeline
from src.models.train import ModelTrainer
from src.models.predict import RiskPredictor
from src.models.evaluate import SystemEvaluator
from src.graph.builder import TransactionGraphBuilder
from src.graph.ring_detection import RingDetectionEngine
from src.explain.shap_explainer import ExplainabilityEngine
from src.explain.reason_codes import ReasonCodeGenerator
from src.privacy.psi_demo import PSICoordinator
from src.integration.db import DatabaseManager, IntegratedTransactionModel, BankLedgerAuditModel, FraudAlertModel, InvestigationCaseModel
from src.gnn.trainer import GNNTrainer


def run_full_pipeline():
    print("=" * 75)
    print("   RINGTRACE AI - REAL RBIH FIH26 MULTI-BANK MULE DETECTION PIPELINE")
    print("=" * 75)
    start_time = time.time()

    # ---------------------------------------------------------
    # Step 1: Ingest & Engineer Features from Real FIH26 Datasets
    # ---------------------------------------------------------
    print("\n[Step 1/9] Extracting Leak-Free Features from FIH26 (D1 + D3 + D4 + S5)...")
    fih_pipeline = FIH26DataPipeline()
    df_full, fih_summary = fih_pipeline.compute_account_features_and_summary(force_recompute=False)
    print(
        f"  ✓ Loaded {len(df_full):,} real FIH26 accounts | "
        f"Confirmed Mules: {int(df_full['is_mule'].sum()):,} | "
        f"Banks: {len(fih_summary.get('banks', {}))}"
    )

    # Filter to accounts active in the training observation window (<= 2025-09-30)
    df_active = df_full[df_full["tx_frequency_total"] > 0].copy().reset_index(drop=True)
    print(f"  ✓ Active accounts in training cohort (<= 2025-09-30): {len(df_active):,}")

    # ---------------------------------------------------------
    # Step 2: Train & Benchmark All 4 ML Models on Full Real Cohort
    # ---------------------------------------------------------
    print("\n[Step 2/9] Training & Evaluating RF, XGBoost, Logistic Regression, Isolation Forest...")
    trainer = ModelTrainer()
    X, y, groups = trainer.prepare_data(df_active)
    comparison = trainer.compare_all_models(X, y, groups, test_size=0.25)
    trainer.save_model_comparison(comparison)
    trainer.save_all_models()

    champ = comparison["champion_model"]
    print(f"  ✓ Trained on {comparison['train_samples']:,} accounts | Tested on {comparison['test_samples']:,} accounts")
    print(f"  ✓ Champion Model: {champ} | Optimal Threshold: {trainer.optimal_threshold:.4f}")
    for name, m in comparison["models"].items():
        print(
            f"    - {name:20s}: ROC-AUC={m.get('roc_auc', 0):.4f} | "
            f"PR-AUC={m.get('pr_auc', 0):.4f} | F1={m.get('f1_score', 0):.4f} | "
            f"Precision={m.get('precision', 0):.4f} | Recall={m.get('recall', 0):.4f}"
        )

    # ---------------------------------------------------------
    # Step 3: Export Serving Cohort & Cross-Bank Transactions
    # ---------------------------------------------------------
    print("\n[Step 3/9] Exporting Serving Slice & Reconciled Multi-Bank Transactions...")
    accounts_srv, transactions_srv, features_srv = fih_pipeline.export_serving_dataset(df_active)
    print(f"  ✓ Serving accounts: {len(accounts_srv):,} | Serving cross-bank transactions: {len(transactions_srv):,}")

    # ---------------------------------------------------------
    # Step 4: Risk Scoring (Accounts + Transactions)
    # ---------------------------------------------------------
    print("\n[Step 4/9] Generating Real-Data Account & Transaction Risk Scores...")
    predictor = RiskPredictor()
    risk_scores_df = predictor.predict_risk_scores(features_srv)
    risk_scores_df.to_csv(config.PROCESSED_DATA_DIR / "risk_scores.csv", index=False)

    tx_risks_df = predictor.predict_transaction_risk_scores(transactions_srv, account_risk_df=risk_scores_df)
    tx_risks_df.to_csv(config.PROCESSED_DATA_DIR / "transaction_risk_scores.csv", index=False)
    print(
        f"  ✓ Flagged Accounts: {int((risk_scores_df['alert_flag'] == 1).sum()):,} | "
        f"HIGH Tier: {int((risk_scores_df['risk_tier'] == 'HIGH').sum()):,}"
    )

    # ---------------------------------------------------------
    # Step 5: Directed Cross-Bank Graph & Candidate Ring Discovery
    # ---------------------------------------------------------
    print("\n[Step 5/9] Building Cross-Bank Graph & Discovering Mule Rings...")
    graph_builder = TransactionGraphBuilder()
    G = graph_builder.build_graph(accounts_srv, transactions_srv)

    ring_engine = RingDetectionEngine(risk_threshold=min(0.65, max(0.35, trainer.optimal_threshold * 0.6)))
    candidate_rings = ring_engine.discover_candidate_rings(G, risk_scores_df)
    mule_rings_truth = (
        accounts_srv[(accounts_srv["is_mule"] == 1) & (accounts_srv["ring_id"] != "NONE")]
        .groupby("ring_id")["account_id"]
        .apply(lambda s: ";".join(s.astype(str).tolist()))
        .reset_index()
        .rename(columns={"account_id": "accounts"})
    )
    if not mule_rings_truth.empty:
        mule_rings_truth["scenario_type"] = "FIH26_SCAM_RING"
    else:
        mule_rings_truth = pd.DataFrame(columns=["ring_id", "scenario_type", "accounts"])
    ring_eval = ring_engine.evaluate_detected_rings(candidate_rings, mule_rings_truth)
    with open(config.REPORTS_DIR / "candidate_rings.json", "w") as f:
        json.dump(candidate_rings, f, indent=2)
    print(f"  ✓ Graph Nodes: {G.number_of_nodes():,} | Edges: {G.number_of_edges():,} | Discovered Rings: {len(candidate_rings)}")

    # ---------------------------------------------------------
    # Step 6: SHAP Explanations & Multi-Modal Reason Codes
    # ---------------------------------------------------------
    print("\n[Step 6/9] Computing SHAP Explanations & Reason Codes...")
    explainer = ExplainabilityEngine()
    reason_gen = ReasonCodeGenerator()
    feat_lookup = features_srv.drop_duplicates("account_id").set_index("account_id")
    risk_lookup = risk_scores_df.drop_duplicates("account_id").set_index("account_id")

    alerts_list = []
    flagged_ids = risk_scores_df[risk_scores_df["alert_flag"] == 1]["account_id"].tolist()[:250]
    for acc_id in flagged_ids:
        row_feat = feat_lookup.loc[acc_id]
        row_risk = risk_lookup.loc[acc_id]
        shap_res = explainer.explain_account(row_feat, top_k=4)
        evidence = reason_gen.generate_account_evidence(
            account_id=acc_id,
            features_row={**row_feat.to_dict(), **row_risk.to_dict()},
            shap_explanation=shap_res,
            G=G,
        )
        alerts_list.append(evidence)

    with open(config.REPORTS_DIR / "alerts.json", "w") as f:
        json.dump(alerts_list, f, indent=2)
    print(f"  ✓ Generated SHAP alerts: {len(alerts_list)}")

    # ---------------------------------------------------------
    # Step 7: Persist Real Data into Integrated SQLite DB
    # ---------------------------------------------------------
    print("\n[Step 7/9] Refreshing SQLite Database with Real FIH26 Records...")
    db_file = config.INTEGRATED_DATA_DIR / "ringtrace_integrated.db"
    if db_file.exists():
        db_file.unlink()
    db = DatabaseManager(db_url=f"sqlite:///{db_file}")

    tx_db_df = transactions_srv.copy()
    tx_db_df["participating_banks"] = tx_db_df.apply(
        lambda r: json.dumps(sorted({str(r["sender_bank"]), str(r["receiver_bank"])})), axis=1
    )
    tx_db_df["primary_source_bank"] = tx_db_df["sender_bank"]
    tx_db_df["reconciliation_status"] = np.where(tx_db_df["is_cross_bank"], "RECONCILED", "INTRA_BANK")
    db.save_integrated_transactions(tx_db_df)

    audit_records = [
        {
            "bank_id": b_id,
            "raw_row_count": int(b_meta.get("transactions", 0)),
            "reconciled_count": int((tx_db_df["sender_bank"] == b_id).sum()),
            "unilateral_count": int(((tx_db_df["sender_bank"] == b_id) & (~tx_db_df["is_cross_bank"])).sum()),
            "total_volume": float(b_meta.get("volume_inr", 0.0)),
            "last_sync_time": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for b_id, b_meta in fih_summary.get("banks", {}).items()
    ]
    if audit_records:
        db.save_audit_metrics(audit_records)

    with db.get_session() as session:
        susp_txs = tx_db_df[tx_db_df["is_suspicious"] == 1].head(120)
        for i, (_, r) in enumerate(susp_txs.iterrows()):
            session.merge(
                FraudAlertModel(
                    alert_id=f"FIH26_ALT_{i+1:05d}",
                    transaction_id=str(r["transaction_id"]),
                    bank_id=str(r["sender_bank"]),
                    sender_account=str(r["sender_account"]),
                    receiver_account=str(r["receiver_account"]),
                    amount=float(r["amount"]),
                    timestamp=str(r["timestamp"]),
                    fraud_probability=0.91 if str(r["sender_account"]) in set(flagged_ids) else 0.78,
                    risk_level="High",
                    status="Pending" if i < 60 else "Under Review",
                    trigger_reasons=json.dumps(["FIH26_CONFIRMED_MULE_FLOW", "CROSS_BANK_HOP"]),
                )
            )
        for idx, ring in enumerate(candidate_rings[:25]):
            members = ring.get("member_accounts", [])
            banks = sorted({m.split(":")[0] for m in members if ":" in m}) or ["BANK_A"]
            session.merge(
                InvestigationCaseModel(
                    case_id=f"CASE_FIH26_{idx+1:04d}",
                    candidate_ring_id=str(ring.get("candidate_ring_id", f"RING_{idx+1:03d}")),
                    title=f"FIH26 Suspected Mule Network #{idx+1:03d}",
                    risk_score=float(ring.get("ring_risk_score", 0.85)),
                    risk_tier="HIGH",
                    status="Pending" if idx < 12 else "Under Review",
                    connected_accounts_count=len(members),
                    banks_involved=",".join(banks),
                    total_volume=float(ring.get("total_volume", 0.0)),
                    transactions_count=int(ring.get("tx_count", len(members))),
                    detected_patterns=json.dumps([ring.get("topology_type", "CROSS_BANK_CHAIN")]),
                    member_accounts=json.dumps(members),
                    ai_summary=f"Cross-bank cluster detected from official RBIH FIH26 ledger with {len(members)} linked accounts.",
                )
            )
        session.commit()
    print("  ✓ SQLite database refreshed cleanly with FIH26 data.")

    # ---------------------------------------------------------
    # Step 8: Train & Evaluate Graph Neural Networks (GNN)
    # ---------------------------------------------------------
    print("\n[Step 8/9] Training EdgeAwareGNN & GATv2Net on FIH26 Cross-Bank Graph...")
    from src.adapter.detection_adapter import DetectionAdapter
    from src.gnn.inference import GNNInferenceService
    DetectionAdapter._cached_data = None
    gnn_trainer = GNNTrainer()
    gnn_comparison = gnn_trainer.train_and_evaluate(epochs=35)
    gnn_svc = GNNInferenceService()
    gnn_svc.ensure_model()
    cache_payload = {
        "accounts": gnn_svc.predict_accounts(limit=250),
        "transactions": gnn_svc.predict_transactions(limit=250),
        "networks": gnn_svc.predict_networks(),
    }
    with open(config.MODELS_DIR / "gnn" / "predictions_cache.json", "w") as f:
        json.dump(cache_payload, f, indent=2)
    print(
        f"  ✓ GNN Trained | Nodes={gnn_comparison['total_nodes']} | Edges={gnn_comparison['total_edges']} | "
        f"EdgeAwareGNN F1={gnn_comparison['baseline_edge_aware_gnn'].get('f1_score', 0):.4f} | "
        f"GATv2 F1={gnn_comparison['experimental_gatv2'].get('f1_score', 0):.4f}"
    )

    # ---------------------------------------------------------
    # Step 9: Evaluation Report & PSI Protocol Summary
    # ---------------------------------------------------------
    print("\n[Step 9/9] Generating Final Real-Data Evaluation & PSI Reports...")
    psi_results = PSICoordinator().run_three_bank_psi(
        risk_scores_df=risk_scores_df,
        accounts_df=accounts_srv,
        threshold=trainer.optimal_threshold,
    )
    with open(config.REPORTS_DIR / "psi_results.json", "w") as f:
        json.dump(psi_results, f, indent=2)

    evaluator = SystemEvaluator()
    champ_test_metrics = comparison["models"].get(champ, {})
    profile_metrics = evaluator.evaluate_by_profile(risk_scores_df)
    comparative_results = evaluator.run_comparative_experiments(
        accounts_df=accounts_srv,
        transactions_df=transactions_srv,
        features_df=features_srv,
        risk_scores_df=risk_scores_df,
    )
    full_metrics = {
        "dataset": "RBIH_FIH26_REAL",
        "overall_performance": champ_test_metrics,
        "all_models_test_comparison": comparison["models"],
        "ring_level_detection": ring_eval,
        "profile_false_positive_analysis": profile_metrics,
        "comparative_experiments": comparative_results,
        "pipeline_execution_time_sec": round(time.time() - start_time, 2),
    }
    with open(config.REPORTS_DIR / "metrics.json", "w") as f:
        json.dump(full_metrics, f, indent=2)

    report_md = evaluator.generate_markdown_report(
        overall_metrics=champ_test_metrics,
        profile_metrics=profile_metrics,
        comparative_results=comparative_results,
        ring_metrics=ring_eval,
    )
    with open(config.REPORTS_DIR / "evaluation_report.md", "w") as f:
        f.write(report_md)

    print(f"\n✅ REAL FIH26 PIPELINE COMPLETED IN {time.time() - start_time:.2f}s")


if __name__ == "__main__":
    run_full_pipeline()
