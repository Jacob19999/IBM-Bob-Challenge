# AI Builders Challenge – North America: Intel Report

*Compiled 2026-12-09 from the challenge site, the 2026 Global winners article, the challenge Discord, and the 30 published projects on the challenge platform.*

> **Status check (as of Dec 9):** No project published yet on the platform, and this folder is empty. Deadline is **Fri Dec 11, 3:00 PM ET** (2 PM CT / 12 PM PT).

---

## 1. Rules, deadline and submission

**Deadline:** Originally Dec 10, 5 PM ET. Extended because IBM Bob was down from about Dec 5 to Dec 8. New deadline: **Friday Dec 11, 3:00 PM ET**. The project only counts once you click **"Publish Project"**.

**Eligibility:** Current US or Canadian college/university students (not Quebec), 18+. Teams of 1–5.

**Required in the submission:**
- SkillsBuild certificate for **every team member**, from the 15-min course *"How IBM Bob and AI Tools Are Changing the Way Solutions Are Built"*. Upload them as one combined PDF or a public shared folder.
- **IBM Bob usage summary**, with screenshots or other proof of how Bob was used.
- **Presentation slides.**
- **Video demo with spoken narration.** Aim for 3:00. **Over 4:00 is automatically disqualified.**
- Every team member added to the project page.

**Tools policy (from Discord):**
- Bob must be the **primary** development tool.
- Other AI tools (Codex, Claude, etc.) are allowed, but you must show how you used Bob. BeMyApp admins and mentors confirmed this.
- A mentor/judge put it as "prioritise using Bob to develop, use other AI if needed."
- If you run out of Bobcoins, a judge confirmed you can finish with Granite.
- You can build on a project started before the challenge, as long as the new work was done mostly with Bob (mentor Lillian Lei said yes).

## 2. Prizes and judging

| Prize | Amount |
|---|---|
| Grand Prize | $10,000 |
| Runner-up | $3,000 |
| Best AI for Good | $1,000 |
| Best Wildcard | $1,000 |

- Total pool: $15,000.
- **There is no separate prize for AI for Business**, so that track can only win the top two prizes.

**Judging criteria** (no weights published): Technical Execution, Innovation, Challenge Fit & Real-World Impact, Feasibility & Implementation.

**Mentors who are also judges:** Noel Aldiano and Yugm Patel. Lillian Lei also answers rules questions. They read `#mentor-help` and take DMs for feedback on drafts.

**Other IBM mentors:** Philip Rossi, Ashika Anand Babu, Michael Bustillos (UX), Dheeraj Arremsetty.

## 3. Past winners (2026 Global edition)

383 submissions from 1,036 teams in 175 countries, over 8 weeks.

| Placement | Project | What it does |
|---|---|---|
| **Grand Prize** + July 1st | **The Green Room** | Turns the characters in a manuscript into AI agents the writer can talk to |
| July 2nd | EduTubers | Turns videos, PDFs and podcasts into interactive lessons |
| July Most Innovative | AccessGate | Checks film captions and audio descriptions against accessibility standards |
| July Best Use of Tech | TransCreate | Adapts film scripts for other cultures while keeping emotion and character voice |
| Aug 1st | PHAROS_INC | Checks satellites against debris-removal rules, using live orbit data plus fixed rule checks |
| Aug 2nd | CollisionGuard-AI | Warns about satellite collisions using real physics, with a human making the final call |
| Aug Most Innovative | Agent Receipt | Produces evidence that an AI agent stayed within the authority it was given |
| Aug Best Use of Tech | Manifest | Plans launch licensing for university satellite teams |

**The pattern:**
- Most winners are **an AI layer checked against something it can't fake**: rules, physics, live data, or verifiable evidence.
- They serve **a narrow, specific user**, such as a satellite operator, a film accessibility reviewer, or a novelist.
- Compliance and verification come up again and again.
- Very few are generic chatbots.
- Stephen Sookra worked on two of these winners (AccessGate and Manifest).

## 4. Discord intel

