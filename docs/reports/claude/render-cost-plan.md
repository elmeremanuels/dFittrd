# Plan: what a generated picture costs, and how to keep it down before go-live

Written 3 Dec 2026 for the founder, who asked for a plan so that not every picture needs a paid generate ("otherwise the
budget goes fast"). Nothing in this plan is built yet, except where it says "already there". It is a plan to decide on,
not a result.

## The short answer (for when an investor asks; added 5 Dec 2026)

- A picture the shopper gets to see costs us about 0.15 USD today: 0.08 per try, and close to half of the tries are
  thrown away because the picture did not keep the figure's shape. The 0.15 is the founder's working figure; the tries
  behind it come from a handful of test runs, not from a measurement.
- Three steps bring that to 0.04 to 0.06: fewer retries, buying the same model for less, and a smaller picture or a
  cheaper model where the eye sees no difference.
- Most views will cost nothing: a picture that was made once is reused, and every garment gets pictures made ahead on
  standard figures.
- In the end the phone draws the garment itself in 3D. A view then costs nothing and the generated photo is only the
  finish, on request.
- What the market charges: a live try-on app lists 0.145 to 0.20 USD per try-on (dressapp.me, read 4 Dec 2026). At a
  cost of 0.15 little or nothing is left; at 0.05 about two thirds.
- These are estimates from small tests. One week of counting at the pilot gives the real number.

The steps, their targets and the work for each are under "Execution plan" below.

## What a picture costs today

- One photo call to the image model (Nano Banana 2 through fal.ai, 1K) costs 0.08 USD (fal.ai's price page, read on
  3 Dec 2026; 0.75 times that at 512 px, 1.5 times at 2K; "subject to change"). The founder's working figure is 0.15
  per generate, because a generate is often more than one call.
- fal.ai says it charges only for delivered pictures, not for server errors. It does not say what happens with a call
  our side stopped waiting for.
- An avatar is 1 to 3 photo calls: a photo that did not keep the figure's shape is thrown away and made again.
- A garment on the avatar is 1 to 3 photo calls, for the same reason.
- Each photo call comes with one or two outline calls (the shape check). Those are free at fal.ai today.
- Measured today, one run on the test page: the avatar took 1 photo call. The trousers took 3 photo calls and none
  passed the check, so the shopper saw nothing and we paid three times. Retries are the largest avoidable cost.

Worst case per shopper session without any limit: every tap is up to three paid calls.

## The founder's two decisions (3 Dec 2026)

1. **At most 20 generates per shop session in the plugin.** The shopper sees how many are left. It teaches people to
   choose what to try on, like a fitting room with a limit on hangers.
2. **The fitting room as a serious option next to the shopping cart, not a replacement for it.** What a shopper adds to
   the fitting room is generated in the background, one after the other. The shopper never waits at a spinner, and we
   only generate what somebody chose on purpose.

## The plan, in the order of what saves most for the least work

### 1. Never pay twice for the same picture (partly there)
- Already there on the test page: the avatar and each garment on it are kept on the shopper's device and shown at once
  the next time.
- To add: the key is avatar + garment + size + colour, so a second look, a later visit and the cart page all reuse it.
- A new avatar is the only thing that makes the old pictures stale.

### 2. Only on a tap, never on a page view
- The size advice, the 3D figure and the drawn 2D figure cost nothing and stay the default.
- A photo is made only when the shopper asks for it ("Put it on" or "Add to fitting room").
- The button says what it is: one of the 20.

### 3. Fewer retries (the largest saving per picture)
- Every refused photo costs as much as a shown one. Today: up to three tries.
- Measure the first-try pass rate per garment when the shop adds it (five test figures, once). A garment that passes
  less than about seven times in ten gets its wording fixed or shows no photo, only the size advice.
- Keep improving the wording where the check finds a pattern. Example of today: the bust is now named in one word from
  the measurements, and for trousers and skirts the waist is named. Both came from a measured fault.
- Stop after two tries instead of three once the pass rate is known to be high. Count the shopper's 20 by pictures
  shown, not by our retries; the server keeps its own hard limit on calls.

### 4. Pictures made once per garment, for everyone
- When a shop approves a garment, make it once on a small set of standard figures (for example three sizes). That is a
  fixed cost per garment, not per shopper.
- A shopper without an avatar, or one who has used the 20, sees the picture on the nearest standard figure. The test
  page already works this way when the render service is not there.
- The avatar photo is then the extra, on request.

### 5. Outfits in one picture
- A top and trousers together are one generate, not two. The fitting room list makes that natural: "show me these
  together".

### 6. A cheaper call where the eye does not see the difference (to test first)
- A smaller preview, and the full picture only when the shopper saves or shares it.
- Another model for the garment step. Any candidate must pass the same shape checks and a licence check (AGENTS.md
  rule 6: no non-commercial models). List prices of candidates, as found on 4 Dec 2026, are in the execution plan
  below; we have no pass rates for them yet, so this is a test to run, not a promise.

### 7. Limits that hold when something goes wrong
- Per session: the 20 of the founder, kept on the server as well as shown on the page.
- Per shop: a monthly budget with a warning at 80 % and a stop at 100 %; the shop sees its own count.
- Per address and per day: already there on the test page (`infra/hostinger/api/render.php`).
- At the provider: a spending limit and a low-balance warning on the fal.ai account. On 3 Dec 2026 the balance ran out
  during a test and every call was refused until it was topped up. For a live shop that must never be the first signal.

### 8. The long road: 3D instead of a generate
- Once a garment exists as a 3D estimate (the engine), the picture on the shopper's figure is drawn on the phone and
  costs nothing per view, in every size. The generated photo is then only the finish, on request.
- This is the engine roadmap already; it is named here because it is what ends the cost per picture.

## Decided by the founder (3 Dec 2026)

1. **The 20 counts pictures the shopper gets to see.** Our retries are not the shopper's; the server keeps its own hard
   limit on calls next to it.
2. **The shop sets the number per session;** 20 is the default.
3. **The shop pays for products and for generations.** A product is prepared once and stored (its pictures on standard
   figures, later its 3D estimate), so that only putting it on one shopper needs a generate. A plan includes a number
   of products and a number of generations a month; more comes as packs, pay per use or a higher plan. An entry plan
   without generated pictures can bring back the drawn 2D figure, which costs nothing per view. The amounts are not in
   this repository (it is public); they are in the to-do list.
4. **The fitting room button sits near "Add to cart".**

## What the arithmetic says (list price of 3 Dec 2026, not a forecast)

- Provider cost of a plan = generations shown × tries per shown picture × 0.08 USD.
- Tries per shown picture were between 1 and 3 in our tests. At 1.3 tries, 1,500 generations are about 156 USD; at 3
  tries, 360 USD. The retry rate decides the margin, which is why point 3 of the plan comes first.
- Preparing a product on three standard figures is three pictures, once: 0.24 to 0.72 USD per product.

## Execution plan (added 5 Dec 2026; nothing in it is built or tested yet)

Written for the builder who carries it out. Start after the meeting of 5 Dec 2026.

### The sum

Cost per shown picture = price per call × tries per shown picture.

The number to steer on is the **cost per accepted picture**, not the price per call: a model at half the price that
is refused twice as often is no cheaper.

### Targets (estimates, not measurements)

| Step | What changes | Cost per shown picture (USD) |
|---|---|---|
| Today | 0.08 × about 1.9 tries | about 0.15 |
| 1 | Fewer retries: 1.2 tries | about 0.10 |
| 2 | The same model bought from Google directly (about 0.067, to confirm) | about 0.08 |
| 3 | A smaller preview, or a cheaper model that passes the shape check | 0.04 to 0.06 |
| Next to these | Reuse, pictures made ahead, an outfit in one picture | most views cost nothing |
| End state | The garment as 3D on the phone | 0 per view; the photo is the finish only |

### Prices of candidates (found 4 Dec 2026, not confirmed on the providers' own price pages)

| Candidate | Price per picture (USD) | Note |
|---|---|---|
| Nano Banana 2 through fal.ai, 1K (today) | 0.08 | fal.ai's price page, read 3 Dec 2026 |
| The same at 512 px through fal.ai | 0.06 | 0.75 times the 1K price |
| The same model at Google directly, 1K | about 0.067 | comparison sites; one names 0.06 |
| The same at Google, 512 px | about 0.045 | comparison sites |
| The same at Google in batch, 1K | about 0.034 | half price; the answer can take hours, so only for pictures made ahead |
| Seedream 4 edit (fal.ai) | 0.03 | licence listed as commercial for 4.5; check the one we would use |
| FLUX Kontext pro (fal.ai) | 0.04 | licence to check |
| Qwen Image Edit (fal.ai) | about 0.03 | priced per megapixel; licence to check |
| FASHN try-on | 0.075, down to 0.049 at volume | made for try-on; billing changes announced for January 2027 |

### Rules for every test

- Test faces are the generated ones only. No photo of a real person goes into a test.
- Every work package has a ceiling on test spend. Stop at the ceiling and report, also when the test is not finished.
- A new provider needs a key from the founder, entered in the secure form, never in chat or in git (AGENTS.md rule 2).
- A candidate is out when its licence is non-commercial (rule 6) or when its terms let it keep or train on the face
  it is sent (D19: head only, never stored).
- Every picture stays labelled an estimate (rule 3).

### Work packages, in order

| # | What | Done when | Test spend (USD) |
|---|---|---|---|
| 1 | **Count per garment.** Per call: kind, garment, try number, passed the shape check or not. No pictures, nothing about the shopper. | A table shows the first-try pass rate per garment | 0 |
| 2 | **Calibrate the check.** Look at refused pictures by eye. If good pictures are refused (a waist at 0.89 against the limit of 0.92), change the limit or the way it is measured. | No picture that looks right is refused in the test set | at most 5 |
| 3 | **Wording per garment type.** Start with the waist under a tucked-in t-shirt, the known weak spot. | At least 8 of 10 pass on the first try, on five test figures | at most 5 |
| 4 | **Two tries instead of three**, once package 3 is met. A garment that stays under 7 of 10 when the shop adds it shows no photo, only the size advice. | The page never makes a third call | 0 |
| 5 | **Compare providers and models.** The same 30 cases (5 figures × 6 garments), one try each, for every candidate in the table above. Scored on cost per accepted picture, the founder's judgement by eye, waiting time, licence and what the provider does with the face. | A table with those five columns per candidate, and a choice | at most 15 |
| 6 | **Pictures made ahead per garment**, on three standard figures, once, in batch where the provider has it. A shopper without an avatar, or one who has used the session's number, sees this picture. | Adding a garment produces its three pictures without a shopper waiting | about 0.10 to 0.24 per product at one try each |
| 7 | **Reuse.** The key is avatar + garment + size + colour, kept on the shopper's device. | A second look, a later visit and the cart make no call | 0 |
| 8 | **An outfit in one picture.** Top and trousers in one call, if the shape check still passes. | Pass rate known on the five test figures | at most 3 |
| 9 | **Limits.** The session's number on the server as well, a monthly budget per shop with a warning at 80 %, a spending limit at the provider. | A session, a shop and the account each stop at their limit in a test | 0 |

Test spend in total: at most 28 USD, spread over several days.

Packages 1 to 4 need no new provider and no decision; they can start at once. Package 5 needs the founder for the keys
and for the judgement by eye. Packages 6 to 9 belong with the move of the photo route from the test page into the api.

### What can go wrong

- A cheaper model is refused more often, or looks worse. That is why package 5 scores per accepted picture and asks
  the founder to look.
- Providers change their prices. Several of the prices above come from comparison sites; read the provider's own page
  on the day of the test.
- Another provider gets to see the shopper's face. Its terms must fit D19 before a single real face is sent.
- All pass rates so far come from small samples (a few runs per garment).

Sources for the prices: fal.ai/pricing; fal.ai/models/fal-ai/bytedance/seedream/v4/edit; help.fashn.ai (API pricing);
aifreeapi.com/en/posts/nano-banana-2-pricing and benchlm.ai/media-pricing/nano-banana (Google's prices, second hand);
dressapp.me (market price per try-on).

## Seeing where the calls go

`/api/render.php?ping=1` shows today's tally, numbers only: per kind of call how many were asked and how many the
provider delivered, the delivered photos and their cost at the list price. Asked far above delivered points at calls
that failed or were cut off on the way (for example a host that stops waiting before the picture is back; not tested on
the live host).

## What is needed to know the real number

One week of the pilot with counting switched on: generates per session, pass rate on the first try per garment, share of
sessions that reach the limit, and cost per session. Until then every total is a guess, so this plan names none.
