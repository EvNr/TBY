# CX Training Simulator

Training simulator for new CX hires: Pay Later only, fictional data, for two regions: Saudi Arabia and General (the UAE).
Node + React + MUI. It replaces the trainee screen of the old PHP app and does not need PHP or MySQL.
It runs locally on a SQLite file, or on Vercel with Postgres.

## Run it

Needs Node 22.13 or newer.

```bash
npm install
npm start
```

Open http://localhost:5180 and sign in as admin.

- On first start the server creates an admin. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` first,
  or find a generated password in `data/first-admin-password.txt`. Changing the password deletes that file.
- Add trainees under **Trainees, Grant access**. Each one gets a username and an access code.
  They do not need an email address or a Tabby account.
- Turning a trainee's **Access** switch off signs them out on their next request.

## AI

Customers use Gemini first and Claude Haiku as the fallback, or Claude Haiku only with `AI_CUSTOMER_PROVIDER=anthropic`.
Grading uses Claude Opus 5.5 at medium effort.
Keys come from `simulator/.env` or the host's environment. Locally they can also come from `../.env`, where only those lines are read.

| Setting | Default | Meaning |
| --- | --- | --- |
| `AI_CUSTOMER_PROVIDER` | `gemini` | Which AI plays customers first. The other is the fallback |
| `AI_MODEL_GEMINI` | `gemini-flash-latest` | Gemini model for customers |
| `AI_MODEL_CUSTOMER` | `claude-haiku-5-5` | Claude model for customers |
| `AI_MODEL_GRADER` | `claude-opus-5-5` | Grades finished tickets, with server-side fallback on refusals |
| `AI_GRADER_EFFORT` | `medium` | Grader effort. `low` is cheaper, `high` is more careful |
| `AI_DAILY_BUDGET_USD` | `1.00` | Hard daily cap. AI calls stop when it is reached. Raise it for a real cohort |
| `AI_PROVIDER` | empty | `mock` gives canned replies with no API calls |
| `CUSTOMER_REPLY_DELAY_MS` | empty | Fixed reply delay for demos and tests. Empty means human timing |

The admin **AI usage** tab shows spend against the cap.

### How the customer stays real

- A chat customer replies on their own time: usually within 10 to 25 seconds, never more than about 45. Angry customers come back fastest. The typing indicator always shows first, for 3 to 15 seconds depending on the message length.
- The customer sees only what a real customer sees: their profile, saved cards, orders, payment plans and what happened to them. Never internal tags, merchant status or reasons.
- Every draft is checked before it is shown. A draft with a number that is not in the customer's facts or the agent's messages, a draft that steps out of character, or one in the wrong language is written again once, then replaced with a neutral line.

### How grading stays fair

- The grader first writes down what happened in the ticket: what the customer needed, what the trainee checked, said and did, the final resolution and the outcome. It then goes through the expected handling line by line, and only then gives verdicts.
- It judges what the trainee wrote and did, never their intent, and judges the ticket by its outcome, so a slip corrected later is coaching, not a failure. What the customer said or did is never held against the trainee.
- Every quote is checked against the record. A failure must rest on the trainee's own words, notes, actions or a clear gap. A critical failure needs an exact quote. Anything unsupported goes back to the grader once, and is changed to a pass if it is still unsupported.
- An area passes only when the trainee's own messages show it. A ticket where the trainee sent only test or placeholder text (for example "Test") fails all four areas, whatever the grader said.
- Accuracy weighs most: the four areas are 25 points each, and wrong or incomplete information caps the ticket at 50. Manual QA applies the same cap.

## How candidates work

- **Instructions first, in English or Arabic.** On first sign-in a candidate sees how the assessment runs: how many customers, the time
  limit, how many at once, the tools allowed and what a complete answer looks like. Guidance (instructions, tour, start and end screens)
  switches between English and Arabic. The CRM itself stays in English, like the real tool.
- **Untimed practice.** The candidate explores the CRM first. The guided tour runs on a sample ticket, then a practice customer arrives
  (up to 3, see `assessment` in `content/training-config.js`). Practice is never timed, graded, counted or shown to admins.
- **Start button.** Nothing is timed until the candidate presses "Start the assessment", which needs the tour to be finished. Practice
  closes, the clock starts, and the first customer arrives at once. The header then shows "Customer 2 of 5" and the time left, red in
  the last 5 minutes.
- **Time limit.** When the time runs out, every open ticket is submitted as it is, marked "Time ran out", and graded on what was done.
  No new customer arrives. This also happens when the candidate has closed the page: the admin pages trigger it.
- **Simplified view.** Candidates do not see the Ticket tab, the decorative chips and icons, or fields no case needs. Tickets open on
  Products. Admins see the full CRM and can preview the candidate view with `?view=candidate`.
- **Tickets arrive on their own, like a real queue.** Candidates cannot pick a ticket. A new customer arrives a random 45 to 240 seconds
  after the last one, never two together, one at a time unless the assessment allows more. A customer who arrives while the candidate
  is full is assigned 3 to 30 seconds after they finish a ticket. An optional hold (`holdWhileWaitingSec`, off by default) stops new
  tickets while a customer waits too long. Admins still take tickets by hand with the + button. Values are under `assignment` and
  `assessment` in `content/training-config.js`.
- **Assessments.** On the admin **Assessments** page, admins build a fixed list of tickets: for each, one scenario (or a few equivalent
  ones, so answers are harder to share), the language, channel and customer mood, plus the time limit, customers at once, and whether
  "Ask the Knowledge Hub" and handovers are allowed. Every candidate with the same assessment gets the same tickets in the same order.
  Where the admin left a choice ("Any", or several scenarios), it is settled once per candidate. An assessment cannot change once a
  candidate has started it; copy it instead. Assign one when granting access or on the Trainees page.
- **Regions.** Each candidate is granted access for one region: **Saudi Arabia** or **General (UAE)**. General is for every candidate
  outside Saudi Arabia (for example in Egypt or the UAE) and shows the UAE everywhere: the Knowledge Hub in English and Arabic,
  customers and their accounts (AED, UAE mobile numbers, Emirates ID, UAE cards and time), the customers' Emirati dialect, Helper
  results and the grading. A General candidate never sees anything Saudi, and a Saudi candidate never sees UAE content; the tests check
  this on everything each region renders. The region can be changed on the Trainees page until the candidate starts. Assessments
  belong to one region and only take that region's scenarios. Handovers stay within a region. Candidates and tickets from before
  regions existed are Saudi. Admins can switch region in the Knowledge Hub, the assessment editor and the Training values tab.
- **Ticket language.** Per candidate, admins choose English only, Arabic only, or mixed. English only and Arabic only apply to every
  ticket, also those an assessment sets. Mixed tickets are 70% English (`simulator.englishShare`).
- **Ticket limit.** Without an assessment, admins can set how many tickets a candidate receives in total (for example 10). Handovers
  count toward it. When all have been received the candidate sees that the assessment is complete. Empty means no limit besides the
  daily one.
- **Handovers.** Some resolved or closed refund and blocked-account tickets come back: the customer writes again a few minutes later,
  and the ticket opens for another active trainee (same cohort first) with the whole earlier chat, the internal notes, the account and a
  short summary of the earlier handling. Pending and Hold tickets never leave their trainee. The grader judges only what the new trainee
  did after the handover. Settings are under `handover` in `content/training-config.js`.
- **Guided tour.** The CRM tour runs before the assessment, in the candidate's guide language, and its first run cannot be skipped. Its
  steps open the Products, Events, Personal information and Details tabs. At the end the candidate can run it once more. On a later
  sign-in they are asked once whether to see it again, and then never. The Knowledge Hub has its own tour, and the article "How to Use
  the CRM" covers the same ground for later. Admins can preview a tour by adding `?tour=1` to the URL.
- **Ask the Knowledge Hub.** Off unless the candidate's assessment allows it (`assessment.defaults.kbAssistant` without one). Search and
  the articles are always available. It answers from the training articles only, with links to them, explains rules rather than solving
  the case, and never writes a reply for the customer. Each question is logged on the active ticket for the grader, up to 15 per ticket,
  and counted per candidate on the Trainees page.
- **Scores are for admins only.** A finished ticket leaves the candidate's screen. Evaluations and scores show only in the admin
  dashboard, under **Trainees** and **Tickets**, where a failed evaluation can also be retried.
- **Manual review.** The admin **Tickets** tab lists every ticket, live or finished. **Review** opens the full conversation, the
  investigation log and the evaluation. Admins pin comments to single messages or to the whole ticket. Comments are visible to
  admins only.
- **Grading calibration.** Under Review, **Manual QA**, an admin grades a finished ticket on the same quality form as the AI. The admin
  **Calibration** tab compares the two: the average gap, agreement per area, and where the AI was stricter or more lenient. Export the
  CSV after the first interviews and use the disagreements to tune the grader prompt in `server/grader.js`.
  The form itself is `content/quality-framework.js`, which follows the QA V2 form.
- **Customer-waiting timer.** The timer on a ticket tab shows only while the customer waits for a reply. It starts at the first
  unanswered customer message, keeps running through more customer messages, and disappears when the agent replies.
- **Automated messages (chat only).** When a chat ticket is assigned, the CRM greets the customer in the trainee's name and in the
  customer's language. If the trainee has not written within 3 minutes of assignment, it sends one "still working on your request"
  message, once per ticket. A handover gets no greeting, only that follow-up. Both count as agent replies for the timer, and the
  grader knows the trainee did not write them. Texts and timing are under `automation` in `content/training-config.js`.
- **Ticket links.** Every ticket has a unique id (a UUID), shown as its Object ID. The CRM link is `/ticket/<id>` and the review
  link is `/admin/ticket/<id>`, so a ticket can be shared between admins.

## Where things live

- `content/training-config.js`: every fee, day count, limit and SLA. All fictional. **The one file to edit.** `TRAINING` holds the
  Saudi values and shared settings; `GENERAL_OVERRIDES` holds what differs for General (UAE), such as no Pay in 4 service fee, AED
  extension fees and no extension of overdue installments.
- `content/regions.js`: what is fixed for each region: country, currency, phone and ID formats, cards, time zone, dialect, people,
  and the words each region must never show.
- `content/articles.js`: the training KB.
- `content/scenarios/`: customer scenarios, one file per KB article. `content/kit.js` builds their fictional accounts.
- `content/scenarios.js`: moods, reply timing, and how a customer is picked.
- `content/quality-framework.js`: the quality form the grader applies.
- `server/`: API, sign-in, AI calls, grading. `server/customer.js` writes and checks customer messages.
- `src/`: the CRM, KB and admin screens.

The KB, the AI customers and the grader all read the same config, so a changed value stays consistent everywhere.
Restart the server after editing `content/`.

## Tests

```bash
npm test
npm run test:postgres
```

Tests use the mock provider, so they spend nothing. The first run uses SQLite and the second an in-memory Postgres. They include a check that the KB and scenarios
do not mention out-of-scope products, other countries or internal tools.

## Deploy to Vercel

1. Import the GitHub repo in Vercel and set **Root Directory** to `simulator`. Leave the framework preset on **Other**.
   Vercel reads the build command, output folder and routes from `vercel.json`.
2. Add a Postgres database under **Storage** (Neon works) and connect it to the project. It sets `DATABASE_URL` for you.
   Tables are created on the first API request.
3. Add these environment variables:

| Variable | Value |
| --- | --- |
| `ADMIN_USERNAME` | The admin sign-in name |
| `ADMIN_PASSWORD` | Required, at least 10 characters. Without it no admin is created and nobody can sign in. Change it after first sign-in |
| `ANTHROPIC_API_KEY` | For grading, and for customers with `AI_CUSTOMER_PROVIDER=anthropic` |
| `AI_CUSTOMER_PROVIDER` | `anthropic` to use Claude Haiku for customers |
| `GEMINI_API_KEY` | For customers. `GEMINI_API_KEY_2` and `_3` are optional extras |
| `AI_DAILY_BUDGET_USD` | Daily spend cap. The default of `1` covers only a handful of gradings, and new tickets stop too once it is reached. Use `10` or more for a cohort |
| `AI_PROVIDER` | Optional. `mock` gives a dry run with canned replies and no spend |

Use dedicated keys for this deployment.

4. Redeploy, because environment variables only apply to new deployments.
5. Open the site and sign in as admin. The **AI usage** tab shows the configured models and today's spend against the budget.
   Add a test trainee, sign in as them in a private window, and open a ticket. A customer reply is what proves the keys work.

Grading runs for up to 300 seconds (`vercel.json`). That needs Fluid compute, which new Vercel projects have on by default.

Without `DATABASE_URL`, every API request fails, because Vercel has no lasting disk. The function log then says `No database. Add Postgres under Storage in Vercel so DATABASE_URL is set, then redeploy.`
Deploy only the `simulator` folder. The repo root holds secrets, and reference screenshots with real customer data are ignored by git and must not be on a public server.