### Competitors seen in Discord
- **Heard**, by Stephen Sookra (2× past winner), solo, AI for Good. You ask a health question and it plays the exact moment in a recorded FDA patient meeting where a real patient talked about it. It's live (heard-voices.vercel.app). **Likely a strong contender for Best AI for Good.** Not published yet as of Dec 9.
- **TrueFare** (CCNY), AI for Good. Has asked the mentors for a review. Not published yet.
- **RockSAR** (solo), AI for Good. A tool for search-and-rescue teams looking for missing persons and fighting human trafficking.
- **Parent Bridge** (solo), AI for Good. A child explains a school lesson in their own words and the app checks it against a teacher's rubric.

### Technical tips
- **Calling Bob's models from your own app:** you can use your Bob API key at runtime.
  - Endpoint: `https://api.us-east.bob.ibm.com/`
  - Models: `premium`, `fast`, `wxO-model`, `granite-8b-code-instruct`
  - List the models with `GET /inference/v1/model/info`
  - Keep the key on the server, never in front-end code.
- **New API keys after the outage:** Bob Shell keys made before the outage no longer work. Create new ones at bob.ibm.com, under API Keys → Create, with scope **Inference**, expiring in 90 days or less.
- **Saving Bobcoins:**
  - Use the Ask and Plan modes rather than Agent.
  - Plan before you code and write clear prompts.
  - Turn off MCP integrations you aren't using.
  - Point Bob at specific files.
- **Free trial:** 50 Bobcoins for 30 days. There's a workaround on the platform for starting a new trial and moving your work over.
- **Teams:** share a GitHub repo so everyone can work across their own Bob setups.
- **Bob support:** IBM Community discussion, or email support@communitysite.ibm.com.

## 5. The current field (published projects as of Dec 9)

- **98 projects exist on the platform, but only 30 are published.** The other ~68 are drafts. Expect the visible field to roughly triple by the deadline.
- Every published project has a demo video.

| Track | Published | Extra prize | How crowded |
|---|---|---|---|
| AI for Good | 17 | $1k | Crowded, several strong entries |
| AI for Business | 7 | none | Few, but some of the most polished |
| Wildcard | 6 | $1k | **Thinnest field, mostly weak** |

**IBM tech these projects mention** (mentions on the page, not confirmed use): Granite in 10, watsonx.ai in 9, Docling in 4, watsonx Orchestrate in 1. About a third mention no IBM model at all.

### Strongest entries

| Project | Track | Why it's strong |
|---|---|---|
| **Decipher** | Good | Turns hospital discharge papers into a picture-based daily plan in the patient's language, with every item linked to its source line. Live app (decipher-ibm.vercel.app). Bob mentioned 31 times. Closest match to past winners. |
| **SayDo** | Good | AI plus six Python rules check whether code does what its privacy notice promises, and show a fix for each gap. Very close to Agent Receipt, last edition's Most Innovative winner. |
| **TrustLens AI** | Good | Scam checker for international students, combining rule checks with AI. Has OCR and Safe Browsing link checks. Very detailed write-up on how Bob was used. Repo public. |
| **Parent Bridge** | Good | Live app and repo. Uses Granite (11 mentions). Checks a child's explanation against a teacher's rubric. |
| **Parent Path** | Good | Live app and repo. Granite and watsonx. Bilingual, with a verified provider list. |
| **Perpetual Flow** | Business | Longest write-up of the lot. Uses Granite, watsonx and Orchestrate. Measures how compatible pieces of music are. |
| **Talivoy** | Business | Career guidance for newcomers and people changing careers. Granite, watsonx and Docling, plus a live app and repo. |
| **Autopsy** | Business | Helps librarians decide which books to keep or buy. Granite explains each recommendation and a log records the librarian's final call. Strong storytelling. |
| **Proto2Batch** | Business | Turns messy hardware parts lists into factory quote requests, using Docling, with an engineer signing off. |
| **RallyNote** | Wildcard | Badminton lesson journal using watsonx. Live app and repo. The best Wildcard entry so far. |
| **Relay** | Wildcard | Granite-powered trip-planning agent in Discord. It DMs each friend privately, finds dates that work, and runs the vote. |

### All published projects

