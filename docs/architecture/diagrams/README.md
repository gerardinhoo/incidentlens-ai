# IncidentLens architecture diagrams (PORT-402)

Source of truth: PORT-401 architecture audit + repository Terraform/application code.

## Files

| File                          | Purpose                                                  |
| ----------------------------- | -------------------------------------------------------- |
| `incidentlens-runtime.drawio` | Editable runtime architecture (diagrams.net)             |
| `incidentlens-cicd.drawio`    | Editable CI/CD architecture (diagrams.net)               |
| `incidentlens-runtime.svg`    | Portfolio-ready runtime SVG (embedded AWS icons)         |
| `incidentlens-cicd.svg`       | Portfolio-ready CI/CD SVG (embedded AWS icons)           |
| `assets/`                     | Official AWS Architecture Icon PNGs used by the diagrams |

Icons are from the AWS Architecture Icons set (via AWS Icons for PlantUML distribution).

## Manual Draw.io → SVG/PNG export (optional)

1. Open [https://app.diagrams.net](https://app.diagrams.net) (or the desktop Draw.io app).
2. **File → Open** the `.drawio` file.
3. **File → Export as → SVG** (or PNG at 2×–3× scale for case studies).
4. Keep “Embed images” enabled if prompted.

## Notes

- Bedrock enrichment is labeled configuration-dependent / advisory.
- SQS DLQ redrive and CW → Ingest → SQS → Processor sequence are included.
- Automated rollback is intentionally omitted (not verified in PORT-401).
