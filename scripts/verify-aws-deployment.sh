#!/usr/bin/env bash
# Read-only verification of deployed AWS resources (requires AWS CLI credentials/OIDC).
# Usage:
#   ./scripts/verify-aws-deployment.sh
# Env (typically from terraform output):
#   AWS_REGION
#   LAMBDA_FUNCTION_NAME (default: incidentlens-dev-api)
#   PROCESSOR_FUNCTION_NAME (default: incidentlens-dev-processor)
#   INGEST_FUNCTION_NAME (default: incidentlens-dev-ingest)
#   CANDIDATES_QUEUE_NAME (default: incidentlens-dev-incident-candidates)
#   API_ID or API_NAME (default name: incidentlens-dev-http-api)
#   DYNAMODB_TABLE_NAME (default: incidentlens-dev-incidents)
#   LAMBDA_LOG_GROUP (default: /aws/lambda/<api-function>)
#   PROCESSOR_LOG_GROUP (default: /aws/lambda/<processor-function>)
#   ACCESS_LOG_GROUP (default: /aws/apigateway/<api-function>-access)
#   EXPECTED_TIMEOUT (default: 30)
#   EXPECTED_MEMORY (default: 512)
#   EXPECTED_PROCESSOR_MEMORY (default: 256)
#   EXPECTED_RETENTION_DAYS (default: 30)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${VERIFY_OUT_DIR:-${ROOT}/artifacts/deployment-tests}"
mkdir -p "${OUT_DIR}"
SUMMARY="${OUT_DIR}/aws-verify-summary.md"
REPORT="${OUT_DIR}/aws-verify-status.json"

AWS_REGION="${AWS_REGION:-us-east-1}"
LAMBDA_FUNCTION_NAME="${LAMBDA_FUNCTION_NAME:-incidentlens-dev-api}"
PROCESSOR_FUNCTION_NAME="${PROCESSOR_FUNCTION_NAME:-incidentlens-dev-processor}"
INGEST_FUNCTION_NAME="${INGEST_FUNCTION_NAME:-incidentlens-dev-ingest}"
CANDIDATES_QUEUE_NAME="${CANDIDATES_QUEUE_NAME:-incidentlens-dev-incident-candidates}"
INGEST_LOG_GROUP="${INGEST_LOG_GROUP:-/aws/lambda/${INGEST_FUNCTION_NAME}}"
API_NAME="${API_NAME:-incidentlens-dev-http-api}"
API_ID="${API_ID:-}"
DYNAMODB_TABLE_NAME="${DYNAMODB_TABLE_NAME:-incidentlens-dev-incidents}"
LAMBDA_LOG_GROUP="${LAMBDA_LOG_GROUP:-/aws/lambda/${LAMBDA_FUNCTION_NAME}}"
PROCESSOR_LOG_GROUP="${PROCESSOR_LOG_GROUP:-/aws/lambda/${PROCESSOR_FUNCTION_NAME}}"
ACCESS_LOG_GROUP="${ACCESS_LOG_GROUP:-/aws/apigateway/${LAMBDA_FUNCTION_NAME}-access}"
EXPECTED_TIMEOUT="${EXPECTED_TIMEOUT:-30}"
EXPECTED_MEMORY="${EXPECTED_MEMORY:-512}"
EXPECTED_PROCESSOR_MEMORY="${EXPECTED_PROCESSOR_MEMORY:-256}"
EXPECTED_RETENTION_DAYS="${EXPECTED_RETENTION_DAYS:-30}"

pass=0
fail=0
declare -a RESULTS=()

log() { printf '%s\n' "$*"; }

record() {
  local name="$1" status="$2" detail="$3"
  RESULTS+=("${name}|${status}|${detail}")
  if [[ "${status}" == "PASS" ]]; then
    pass=$((pass + 1))
    log "PASS  ${name} — ${detail}"
  else
    fail=$((fail + 1))
    log "FAIL  ${name} — ${detail}" >&2
  fi
}

export AWS_DEFAULT_REGION="${AWS_REGION}"

