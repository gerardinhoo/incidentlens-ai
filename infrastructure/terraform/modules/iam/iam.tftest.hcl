# Policy documents are computed locally. Use a dummy AWS provider config so CI
# runners without credentials can still `terraform test` (no live AWS calls).
provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
}

run "lambda_execution_policy_least_privilege" {
  command = plan

  variables {
    role_name           = "incidentlens-dev-api-lambda-role"
    api_log_group_arn   = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-api"
    incidents_table_arn = "arn:aws:dynamodb:us-east-1:123456789012:table/incidentlens-dev-incidents"
  }

  assert {
    condition = (
      strcontains(data.aws_iam_policy_document.api_lambda.json, "logs:CreateLogStream") &&
      strcontains(data.aws_iam_policy_document.api_lambda.json, "logs:PutLogEvents")
    )
    error_message = "Policy must allow logs:CreateLogStream and logs:PutLogEvents"
  }

  assert {
    condition = (
      strcontains(data.aws_iam_policy_document.api_lambda.json, "dynamodb:PutItem") &&
      strcontains(data.aws_iam_policy_document.api_lambda.json, "dynamodb:GetItem") &&
      strcontains(data.aws_iam_policy_document.api_lambda.json, "dynamodb:Query")
    )
    error_message = "Policy must allow dynamodb PutItem, GetItem, and Query"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.api_lambda.json, "dynamodb:Scan")
    error_message = "List must Query the GSI; Scan must not remain on the API role"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.api_lambda.json, "arn:aws:dynamodb:us-east-1:123456789012:table/incidentlens-dev-incidents")
    error_message = "DynamoDB access must be scoped to the incidents table ARN"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.api_lambda.json, "arn:aws:dynamodb:us-east-1:123456789012:table/incidentlens-dev-incidents/index/")
    error_message = "Query must be allowed on the incidents table GSI"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.api_lambda.json, "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-api")
    error_message = "Log access must be scoped to the API Lambda log group"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.api_lambda.json, "AdministratorAccess")
    error_message = "Must not reference AdministratorAccess"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.api_lambda.json, "\"iam:*\"")
    error_message = "Must not grant iam:*"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.api_lambda.json, "\"dynamodb:*\"")
    error_message = "Must not grant dynamodb:*"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.api_lambda.json, "\"logs:*\"")
    error_message = "Must not grant logs:*"
  }

  assert {
    condition = anytrue([
      for s in jsondecode(data.aws_iam_policy_document.api_lambda.json).Statement :
      contains(flatten([s.Action]), "dynamodb:PutItem")
    ])
    error_message = "Decoded policy must include dynamodb:PutItem action"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.lambda_assume_role.json, "lambda.amazonaws.com")
    error_message = "Assume-role policy must trust lambda.amazonaws.com"
  }

  assert {
    condition     = aws_iam_role.api_lambda.name == "incidentlens-dev-api-lambda-role"
    error_message = "Role name must match the supplied variable"
  }
}
