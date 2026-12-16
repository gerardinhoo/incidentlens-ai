# IncidentLens AI — Architecture Overview

**Status:** Current architecture for the dev stack described by this repository.
Prefer this document, the Terraform under `infrastructure/terraform/`, and the
application handlers when an older note disagrees.

## Request path

```text
Browser (React SPA)
  → CloudFront (HTTPS)
      → private S3 (OAC)          # static assets
  → API Gateway HTTP API
      → JWT authorizer (Cognito), except GET /health and CORS preflight
      → API Lambda (Fastify)
          → DynamoDB (read and update incidents)
```

The signed-in operator calls the API with a Cognito ID token. Production
frontend builds bake `VITE_API_BASE_URL` to the API Gateway base URL. CORS
allowlists the CloudFront origin on the shared stack.

## Incident path

```text
API Lambda writes a structured log
  eventType = incident_candidate
  → CloudWatch Logs
  → subscription filter
  → Ingest Lambda          # parse and SQS SendMessage only
  → SQS candidates queue
  → Processor Lambda       # event source mapping, partial batch failure
  → DynamoDB saveIfAbsent
  → optional Bedrock Converse
  → DynamoDB analysis update (completed | failed)
  → SNS email if severity is high or critical
  → optional Slack Incoming Webhook from the processor (not via SNS)
```

Detection matches **`incident_candidate`** JSON fields. It does not scrape
every ERROR or CRITICAL line.

Messages that exceed the queue redrive threshold go to the candidate DLQ.
CloudWatch alarms on API errors, processor errors, and DLQ depth publish to
the same SNS topic used for incident email.

## Engineering decisions

| Decision                              | Why                                                                                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ingest is separate from the processor | A CloudWatch subscription retry enqueues the candidate. It does not start another Bedrock call.                                                    |
| SQS between ingest and the processor  | The worker can fail, retry, and redrive without blocking log delivery.                                                                             |
| DLQ and `ReportBatchItemFailures`     | Failed records retry. Successful records in the same batch are not replayed. Repeated failure lands on the DLQ instead of retrying forever.        |
| Persist first                         | `saveIfAbsent` writes the incident before enrichment. AI and notification failures leave the record in place.                                      |
| Deterministic incident ids            | The same source event maps to the same id. A duplicate conditional put skips analysis and notification.                                            |
| Optional Bedrock                      | `INCIDENT_ANALYZER=bedrock` calls Converse. The example configuration uses `fake`, so an idle stack does not invoke the model. Output is advisory. |
| Severity-based notification           | Only high and critical incidents notify. Low and medium stay in the console.                                                                       |
| Status GSI                            | `status-createdAt-index` serves the queue by status. The list API does not scan the table for that view.                                           |
| Cognito JWT at API Gateway            | The HTTP API authorizer is the trust boundary for incident routes. The console has no public sign-up.                                              |
| GitHub OIDC                           | Actions assumes the deploy role with short-lived credentials. The workflow does not store AWS access keys.                                         |
| Metric alarms                         | API errors, processor errors, and a non-empty DLQ raise alarms to SNS.                                                                             |

## AI behavior

When the analyzer is `bedrock`, the processor sends an allow-listed set of
fields (service, severity, error type, and optional status, route, environment,
and a safe message). The model returns JSON that is validated into `summary`,
`possibleCause`, and `recommendedActions`.

Those fields are investigation hints for an engineer to verify. They are not a
confirmed root cause and not a remediation plan the system executes.

If the call or the validation fails, analysis status becomes `failed`. The
incident remains. High and critical notifications can still go out with a
factual note that analysis was unavailable.

## Operator console

The SPA lists and updates incidents through the API:

- filter, search, and sort in the browser on the loaded page
- status query and cursor pagination against DynamoDB
- assign an owner
- record who changed status, and show that history on the detail page
- poll while analysis is pending

## CI/CD

- **Terraform:** `infrastructure/terraform/` — application stack
  (`environments/dev`) and a bootstrap stack (remote state and the GitHub OIDC role).
- **GitHub Actions:** `.github/workflows/deploy-dev.yml` — pull requests validate
  without changing AWS. `main` uses OIDC for plan and a gated apply, frontend
  S3 sync, CloudFront invalidation, and smoke verification.
- Rollback is operational (redeploy a prior artifact or commit). There is no
  automated rollback job.

Diagrams: [diagrams/README.md](./diagrams/README.md).

## Observability

- Structured JSON logs (Pino) with `requestId` and `incidentId`
- The browser sends an `x-request-id` for the page load so console API calls
  can be found in CloudWatch
- Log groups for the API Lambda, ingest Lambda, processor Lambda, and API
  Gateway access logs
- Metric alarms for API errors, processor errors, and DLQ depth

## Related documents

| Topic                | Document                                                               |
| -------------------- | ---------------------------------------------------------------------- |
| Diagrams             | [diagrams/README.md](./diagrams/README.md)                             |
| Notifications        | [incident-notifications.md](./incident-notifications.md)               |
| AI failure isolation | [ai-assisted-incident-pipeline.md](./ai-assisted-incident-pipeline.md) |
| Frontend hosting     | [frontend-aws-hosting.md](./frontend-aws-hosting.md)                   |
| Bedrock              | [bedrock-integration.md](./bedrock-integration.md)                     |

Historical pipeline notes that describe CloudWatch invoking the processor
directly, or that predate SQS, are marked historical in those files. Do not
treat them as the current design.
