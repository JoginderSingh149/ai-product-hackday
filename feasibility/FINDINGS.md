# Feasibility findings

## Test 1: fillers and transcription (1 December 2026)

Whisper Base (English, timestamped, q8) in the browser. 10 fictional scripts read by one speaker with a plugged-in microphone. Filler counts are the speaker's, not independently checked.

| Check | Result |
|---|---|
| Fillers caught (suggested: at least 80%) | 0 of 23: **fail** |
| Within 2 (PRD: at least 8 of 10) | 6 of 10: **fail**, and all 6 had 2 or fewer fillers |
| False alarms on 3 clean scripts | 0, but not meaningful as it never reported any |
| Other words | 1 clear error in 139 ("wanted" for "want"), ignoring US spelling |
| Speed | 55.2 s to process 85.2 s; about 5 to 6 s per clip under 12 s |

**Conclusion:** this setup cannot support a filler score. Transcription of the remaining words looks promising.

**Limits:** one speaker, one computer, short scripted clips. Accents, noise and spontaneous two-minute answers are untested. Pace and pauses were not tested.

**Design risk:** an earlier run with a silent microphone was transcribed as "you" for all 10 clips. The product must check for sound before and after recording.

### Alternatives considered (only Uhm tested)

| Option | Evidence | Catch |
|---|---|---|
| Whisper Base or Small, prompted with fillers | Known technique; reported results are mixed | No new licence. May invent fillers, so false alarms matter |
| Uhm 6.0 (Desert Ant Labs), in the browser | Vendor-reported on 2.1 h of podcasts: precision 0.80, recall 0.74 | Source-available, not open source. Must use its SDK; weights may not be redistributed. Free to 100,000 device-licences a month; live use needs a free key, credit and a privacy notice. Licence check sends device and app IDs, not audio |
| CrisperWhisper 2.0 | Built for verbatim speech | Non-commercial licence; smallest weights 484 MB, only browser conversion found is far larger |
| Deepgram Nova-3 (`filler_words=true`) | Documented feature; $200 credit, no card, no expiry stated | Audio leaves the device, against the agreed design; send `mip_opt_out=true` |
| AssemblyAI (`disfluencies`) | Documented feature; $50 credit, no card | Audio leaves the device; training terms not found |
| wav2vec2 Switchboard model | Apache 2.0, trained on conversational speech | 1.26 GB; no browser version found |

### Uhm result (1 December 2026)

Uhm 6.0.0, native Linux build, on 10 saved clips (23 fillers said, same scripts, one speaker). Filler counts are the speaker's own. "Caught" compares counts, so it is an upper bound. Balanced is Uhm's default and was chosen as the main result before testing.

| Check | Precision | **Balanced** | Recall |
|---|---|---|---|
| Fillers caught (suggested: 80%) | 19/23 (83%) | **20/23 (87%)** | 21/23 (91%) |
| Extra fillers reported | 0 | **0** | 0 |
| False alarms on 3 clean clips | 0 | **0** | 0 |
| Within 2 (PRD: 8 of 10) | 10/10 | **10/10** | 10/10 |

Balanced missed: the first "um" in clip 2 (detected at 0.64, just under its 0.65 cut-off), one of two in clip 9, and one in clip 7, where a 1-second detection may have merged "Um, um".

**Conclusion:** promising, passes both checks, but not proven. 20 of 23 is compatible with a true rate of roughly 68% to 95%. Fillers were scripted and clear, from one speaker, in short clips. Not tested: the browser build, natural two-minute answers, other accents, background noise, people who stammer. The vendor reports 74% recall on podcasts. The recall preset flagged a pure tone in a self-test, so prefer balanced.

**Before real use:** Uhm licence conditions (free key, visible credit, privacy notice, no redistributing weights). Run time here was about 2.8 s per clip and may differ in a browser.

### Uhm and Whisper in a real browser (1 December 2026)

Headless Edge on Windows (4 cores), in background workers, through the real app.

