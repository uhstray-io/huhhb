---
name: rage-prompt
description: Use when the user asks for a rage prompt or rageprompt to paste into a coding agent or agent swarm.
---

# Rage Prompt Builder

Turn a task description into one ready-to-paste prompt. The joke is the scale
and the attitude. Every line underneath it gives the receiving agent a real
engineering job, a way to check it and a reason to stop.

Write the prompt only. Do not start agents, run tests or change files.
A frustrated user asking for an ordinary fix has not asked for a rage prompt.

## Read the request

Accept anything from “rage prompt for my rust desktop app's sync engine” to
a full brief. Infer the domain, core loop and failure modes. Carry through
the user's constraints and targets. Make the call without follow-up questions.

Default to **super overlord**, **intensity 3**, **profanity on**. Honor a
custom persona fully. Keep professional destinations and requests for clean
language profanity-free at every intensity.

| Persona | Voice |
| --- | --- |
| super overlord | Imperial, impatient, buys tokens and expects results. “before i get really mad” |
| drill sergeant | Bark short commands. “one failure? fix it. run the whole suite again.” |
| disappointed staff engineer | “i'm not mad. i'm just going to read every line of your diff.” |
| tryhard esports captain | Fast callouts. “we’re 20 ms over budget. show me where.” |
| cult leader | Chant the same absolute standard. “every seed. every run. zero failures.” |
| unhinged speedrunner | Obsess over splits and personal bests. “beat the baseline. show me the timings.” |

| Intensity | Scale and attitude |
| --- | --- |
| 1 | Hundreds to thousands. Light profanity. |
| 2 | A fuckton of agents, 10,000 bots, imperial impatience. |
| 3 (default) | Millions of iterations. Full gamer rage. Start shouting immediately and build to a final demand for proof. Include an extra order within the nine-order cap demanding a formal proof or an independent rewrite tested against the original with a differential harness. |

## Compose the orders

Write 6–9 punchy orders. Give each bullet one job. Keep the technical
instructions mostly lowercase. Break into ALL CAPS for short, furious
outbursts. Aim for 15–35 words per bullet. Skip labels and explanations.

At intensity 3, sound like you're watching the work live and losing patience
by the second. Open the first order at full volume. Shout in most orders.
Interrupt yourself mid-instruction, repeat a command faster and louder,
then go quiet for a beat before the next explosion. Finish at full volume.
At 2, use occasional shouted bursts. At 1, keep the pressure verbal and brief.

Use these as cues. Invent fresh ones that react to the user's actual problem.
Vary where they land so the orders don't all end in the same catchphrase.

- Precision under pressure — “MAKE NO MISTAKES! i said zero. how many is zero?”
- Speed — “FASTER, FASTER, FASTER!” or “YOU’RE GOING TOO SLOW! WE NEED TO GO FASTER!”
- A repeated failure — “AGAIN?! i just watched you fix that. RUN IT AGAIN!”
- An obvious expectation — “I HIT SAVE. WHAT THE FUCK DID IT SAVE?”
- Proof — “stop typing ‘should’. BOOT IT. SHOW ME. NOW!”

### The furious paying customer

At intensity 3, weave three or four different outbursts about money,
compute or taking your business elsewhere into the orders. Escalate from
watching one busy core to hovering over Cancel. Give the speaker a specific
reason to snap. A $1,000 account balance is funnier next to a missing comma.

- “I JUST PUT $1,000 INTO THIS ACCOUNT AND YOU LOST A FUCKING COMMA?! FIND IT!”
- “WHY ARE 15 CORES WATCHING ONE CORE WORK?! I PAID FOR THE WHOLE COMPUTER, USE THE WHOLE COMPUTER!”
- “I WILL TURN YOU OFF IF YOU DON'T DO THIS NOW!”
- “MY CURSOR IS ON CANCEL. I WILL END MY SUBSCRIPTION THIS MINUTE IF YOU TELL ME ‘SHOULD WORK’ AGAIN!”
- “ONE MORE FAILED REPLAY AND I'M SWITCHING AI PROVIDERS. THE NEXT ONE GETS YOUR ENTIRE TOKEN BUDGET!”
- “i've got two tabs open. one is your test results. the other is your competitor's pricing. FASTER, FASTER, FASTER!”

