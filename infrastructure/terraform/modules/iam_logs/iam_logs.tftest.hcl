# Processor IAM role — dummy AWS provider so CI needs no credentials.
provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
}

run "processor_logs_only_without_table" {
  command = plan

  variables {
    role_name     = "incidentlens-dev-processor-role"
    log_group_arn = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
  }

  assert {
    condition = (
      strcontains(data.aws_iam_policy_document.processor.json, "logs:CreateLogStream") &&
      strcontains(data.aws_iam_policy_document.processor.json, "logs:PutLogEvents")
    )
    error_message = "Policy must allow CreateLogStream and PutLogEvents"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:")
    error_message = "Without incidents_table_arn, policy must not contain DynamoDB"
  }
}

run "processor_put_item_when_table_provided" {
  command = plan

  variables {
    role_name           = "incidentlens-dev-processor-role"
    log_group_arn       = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
    incidents_table_arn = "arn:aws:dynamodb:us-east-1:123456789012:table/incidentlens-dev-incidents"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:PutItem")
    error_message = "Policy must allow dynamodb:PutItem when table ARN is set"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "table/incidentlens-dev-incidents")
    error_message = "PutItem must be scoped to the incidents table ARN"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:*")
    error_message = "Must not grant dynamodb:*"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:GetItem")
    error_message = "Must not grant GetItem"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:Scan")
    error_message = "Must not grant Scan"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:UpdateItem")
    error_message = "Must not grant UpdateItem"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:DeleteItem")
    error_message = "Must not grant DeleteItem"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "bedrock")
    error_message = "Without bedrock_invoke_resource_arns, policy must not contain Bedrock"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sns:")
    error_message = "Must not contain SNS permissions"
  }
}

run "processor_bedrock_invoke_when_arns_provided" {
  command = plan

  variables {
    role_name     = "incidentlens-dev-processor-role"
    log_group_arn = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
    bedrock_invoke_resource_arns = [
      "arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-lite-v1:0",
    ]
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "bedrock:InvokeModel")
    error_message = "Policy must allow bedrock:InvokeModel when model ARNs are set"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "foundation-model/amazon.nova-lite-v1:0")
    error_message = "InvokeModel must be scoped to the configured model ARN"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "bedrock:*")
    error_message = "Must not grant bedrock:*"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sns:")
    error_message = "Must not contain SNS permissions"
  }
}

run "processor_sns_publish_when_topic_provided" {
  command = plan

  variables {
    role_name              = "incidentlens-dev-processor-role"
    log_group_arn          = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
    sns_incident_topic_arn = "arn:aws:sns:us-east-1:123456789012:incidentlens-dev-incidents"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "sns:Publish")
    error_message = "Policy must allow sns:Publish when topic ARN is set"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "arn:aws:sns:us-east-1:123456789012:incidentlens-dev-incidents")
    error_message = "Publish must be scoped to the exact topic ARN"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sns:*")
    error_message = "Must not grant sns:*"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sns:Subscribe")
    error_message = "Must not grant sns:Subscribe"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sns:CreateTopic")
    error_message = "Must not grant sns:CreateTopic"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "kms:")
    error_message = "Without sns_kms_key_arn, policy must not contain KMS"
  }
}

run "processor_kms_when_sns_key_provided" {
  command = plan

  variables {
    role_name              = "incidentlens-dev-processor-role"
    log_group_arn          = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
    sns_incident_topic_arn = "arn:aws:sns:us-east-1:123456789012:incidentlens-dev-incidents"
    sns_kms_key_arn        = "arn:aws:kms:us-east-1:123456789012:key/11111111-2222-3333-4444-555555555555"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "kms:GenerateDataKey")
    error_message = "Processor must use the SNS CMK when publishing"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "kms:Decrypt")
    error_message = "Processor must decrypt with the SNS CMK when publishing"
  }
}

run "ingest_send_message_when_queue_provided" {
  command = plan

  variables {
    role_name          = "incidentlens-dev-ingest-role"
    log_group_arn      = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-ingest"
    sqs_send_queue_arn = "arn:aws:sqs:us-east-1:123456789012:incidentlens-dev-incident-candidates"
  }

  assert {
    condition     = strcontains(data.aws_iam_policy_document.processor.json, "sqs:SendMessage")
    error_message = "Ingest policy must allow sqs:SendMessage when send queue ARN is set"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sqs:ReceiveMessage")
    error_message = "Ingest must not consume the queue"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "dynamodb:")
    error_message = "Ingest must not receive DynamoDB permissions"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "bedrock")
    error_message = "Ingest must not receive Bedrock permissions"
  }
}

run "worker_consume_when_queue_provided" {
  command = plan

  variables {
    role_name             = "incidentlens-dev-processor-role"
    log_group_arn         = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/incidentlens-dev-processor"
    sqs_consume_queue_arn = "arn:aws:sqs:us-east-1:123456789012:incidentlens-dev-incident-candidates"
  }

  assert {
    condition = (
      strcontains(data.aws_iam_policy_document.processor.json, "sqs:ReceiveMessage") &&
      strcontains(data.aws_iam_policy_document.processor.json, "sqs:DeleteMessage") &&
      strcontains(data.aws_iam_policy_document.processor.json, "sqs:GetQueueAttributes")
    )
    error_message = "Worker policy must allow Receive/Delete/GetQueueAttributes"
  }

  assert {
    condition     = !strcontains(data.aws_iam_policy_document.processor.json, "sqs:SendMessage")
    error_message = "Worker must not send to the candidates queue"
  }
}