if ! command -v aws >/dev/null 2>&1; then
  echo "ERROR: aws CLI is required" >&2
  exit 1
fi

if ! aws sts get-caller-identity >/dev/null 2>&1; then
  echo "ERROR: AWS credentials not available (OIDC/session required)" >&2
  exit 1
fi

verify_lambda() {
  local name="$1"
  local expected_memory="$2"
  local prefix="$3"
  local require_api_env="$4"

  if CFG="$(aws lambda get-function-configuration --function-name "${name}" --output json 2>/dev/null)"; then
    local runtime arch timeout memory state last role
    runtime="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["Runtime"])' <<<"${CFG}")"
    arch="$(python3 -c 'import json,sys; print(",".join(json.load(sys.stdin).get("Architectures") or []))' <<<"${CFG}")"
    timeout="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["Timeout"])' <<<"${CFG}")"
    memory="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["MemorySize"])' <<<"${CFG}")"
    state="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("State",""))' <<<"${CFG}")"
    last="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("LastUpdateStatus",""))' <<<"${CFG}")"
    role="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("Role",""))' <<<"${CFG}")"
    env_keys="$(python3 -c 'import json,sys; print(",".join(sorted((json.load(sys.stdin).get("Environment") or {}).get("Variables") or {})))' <<<"${CFG}")"

    [[ "${runtime}" == "nodejs22.x" ]] && record "${prefix}_runtime" "PASS" "${runtime}" || record "${prefix}_runtime" "FAIL" "got ${runtime}"
    [[ "${arch}" == *"arm64"* ]] && record "${prefix}_arch" "PASS" "${arch}" || record "${prefix}_arch" "FAIL" "got ${arch}"
    [[ "${timeout}" == "${EXPECTED_TIMEOUT}" ]] && record "${prefix}_timeout" "PASS" "${timeout}s" || record "${prefix}_timeout" "FAIL" "got ${timeout}"
    [[ "${memory}" == "${expected_memory}" ]] && record "${prefix}_memory" "PASS" "${memory}MB" || record "${prefix}_memory" "FAIL" "got ${memory}"
    [[ "${state}" == "Active" ]] && record "${prefix}_state" "PASS" "${state}" || record "${prefix}_state" "FAIL" "got ${state}"
    [[ "${last}" == "Successful" ]] && record "${prefix}_last_update" "PASS" "${last}" || record "${prefix}_last_update" "FAIL" "got ${last}"

    if [[ "${require_api_env}" == "true" ]]; then
      for key in NODE_ENV INCIDENT_REPOSITORY DYNAMODB_INCIDENTS_TABLE LOG_LEVEL; do
        if ! echo ",${env_keys}," | grep -q ",${key},"; then
          record "${prefix}_env_${key}" "FAIL" "missing env key"
        else
          record "${prefix}_env_${key}" "PASS" "present"
        fi
      done
    else
      # Processor: logs + DynamoDB + analyzer config (SCRUM-34 / SCRUM-38).
      for key in NODE_ENV SERVICE_NAME LOG_LEVEL INCIDENT_REPOSITORY DYNAMODB_INCIDENTS_TABLE INCIDENT_ANALYZER BEDROCK_MODEL_ID; do
        if ! echo ",${env_keys}," | grep -q ",${key},"; then
          record "${prefix}_env_${key}" "FAIL" "missing env key"
        else
          record "${prefix}_env_${key}" "PASS" "present"
        fi
      done
      repo_mode="$(python3 -c 'import json,sys; print(((json.load(sys.stdin).get("Environment") or {}).get("Variables") or {}).get("INCIDENT_REPOSITORY",""))' <<<"${CFG}")"
      if [[ "${repo_mode}" == "dynamodb" ]]; then
        record "${prefix}_env_INCIDENT_REPOSITORY_value" "PASS" "dynamodb"
      else
        record "${prefix}_env_INCIDENT_REPOSITORY_value" "FAIL" "got ${repo_mode}"
      fi
    fi

    printf '%s\n' "${CFG}" | python3 -c 'import json,sys; d=json.load(sys.stdin); d.get("Environment",{}).pop("Variables",None); json.dump({"FunctionName":d.get("FunctionName"),"Runtime":d.get("Runtime"),"Architectures":d.get("Architectures"),"Timeout":d.get("Timeout"),"MemorySize":d.get("MemorySize"),"State":d.get("State"),"LastUpdateStatus":d.get("LastUpdateStatus"),"Role":d.get("Role"),"EnvironmentKeys":sorted(((d.get("Environment") or {}).get("Variables") or {}).keys())}, open("'"${OUT_DIR}"'/'"${prefix}"'-config.sanitized.json","w"), indent=2)'
    echo "${role}"
  else
    record "${prefix}_exists" "FAIL" "function ${name} not found"
    echo ""
  fi
}

