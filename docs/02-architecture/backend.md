# Laravel application boundaries

Place business actions under `app/Domain/{Module}`, adapters under `app/Integrations/{AI,Social,Media,Storage}`, transport under `app/Http`, execution wrappers in `app/Jobs`, authorization in `app/Policies` and notifications in `app/Events` and `app/Listeners`. The controller maps validated inputs into a command. The action returns an immutable result. Provider SDK objects stop at the adapter.

## Mutating a project

1. Resolve actor from authenticated session. Verify workspace membership, brand access and exact operation policy. Resolve all nested IDs within that scope.
2. Validate payload, expected revision, and a client-generated request key. Canonicalize fields and hash the command. A matching key and digest returns the stored result. Key reuse with different input returns a conflict.
3. Lock the project and validate its state. Freeze the input revision, create run and step, and record an audit entry. For a billed operation also acquire budget rows in stable order before reservation.
4. Commit before dispatch. A periodic scan of unclaimed ready steps handles crashes after commit. Never hold a transaction open while waiting for an external service.
5. A worker performs an atomic claim, verifies current permissions and checks cancellation. Save the external operation reference immediately. Use a fenced completion update so a stale worker cannot replace a newer result.

## Queue policy

| Queue | Work | Capacity rule |
|---|---|---|
| control | Pause, cancellation, approval callbacks | Dedicated worker independent of renders |
| publish | Authorized transfers and reconciliation | Serialize per destination intent |
| generation | External inference submissions | Limit concurrent work per provider and budget |
| media | Dispatch Python work and inspect manifests | Bound by available scratch disk |
| analytics | Refresh and backfill snapshots | Defer historical work under quota pressure |
| learning | Cohort analysis and reports | Pause first under resource pressure |

Use a short job to initiate long work and another to collect results. Set the queue visibility timeout above the worker timeout and bound network attempts inside it. Keep durable step leases distinct from queue retries. See [Laravel queue concepts](https://laravel.com/docs/queues) and [Horizon](https://laravel.com/docs/horizon) when pinning deployment versions.

**Acceptance.** Simulate loss after commit, duplicate delivery, membership revocation before dispatch and late callback after cancellation. Verify one durable result, zero unauthorized calls and an audit trail for every rejected transition.