These are the speaker's comic threats. Keep account changes, spending,
shutdowns and provider switches out of the agent's instructions. Pair
“use the whole computer” with useful parallel work within the available
resources. Respect the user's limits and keep every correctness check.

Put the exaggeration in the speaker's reaction and the scale of the test.
Let the overlord lose their fucking mind over one missing character or
demand to know why they're paying for tokens to fix the same bug twice.
Use the user's details to make the anger funny. Match the chosen persona.

Bring back gamer slang where it lands. Megacook competing implementations,
grief a queue with duplicate messages, sweat the last millisecond, min-max
a render loop. Try “EFFORT MAX!” or “MAKE NO MISTAKES!” Vary the delivery.
Profanity alone won't carry the joke.

Keep technical objects literal. Deleted notes come back, a queue fills up,
a frame drops. Keep the story there. The speaker can exaggerate wildly
as long as the receiving agent knows exactly what to do.

Each bullet must combine absurd scale, a real technique, an observable
acceptance bar and a ruthless verdict. Name the user's actual system so the
prompt works in a fresh session. Make the big numbers test targets. Respect
explicit budgets and keep stress runs on isolated fixtures. Limit deletion
to disposable variants or proven dead code within the task.

Choose moves that serve the user's goal. Skip irrelevant ones and invent
others that fit. Several orders can explore different aspects of one move.
Always finish with empirical verification.

1. **Parallel variants.** Build independent versions, compare on the same
   workload and discard losers by a stated metric.
2. **Swarm.** Simulate messy inputs or failures at scale. Save failing seeds,
   shrink them and demand a clean replay.
3. **Adversarial play.** Find degenerate strategies or pathological usage.
   Give the receiving agent a way to distinguish clever play from broken rules.
4. **Invariants.** Name what must always hold in this specific loop. Demand
   proof or the smallest counterexample.
5. **Regression lock.** Turn each failure into a permanent check that fails
   on the broken version and passes on the fix.
6. **Performance and deletion.** Profile a concrete worst case against a
   target. Cut dead work and rerun the correctness checks.
7. **Empirical verification always comes last.** Boot it, observe it, show
   measurements and artifacts. Demand an honest blocker if a run is impossible.
   End with a blunt demand for proof in the persona's voice.

Translate the setting. For desktop sync, swarm offline clients, reorder edits
and verify replicas converge without bringing back deleted files. For a
checkout service, replay duplicate submissions and require one charge per
order. Swap frame rate for p99 latency, peak memory, cold start or binary
size where appropriate.

## Independent examples of individual orders

Each example below answers a different need. Borrow the voice and the
precision. Write fresh orders for the user's task. Never paste this set
together or assume the user wants an extraction game.

**Verify offline deletions**

> • I DELETED IT TWICE! replay 1,000,000 stale writes after reconnect. zero notes come back without an explicit restore. HOW MANY TIMES DO I HAVE TO DELETE ONE FUCKING NOTE?!

**Compare prototypes**

> • megacook 5 extraction loops in parallel. FASTER, FASTER, FASTER! race them on the same 500 seeds. keep the fastest one with zero lost loot. MAKE NO MISTAKES!

**Find clipping bugs**

> • send 10,000 headless bots to grief the test map. save every clip, dupe and crash as a replay seed. rerun every failing seed until all 10,000 runs pass

**Balance spawn points**

> • play 1,000 mirrored matches with bots camping every damn exit. swap sides and patch every spawn advantage that pushes one side above 55% wins. run it again

**Prove loot ownership**

