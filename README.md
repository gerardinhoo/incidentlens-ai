# IncidentLens AI

IncidentLens AI is a serverless operator console and event-driven pipeline for
turning structured application failures into incidents an engineer can
investigate.

The system detects a deliberate `incident_candidate` log, records the incident
before any AI call, optionally asks Amazon Bedrock for investigation guidance,
and notifies on high or critical severity. The React console is invite-only.

Bedrock output is a **hypothesis**: a summary, a possible cause, and
recommended investigation actions. It is not a confirmed root cause and it does
not remediate anything.

## Problem

When an application fails, the first minutes usually go to correlating a log
line, deciding whether it is a real incident, writing that down, and telling
the right people. That work is repetitive and easy to get wrong under pressure.

IncidentLens automates only that initial loop. An operator still owns the
investigation.

## What the console does

- Invite-only sign-in with Amazon Cognito. There is no public registration.
- Incident queue with severity, status, and analysis state.
- Filter, search, and sort in the console. The API lists incidents by status
  through a DynamoDB index and pages the result.
- Incident detail with ownership, status history, and a copyable request id.
- Lifecycle: open → investigating → resolved. Operators can take ownership.
- The queue and a pending analysis refresh by polling. There is no websocket.

![Incident dashboard](docs/screenshots/incidents-dashboard.png)

_Operator queue on the current console: severity counts, filters, and mixed
demo incidents. This is the primary project preview._

![Operator sign-in](docs/screenshots/login.png)

_Invite-only sign-in. The form is empty. No credentials are stored in the page._

![Incident detail](docs/screenshots/incident-detail.png)

_Detail view with status history and ownership. The analysis panel in this
capture is still pending._

### AI-assisted investigation

![Completed AI analysis for a demo incident](docs/screenshots/incident-ai-analysis.png)

_Completed analysis displayed for a demo checkout incident,
including a summary, possible cause, recommended actions,
and guidance to verify AI-generated findings before acting._

## Runtime architecture

```text
API Lambda
  → CloudWatch Logs (eventType = incident_candidate)
  → subscription filter
  → Ingest Lambda (enqueue only)
  → SQS
  → Processor Lambda
  → DynamoDB persistence (saveIfAbsent)
  → optional Bedrock enrichment
  → analysis update (completed or failed)
  → SNS email for high/critical
  → optional Slack Incoming Webhook, posted by the processor
```

Detection matches structured JSON with `eventType = "incident_candidate"`.
It does not scrape every ERROR line in the log group.

Ingest and processing are separate so a CloudWatch retry enqueues the candidate
again. It does not run Bedrock again by itself. The processor skips analysis
and notification when the incident id already exists.

![Runtime architecture](docs/architecture/diagrams/incidentlens-runtime.svg)

Authoritative write-up: [docs/architecture/overview.md](docs/architecture/overview.md).

## CI/CD architecture

Pull requests run application and Terraform checks and do not change AWS.
Pushes to `main`, and manual runs, assume an IAM role with GitHub OIDC, plan
and optionally apply Terraform, publish the SPA, and run smoke checks. There is
no automated rollback job.

![CI/CD architecture](docs/architecture/diagrams/incidentlens-cicd.svg)

![Pull request checks passing](docs/screenshots/cicd-pull-request-success.png)

_Pull-request validation. Plan and apply stay skipped on a pull request. That skip is expected. It is not a failed deploy and it is not an end-to-end incident test._

![Main-branch deployment failure](docs/screenshots/cicd-deployment-failure.png)

_A failed main-branch deployment workflow. Application checks passed,
but the Terraform plan/apply job failed. This is deployment failure
feedback, not evidence of a production outage._

![Main-branch deployment succeeded](docs/screenshots/cicd-deployment-success.png)

_A successful push to `main`. Application checks and Terraform plan/apply finished green. This summary does not expand the smoke-step log, and it is not a generated-incident test. Live pipeline checks stay off while `GET /test-error` is disabled._

