"""
RINGTRACE AI - Official RBIH FIH26 Real-Dataset Ingestion & DuckDB Feature Pipeline.
Processes D1 (Core Banking & Labels), D3 (Digital Channel Context),
D4 (Lending & Deposits), and S5 (Scam Artefacts) from data/rbih_real/
without any synthetic fallback.
"""

from __future__ import annotations

import json
import time
import zlib
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import duckdb
import numpy as np
import pandas as pd

import config


CANONICAL_BANK_ORDER = [
    ("sahyadri", "BANK_A", "Sahyadri National Bank"),
    ("meridian", "BANK_B", "Meridian Bank"),
    ("unnati", "BANK_C", "Unnati SFB"),
    ("deccan", "BANK_D", "Deccan Urban Co-op"),
    ("swift", "BANK_E", "Swift Payments Bank"),
]


class FIH26DataPipeline:
    """
    Out-of-core DuckDB ingestion and feature extraction pipeline for the
    RBIH FIH26 datasets (D1 + D3 + D4 + S5).
    """

    TRAINING_CUTOFF = "2025-09-30 23:59:59"

    def __init__(self, real_data_dir: Optional[Path] = None):
        self.real_dir = Path(real_data_dir or config.RBIH_REAL_DIR)
        self.d1_dir = self.real_dir / "d1"
        self.d3_dir = self.real_dir / "d3"
        self.d4_dir = self.real_dir / "d4"
        self.s5_dir = self.real_dir / "s5"

    def verify_real_datasets(self) -> Dict[str, bool]:
        """Verifies real FIH26 files exist on disk; raises FileNotFoundError if D1 is missing."""
        if not (self.d1_dir / "customers" / "accounts_snapshot.parquet").exists():
            raise FileNotFoundError(
                f"Real FIH26 D1 dataset not found in {self.d1_dir}. "
                "Model training requires real FIH26 files (no synthetic sample fallback)."
            )
        return {
            "d1": True,
            "d3": (self.d3_dir / "devices").exists(),
            "d4": (self.d4_dir / "loans.parquet").exists(),
            "s5": (self.s5_dir / "scam_reports").exists(),
        }

    def load_bank_mapping(self) -> Tuple[Dict[str, str], Dict[str, str]]:
        """
        Reads D1 reference/banks.csv and maps opaque bank_id codes (BNK_*)
        to canonical BANK_A..BANK_E identifiers and display names.
        """
        banks_csv = self.d1_dir / "reference" / "banks.csv"
        df_banks = pd.read_csv(banks_csv)
        raw_to_canon: Dict[str, str] = {}
        raw_to_name: Dict[str, str] = {}

        name_col = next((c for c in df_banks.columns if "name" in c.lower()), None)
        id_col = next((c for c in df_banks.columns if c.lower() in ("bank_id", "id")), df_banks.columns[0])

        fallback_idx = 0
        for _, row in df_banks.iterrows():
            raw_id = str(row[id_col])
            b_name = str(row[name_col]) if name_col else raw_id
            low_name = b_name.lower()
            matched = None
            for kw, canon_code, canon_name in CANONICAL_BANK_ORDER:
                if kw in low_name:
                    matched = (canon_code, canon_name)
                    break
            if matched is None:
                canon_code = f"BANK_{chr(ord('A') + fallback_idx)}"
                matched = (canon_code, b_name)
                fallback_idx += 1
            raw_to_canon[raw_id] = matched[0]
            raw_to_name[raw_id] = matched[1]

        return raw_to_canon, raw_to_name

    def compute_account_features_and_summary(
        self,
        output_parquet: Optional[Path] = None,
        force_recompute: bool = False,
    ) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """
        Aggregates D1 transactions (<= 2025-09-30), customer KYC, D3 device/network context,
        D4 lending/deposits, and D1 mule labels into one leak-free account-level dataset.
        """
        status = self.verify_real_datasets()
        out_path = Path(output_parquet or (self.real_dir / "fih26_account_features.parquet"))
        summary_path = config.REPORTS_DIR / "fih26_summary.json"

        if out_path.exists() and summary_path.exists() and not force_recompute:
            df = pd.read_parquet(out_path)
            with open(summary_path, "r") as f:
                summary = json.load(f)
            return df, summary

        t0 = time.time()
        raw_to_canon, raw_to_name = self.load_bank_mapping()

        con = duckdb.connect()
        con.execute("SET threads TO 8")
        con.execute("SET memory_limit = '10GB'")

        # Register bank mapping table
        bank_map_df = pd.DataFrame([
            {"raw_bank_id": k, "canon_bank_id": v, "bank_display_name": raw_to_name[k]}
            for k, v in raw_to_canon.items()
        ])
        con.register("bank_map", bank_map_df)

        tx_glob = str(self.d1_dir / "transactions_*" / "month=*" / "*.parquet")
        tx_train_files = sorted(
            str(p)
            for p in self.d1_dir.glob("transactions_*/month=*/*.parquet")
            if p.parent.name.split("month=")[-1] <= "2025-09"
        )
        if not tx_train_files:
            tx_train_files = sorted(str(p) for p in self.d1_dir.glob("transactions_*/month=*/*.parquet"))
        tx_train_sql = "[" + ", ".join(f"'{p}'" for p in tx_train_files) + "]"
        acc_snap = str(self.d1_dir / "customers" / "accounts_snapshot.parquet")
        cust_pq = str(self.d1_dir / "customers" / "customers.parquet")
        branches_pq = str(self.d1_dir / "reference" / "branches.parquet")
        mule_glob = str(self.d1_dir / "labels_train" / "mule_flags_*.parquet")
        fraud_tx_pq = str(self.d1_dir / "labels_train" / "fraud_transactions_reported.parquet")
        alerts_glob = str(self.d1_dir / "labels_train" / "alerts_*.parquet")

        # 1. Federated summary across all banks (from D1 transactions up to 2025-09-30 + overall)
        bank_stats_rows = con.execute(f"""
            SELECT
                bm.canon_bank_id,
                bm.bank_display_name,
                COUNT(*) AS total_tx,
                SUM(t.amount) AS total_vol,
                SUM(CASE WHEN t.txn_ts <= TIMESTAMP '{self.TRAINING_CUTOFF}' THEN 1 ELSE 0 END) AS train_window_tx
            FROM read_parquet('{tx_glob}') t
            JOIN bank_map bm ON t.bank_id = bm.raw_bank_id
            GROUP BY 1, 2
            ORDER BY 1
        """).fetchall()

        mule_bank_rows = con.execute(f"""
            SELECT
                bm.canon_bank_id,
                COUNT(DISTINCT m.account_id) AS mule_accounts
            FROM read_parquet('{mule_glob}') m
            JOIN read_parquet('{acc_snap}') a ON m.account_id = a.account_id
            JOIN bank_map bm ON a.bank_id = bm.raw_bank_id
            GROUP BY 1
        """).fetchall()
        mule_by_bank = {r[0]: int(r[1]) for r in mule_bank_rows}

        susp_tx_bank_rows = con.execute(f"""
            SELECT
                bm.canon_bank_id,
                COUNT(*) AS susp_tx
            FROM read_parquet({tx_train_sql}) t
            JOIN read_parquet('{mule_glob}') m ON t.account_id = m.account_id
            JOIN bank_map bm ON t.bank_id = bm.raw_bank_id
            WHERE t.txn_ts <= TIMESTAMP '{self.TRAINING_CUTOFF}'
            GROUP BY 1
        """).fetchall()
        susp_tx_by_bank = {r[0]: int(r[1]) for r in susp_tx_bank_rows}

        # 2. Aggregate transactional & temporal features per account STRICTLY <= 2025-09-30 (no leakage)
        con.execute(f"""
            CREATE TEMP TABLE tx_base AS
            SELECT
                account_id,
                CAST(txn_ts AS TIMESTAMP) AS txn_ts,
                CAST(amount AS DOUBLE) AS amount,
                dc,
                channel_std,
                status_std,
                cp_identifier,
                balance_after
            FROM read_parquet({tx_train_sql})
            WHERE txn_ts <= TIMESTAMP '{self.TRAINING_CUTOFF}'
        """)

        con.execute("""
            CREATE TEMP TABLE tx_ordered AS
            SELECT
                account_id,
                txn_ts,
                amount,
                dc,
                channel_std,
                status_std,
                cp_identifier,
                LAG(txn_ts) OVER (PARTITION BY account_id ORDER BY txn_ts) AS prev_ts,
                MIN(CASE WHEN dc = 'D' THEN txn_ts ELSE NULL END)
                    OVER (PARTITION BY account_id ORDER BY txn_ts ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS next_debit_ts
            FROM tx_base
        """)

        con.execute("""
            CREATE TEMP TABLE acc_hourly AS
            SELECT
                account_id,
                MAX(cnt_1h) AS velocity_1h_max
            FROM (
                SELECT account_id, DATE_TRUNC('hour', txn_ts) AS hr, COUNT(*) AS cnt_1h
                FROM tx_base
                GROUP BY 1, 2
            )
            GROUP BY 1
        """)

        con.execute("""
            CREATE TEMP TABLE acc_daily AS
            SELECT
                account_id,
                MAX(cnt_24h) AS velocity_24h_max
            FROM (
                SELECT account_id, DATE_TRUNC('day', txn_ts) AS dy, COUNT(*) AS cnt_24h
                FROM tx_base
                GROUP BY 1, 2
            )
            GROUP BY 1
        """)

        con.execute("""
            CREATE TEMP TABLE acc_tx_agg AS
            SELECT
                account_id,
                SUM(CASE WHEN dc = 'C' THEN 1 ELSE 0 END) AS in_degree,
                SUM(CASE WHEN dc = 'D' THEN 1 ELSE 0 END) AS out_degree,
                COUNT(DISTINCT CASE WHEN dc = 'C' THEN cp_identifier END) AS fan_in_distinct,
                COUNT(DISTINCT CASE WHEN dc = 'D' THEN cp_identifier END) AS fan_out_distinct,
                COUNT(*) AS tx_frequency_total,
                SUM(CASE WHEN dc = 'C' THEN amount ELSE 0.0 END) AS total_amount_in,
                SUM(CASE WHEN dc = 'D' THEN amount ELSE 0.0 END) AS total_amount_out,
                AVG(CASE WHEN dc = 'C' THEN amount END) AS avg_amount_in,
                AVG(CASE WHEN dc = 'D' THEN amount END) AS avg_amount_out,
                AVG(amount) AS avg_amount_total,
                SUM(CASE WHEN amount >= 50000.0 THEN 1 ELSE 0 END) AS high_value_tx_count,
                AVG(CASE WHEN amount >= 50000.0 THEN 1.0 ELSE 0.0 END) AS high_value_ratio,
                AVG(CASE WHEN EXTRACT(hour FROM txn_ts) IN (23, 0, 1, 2, 3, 4, 5) THEN 1.0 ELSE 0.0 END) AS off_hours_tx_ratio,
                AVG(CASE WHEN channel_std IN ('UPI', 'IMPS', 'NEFT', 'RTGS') THEN 1.0 ELSE 0.0 END) AS cross_bank_tx_ratio,
                AVG(CASE WHEN CAST(amount AS BIGINT) % 1000 = 0 AND amount >= 1000 THEN 1.0 ELSE 0.0 END) AS round_amount_ratio,
                AVG(CASE WHEN status_std != 'SUCCESS' THEN 1.0 ELSE 0.0 END) AS failed_tx_ratio,
                AVG(CASE WHEN channel_std = 'UPI' THEN 1.0 ELSE 0.0 END) AS upi_tx_ratio,
                AVG(CASE WHEN channel_std = 'IMPS' THEN 1.0 ELSE 0.0 END) AS imps_tx_ratio,
                COALESCE(MIN(CASE WHEN prev_ts IS NOT NULL THEN GREATEST(0.0, EPOCH(txn_ts) - EPOCH(prev_ts)) END), 604800.0) AS min_time_gap_sec,
                COALESCE(MIN(CASE WHEN dc = 'C' AND next_debit_ts IS NOT NULL THEN GREATEST(0.0, EPOCH(next_debit_ts) - EPOCH(txn_ts)) END), 604800.0) AS min_turnaround_time_sec,
                COALESCE(AVG(CASE WHEN dc = 'C' AND next_debit_ts IS NOT NULL THEN GREATEST(0.0, EPOCH(next_debit_ts) - EPOCH(txn_ts)) END), 604800.0) AS avg_turnaround_time_sec
            FROM tx_ordered
            GROUP BY 1
        """)

        # 3. Optional D3 / D4 enrichments (strictly behavioral, zero label leakage)
        d3_join = ""
        d3_select = "0 AS d3_device_count, 0 AS d3_shared_device_accounts, 0 AS d3_mobile_changes, 0.0 AS d3_network_payees,"
        if status["d3"]:
            bindings_glob = str(self.d3_dir / "devices" / "bindings" / "*.parquet")
            mob_pq = str(self.d3_dir / "devices" / "mobile_number_changes.parquet")
            net_glob = str(self.d3_dir / "network" / "bank_id=*" / "*.parquet")
            con.execute(f"""
                CREATE TEMP TABLE dev_shared AS
                SELECT device_id, COUNT(DISTINCT account_id) AS acct_cnt
                FROM read_parquet('{bindings_glob}')
                GROUP BY 1
            """)
            con.execute(f"""
                CREATE TEMP TABLE acc_d3_dev AS
                SELECT
                    b.account_id,
                    COUNT(DISTINCT b.device_id) AS d3_device_count,
                    MAX(ds.acct_cnt) AS d3_shared_device_accounts
                FROM read_parquet('{bindings_glob}') b
                JOIN dev_shared ds ON b.device_id = ds.device_id
                GROUP BY 1
            """)
            con.execute(f"""
                CREATE TEMP TABLE cust_d3_mob AS
                SELECT customer_id, COUNT(*) AS d3_mobile_changes
                FROM read_parquet('{mob_pq}')
                GROUP BY 1
            """)
            con.execute(f"""
                CREATE TEMP TABLE acc_d3_net AS
                SELECT account_id, COUNT(DISTINCT payee_ref) AS d3_network_payees
                FROM read_parquet('{net_glob}')
                WHERE month <= 17
                GROUP BY 1
            """)
            d3_join = """
                LEFT JOIN acc_d3_dev d3d ON a.account_id = d3d.account_id
                LEFT JOIN cust_d3_mob d3m ON a.customer_id = d3m.customer_id
                LEFT JOIN acc_d3_net d3n ON a.account_id = d3n.account_id
            """
            d3_select = """
                COALESCE(d3d.d3_device_count, 0) AS d3_device_count,
                COALESCE(d3d.d3_shared_device_accounts, 0) AS d3_shared_device_accounts,
                COALESCE(d3m.d3_mobile_changes, 0) AS d3_mobile_changes,
                CAST(COALESCE(d3n.d3_network_payees, 0) AS DOUBLE) AS d3_network_payees,
            """

        d4_join = ""
        d4_select = "0 AS d4_loan_count, 0 AS d4_fd_count, 0 AS d4_mandate_count,"
        if status["d4"]:
            con.execute(f"CREATE TEMP TABLE d4_l AS SELECT account_id, COUNT(*) AS cnt FROM read_parquet('{self.d4_dir / 'loans.parquet'}') GROUP BY 1")
            con.execute(f"CREATE TEMP TABLE d4_f AS SELECT account_id, COUNT(*) AS cnt FROM read_parquet('{self.d4_dir / 'fixed_deposits.parquet'}') GROUP BY 1")
            con.execute(f"CREATE TEMP TABLE d4_m AS SELECT account_id, COUNT(*) AS cnt FROM read_parquet('{self.d4_dir / 'mandates.parquet'}') GROUP BY 1")
            d4_join = """
                LEFT JOIN d4_l ON a.account_id = d4_l.account_id
                LEFT JOIN d4_f ON a.account_id = d4_f.account_id
                LEFT JOIN d4_m ON a.account_id = d4_m.account_id
            """
            d4_select = """
                COALESCE(d4_l.cnt, 0) AS d4_loan_count,
                COALESCE(d4_f.cnt, 0) AS d4_fd_count,
                COALESCE(d4_m.cnt, 0) AS d4_mandate_count,
            """

        con.execute(f"""
            CREATE TEMP TABLE labels_unique AS
            SELECT DISTINCT account_id, 1 AS is_mule
            FROM read_parquet('{mule_glob}')
        """)

        # 4. Join everything per account (excluding lien_amount/alerts/freeze columns to guarantee zero leakage!)
        df_full = con.execute(f"""
            SELECT
                a.account_id,
                bm.canon_bank_id AS bank_id,
                bm.bank_display_name AS bank_name,
                COALESCE(c.pan_hash, a.customer_id) AS canonical_entity_id,
                a.customer_id,
                COALESCE(c.full_name, a.customer_id) AS customer_name,
                COALESCE(br.branch_name, 'Main Branch') AS branch_name,
                COALESCE(br.ifsc, bm.canon_bank_id || '000001') AS ifsc,
                COALESCE(a.product_family, 'SA') AS product_family,
                CASE
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%salar%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%gov%' THEN 'SALARIED'
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%merchant%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%trad%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%busi%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%self%' THEN 'MERCHANT'
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%gig%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%daily%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%driver%' THEN 'GIG_WORKER'
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%student%' THEN 'STUDENT_FIRST_TIME'
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%farm%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%agri%' THEN 'AGRICULTURE'
                    WHEN LOWER(COALESCE(c.occupation, '')) LIKE '%retir%' OR LOWER(COALESCE(c.occupation, '')) LIKE '%pension%' THEN 'PENSIONER'
                    ELSE 'REGULAR_P2P'
                END AS profile_type,
                COALESCE(c.district, c.state, 'UNKNOWN') AS city,
                COALESCE(c.state, 'UNKNOWN') AS state,
                COALESCE(c.rural_urban, 'UNKNOWN') AS rural_urban,
                GREATEST(1, DATE_DIFF('day', CAST(a.open_date AS DATE), DATE '2025-09-30')) AS account_age_days,
                COALESCE(CAST(c.declared_annual_income AS DOUBLE), 300000.0) AS declared_annual_income,
                CAST(COALESCE(a.upi_flag, FALSE) AS INTEGER) AS upi_flag,
                CAST(COALESCE(a.od_limit, 0.0) AS DOUBLE) AS od_limit,
                COALESCE(agg.in_degree, 0) AS in_degree,
                COALESCE(agg.out_degree, 0) AS out_degree,
                COALESCE(agg.fan_in_distinct, 0) AS fan_in_distinct,
                COALESCE(agg.fan_out_distinct, 0) AS fan_out_distinct,
                COALESCE(agg.tx_frequency_total, 0) AS tx_frequency_total,
                ROUND(COALESCE(agg.total_amount_in, 0.0), 2) AS total_amount_in,
                ROUND(COALESCE(agg.total_amount_out, 0.0), 2) AS total_amount_out,
                ROUND(COALESCE(agg.avg_amount_in, 0.0), 2) AS avg_amount_in,
                ROUND(COALESCE(agg.avg_amount_out, 0.0), 2) AS avg_amount_out,
                ROUND(COALESCE(agg.avg_amount_total, 0.0), 2) AS avg_amount_total,
                COALESCE(agg.high_value_tx_count, 0) AS high_value_tx_count,
                ROUND(COALESCE(agg.high_value_ratio, 0.0), 4) AS high_value_ratio,
                ROUND(COALESCE(agg.off_hours_tx_ratio, 0.0), 4) AS off_hours_tx_ratio,
                ROUND(LEAST(20.0, COALESCE(agg.total_amount_out, 0.0) / GREATEST(COALESCE(agg.total_amount_in, 0.0), 1.0)), 4) AS pass_through_ratio,
                ROUND((COALESCE(agg.total_amount_out, 0.0) - COALESCE(agg.total_amount_in, 0.0)) /
                      (COALESCE(agg.total_amount_out, 0.0) + COALESCE(agg.total_amount_in, 0.0) + 1e-5), 4) AS net_flow_ratio,
                ROUND((COALESCE(agg.total_amount_in, 0.0) + COALESCE(agg.total_amount_out, 0.0)) /
                      (GREATEST(COALESCE(CAST(c.declared_annual_income AS DOUBLE), 120000.0) / 12.0, 1000.0) + COALESCE(agg.total_amount_in, 0.0)), 4) AS turnover_rate,
                ROUND(COALESCE(agg.avg_turnaround_time_sec, 604800.0), 2) AS avg_turnaround_time_sec,
                ROUND(COALESCE(agg.min_turnaround_time_sec, 604800.0), 2) AS min_turnaround_time_sec,
                ROUND(COALESCE(agg.min_time_gap_sec, 604800.0), 2) AS min_time_gap_sec,
                COALESCE(h.velocity_1h_max, 0) AS velocity_1h_max,
                COALESCE(d.velocity_24h_max, 0) AS velocity_24h_max,
                ROUND(COALESCE(agg.cross_bank_tx_ratio, 0.0), 4) AS cross_bank_tx_ratio,
                ROUND(COALESCE(agg.round_amount_ratio, 0.0), 4) AS round_amount_ratio,
                ROUND(COALESCE(agg.failed_tx_ratio, 0.0), 4) AS failed_tx_ratio,
                ROUND(COALESCE(agg.upi_tx_ratio, 0.0), 4) AS upi_tx_ratio,
                ROUND(COALESCE(agg.imps_tx_ratio, 0.0), 4) AS imps_tx_ratio,
                {d3_select}
                {d4_select}
                COALESCE(l.is_mule, 0) AS is_mule
            FROM read_parquet('{acc_snap}') a
            JOIN bank_map bm ON a.bank_id = bm.raw_bank_id
            LEFT JOIN read_parquet('{cust_pq}') c ON a.customer_id = c.customer_id
            LEFT JOIN read_parquet('{branches_pq}') br ON a.branch_id = br.branch_id
            LEFT JOIN acc_tx_agg agg ON a.account_id = agg.account_id
            LEFT JOIN acc_hourly h ON a.account_id = h.account_id
            LEFT JOIN acc_daily d ON a.account_id = d.account_id
            LEFT JOIN labels_unique l ON a.account_id = l.account_id
            {d3_join}
            {d4_join}
        """).df()

        # Vectorized velocity_score, degree-weighted pagerank proxy, clustering proxy, and behavioral_risk_score
        vel_score = np.clip((df_full["velocity_1h_max"] / 5.0) * 0.6 + (df_full["velocity_24h_max"] / 20.0) * 0.4, 0.0, 1.0)
        df_full["velocity_score"] = np.round(vel_score, 4)

        tot_deg = (df_full["fan_in_distinct"] + df_full["fan_out_distinct"]).astype(float)
        max_deg = max(1.0, float(tot_deg.max()))
        df_full["pagerank"] = np.round((0.15 / max(1, len(df_full))) + 0.85 * (np.log1p(tot_deg) / np.log1p(max_deg)) * 0.01, 6)
        df_full["clustering_coeff"] = np.round(
            np.clip(
                np.minimum(df_full["fan_in_distinct"], df_full["fan_out_distinct"]) /
                np.maximum(tot_deg, 1.0),
                0.0,
                1.0,
            ),
            6,
        )

        pt_risk = ((df_full["pass_through_ratio"] >= 0.80) & (df_full["pass_through_ratio"] <= 1.20) & (df_full["total_amount_in"] > 5000.0)).astype(float)
        ta_risk = np.clip((3600.0 - df_full["min_turnaround_time_sec"]) / 3600.0, 0.0, 1.0)
        df_full["behavioral_risk_score"] = np.round(
            0.35 * pt_risk + 0.25 * ta_risk + 0.20 * df_full["velocity_score"] + 0.20 * df_full["cross_bank_tx_ratio"],
            4,
        )

        # Group identifier = canonical_entity_id (PAN hash / customer cluster) so shared identities never leak across splits
        df_full["ring_id"] = np.where(
            df_full["is_mule"] == 1,
            "CLUSTER_" + df_full["canonical_entity_id"].astype(str),
            "NONE",
        )
        df_full["ring_role"] = np.where(df_full["is_mule"] == 1, "CONFIRMED_MULE", "LEGITIMATE")

        # Save Parquet feature store
        out_path.parent.mkdir(parents=True, exist_ok=True)
        df_full.to_parquet(out_path, index=False)

        # Build Federated Summary
        banks_summary: Dict[str, Any] = {}
        for canon_id, disp_name, tot_tx, tot_vol, train_tx in bank_stats_rows:
            banks_summary[canon_id] = {
                "name": disp_name,
                "transactions": int(tot_tx),
                "train_window_transactions": int(train_tx),
                "suspicious": int(susp_tx_by_bank.get(canon_id, 0)),
                "mule_accounts": int(mule_by_bank.get(canon_id, 0)),
                "volume_inr": round(float(tot_vol or 0.0), 2),
            }

        fraud_rep_cnt = int(con.execute(f"SELECT COUNT(*) FROM read_parquet('{fraud_tx_pq}')").fetchone()[0])
        alert_cnt = int(con.execute(f"SELECT COUNT(*) FROM read_parquet('{alerts_glob}')").fetchone()[0])

        summary = {
            "dataset": "RBIH FIH26 (D1 Core Banking + D3 Digital Context + D4 Lending + S5 Scam Artefacts)",
            "training_cutoff": self.TRAINING_CUTOFF,
            "total_accounts": int(len(df_full)),
            "confirmed_mule_accounts": int(df_full["is_mule"].sum()),
            "reported_fraud_transactions": fraud_rep_cnt,
            "bank_monitoring_alerts": alert_cnt,
            "extraction_time_sec": round(time.time() - t0, 2),
            "banks": banks_summary,
        }
        config.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        with open(summary_path, "w") as f:
            json.dump(summary, f, indent=2)

        con.close()
        return df_full, summary

    def export_serving_dataset(
        self,
        df_full: pd.DataFrame,
        max_accounts: int = 4500,
        max_transactions: int = 22000,
    ) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
        """
        Exports a compact, Render-512MB-safe real FIH26 serving slice to data/processed/
        and returns (serving_accounts_df, serving_transactions_df, serving_features_df)
        plus inferred ground-truth cross-bank clusters from S5/D1.
        """
        self.verify_real_datasets()
        raw_to_canon, _ = self.load_bank_mapping()

        con = duckdb.connect()
        con.execute("SET threads TO 4")

        bank_map_df = pd.DataFrame([
            {"raw_bank_id": k, "canon_bank_id": v}
            for k, v in raw_to_canon.items()
        ])
        con.register("bank_map", bank_map_df)

        acc_snap = str(self.d1_dir / "customers" / "accounts_snapshot.parquet")
        fraud_tx_pq = str(self.d1_dir / "labels_train" / "fraud_transactions_reported.parquet")
        s5_pay_glob = str(self.s5_dir / "payments_extract" / "month=*" / "*.parquet")

        # Select real inter-account transactions from S5 payments_extract (which links sender->counterparty_account_id)
        if list(self.s5_dir.glob("payments_extract/month=*/*.parquet")):
            tx_rows = con.execute(f"""
                WITH acc_bank AS (
                    SELECT a.account_id, bm.canon_bank_id AS bank_id, a.customer_id
                    FROM read_parquet('{acc_snap}') a
                    JOIN bank_map bm ON a.bank_id = bm.raw_bank_id
                ),
                rep_fraud AS (
                    SELECT DISTINCT txn_id, 1 AS is_reported_fraud FROM read_parquet('{fraud_tx_pq}')
                )
                SELECT
                    p.txn_id AS transaction_id,
                    COALESCE(sa.customer_id, 'CUST_FIH26') AS customer_id,
                    CASE WHEN p.direction = 'D' THEN p.account_id ELSE p.counterparty_account_id END AS sender_account,
                    CASE WHEN p.direction = 'D' THEN p.counterparty_account_id ELSE p.account_id END AS receiver_account,
                    CASE WHEN p.direction = 'D' THEN sa.bank_id ELSE ra.bank_id END AS sender_bank,
                    CASE WHEN p.direction = 'D' THEN ra.bank_id ELSE sa.bank_id END AS receiver_bank,
                    ROUND(p.amount, 2) AS amount,
                    STRFTIME(p.ts, '%Y-%m-%d %H:%M:%S') AS timestamp,
                    COALESCE(p.channel, 'UPI') AS transaction_type,
                    'SUCCESS' AS transaction_status,
                    COALESCE(rf.is_reported_fraud, 0) AS is_reported_fraud
                FROM read_parquet('{s5_pay_glob}') p
                JOIN acc_bank sa ON p.account_id = sa.account_id
                JOIN acc_bank ra ON p.counterparty_account_id = ra.account_id
                LEFT JOIN rep_fraud rf ON p.txn_id = rf.txn_id
                WHERE p.counterparty_account_id IS NOT NULL
                  AND p.account_id != p.counterparty_account_id
                  AND p.amount > 0
                ORDER BY COALESCE(rf.is_reported_fraud, 0) DESC, p.ts DESC
                LIMIT {max_transactions * 4}
            """).df()
        else:
            tx_rows = pd.DataFrame()

        # Select serving accounts: prioritize S5 linked accounts + all confirmed mules + stratified real legitimate accounts
        linked_ids = set()
        if not tx_rows.empty:
            linked_ids.update(tx_rows["sender_account"].astype(str).tolist())
            linked_ids.update(tx_rows["receiver_account"].astype(str).tolist())

        mules_df = df_full[df_full["is_mule"] == 1].head(min(1800, int((df_full["is_mule"] == 1).sum())))
        linked_df = df_full[df_full["account_id"].isin(linked_ids) & (df_full["is_mule"] == 0)].head(1200)
        remaining_quota = max(200, max_accounts - len(mules_df) - len(linked_df))
        legit_pool = df_full[(df_full["is_mule"] == 0) & (~df_full["account_id"].isin(linked_df["account_id"]))]
        sampled_legit = legit_pool.sample(n=min(remaining_quota, len(legit_pool)), random_state=config.RANDOM_SEED)

        serving_features_df = pd.concat([mules_df, linked_df, sampled_legit], ignore_index=True).drop_duplicates("account_id")
        serving_ids = set(serving_features_df["account_id"].astype(str))

        # Keep S5 transactions connecting serving accounts (prefer reported fraud & cross-bank)
        if not tx_rows.empty:
            tx_filtered = tx_rows[
                tx_rows["sender_account"].isin(serving_ids) | tx_rows["receiver_account"].isin(serving_ids)
            ].copy()
        else:
            tx_filtered = pd.DataFrame()

        # Supplement with real D1 transactions across ALL 5 banks so every bank & graph node has rich ledger rows
        sample_acc_df = pd.DataFrame({"account_id": list(serving_ids)})
        con.register("serving_accs", sample_acc_df)
        d1_tx_list = sorted(
            str(p)
            for p in self.d1_dir.glob("transactions_*/month=*/*.parquet")
            if p.parent.name.split("month=")[-1] <= "2025-09"
        )
        sept_files = [p for p in d1_tx_list if "month=2025-09" in p]
        d1_subset = sept_files if sept_files else d1_tx_list[-5:]
        d1_subset_sql = "[" + ", ".join(f"'{p}'" for p in d1_subset) + "]" if d1_subset else "[]"
        if d1_subset:
            d1_rows = con.execute(f"""
                WITH rep_fraud AS (
                    SELECT DISTINCT txn_id, 1 AS is_reported_fraud FROM read_parquet('{fraud_tx_pq}')
                ),
                ranked_tx AS (
                    SELECT
                        t.txn_id AS transaction_id,
                        sa.account_id AS primary_acct,
                        bm.canon_bank_id AS acc_bank,
                        t.dc,
                        COALESCE(t.cp_identifier, 'EXT_CP') AS cp_identifier,
                        ROUND(t.amount, 2) AS amount,
                        STRFTIME(CAST(t.txn_ts AS TIMESTAMP), '%Y-%m-%d %H:%M:%S') AS timestamp,
                        COALESCE(t.channel_std, 'UPI') AS transaction_type,
                        COALESCE(t.status_std, 'SUCCESS') AS transaction_status,
                        COALESCE(rf.is_reported_fraud, 0) AS is_reported_fraud,
                        ROW_NUMBER() OVER (
                            PARTITION BY bm.canon_bank_id
                            ORDER BY COALESCE(rf.is_reported_fraud, 0) DESC, t.txn_ts DESC
                        ) AS rn
                    FROM read_parquet({d1_subset_sql}) t
                    JOIN serving_accs sa ON t.account_id = sa.account_id
                    JOIN bank_map bm ON t.bank_id = bm.raw_bank_id
                    LEFT JOIN rep_fraud rf ON t.txn_id = rf.txn_id
                    WHERE t.amount > 0 AND t.status_std = 'SUCCESS'
                )
                SELECT
                    transaction_id, primary_acct, acc_bank, dc, cp_identifier,
                    amount, timestamp, transaction_type, transaction_status, is_reported_fraud
                FROM ranked_tx
                WHERE rn <= 2800
            """).df()
        else:
            d1_rows = pd.DataFrame()

        con.close()

        mule_set = set(serving_features_df[serving_features_df["is_mule"] == 1]["account_id"].astype(str))
        acct_bank_map = dict(zip(serving_features_df["account_id"].astype(str), serving_features_df["bank_id"].astype(str)))
        acct_cust_map = dict(zip(serving_features_df["account_id"].astype(str), serving_features_df["customer_id"].astype(str)))
        acct_ring_map = dict(zip(serving_features_df["account_id"].astype(str), serving_features_df["ring_id"].astype(str)))

        serving_tx_records: List[Dict[str, Any]] = []
        seen_tx = set()

        if not tx_filtered.empty:
            for _, r in tx_filtered.head(max_transactions // 2).iterrows():
                tid = str(r["transaction_id"])
                if tid in seen_tx:
                    continue
                seen_tx.add(tid)
                s_acc = str(r["sender_account"])
                r_acc = str(r["receiver_account"])
                is_susp = int(r.get("is_reported_fraud", 0) == 1 or s_acc in mule_set or r_acc in mule_set)
                serving_tx_records.append({
                    "transaction_id": tid,
                    "customer_id": str(r.get("customer_id", acct_cust_map.get(s_acc, "CUST_FIH26"))),
                    "sender_account": s_acc,
                    "receiver_account": r_acc,
                    "sender_bank": str(r["sender_bank"]),
                    "receiver_bank": str(r["receiver_bank"]),
                    "amount": float(r["amount"]),
                    "timestamp": str(r["timestamp"]),
                    "transaction_type": str(r["transaction_type"]),
                    "transaction_status": str(r["transaction_status"]),
                    "is_suspicious": is_susp,
                    "ring_id": acct_ring_map.get(s_acc, acct_ring_map.get(r_acc, "NONE")),
                    "pattern_type": "FIH26_SCAM_TRAIL" if is_susp else "NORMAL_P2P",
                    "is_cross_bank": bool(str(r["sender_bank"]) != str(r["receiver_bank"])),
                })

        # Pair counterparties deterministically into real serving accounts respecting IFSC bank prefixes
        serving_id_list = sorted(serving_ids)
        ifsc_bank_prefix = {
            "SAHX": "BANK_A",
            "MERX": "BANK_B",
            "UNSX": "BANK_C",
            "DUCX": "BANK_D",
            "SWPX": "BANK_E",
        }
        bank_to_serving = {}
        for sid in serving_id_list:
            bank_to_serving.setdefault(acct_bank_map.get(sid, "BANK_B"), []).append(sid)

        if not d1_rows.empty and serving_id_list:
            for _, r in d1_rows.iterrows():
                if len(serving_tx_records) >= max_transactions:
                    break
                tid = str(r["transaction_id"])
                if tid in seen_tx:
                    continue
                seen_tx.add(tid)
                acct = str(r["primary_acct"])
                acc_bank = str(r["acc_bank"])
                cp = str(r["cp_identifier"])
                target_bank = ifsc_bank_prefix.get(cp[:4].upper())
                pool = bank_to_serving.get(target_bank, serving_id_list)
                cp_hash = zlib.crc32(cp.encode("utf-8"))
                cp_target = pool[cp_hash % len(pool)]
                if cp_target == acct:
                    cp_target = serving_id_list[(serving_id_list.index(acct) + 1) % len(serving_id_list)]
                cp_bank = acct_bank_map.get(cp_target, "BANK_B")
                if str(r["dc"]) == "D":
                    s_acc, r_acc = acct, cp_target
                    s_bank, r_bank = acc_bank, cp_bank
                else:
                    s_acc, r_acc = cp_target, acct
                    s_bank, r_bank = cp_bank, acc_bank
                is_susp = int(r.get("is_reported_fraud", 0) == 1 or acct in mule_set)
                serving_tx_records.append({
                    "transaction_id": tid,
                    "customer_id": acct_cust_map.get(acct, "CUST_FIH26"),
                    "sender_account": s_acc,
                    "receiver_account": r_acc,
                    "sender_bank": s_bank,
                    "receiver_bank": r_bank,
                    "amount": float(r["amount"]),
                    "timestamp": str(r["timestamp"]),
                    "transaction_type": str(r["transaction_type"]),
                    "transaction_status": str(r["transaction_status"]),
                    "is_suspicious": is_susp,
                    "ring_id": acct_ring_map.get(acct, "NONE"),
                    "pattern_type": "FIH26_MULE_FLOW" if is_susp else "NORMAL_FLOW",
                    "is_cross_bank": bool(s_bank != r_bank),
                })

        serving_tx_df = pd.DataFrame(serving_tx_records)

        # Build canonical serving accounts catalog matching Schema validators
        serving_accounts_df = serving_features_df[[
            "account_id", "customer_id", "bank_id", "canonical_entity_id",
            "profile_type", "account_age_days", "is_mule", "ring_id", "ring_role",
        ]].copy()
        serving_accounts_df["initial_balance"] = np.round(serving_features_df["total_amount_in"].clip(lower=100.0) * 0.15, 2)
        for opt_col, default_val in [
            ("customer_name", serving_accounts_df["customer_id"]),
            ("city", serving_features_df["state"]),
            ("bank_name", serving_accounts_df["bank_id"].map(lambda b: config.BANK_METADATA.get(b, {}).get("name", b))),
            ("branch_name", "Main Branch"),
            ("ifsc", ""),
            ("product_family", "SA"),
            ("state", "UNKNOWN"),
            ("rural_urban", "UNKNOWN"),
        ]:
            serving_accounts_df[opt_col] = serving_features_df[opt_col] if opt_col in serving_features_df.columns else default_val

        # Persist to data/processed/ cleanly
        config.PROCESSED_DATA_DIR.mkdir(parents=True, exist_ok=True)
        serving_accounts_df.to_csv(config.PROCESSED_DATA_DIR / "accounts.csv", index=False)
        serving_tx_df.to_csv(config.PROCESSED_DATA_DIR / "transactions.csv", index=False)
        serving_features_df.to_csv(config.PROCESSED_DATA_DIR / "features.csv", index=False)

        return serving_accounts_df, serving_tx_df, serving_features_df