# --- API Lambda ---
API_ROLE="$(verify_lambda "${LAMBDA_FUNCTION_NAME}" "${EXPECTED_MEMORY}" "lambda" "true")"

# --- Processor Lambda ---
PROCESSOR_ROLE="$(verify_lambda "${PROCESSOR_FUNCTION_NAME}" "${EXPECTED_PROCESSOR_MEMORY}" "processor" "false")"

if [[ -n "${API_ROLE}" && -n "${PROCESSOR_ROLE}" && "${API_ROLE}" != "${PROCESSOR_ROLE}" ]]; then
  record "processor_role_distinct" "PASS" "processor role differs from API role"
elif [[ -n "${API_ROLE}" && -n "${PROCESSOR_ROLE}" ]]; then
  record "processor_role_distinct" "FAIL" "processor role matches API role"
fi

# Processor inline policy: PutItem + bedrock:InvokeModel + sns:Publish (scoped).
SNS_TOPIC_ARN="${SNS_INCIDENT_TOPIC_ARN:-}"
if [[ -z "${SNS_TOPIC_ARN}" ]] && command -v terraform >/dev/null 2>&1; then
  SNS_TOPIC_ARN="$(cd "${ROOT}/infrastructure/terraform/environments/dev" && terraform output -raw sns_incident_topic_arn 2>/dev/null || true)"
fi

if [[ -n "${PROCESSOR_ROLE}" ]]; then
  PROCESSOR_ROLE_NAME="$(basename "${PROCESSOR_ROLE}")"
  if POLICIES="$(aws iam list-role-policies --role-name "${PROCESSOR_ROLE_NAME}" --output json 2>/dev/null)"; then
    POLICY_NAME="$(python3 -c 'import json,sys; names=json.load(sys.stdin).get("PolicyNames") or []; print(names[0] if names else "")' <<<"${POLICIES}")"
    if [[ -n "${POLICY_NAME}" ]] && DOC="$(aws iam get-role-policy --role-name "${PROCESSOR_ROLE_NAME}" --policy-name "${POLICY_NAME}" --output json 2>/dev/null)"; then
      python3 - "${DOC}" "${DYNAMODB_TABLE_NAME}" "${SNS_TOPIC_ARN}" "${OUT_DIR}/processor-role-policy.sanitized.json" <<'PY'
import json, sys
doc = json.loads(sys.argv[1])
table = sys.argv[2]
topic = (sys.argv[3] or "").strip()
out_path = sys.argv[4]
policy = doc.get("PolicyDocument") or {}
stmts = policy.get("Statement") or []
actions = []
resources = []
for s in stmts:
    a = s.get("Action") or []
    if isinstance(a, str):
        a = [a]
    actions.extend(a)
    r = s.get("Resource") or []
    if isinstance(r, str):
        r = [r]
    resources.extend(r)