## Technology stack

| Area           | Technologies                                                             |
| -------------- | ------------------------------------------------------------------------ |
| Frontend       | React 19, TypeScript, Vite, React Router, Vitest                         |
| API            | Node.js 22, TypeScript, Fastify on Lambda, Pino                          |
| Workers        | Ingest Lambda and processor Lambda in `apps/incident-processor`          |
| Shared code    | Domain, repository, analysis, and notification packages                  |
| Infrastructure | Terraform modules, a dev environment, and a separate bootstrap stack     |
| CI/CD          | GitHub Actions with AWS IAM OIDC                                         |
| AI             | Amazon Bedrock Converse, used only when the analyzer is set to `bedrock` |

## AWS responsibilities

| Service                        | Responsibility                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| CloudFront + private S3 (OAC)  | Serve the SPA over HTTPS                                                                 |
| Cognito user pool              | Operator sign-in. Invite only                                                            |
| API Gateway HTTP API           | JWT on application routes. `GET /health` and CORS preflight are public                   |
| API Lambda                     | Fastify API. Reads and updates DynamoDB. Emits candidate logs                            |
| CloudWatch Logs + subscription | Deliver `incident_candidate` events to ingest                                            |
| Ingest Lambda                  | Parse the subscription payload and send SQS messages                                     |
| SQS queue + DLQ                | Buffer candidates. Redrive after repeated worker failure                                 |
| Processor Lambda               | Persist, optionally enrich, then notify. Reserved concurrency is 2                       |
| DynamoDB                       | System of record. `status-createdAt-index` for status lists. PITR and encryption enabled |
| Amazon Bedrock                 | Optional enrichment. Not called when the analyzer is `fake`                              |
| SNS + KMS                      | Email for high and critical incidents, and alarm actions                                 |
| CloudWatch metric alarms       | API errors, processor errors, and DLQ depth, published to the SNS topic                  |
| S3 artifacts bucket            | Lambda deployment packages                                                               |
| IAM + GitHub OIDC              | Separate runtime roles and a deploy role. No long-lived cloud keys in the workflow       |

Not in this stack: WAF, a custom domain, X-Ray, a CloudWatch dashboard,
multi-tenant isolation, or automated rollback.

## Notifications

Eligible notifications are **high** and **critical** only, and only after a new
incident has been saved and enrichment has been attempted.

- **SNS email** is the deployed notification path when `INCIDENT_NOTIFIER=sns`
  and an email subscription is configured. The message can include a console
  link built from `PUBLIC_UI_BASE_URL`.
- **Slack** is optional. The processor posts directly to an Incoming Webhook
  when `SLACK_WEBHOOK_URL` is set outside git. Slack is not an SNS subscription
  and is not required for the pipeline to run.

![Local Slack webhook smoke test](docs/screenshots/slack-notification.png)

_Local smoke test of the webhook formatter. The incident id is
`local-slack-test`, AI analysis was unavailable, and the link points at
`localhost`. This is not a capture from the deployed stack._

## Authentication and security

- Cognito issues the operator token. API Gateway checks the JWT on incident
  routes. The Lambda reads the bearer token for operator identity after that
  gateway check.
- The frontend bucket is private. CloudFront uses origin access control.
- CORS allowlists the CloudFront origin. Credentials are not enabled on the API.
- API, ingest, and processor use separate IAM roles.
- GitHub Actions assumes the deploy role with OIDC. The workflow does not store
  AWS access keys.
- `GET /test-error` is off unless `ENABLE_TEST_ERROR_ENDPOINT` is set.
- Bedrock receives an allow-listed set of operational fields. The prompt asks
  for investigation guidance, not a proven cause and not a destructive action.
- Slack webhook URLs are supplied through ignored tfvars. They are not committed.
- `POST /incidents` has an in-process rate limit. It is not a distributed
  edge limit.

## Reliability and failure handling

- **Persist first.** A Bedrock or notification failure does not delete the
  incident.
