# InterviewMirror

Practise one-way recorded video interviews. Answer common questions on camera against a timer, then see what to fix in each answer and try again. Built for a product hackday. All sample content is fictional or public.

**Live site:** https://jogindersingh149.github.io/ai-product-hackday/

| | Live site (GitHub Pages) | Run locally |
|---|---|---|
| Recording, timers, replay, retries, transcript | Yes | Yes |
| Length, pace and pause scores | Yes | Yes |
| AI feedback on structure, clarity and relevance | Yes, signed in (20 answers a day each, 100 in total) | Yes, with your own Groq key |
| Accounts and saved history | Yes (Supabase), or try it without an account | Yes |
| Filler-word score | Not yet: needs a licence key on a live site | Yes |

Use made-up answers. Scores can be wrong and do not predict whether you would be hired.

## Run the full version

Needs Node 24 or later.

1. `npm install --ignore-scripts`
2. Optional, for AI feedback: create `.env` containing `GROQ_API_KEY=your-key`. Git ignores it.
3. `npm start`, then open http://localhost:8770

Run the tests with `npm test`. Build the live site with `npm run build:pages`.

## Live site backend

`supabase/setup.sql` creates the tables and row rules. `npm run build:function` joins the app's scoring rules into `supabase/functions/feedback/index.ts`, which holds the Groq key as a Supabase secret named `GROQ_API_KEY`. Deploy it with "Verify JWT" off: the function checks sign-in itself. The project URL and publishable key in `app/public/cloud-config.js` are public by design.

## How content is scored

The AI must quote evidence from the answer (your own action, the result, a specific detail, what you learned). The app checks each quote is really there, and missing evidence limits the score. The rules draw on guidance from the [National Careers Service](https://nationalcareers.service.gov.uk/careers-advice/interview-advice/the-star-method), [University of Reading](https://www.reading.ac.uk/essentials/Careers/Applications-and-interviews/STAR-technique), [University of Glasgow](https://www.gla.ac.uk/myglasgow/careers/career-development/applying-for-jobs/star), [Prospects](https://www.prospects.ac.uk/careers-advice/interview-tips/competency-based-interviews) and [COPFS](https://www.copfs.gov.uk/about-copfs/careers/how-your-application-is-assessed-success-profiles). The 1-5 wording and limits are ours, and have not been checked against human markers.

See [PRD.md](PRD.md) and [feasibility/FINDINGS.md](feasibility/FINDINGS.md) for decisions, evidence and known limits. Filler detection uses Uhm by [Desert Ant Labs](https://desertant.com/) under its own licence. Uhm is not included in this repository.