safe = {"actions": sorted(set(actions)), "resources": sorted(set(resources))}
json.dump(safe, open(out_path, "w"), indent=2)
has_put = "dynamodb:PutItem" in actions
scoped = any(table in r for r in resources)
has_bedrock = "bedrock:InvokeModel" in actions
has_sns = "sns:Publish" in actions
sns_scoped = (not topic) or any(topic == r or topic in r for r in resources)
allowed_bedrock = {"bedrock:InvokeModel"}
allowed_sns = {"sns:Publish"}
forbidden = [
    x for x in actions
    if x in (
        "dynamodb:*",
        "dynamodb:GetItem",
        "dynamodb:Scan",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
    )
    or (x.startswith("bedrock") and x not in allowed_bedrock)
    or (x.startswith("sns") and x not in allowed_sns)
]
open("/tmp/il_proc_iam", "w").write(
    "1" if has_put and scoped and has_bedrock and has_sns and sns_scoped and not forbidden else "0"
)
open("/tmp/il_proc_iam_detail", "w").write(
    f"put={has_put};scoped={scoped};bedrock={has_bedrock};sns={has_sns};sns_scoped={sns_scoped};forbidden={','.join(forbidden) or 'none'}"
)
PY
      IAM_OK="$(cat /tmp/il_proc_iam 2>/dev/null || echo 0)"
      IAM_DETAIL="$(cat /tmp/il_proc_iam_detail 2>/dev/null || echo unknown)"
      rm -f /tmp/il_proc_iam /tmp/il_proc_iam_detail
      if [[ "${IAM_OK}" == "1" ]]; then
        record "processor_dynamodb_putitem" "PASS" "PutItem scoped to ${DYNAMODB_TABLE_NAME}"
        record "processor_bedrock_invoke" "PASS" "bedrock:InvokeModel present (not bedrock:*)"
        record "processor_sns_publish" "PASS" "sns:Publish present and scoped"
      else
        record "processor_dynamodb_putitem" "FAIL" "${IAM_DETAIL}"
        record "processor_bedrock_invoke" "FAIL" "${IAM_DETAIL}"
        record "processor_sns_publish" "FAIL" "${IAM_DETAIL}"
      fi
    else
      record "processor_dynamodb_putitem" "FAIL" "could not read processor role policy"
      record "processor_bedrock_invoke" "FAIL" "could not read processor role policy"
      record "processor_sns_publish" "FAIL" "could not read processor role policy"
    fi
  else
    record "processor_dynamodb_putitem" "FAIL" "could not list processor role policies"
    record "processor_bedrock_invoke" "FAIL" "could not list processor role policies"
    record "processor_sns_publish" "FAIL" "could not list processor role policies"
  fi
fi

# API Lambda role must not gain Bedrock or SNS permissions.
if [[ -n "${API_ROLE}" ]]; then
  API_ROLE_NAME="$(basename "${API_ROLE}")"
  if API_POLICIES="$(aws iam list-role-policies --role-name "${API_ROLE_NAME}" --output json 2>/dev/null)"; then
    API_POLICY_NAME="$(python3 -c 'import json,sys; names=json.load(sys.stdin).get("PolicyNames") or []; print(names[0] if names else "")' <<<"${API_POLICIES}")"
    if [[ -n "${API_POLICY_NAME}" ]] && API_DOC="$(aws iam get-role-policy --role-name "${API_ROLE_NAME}" --policy-name "${API_POLICY_NAME}" --output json 2>/dev/null)"; then
      python3 - "${API_DOC}" <<'PY'
import json, sys
doc = json.loads(sys.argv[1])
actions = []
for s in (doc.get("PolicyDocument") or {}).get("Statement") or []:
    a = s.get("Action") or []
    if isinstance(a, str):
        a = [a]
    actions.extend(a)
open("/tmp/il_api_bedrock", "w").write(
    "0" if any(x.startswith("bedrock") for x in actions) else "1"
)
open("/tmp/il_api_sns", "w").write(
    "0" if any(x.startswith("sns") for x in actions) else "1"
)
PY
      if [[ "$(cat /tmp/il_api_bedrock 2>/dev/null || echo 0)" == "1" ]]; then
        record "api_no_bedrock_iam" "PASS" "API role has no Bedrock actions"
      else
        record "api_no_bedrock_iam" "FAIL" "API role unexpectedly includes Bedrock"
      fi
      if [[ "$(cat /tmp/il_api_sns 2>/dev/null || echo 0)" == "1" ]]; then
        record "api_no_sns_iam" "PASS" "API role has no SNS actions"
      else
        record "api_no_sns_iam" "FAIL" "API role unexpectedly includes SNS"
      fi
      rm -f /tmp/il_api_bedrock /tmp/il_api_sns
    else
      record "api_no_bedrock_iam" "FAIL" "could not read API role policy"
      record "api_no_sns_iam" "FAIL" "could not read API role policy"
    fi
  else
    record "api_no_bedrock_iam" "FAIL" "could not list API role policies"
    record "api_no_sns_iam" "FAIL" "could not list API role policies"
  fi