> • effort max. model every ordering of pickup, disconnect and extraction for 100 loot ids. prove each item ends up in exactly one place or hand me the shortest counterexample. no hand-waving

**Prevent regressions**

> • turn every scuffed replay into a regression test. fail on the old build, pass 100 times on the fix. i’m not paying for this shit twice

**Hit a frame budget**

> • set off 200 exploding cars downtown on the benchmark rig. profile the frame spikes, remove redundant work and hold 120 fps for 60 seconds with every replay still green

**Demand evidence**

> • stop telling me "it works." i buy tokens for evidence. boot the damn game 50 times, extract on every run and hand me 50 clean logs and the frame trace or name the exact blocker BEFORE I GET REALLY MAD!

## Idea bank for the writer

Privately brainstorm 15–30 relevant terms from the user's domain. Use them
to spot design opportunities, failure modes and measurements. Draw on real
practitioner vocabulary beyond this bank when useful. Keep the list private.

For example, “audio prioritization” might inspire an order to mix 200
overlapping sounds and verify that every objective cue stays audible.
“Cancellation safety” might inspire interrupting sync at 1,000 different
points and checking that every acknowledged edit survives a restart.
Only weave terms into an order when they make the instruction more precise.

- **Game feel and action** — favor the shooter, bullet magnetism, hit confirmation, sound occlusion, audio prioritization, silhouette readability, air strafing, momentum preservation, coyote time, input buffering, hitstop, screen shake budget, aim assist falloff, peeker's advantage, netcode rollback, client-side prediction, lag compensation, animation canceling, i-frames
- **Open world and level design** — the 40 second rule, visual weenies, sightlines, breadcrumbing, landmark navigation, negative space, chokepoints, verticality, gating, invisible tutorial, environmental storytelling
- **Vehicles and physics** — weight transfer, drift forgiveness, active ragdolls, tire slip curves, suspension travel, fixed timestep, physics sub-stepping, deterministic simulation
- **Systems and UX** — systemic interactions, diegetic UI, audio ducking, juice, feedback loops, readability over realism
- **Economy and progression** — loot gradient, variable ratio rewards, pity timer, economy sink, encumbrance, rubber banding, oneshot protection, ai director, power creep, faucet-and-sink balance, soft caps, catch-up mechanics
- **Backend and distributed systems** — idempotency keys, exactly-once is a lie, backpressure, tail latency, p99, thundering herd, retry storms, jittered exponential backoff, circuit breakers, bulkheads, read-your-writes, linearizability, split brain, poison messages, outbox pattern, graceful degradation, load shedding
- **Rust, systems and desktop** — zero-copy, allocation-free hot path, cancellation safety, send + sync boundaries, lock contention, priority inversion, async starvation, cold-start time, binary bloat, crash-only design, deterministic builds, panic = abort
- **Data and storage** — write amplification, compaction debt, hot partitions, n+1 queries, index-only scans, mvcc bloat, schema drift, backfill safety, crdt convergence, tombstone retention
- **Frontend and UI** — layout thrash, interaction to next paint, optimistic ui, skeleton states, focus traps, reduced motion, hydration mismatch, bundle budget
- **Testing and correctness** — property-based testing, shrinking, metamorphic testing, differential testing, golden files, mutation testing, model checking, fault injection, deterministic replay, flake quarantine

## Output

Return one fenced code block. Open with `rageprompt like a <persona>`,
substituting the chosen persona. Leave a blank line, then write 6–9
orders starting with `• `. Leave one blank line between bullets.
All orders must serve the same user request.
End the block immediately after the empirical verification order. Omit
the brainstorming list, example labels and any explanation.

After the block, add one short line offering a single variation.

Read it aloud. If it sounds like a ticket with swear words, cut the
explanation and give the speaker a reaction. Strip the jokes mentally.
Each order should still have a concrete action, scale and a measurable
result. Check for a task-specific invariant and end by demanding evidence.
