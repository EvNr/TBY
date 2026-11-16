# CX Training Simulator

Training simulator for new CX hires: Pay Later only, Saudi Arabia only, fictional data.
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

Customers use Gemini first and Claude Haiku as the fallback. Grading uses Claude Opus 5.5 at medium effort.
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

- A chat customer replies on their own time: sometimes within seconds, sometimes after a few minutes, never more than 5. Angry customers come back fast, calm ones take longer. The typing indicator shows only while they type, for as long as the message would take to type.
- The customer sees only what a real customer sees: their profile, saved cards, orders, payment plans and what happened to them. Never internal tags, merchant status or reasons.
- Every draft is checked before it is shown. A draft with a number that is not in the customer's facts or the agent's messages, a draft that steps out of character, or one in the wrong language is written again once, then replaced with a neutral line.

### How grading stays fair

- The grader first writes down what happened in the ticket: what the customer needed, what the trainee checked, said and did, the final resolution and the outcome. It then goes through the expected handling line by line, and only then gives verdicts.
- It judges what the trainee wrote and did, never their intent, and judges the ticket by its outcome, so a slip corrected later is coaching, not a failure. What the customer said or did is never held against the trainee.
- Every quote is checked against the record. A failure must rest on the trainee's own words, notes, actions or a clear gap. A critical failure needs an exact quote. Anything unsupported goes back to the grader once, and is changed to a pass if it is still unsupported.

## How trainees work

- **Tickets arrive on their own, like a real queue.** Trainees cannot pick a ticket. A new customer arrives a random 45 to 240 seconds
  after the last one, whatever the trainee's scores, up to 3 open at once, never two together. A customer who arrives while the trainee
  is full is assigned 3 to 30 seconds after the trainee finishes a ticket. An optional hold (`holdWhileWaitingSec`, off by default)
  stops new tickets while a customer waits too long. Admins still take tickets by hand with the + button. All values are under
  `assignment` in `content/training-config.js`.
- **Ticket limit.** Admins set how many tickets each trainee receives in total, when granting access or later on the Trainees page
  (for example 10). Handovers count toward it. When all have been received the trainee sees "All your tickets are done". Empty means
  no limit besides the daily one.
- **Handovers.** Some resolved or closed refund and blocked-account tickets come back: the customer writes again a few minutes later,
  and the ticket opens for another active trainee (same cohort first) with the whole earlier chat, the internal notes, the account and a
  short summary of the earlier handling. Pending and Hold tickets never leave their trainee. The grader judges only what the new trainee
  did after the handover. Settings are under `handover` in `content/training-config.js`.
- **Guided tour.** The CRM tour runs before handling begins: no ticket arrives until it is finished or skipped, and a practice ticket fills
  the screen meanwhile. Its steps open the Ticket, Products, Events and Personal information tabs. At the end the trainee can run it once
  more. On a later sign-in they are asked once whether to see it again, and then never. The Knowledge Hub has its own tour, and the
  article "How to Use the CRM" covers the same ground for later. Admins can preview a tour by adding `?tour=1` to the URL.
- **Ask the Knowledge Hub.** An AI answer from the training articles only, with links to them. It cannot see the customer's account, so
  it explains the rule and what decides it, and the trainee still investigates and chooses the resolution. Each question is logged on the
  trainee's active ticket for the grader, up to 15 per ticket. It uses Claude Haiku, or Gemini when there is no Anthropic key.
- **Scores are for admins only.** A finished ticket leaves the trainee's screen. Evaluations, scores and the tickets-at-once level show only
  in the admin dashboard, under **Trainees**, where a failed evaluation can also be retried.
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

- `content/training-config.js`: every fee, day count, limit and SLA. All fictional. **The one file to edit.**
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
| `ANTHROPIC_API_KEY` | For grading, and as the customer fallback |
| `GEMINI_API_KEY` | For customers. `GEMINI_API_KEY_2` and `_3` are optional extras |
| `AI_DAILY_BUDGET_USD` | Daily spend cap. The default of `1` covers only a handful of gradings, and new tickets stop too once it is reached. Use `10` or more for a cohort |
| `AI_PROVIDER` | Optional. `mock` gives a dry run with canned replies and no spend |

Use fresh keys here. The ones in the repo root `.env` are committed to git and were rejected when last tried.

4. Redeploy, because environment variables only apply to new deployments.
5. Open the site and sign in as admin. The **AI usage** tab shows the configured models and today's spend against the budget.
   Add a test trainee, sign in as them in a private window, and open a ticket. A customer reply is what proves the keys work.

Grading runs for up to 300 seconds (`vercel.json`). That needs Fluid compute, which new Vercel projects have on by default.

Without `DATABASE_URL`, every API request fails, because Vercel has no lasting disk. The function log then says `No database. Add Postgres under Storage in Vercel so DATABASE_URL is set, then redeploy.`
Deploy only the `simulator` folder. The repo root holds secrets, and reference screenshots with real customer data are ignored by git and must not be on a public server.
