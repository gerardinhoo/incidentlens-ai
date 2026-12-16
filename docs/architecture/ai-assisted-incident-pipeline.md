# AI-assisted incident pipeline

> **Authoritative end-to-end architecture:** [overview.md](./overview.md).  
> This document focuses on enrichment, notification, and failure isolation.
> The sequence below matches the current ingest → SQS → processor path.

## Sequence

```
Application Error
  → CloudWatch Logs (incident_candidate)
  → Subscription filter
  → Ingest Lambda (enqueue only)
  → SQS candidates
  → Processor Lambda
  → Map + deterministic ID
  → DynamoDB saveIfAbsent
  → IncidentAnalyzer (Bedrock only when INCIDENT_ANALYZER=bedrock; otherwise fake)
  → Persist analysis (completed | failed)
  → IncidentNotifier (SNS email) if high/critical
  → optional Slack Incoming Webhook from the processor (not an SNS subscription)
```

## Reliability ordering

1. Persist the incident first (system of record)
2. Enrich with AI (best effort)
3. Notify (outbound, best effort)

AI or SNS failure must not delete or roll back the incident.

## Idempotency

Duplicate CloudWatch delivery with the same source event ID:

- `saveIfAbsent` → `duplicate`
- analyzer not called again
- notifier not called again

Live duplicate tests use **direct Lambda invoke** with a fixed envelope — not a
second `/test-error` (HTTP creates a new log event ID).

## Failure isolation

| Failure              | Incident | Analysis         | Notification                       |
| -------------------- | -------- | ---------------- | ---------------------------------- |
| Bedrock / validation | kept     | `failed`         | factual fallback if high/critical  |
| SNS publish          | kept     | completed/failed | `notificationFailures`++; batch OK |

## Severity policy

Notify only `high` and `critical`. Threshold may become configurable later.

## Test layers

| Layer             | What                                                    |
| ----------------- | ------------------------------------------------------- |
| Unit              | domain, repository, analyzer, notifier, policies        |
| Local integration | handler + memory + fakes (Sprint 5 suite)               |
| AWS               | wiring, `/test-error`, enrichment, SNS counters, replay |
| Manual            | email received                                          |

## Limitations

- Bedrock is configuration-dependent. Example stacks default the analyzer to fake.
- Slack is optional and is a direct webhook, not an SNS subscription.
- No PagerDuty or SMS.
- No autonomous remediation.
- Dev environment only. SQS, a DLQ, and partial batch failure are implemented;
  see [overview.md](./overview.md).
