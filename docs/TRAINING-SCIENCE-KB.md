# TGym Training Science Knowledge Base

This document synthesizes the evidence-based resistance-training principles guiding TGym's progression, volume landmarks, Top-Set / Back-off mechanics, deloading, and return-to-training (re-acclimation) engine.

> The full local binary library (PDFs & Excel workbooks) resides in `docs/training-library/` and is excluded from version control via `.gitignore`.

## Local Reference Sources

1. **Brad Schoenfeld** — *Science and Development of Muscle Hypertrophy*
2. **Eric Helms, Andrea Valdez & Andy Morgan** — *The Muscle and Strength Training Pyramid: Training (v2.0)*
3. **Steven J. Fleck & William J. Kraemer** — *Designing Resistance Training Programs*
4. **W. Larry Kenney, Jack H. Wilmore & David L. Costill** — *Physiology of Sport and Exercise*
5. **The Complete Guide to Strength Training** & **Programa Fuerza/Hipertrofia Upper/Lower**
6. **Curated local templates**: `Ejercicios x Musculos.xlsx`, `Guia_Entrenamiento_Upper_Lower_Ciencia.xlsx`, `Plantilla.xlsx`
7. Complementary frameworks: Renaissance Periodization (RP) MEV/MAV/MRV landmarks and stretch-biased / full-ROM exercise selection.

---

## 1. Weekly Volume Landmarks (Effective Sets per Muscle Group)

Used for progress analytics, imbalance detection, and weekly volume evaluation (ranges represent **MEV / MAV / MRV** in hard working sets per week):

| Muscle Group | MEV | MAV | MRV |
| :--- | :---: | :---: | :---: |
| Chest (*Pecho*) | 8 | 12–18 | 22 |
| Back — Width (*Espalda ancho / Lats*) | 10 | 14–22 | 25 |
| Back — Thickness (*Espalda grosor / Mid-back*) | 6 | 10–16 | 20 |
| Lateral Delts (*Delt lateral*) | 8 | 12–20 | 26 |
| Rear Delts (*Delt posterior*) | 8 | 12–20 | 26 |
| Biceps (*Bíceps*) | 6 | 10–16 | 20 |
| Triceps (*Tríceps*) | 6 | 10–16 | 20 |
| Forearms (*Antebrazo*) | 4 | 6–12 | 16 |
| Quads (*Cuádriceps*) | 8 | 12–18 | 20 |
| Hamstrings (*Isquiotibiales*) | 6 | 10–16 | 16 |
| Glutes (*Glúteos*) | 4 | 8–14 | 16 |
| Calves (*Gemelos*) | 8 | 12–18 | 22 |
| Core | — | 8–16 | 20 |

**Interpretation Guidelines:**
- **Beginners** progress efficiently near **MEV** with linear progression.
- **Intermediates** perform best in the lower-to-mid **MAV** range with double progression on accessories and structured progression on compounds.
- **Advanced** lifters accumulate across **MAV** toward **MRV** before scheduling a deload.
- **Minimum frequency**: train each major muscle group at least 2×/week when schedule allows.

---

## 2. Detraining & Return-to-Training (Re-acclimation) Physiology

### Key Mechanisms During a Layoff
1. **Short breaks (< 10 days)**: negligible structural or neural loss; often acts as an unplanned recovery or supercompensation period. Normal routine resumes directly.
2. **Repeated Bout Effect (RBE) decay**: even after 10–21 days without eccentric loading, cellular protection against exercise-induced muscle damage (EIMD) diminishes. Resuming at full previous volume and failure proximity triggers severe DOMS, excess systemic fatigue, and impaired subsequent sessions.
3. **Neural vs. structural timeline**:
   - **10–13 days**: minimal muscle cross-sectional loss; minor motor-pattern/readiness dip and early RBE attenuation.
   - **14–27 days**: glycogen/sarcoplasmic water decreases and neural drive drops modestly; true contractile hypertrophy loss remains small.
   - **28–55+ days**: noticeable detraining of work capacity, connective-tissue tolerance, and technical efficiency; however, retained **myonuclei ("muscle memory")** enable markedly faster regain once progressive stimulus restarts.

### TGym Consent-First Ramp-In Protocol
TGym **never silently alters saved routines**. When `daysSinceLastWorkout >= 10`, TGym prompts the user before training with a customizable session-only ramp-in:

| Layoff Duration | Tier | Ramp Duration | Volume (Sets) | Load | Reps | Target RIR | Intensifiers |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: |
| **10–13 days** | Short | 1 week | −1 working set (≥3 sets; min 2 or 1 Top + 1 Back-off) | 90% | −1 rep | 3 RIR | Disabled |
| **14–27 days** | Moderate | 1 week | ~65% working sets (preserving Top + Back-off) | 85% | −2 reps | 3 RIR | Disabled |
| **28–55 days** | Extended | 2 weeks | W1: 50% · W2: −1 set | W1: 75% · W2: 88% | W1: −2 · W2: −1 | W1: 4 · W2: 2.5 | Disabled |
| **56+ days** | Long | 2 weeks | W1: 50% · W2: −1 set | W1: 70% · W2: 85% | W1: −2 · W2: −1 | W1: 4 · W2: 3 | Disabled |

**Safety & Integrity Rules:**
- **Consent first**: the user chooses **Apply ramp-in** (optionally customizing sets, load %, rep delta, and duration) or **Keep normal routine**.
- **Saved routines stay intact**: adjustments apply only to generated session prescriptions during the active ramp-in window.
- **No false stalls or deload resets**: sessions tagged with `returnRamp` are excluded from progression stall counts, matching the deload invariant.
- **No premature weight-increase prompts**: load-increase confirmation dialogs are suppressed while a return-to-training ramp-in is active.

---

## 3. Top-Set + Back-Off Mechanics & Progression

- **Purpose**: the **Top Set** drives high-tension mechanical overload (typically lower reps, RPE 7–9 / RIR 1–3). **Back-off Sets** accumulate quality hypertrophy volume at reduced load (typically −10%, snapped to the exercise's loadable increment) with lower fatigue cost and optional +2 rep targets.
- **Bidirectional load coupling**: updating the Top Set weight **up or down** immediately recalculates every pending Back-off set in the same group (never altering already-completed sets).
- **Strict reduction guard**: when Top Set load ≥ loading step, calculated Back-off load is guaranteed strictly lower than Top Set load (avoiding rounding artifacts that collapse Back-off onto Top).
- **Honest next-session seeding**: confirming the session working weight records the actual weight worked that day (allowing intentional reductions/autoreguation to carry forward), while all-time PR history remains permanently intact.
- **RIR/RPE & Intensity Guidelines**:
  - **Max Strength**: 1–5 reps · RPE 7–9 · 3–5 min rest
  - **Strength + Hypertrophy**: 4–8 reps · RPE 7–9 · 2–3 min rest
  - **Hypertrophy**: 6–15 reps · RPE 7–10 · 90 s–2 min rest
  - **Isolation**: 10–20 reps · RPE 8–10 · 60–90 s rest
- **Deloads**: temporary reduction in volume, load, and effort (and omission of intensifiers) when accumulated fatigue or planned mesocycle length calls for recovery.

---

## 4. Session Exercise Ordering

1. Priority compound movements (with progressive warm-up ramp, Top Set + Back-off when prescribed)
2. Secondary compound movements
3. Isolation movements (higher → lower neural demand)
4. Small/support muscles (calves, forearms, core, rear delts, traps, glute medius)
5. Cardio/conditioning at the end