- **Deterministic ids.** The same source event maps to the same incident id.
  `saveIfAbsent` is a conditional put. Duplicates skip analysis and notification.
- **Partial batch failure.** The SQS event source mapping uses
  `ReportBatchItemFailures`, so only failed records return to the queue.
- **DLQ.** Messages that exceed `maxReceiveCount` go to the candidate DLQ.
  A depth alarm publishes to SNS.
- **Worker cap.** Reserved concurrency on the processor is 2, so a backlog
  cannot fan out into an unbounded number of Bedrock calls.
- **AI failure.** Analysis is marked failed. High and critical incidents can
  still notify with a factual fallback that says analysis was unavailable.

## Infrastructure as code and delivery

Terraform lives in `infrastructure/terraform/`. The bootstrap stack holds remote
state and the GitHub OIDC deploy role. The dev stack holds the application.

| Event                             | What runs                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pull request to `main`            | Lint, typecheck, tests, build, and Terraform format, validate, and tests. No AWS changes.                                                                                                              |
| Push to `main` or manual dispatch | OIDC, Terraform plan, optional apply (`ENABLE_TERRAFORM_APPLY`), frontend build with `VITE_API_BASE_URL`, S3 sync, CloudFront invalidation, and smoke or pipeline checks when those steps are enabled. |

Run the test and typecheck scripts in CI or locally. Counts change as the suite
grows, so this README does not freeze a number.

```bash
npm test
npm run test:web
npm run typecheck && npm run typecheck:web
npm run lint
npm run test:terraform
```

## Local development

**Prerequisites:** Node.js 22 (`nvm use`) and npm.

```bash
git clone https://github.com/gerardinhoo/incidentlens-ai.git
cd incidentlens-ai
nvm use
npm install
npm --prefix apps/web install
```

```bash
# Terminal 1 — API. Enable the controlled test route only for a local demo.
cp .env.example .env
export ENABLE_TEST_ERROR_ENDPOINT=true
npm run dev

# Terminal 2 — UI at http://localhost:5173, with /api proxied to :3000.
# After Cognito is applied, copy the pool and client ids into apps/web/.env.local.
npm run dev:web
```

```bash
curl -i http://127.0.0.1:3000/health
```

Keep `enable_test_error_endpoint = false` on a shared deployment unless you are
running a controlled verification.

## Current limitations

- One dev stack. This repository does not claim production traffic or customers.
- The example configuration sets the incident analyzer to **fake**. Bedrock runs
  only when that setting is changed and the account has model access. This
  README does not claim the shared environment currently has Bedrock enabled.
- Slack is implemented and covered by tests. The screenshot above is a local
  webhook smoke test, not a deployed-channel capture.
- No WAF, no automated rollback, no multi-tenancy, and no autonomous remediation.
- The POST rate limit is in-process on one Lambda execution environment.
- Older screenshots and pipeline notes that predate the SQS ingest split are
  kept under `docs/screenshots/archive/` and in historical architecture notes.
  They are not the current design.

## Documentation

| Document                                                                                                 | Purpose                           |
| -------------------------------------------------------------------------------------------------------- | --------------------------------- |
| [docs/architecture/overview.md](docs/architecture/overview.md)                                           | Current architecture              |
| [docs/architecture/diagrams/README.md](docs/architecture/diagrams/README.md)                             | Diagram sources and export notes  |
| [docs/screenshots/README.md](docs/screenshots/README.md)                                                 | Screenshot inventory and captions |
| [docs/architecture/incident-notifications.md](docs/architecture/incident-notifications.md)               | SNS and optional Slack            |
| [docs/architecture/ai-assisted-incident-pipeline.md](docs/architecture/ai-assisted-incident-pipeline.md) | Enrichment and failure isolation  |
| [SECURITY.md](SECURITY.md)                                                                               | Security policy                   |
| [docs/runbooks/](docs/runbooks/)                                                                         | Operational runbooks              |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
