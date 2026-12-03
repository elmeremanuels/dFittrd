# Plan: what a generated picture costs, and how to keep it down before go-live

Written 3 Dec 2026 for the founder, who asked for a plan so that not every picture needs a paid generate ("otherwise the
budget goes fast"). Nothing in this plan is built yet, except where it says "already there". It is a plan to decide on,
not a result.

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
  rule 6: no non-commercial models). We have no prices or pass rates for candidates yet, so this is a test to run, not
  a promise.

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

## Seeing where the calls go

`/api/render.php?ping=1` shows today's tally, numbers only: per kind of call how many were asked and how many the
provider delivered, the delivered photos and their cost at the list price. Asked far above delivered points at calls
that failed or were cut off on the way (for example a host that stops waiting before the picture is back; not tested on
the live host).

## What is needed to know the real number

One week of the pilot with counting switched on: generates per session, pass rate on the first try per garment, share of
sessions that reach the limit, and cost per session. Until then every total is a guess, so this plan names none.