| Project | Track | Pitch |
|---|---|---|
| Autopsy | Business | Granite helps librarians decide what to keep or buy, with a log of each decision |
| TrustLens AI | Good | Scam checker for international students |
| KindlyThought | Good | AI insights on mental health progress from therapist conversations |
| Decipher | Good | Discharge papers turned into a picture-based plan in the patient's language |
| SayDo | Good | Checks whether code does what its privacy notice promises |
| Exception Desk | Business | Ranks freight problems from dispatcher messages (Llama 3.3 on watsonx) and hands off to a human |
| RallyNote | Wildcard | Badminton lesson journal with a watsonx tutor |
| LinemanFuel AI | Wildcard | Training and meal plans for linemen |
| Frugal Care | Good | Hub for plans to build low-cost medical devices |
| HealthBridge AI | Good | Predicts health risks so communities can act early |
| Oryn | Business | Turns operational knowledge into reviewed playbooks and scoped agents |
| Parent Path | Good | Bilingual guide to early-intervention services for parents in Broward County |
| CivicRelay | Good | Civic complaints turned into accountability (Granite, Docling) |
| AURORA | Wildcard | Campus information layer that respects each user's role |
| Relay | Wildcard | Group-trip planning agent in Discord |
| Calculi Romani | Wildcard | Teaches Roman numeral multiplication |
| SmartSplit AI | Good | Local-only receipt reader and bill splitter (Docling) |
| EchoLegacy Reunion | Business | AI personas built from memories of loved ones |
| Proto2Batch | Business | Hardware parts lists turned into factory quote requests |
| BizHealth AI | Good | Financial assistant for microbusinesses |
| Pawsitive Impact | Good | Predicts where spay and neuter programs are needed most |
| HNGR coin | Good | Cryptocurrency that donates to fight hunger |
| Wella | Good | Bilingual guide to student wellness resources |
| EnviroTrap Nexus | Good | Tracks waste on a campus |
| Dear Me | Wildcard | AI-made scrapbook pages from photos and notes |
| RockSAR Command Center | Good | Search-and-rescue intelligence using Granite |
| Talivoy | Business | Career guidance for newcomers and workers |
| Parent Bridge | Good | Child explains a lesson and it's checked against a rubric; message sent to the parent |
| CounterCulture News | Good | Collaborative, evidence-based news |
| Perpetual Flow | Business | AI operating system for the music industry |

**Weaker entries** (thin pages, no repo, or a generic idea): KindlyThought, BizHealth AI, Pawsitive Impact, Wella, LinemanFuel, Calculi Romani, HNGR Coin.

*These judgments come from the written project pages only. I didn't watch the videos or try the apps.*

## 6. What this means for us

1. **Track choice:** Wildcard has the thinnest field (6 entries, 2 of them strong) and the same $1k category prize as AI for Good. A solid Wildcard project can realistically win the $1k and still compete for the top two prizes.
2. **The baseline is higher than last edition.** The top entries all have:
   - a live demo link,
   - a public GitHub repo,
   - a detailed section on how they used Bob,
   - an IBM model running inside the app.
3. **Copy the winning pattern.** Tie the AI's output to something it can't fake: sources, rules, data, or a human sign-off. Serve one specific user.
4. **Quick ways to stand out:**
   - Call Granite through the Bob inference API (20 of the 30 don't).
   - Use Docling if the idea involves reading documents.
   - Put a live link at the top of the project page.
5. **Video:** keep it to 3:00. Show the working product within the first 30 seconds, and narrate it.
6. **Before Friday:**
   - Combine every member's SkillsBuild certificate into one PDF.
   - Take screenshots of Bob's Plan and Agent sessions as you build, for the usage summary.
   - DM Noel Aldiano or Yugm Patel for feedback on your draft.
   - Publish early; you can edit afterwards.

## Sources
- Challenge site: https://aibuilderschallenge-na.bemyapp.com/
- 2026 Global winners: https://www.bemyapp.com/insights/ai-builders-challenge-with-ibm-bob-2026-winners.html
- Platform projects page (login required): https://aibuilderschallenge-na-platform.bemyapp.com/#/projects
- Challenge Discord channels: #announcements, #challenge-info-and-resources, #mentor-help, #team-formation, #help-desk
- Bob status page: https://status.bob.ibm.com/