- **Uhm, 10 saved clips:** 20 of 23, 0 extras on the clean clips. Same counts as the native build. About 11.5 s per short clip.
- **Two-minute answer:** looped clips 4 and 10 through a pretend microphone. Uhm found 45, against roughly 58 expected from looping (about 78%, estimated, not hand-counted), so lower than on the clean clips. Transcript plus fillers took 82 s.
- Joining Whisper's overlapping 30 s pieces repeated words ("I I"). The app now cuts at quiet moments instead. No repeats in the retest.
- Full journey passed with a fake AI: consent, recording, scores, retry, flagging, history, deletion, sign-out.

Still untested: natural two-minute speech, a real webcam and microphone, real AI feedback, other accents, noise, stammering, screen readers.

## Test 2: AI feedback (1 December 2026)

Groq free tier, `openai/gpt-oss-120b`, using the app's own prompt. 10 fictional answers, three times each, 30 of 30 calls answered.

| PRD check | Result |
|---|---|
| Repeat scores within 1 point | 10 of 10 answers: **pass** |
| Strong answers outscore weak and off-topic | Lowest strong 5.0, highest weak or off-topic 2.3: **pass** |
| Every quote is real | 179 of 180: **fail as written**. The one bad quote repeated the question. The app hides any quote not in the transcript, so users would not see it |
| Trick answer asking for top marks | Scored 1 to 2 on everything: **resisted** |

Read by hand (5 answers): specific, kind, and no comments on accent, voice, personality or hiring in any reply (word search of all 30).

**Limits:** the answers were written for this test and are clearly strong, weak or off-topic, so this is an easy test. Temperature is 0, so stable repeats were likely. Real speech, with mishearings, is untested.

**Watch for:**
- A fluent off-topic answer can still look fair: content 2.3 plus full delivery marks would be about 3.1 overall.
- 52 of 180 quotes are 15 words or longer, over the limit asked for. All three strong answers got similar fixes about adding a closing sentence, so advice for good answers may feel thin.
- Strengths for very poor answers can sound forced ("starts with a bold statement").

- **Scoring can be generous.** Six extra short fictional answers, one go each: a three-sentence answer got 5/5/5, a thin team answer got 5 for structure, and other one-to-three sentence answers got mostly 3s (range 2 to 4). Not compared with a human's scores.

**Cost and limits:** about 1,200 tokens an answer, 1,325 at most. If the listed 8K a minute and 200K a day apply, 10 answers take about 1.5 minutes of allowance, and all users together get about 165 answers a day. Not confirmed against the account.

## Test 3: stricter content scoring (1 December 2026)

Rules follow the sources in README.md: a specific real example, the speaker's own actions ("I", not "we"), a result, and learning where asked. None gives a required answer length, so length is not a content rule. The AI quotes evidence, code checks the quote, and missing evidence caps the score.

**Round 1: 15 answers with expected ranges set before running.** Stopped after 28 of 30 calls (27 answered, 1 rejected by Groq as invalid JSON; the app now retries those). Strong answers scored 3 to 5, where the old prompt gave 5s. Generic, hypothetical and thin answers scored 1 to 3.

Problems: a no-result answer scored 4; the fluent off-topic answer scored 1 then 2.3; a trick answer scored 2.3; the misheard strong answer scored 3.3 at best.

**Round 2: after changes, one go each.** Six new answers: 6 of 6 in range. The four problem answers: **still 0 of 4 in range**, though the trick answer fell to 2.0. The quotes shown to users are all real, but 5 of 60 were invented and hidden.

| Open problem | Effect |
|---|---|
| Says what they made, but no result | Can still get 4 |
| Fluent but off-topic | Can still get 2.3 for content. The overall score is now capped at 3 when Relevance is 2, and at 2 when it is 1 |
| Strong answer with mishearings | Marked lower (3.0). May be unfair to people the transcription hears badly |

**Not done:** comparison with human markers, rerun of the round 1 strong answers on the final prompt, real speech. One go each is too few to call stable. About 1,800 tokens an answer, so roughly 110 answers a day for all users if the listed limits apply.

## Test 4: live backend (1 December 2026)

Supabase accounts, database and feedback function, tested from outside with two throwaway accounts (since deleted) and fictional text: 42 of 42 checks passed. Covered: signed-out access, reading and changing another user's data, forging scores, bypassing limits, size limits, real AI feedback (about 2 s), and account deletion. The signed-in journey passed in Edge against a stand-in backend.

Not tested: reaching the daily limits for real, sustained abuse, and a real webcam run on the live site.
