# RINGTRACE AI - Model Comparison and Benchmarking Report
**Evaluation Split:** 834338 Train Samples (5258 mules) | 278059 Test Samples (1757 mules)
**Crown Champion Model:** `XGBoost`

## 1. Performance Comparison Matrix

| Algorithm | Accuracy | Precision | Recall | F1-Score | PR-AUC | ROC-AUC | FPR | Status |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Random Forest** | 0.9931 | 0.4339 | 0.3216 | **0.3694** | 0.2370 | 0.8842 | 0.0027 | Baseline |
| **XGBoost** | 0.9930 | 0.4378 | 0.3887 | **0.4118** | 0.2699 | 0.8956 | 0.0032 | 🏆 Champion |
| **Logistic Regression** | 0.9851 | 0.1421 | 0.2681 | **0.1857** | 0.0770 | 0.8537 | 0.0103 | Baseline |
| **Isolation Forest** | 0.8863 | 0.0140 | 0.2442 | **0.0264** | 0.0110 | 0.6314 | 0.1096 | Baseline |

## 2. Confusion Matrices

### Random Forest
- **True Negatives (Legitimate Correct):** 275,565
- **False Positives (False Alarms):** 737
- **False Negatives (Missed Mules):** 1,192
- **True Positives (Mules Detected):** 565

### XGBoost
- **True Negatives (Legitimate Correct):** 275,425
- **False Positives (False Alarms):** 877
- **False Negatives (Missed Mules):** 1,074
- **True Positives (Mules Detected):** 683

### Logistic Regression
- **True Negatives (Legitimate Correct):** 273,458
- **False Positives (False Alarms):** 2,844
- **False Negatives (Missed Mules):** 1,286
- **True Positives (Mules Detected):** 471

### Isolation Forest
- **True Negatives (Legitimate Correct):** 246,007
- **False Positives (False Alarms):** 30,295
- **False Negatives (Missed Mules):** 1,328
- **True Positives (Mules Detected):** 429
