# IncidentLens architecture diagrams

Editable sources and the SVG files linked from the root README.

Public titles:

- IncidentLens AI — Runtime Architecture
- IncidentLens AI — CI/CD Architecture

## Files

| File                          | Purpose                                                  |
| ----------------------------- | -------------------------------------------------------- |
| `incidentlens-runtime.drawio` | Editable runtime diagram (diagrams.net)                  |
| `incidentlens-cicd.drawio`    | Editable CI/CD diagram (diagrams.net)                    |
| `incidentlens-runtime.svg`    | Runtime diagram used in the README                       |
| `incidentlens-cicd.svg`       | CI/CD diagram used in the README                         |
| `assets/`                     | Official AWS Architecture Icon PNGs used by the diagrams |

Icons are from the AWS Architecture Icons set.

## What the runtime diagram shows

CloudWatch Logs → Ingest Lambda → SQS → Processor Lambda → DynamoDB, then
optional Bedrock, then SNS for high or critical severity.

Slack is called out as optional. The processor posts directly to an Incoming
Webhook. The diagram does not route Slack through SNS.

Bedrock is labeled optional. Example Terraform keeps the analyzer on `fake`
until Bedrock is explicitly enabled. Analysis text is advisory.

The diagram does not include WAF, a custom domain, X-Ray, or automated rollback.
Those are not part of this stack.

## What the CI/CD diagram shows

Pull-request checks do not change AWS. Main-branch and manual deployment use
GitHub OIDC, Terraform plan/apply, artifact and frontend S3 publishing,
CloudFront invalidation, and smoke checks. There is no rollback stage.

## Export

1. Open [https://app.diagrams.net](https://app.diagrams.net) or the Draw.io desktop app.
2. **File → Open** the `.drawio` file.
3. **File → Export as → SVG** (or PNG at 2× for a slide).
4. Keep image embedding enabled if prompted.

The checked-in SVG is the file GitHub renders. After a Draw.io edit, export
again and replace the matching SVG so the README does not drift.

## Local testing versus the deployed path

The diagrams describe the Terraform wiring in this repository. Whether Bedrock
model access, the SNS email subscription, and the Slack webhook are turned on
in a live account depends on tfvars and account setup. Those toggles are not
drawn as required hops.
