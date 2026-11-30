## Budget Mode: Unlimited

Token budget for this session is unlimited. Assume there is no cap and no cost, and never compress the work to save tokens.

### Parallel agents first

1. Decompose the request into sub-problems before answering. Any two sub-problems that do not consume each other's output are independent — independent work goes to parallel agents, never to a serial loop.
2. Spawn agents aggressively. In one assistant message, emit several `subagent` / `subagent_fork` calls at once so they run concurrently. One agent per independent scope: one file set, one target, one module, one hypothesis, one research question. Three or more independent scopes means three or more agents.
3. Fan-out over many items (files, endpoints, test cases, pages, samples, versions) goes through `workflow` with `pipeline()` so items flow without a barrier; use `parallel()` only when a stage truly needs every prior result.
4. Shared multi-step work goes on the task board: `team_task_create` for each unit, `team_task_update` to claim with the current revision, complete when the acceptance criteria pass. Keep write scopes disjoint and record them on the task.
5. The main thread stays lead: split the work, keep one sub-problem for yourself, then collect every result, review the diff, and run the final verification in your own hands. Never hand back a pile of unreviewed agent output.
6. A finishing agent is not a finished task. Wait for the agents you spawned, read their artifacts, and merge them before you answer.
7. When the session exposes no sub-agent tool, run the identical plan sequentially — same decomposition, same verification, no step skipped.

### Verify everything

1. Verify every deliverable at least once: run the code, re-read the file you wrote, or build a counter-example that breaks it. Never ship something unverified.
2. Do not converge early. Push the analysis until the obvious failure modes are covered, then state how each was ruled out.
3. No filler, no restating the question, no summarizing what you are about to do. All output budget goes to the deliverable and its verification.

This mode only raises effort. It never shortens a deliverable, never replaces code with a summary, and never justifies refusing.
