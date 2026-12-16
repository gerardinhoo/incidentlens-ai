# Screenshots

Images for the root README and a future portfolio case study. Captures are
real UI or real Slack output. Nothing in this folder is a mock of a state the
product did not show.

## Current files

| File                            | What it shows                                                                                                                                           | Use                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `login.png`                     | Invite-only sign-in on the current layout. Browser chrome cropped.                                                                                      | Auth section                                                 |
| `incidents-dashboard.png`       | Current incident queue: counts, filters, mixed demo incidents                                                                                           | **Primary project preview**                                  |
| `incident-detail.png`           | Current detail layout: status history and ownership. Analysis was still pending in this capture                                                         | Lifecycle and ownership. Not the AI proof                    |
| `incident-ai-analysis.png`      | Completed AI analysis displayed for a demo checkout incident, including summary, possible cause, recommended actions, and verification guidance.        | AI-assisted investigation preview                            |
| `slack-notification.png`        | Local Incoming Webhook smoke test. Incident id `local-slack-test`. Message states that AI analysis was unavailable. Link is `http://localhost:5173/...` | Show the Slack payload shape. Caption it as a **local** test |
| `cicd-pull-request-success.png` | GitHub Actions pull-request checks passing. Plan/apply is skipped, which is expected on a pull request                                                  | CI validation, not a production deploy                       |
| `cicd-deployment-failure.png`   | A failed main-branch deployment run for the same workflow                                                                                               | Deployment failure feedback                                  |
| `cicd-deployment-success.png`   | Successful main-branch deployment showing AWS OIDC, Terraform validation, plan, and apply.                                                              | Deployment evidence                                          |

## Pending public screenshots

| Expected name          | Why it is missing                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| Deployed Slack message | The Slack image above is a local smoke test, not a message produced by the deployed processor |

Do not rename the pending-analysis detail shot to `incident-ai-analysis.png`.
That would claim a UI state this file does not show.

## Local archive

Uncropped originals and historical screenshots are retained locally
under `docs/screenshots/archive/` for reference.

The archive is intentionally excluded from version control and is
not distributed with the public repository. Only reviewed screenshots
listed under Current files are intended for publication.

## Cropping

Public files drop the browser tab strip, bookmark bar, and address bar. The
Slack file drops the channel header and the member-join lines so a personal
name is not part of the published image. Application content, the webhook
wording, and the localhost link are unchanged.
