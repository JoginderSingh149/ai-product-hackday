# InterviewMirror: PRD

**Status:** agreed by the product owner on 1 December 2026, before any building.
Items marked **[proposed]** were suggestions, accepted by the owner as part of this agreement. Section 7 stays open.

## 1. User, situation and problem

**User:** an early-career job applicant.

**Situation:** they have a recorded, one-way video interview (such as HireVue) in the next few days, or are applying generally and want to build the skill.

**Problem:** talking to a camera against a timer feels awkward. They ramble or freeze, struggle for examples, and don't know whether an answer was any good.

**Evidence:** the owner's own experience and that of other applicants. This suggests the problem is real. It does not show that this product solves it.

**Promises:** (A) know what to fix in each answer; (B) feel less awkward on camera.

**Why not a general chatbot?** It rehearses the real format (camera, timer, one take), gives feedback tied to the user's own words, lets them retry straight away, and keeps a history.

## 2. Main journey

1. Sign up or sign in.
2. See the default set of common interview questions. Job-role sets appear as "Coming soon".
3. Choose 1–10 questions (default 5). See the estimated time, up to 2.5 minutes each.
4. Read what is recorded, sent and saved, then agree. Check camera and microphone.
5. For each question: read it (optionally hear it), prepare for 30 seconds, then record for up to 2 minutes.
6. **[proposed]** Stop early and get feedback on completed answers.
7. After the last question, see the overall score, then feedback, read-only transcript and video replay for each answer.
8. Retry any answer and compare the attempts.
9. Return later to see past runs and their overall scores.

## 3. Feedback and scoring

Each answer gets a 1–5 score per row, with a short written reason.

| Area | Criterion | Basis |
|---|---|---|
| Content | Structure | Clear opening, logical order, conclusion; STAR where it fits |
| Content | Clarity | Specific, understandable, not repetitive |
| Content | Relevance | Answers the question, with suitable evidence |
| Delivery | Answer length | Measured against a stated range |
| Delivery | Pace | Words per minute, against a stated range |
| Delivery | Long pauses | Number and length |
| Delivery | Filler words | More fillers means a lower score |

- Each answer also gets one strength and one fix for each content criterion, quoting the transcript.
- **[proposed]** Scores follow a published description of what 1, 3 and 5 mean. Code calculates delivery scores; the AI judges only content.
- **[proposed]** Content is 70% of an answer's score and delivery 30%. A run's score averages its answers' first attempts. Retry scores appear beside them.
- **[proposed]** Delivery scoring can be switched off; the run score then uses content only.
- No scoring of face, eye contact, tone, pitch or volume. No prediction of being hired.

## 4. Smallest useful release

- Accounts; saved runs with an overall score, per-answer scores, feedback and transcripts
- One default set of 10 common questions
- Question as text, with optional read-aloud
- Camera and audio recording, timers, replay and retry
- Transcription and feedback as in section 3
- **[proposed]** Videos stay on the device and are lost when the session ends
- **[proposed]** Users can delete a run or their whole account

**Leave out:** realistic avatar, animated face (possible later), job-role sets (label only), custom questions, transcript editing, saved video, sharing, mobile-specific design, face and tone analysis.

## 5. Accessibility

**Included [proposed]:** keyboard and screen-reader use, visible focus, strong contrast, questions always as text, adjustable or switched-off timers, no meaning by colour alone, readable feedback without watching video.

**Known limits of decisions made:**
- **Camera required:** excludes people without a camera, or who cannot or prefer not to use one. There is no typed-answer route.
- **Transcripts cannot be corrected:** recognition errors, which are more likely for some accents and speech differences, flow straight into scores.
- **Scored pauses, pace and fillers:** may penalise people who stammer, are neurodivergent or speak a second language. The delivery off switch is the main mitigation.
- **[proposed]** A "This transcript looks wrong" button excludes that answer from the run score, without allowing edits.

## 6. AI and hosting direction

Aim: no running cost at demo scale. Search findings from December 2026; confirm on official pages before building.

| Need | Candidate | Concern |
|---|---|---|
| Transcription | Whisper in the browser | Download size and speed. Whisper tends to omit "um" and "uh" |
| Filler words | CrisperWhisper, or separate detection | Keeps fillers, but has a non-commercial licence. Browser use unproven |
| Content feedback | Groq free tier (text only) | Limits vary by model. Data terms need checking |
| Alternative feedback | Gemini API | Unpaid use may feed product improvement. Current terms reportedly require the paid service for apps offered to UK, EEA and Swiss users |
| Accounts and history | Supabase free plan | Reported 500 MB database; project pauses after a week without activity |

AI and account keys stay on a small server or function, never in this public repository. Only transcript text and the question go to the feedback AI. Development and demos use fictional answers.

## 7. Assumptions and open questions

1. Feedback will help people improve, and practice will reduce awkwardness. **B is not measured in this release, by owner decision.**
2. AI content scores are consistent enough to compare attempts.
3. Filler words can be detected well enough to score fairly. **Test this first.** If not, show no filler score rather than a misleading one.
4. Transcription is accurate enough without correction, including across accents.
5. A free tier can cover a 10-question run without hitting its limits.
6. The pace, length and pause ranges have no evidence behind them yet.
7. Finding good examples is part of the problem, but feedback only prompts for them; it does not coach.
8. Users will trust the product with account data and transcripts. Privacy duties need checking before real users join.
9. Unknown: number and availability of testers, their location, and the deadline.

## 8. Success test

**Owner's measure:** all questions are answered, with overall positive feedback.

**[proposed] interpretation**, because the AI's own scores cannot prove the product works:
- Five early-career applicants each try one run **[availability unknown]**.
- **Completion:** every tester answers every question they chose, without help.
- **Positive feedback:** at least 4 of 5 rate "Was this useful?" 4 or 5 out of 5, and say what they would change in an answer.

**Before testers, using fictional answers:**
- Score 10 answers three times each: every content score within 1 point of its repeats.
- Clearly strong answers outscore clearly weak or off-topic ones.
- Every quote appears in the transcript.
- Count fillers by hand in 10 scripted recordings: detected count within 2 for at least 8.
- Complete the journey by keyboard, with a screen reader where possible.

If these checks fail, change or remove that score before inviting testers.