fi

# Function URL must not exist for processor
if URL_ERR="$(aws lambda get-function-url-config --function-name "${PROCESSOR_FUNCTION_NAME}" 2>&1)"; then
  record "processor_no_function_url" "FAIL" "unexpected Function URL present"
else
  if echo "${URL_ERR}" | grep -qiE 'ResourceNotFoundException|FunctionUrlConfig|does not have'; then
    record "processor_no_function_url" "PASS" "no Function URL"
  else
    record "processor_no_function_url" "FAIL" "unexpected error checking Function URL"
  fi
fi

# Worker consumes the candidates queue. Ingest is invoked by the log subscription.
if ESM_JSON="$(aws lambda list-event-source-mappings \
  --function-name "${PROCESSOR_FUNCTION_NAME}" --output json 2>/dev/null)"; then
  python3 - "${ESM_JSON}" "${CANDIDATES_QUEUE_NAME}" "${OUT_DIR}/processor-event-source.sanitized.json" <<'PY'
import json, sys
raw = json.loads(sys.argv[1])
queue = sys.argv[2]
out_path = sys.argv[3]
mappings = raw.get("EventSourceMappings") or []
safe = []
ok = False
for mapping in mappings:
    arn = mapping.get("EventSourceArn") or ""
    safe.append({
        "State": mapping.get("State"),
        "BatchSize": mapping.get("BatchSize"),
        "EventSourceArn": arn,
        "FunctionResponseTypes": mapping.get("FunctionResponseTypes") or [],
    })
    queue_name = arn.rsplit(":", 1)[-1]
    if (
        len(mappings) == 1
        and queue_name == queue
        and mapping.get("State") == "Enabled"
        and "ReportBatchItemFailures" in (mapping.get("FunctionResponseTypes") or [])
    ):
        ok = True
json.dump({"count": len(safe), "mappings": safe}, open(out_path, "w"), indent=2)
open("/tmp/il_esm_ok", "w").write("1" if ok else "0")
open("/tmp/il_esm_count", "w").write(str(len(mappings)))
PY
  ESM_OK="$(cat /tmp/il_esm_ok 2>/dev/null || echo 0)"
  ESM_COUNT="$(cat /tmp/il_esm_count 2>/dev/null || echo error)"
  rm -f /tmp/il_esm_ok /tmp/il_esm_count
  if [[ "${ESM_OK}" == "1" ]]; then
    record "processor_sqs_event_source" "PASS" "one enabled mapping for ${CANDIDATES_QUEUE_NAME}"
  else
    record "processor_sqs_event_source" "FAIL" "count=${ESM_COUNT} queue=${CANDIDATES_QUEUE_NAME}"
  fi
else
  record "processor_sqs_event_source" "FAIL" "could not list event source mappings"
fi

EXPECTED_SUB_FILTER_NAME="${EXPECTED_SUB_FILTER_NAME:-incidentlens-dev-api-incident-candidate}"
EXPECTED_FILTER_SNIPPET="${EXPECTED_FILTER_SNIPPET:-incident_candidate}"

# API log group must have exactly one subscription to ingest (not the worker).
if SUB_JSON="$(aws logs describe-subscription-filters \
  --log-group-name "${LAMBDA_LOG_GROUP}" --output json 2>/dev/null)"; then
  python3 - "${SUB_JSON}" "${INGEST_FUNCTION_NAME}" "${EXPECTED_SUB_FILTER_NAME}" "${EXPECTED_FILTER_SNIPPET}" "${OUT_DIR}/api-subscription.sanitized.json" <<'PY' || true
import json, sys
raw = json.loads(sys.argv[1])
processor = sys.argv[2]
expected_name = sys.argv[3]
snippet = sys.argv[4]
out_path = sys.argv[5]
filters = raw.get("subscriptionFilters") or []
safe = []
for f in filters:
    safe.append({
        "filterName": f.get("filterName"),
        "logGroupName": f.get("logGroupName"),
        "filterPattern": f.get("filterPattern"),
        "destinationArn": f.get("destinationArn"),
    })
json.dump({"count": len(safe), "filters": safe}, open(out_path, "w"), indent=2)
open("/tmp/il_sub_count", "w").write(str(len(filters)))
ok = False
for f in filters:
    dest = f.get("destinationArn") or ""
    pattern = f.get("filterPattern") or ""
    name = f.get("filterName") or ""
    if processor in dest and snippet in pattern and (name == expected_name or expected_name in name):
        ok = True
open("/tmp/il_sub_ok", "w").write("1" if ok else "0")
PY
  SUB_COUNT="$(cat /tmp/il_sub_count 2>/dev/null || echo error)"
  SUB_OK="$(cat /tmp/il_sub_ok 2>/dev/null || echo 0)"
  rm -f /tmp/il_sub_count /tmp/il_sub_ok
  if [[ "${SUB_COUNT}" == "1" && "${SUB_OK}" == "1" ]]; then
    record "api_log_subscription" "PASS" "filter→ingest with ${EXPECTED_FILTER_SNIPPET}"
  elif [[ "${SUB_COUNT}" == "error" ]]; then
    record "api_log_subscription" "FAIL" "could not parse subscription filters"
  else
    record "api_log_subscription" "FAIL" "count=${SUB_COUNT} match=${SUB_OK}"
  fi
else
  record "api_log_subscription" "FAIL" "could not describe subscription filters on ${LAMBDA_LOG_GROUP}"
fi

# Processor log group must NOT have a subscription (recursion prevention)
PROC_SUB_COUNT="$(aws logs describe-subscription-filters \
  --log-group-name "${PROCESSOR_LOG_GROUP}" \
  --query 'length(subscriptionFilters)' --output text 2>/dev/null || echo error)"
if [[ "${PROC_SUB_COUNT}" == "0" ]]; then
  record "processor_no_subscription" "PASS" "processor log group has no subscription"
elif [[ "${PROC_SUB_COUNT}" == "error" ]]; then
  record "processor_no_subscription" "FAIL" "could not describe processor subscription filters"
else
  record "processor_no_subscription" "FAIL" "found ${PROC_SUB_COUNT} filter(s) on processor logs"
fi

# Ingest resource policy must allow regional CloudWatch Logs invoke, scoped to the API log group.
# The worker has no resource policy; SQS invokes it through the event source mapping.
if POLICY_JSON="$(aws lambda get-policy --function-name "${INGEST_FUNCTION_NAME}" --output json 2>/dev/null)"; then
  python3 - "${POLICY_JSON}" "${AWS_REGION}" "${LAMBDA_LOG_GROUP}" "${OUT_DIR}/processor-policy.sanitized.json" <<'PY'
import json, sys
wrapper = json.loads(sys.argv[1])
region = sys.argv[2]
api_lg = sys.argv[3]
out_path = sys.argv[4]
policy = json.loads(wrapper.get("Policy") or "{}")
stmts = policy.get("Statement") or []
safe = []
ok = False
principal_needle = f"logs.{region}.amazonaws.com"
for s in stmts:
    principal = s.get("Principal")
    if isinstance(principal, dict):
        principal = principal.get("Service") or principal.get("AWS") or ""
    action = s.get("Action")
    source_arn = (s.get("Condition") or {}).get("ArnLike", {}).get("AWS:SourceArn") \
        or (s.get("Condition") or {}).get("ArnLike", {}).get("aws:SourceArn") \
        or ""
    safe.append({
        "Sid": s.get("Sid"),
        "Action": action,
        "Principal": principal,
        "SourceArn": source_arn,
    })
    if (
        action in ("lambda:InvokeFunction", ["lambda:InvokeFunction"])
        or (isinstance(action, list) and "lambda:InvokeFunction" in action)
    ) and principal_needle in str(principal) and api_lg in str(source_arn) and "*" != str(source_arn):
        ok = True
json.dump({"statements": safe}, open(out_path, "w"), indent=2)
open("/tmp/il_policy_ok", "w").write("1" if ok else "0")
PY
  POLICY_OK="$(cat /tmp/il_policy_ok 2>/dev/null || echo 0)"
  rm -f /tmp/il_policy_ok
  if [[ "${POLICY_OK}" == "1" ]]; then
    record "ingest_cw_logs_permission" "PASS" "logs.${AWS_REGION}.amazonaws.com scoped to API log group"
  else
    record "ingest_cw_logs_permission" "FAIL" "missing scoped CloudWatch Logs invoke permission"
  fi
else
  record "ingest_cw_logs_permission" "FAIL" "could not read ingest Lambda policy"
fi

# No account-level destination policy check beyond describe (read-only sniffs)
# Intentionally do not create/mutate destination policies.

# --- API Gateway HTTP API ---
if [[ -z "${API_ID}" ]]; then
  API_ID="$(aws apigatewayv2 get-apis --query "Items[?Name=='${API_NAME}'].ApiId | [0]" --output text 2>/dev/null || true)"
fi
if [[ -n "${API_ID}" && "${API_ID}" != "None" ]]; then
  record "api_exists" "PASS" "id=${API_ID}"
  STAGE="$(aws apigatewayv2 get-stage --api-id "${API_ID}" --stage-name '$default' --output json 2>/dev/null || true)"
  if [[ -n "${STAGE}" ]]; then
    auto="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("AutoDeploy"))' <<<"${STAGE}")"
    [[ "${auto}" == "True" || "${auto}" == "true" ]] && record "api_autodeploy" "PASS" "true" || record "api_autodeploy" "FAIL" "got ${auto}"
    record "api_stage" "PASS" "\$default exists"
  else
    record "api_stage" "FAIL" "\$default stage missing"
  fi

  ROUTE="$(aws apigatewayv2 get-routes --api-id "${API_ID}" --query "Items[?RouteKey=='\$default'] | [0]" --output json 2>/dev/null || true)"
  if [[ -n "${ROUTE}" && "${ROUTE}" != "null" ]]; then
    record "api_route" "PASS" "\$default route exists"
  else
    record "api_route" "FAIL" "\$default route missing"
  fi

  if aws apigatewayv2 get-integrations --api-id "${API_ID}" --output json >"${OUT_DIR}/.integrations.raw.json" 2>/dev/null \
    && python3 -c 'import json,sys; items=json.load(open(sys.argv[1])).get("Items") or []; assert any(i.get("IntegrationType")=="AWS_PROXY" and str(i.get("PayloadFormatVersion"))=="2.0" for i in items)' "${OUT_DIR}/.integrations.raw.json"; then
    record "api_integration" "PASS" "AWS_PROXY payload 2.0"
  else
    record "api_integration" "FAIL" "expected AWS_PROXY 2.0 integration"
  fi
  rm -f "${OUT_DIR}/.integrations.raw.json"

  ENDPOINT="$(aws apigatewayv2 get-api --api-id "${API_ID}" --query 'ApiEndpoint' --output text 2>/dev/null || true)"
  if [[ -n "${ENDPOINT}" && "${ENDPOINT}" == https://* ]]; then
    record "api_endpoint" "PASS" "available"
    echo "${ENDPOINT}" >"${OUT_DIR}/api-endpoint.txt"
  else
    record "api_endpoint" "FAIL" "missing endpoint"
  fi
else
  record "api_exists" "FAIL" "API ${API_NAME} not found"
fi

# --- CloudWatch log groups ---
for lg_name in "${LAMBDA_LOG_GROUP}" "${PROCESSOR_LOG_GROUP}" "${ACCESS_LOG_GROUP}"; do
  label="log_group_$(echo "${lg_name}" | tr '/-' '_')"
  RET="$(aws logs describe-log-groups --log-group-name-prefix "${lg_name}" \
    --query "logGroups[?logGroupName=='${lg_name}'].retentionInDays | [0]" --output text 2>/dev/null || echo None)"
  if [[ "${RET}" == "None" || -z "${RET}" ]]; then
    EXISTS="$(aws logs describe-log-groups --log-group-name-prefix "${lg_name}" \
      --query "logGroups[?logGroupName=='${lg_name}'].logGroupName | [0]" --output text 2>/dev/null || echo None)"
    if [[ "${EXISTS}" == "${lg_name}" ]]; then
      record "${label}" "FAIL" "exists but retention unset/unexpected"
    else
      record "${label}" "FAIL" "missing ${lg_name}"
    fi
  else
    if [[ "${RET}" == "${EXPECTED_RETENTION_DAYS}" ]]; then
      record "${label}" "PASS" "retention=${RET}"
    else
      record "${label}" "FAIL" "retention=${RET} expected ${EXPECTED_RETENTION_DAYS}"
    fi
  fi
done

# --- DynamoDB ---
if aws dynamodb describe-table --table-name "${DYNAMODB_TABLE_NAME}" --output json >"${OUT_DIR}/.dynamodb.raw.json" 2>/dev/null; then
  status="$(python3 -c 'import json; print(json.load(open("'"${OUT_DIR}"'/.dynamodb.raw.json"))["Table"]["TableStatus"])')"
  billing="$(python3 -c 'import json; t=json.load(open("'"${OUT_DIR}"'/.dynamodb.raw.json"))["Table"]; print((t.get("BillingModeSummary") or {}).get("BillingMode") or t.get("BillingMode") or "")')"
  key="$(python3 -c 'import json; ks=json.load(open("'"${OUT_DIR}"'/.dynamodb.raw.json"))["Table"]["KeySchema"]; print(",".join("%s=%s" % (k["AttributeName"], k["KeyType"]) for k in ks))')"
  [[ "${status}" == "ACTIVE" ]] && record "dynamodb_status" "PASS" "${status}" || record "dynamodb_status" "FAIL" "got ${status}"
  [[ "${billing}" == "PAY_PER_REQUEST" ]] && record "dynamodb_billing" "PASS" "${billing}" || record "dynamodb_billing" "FAIL" "got ${billing}"
  [[ "${key}" == *"id=HASH"* ]] && record "dynamodb_key" "PASS" "${key}" || record "dynamodb_key" "FAIL" "got ${key}"
  python3 -c 'import json; t=json.load(open("'"${OUT_DIR}"'/.dynamodb.raw.json"))["Table"]; json.dump({"TableName":t["TableName"],"TableStatus":t["TableStatus"],"KeySchema":t["KeySchema"],"BillingMode":(t.get("BillingModeSummary") or {}).get("BillingMode")}, open("'"${OUT_DIR}"'/dynamodb.sanitized.json","w"), indent=2)'
  rm -f "${OUT_DIR}/.dynamodb.raw.json"
else
  record "dynamodb_exists" "FAIL" "table ${DYNAMODB_TABLE_NAME} not found"
fi

{
  echo "# AWS deployment verification"
  echo ""
  echo "- Region: \`${AWS_REGION}\`"
  echo "- API Lambda: \`${LAMBDA_FUNCTION_NAME}\`"
  echo "- Processor Lambda: \`${PROCESSOR_FUNCTION_NAME}\`"
  echo "- Passed: ${pass}"
  echo "- Failed: ${fail}"
  echo ""
  echo "| Check | Result | Detail |"
  echo "| --- | --- | --- |"
  for row in "${RESULTS[@]}"; do
    IFS='|' read -r name status detail <<<"${row}"
    echo "| ${name} | ${status} | ${detail} |"
  done
} >"${SUMMARY}"

python3 - "${REPORT}" "${pass}" "${fail}" <<'PY'
import json, sys
out, passed, failed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
json.dump({"passed": passed, "failed": failed}, open(out, "w"), indent=2)
PY

log "Summary written to ${SUMMARY}"
if [[ "${fail}" -ne 0 ]]; then
  exit 1
fi
echo "==> AWS deployment verification passed"
