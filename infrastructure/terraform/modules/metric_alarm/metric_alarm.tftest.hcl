provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
}

run "lambda_errors_alarm_contract" {
  command = plan

  variables {
    alarm_name        = "incidentlens-dev-api-errors"
    alarm_description = "API Lambda Errors >= 1 in 5 minutes"
    namespace         = "AWS/Lambda"
    metric_name       = "Errors"
    dimensions = {
      FunctionName = "incidentlens-dev-api"
    }
    alarm_actions = [
      "arn:aws:sns:us-east-1:123456789012:incidentlens-dev-incidents",
    ]
    tags = {
      Project     = "IncidentLensAI"
      Environment = "dev"
      ManagedBy   = "Terraform"
    }
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.alarm_name == "incidentlens-dev-api-errors"
    error_message = "Alarm name must follow project-environment-function-errors"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.namespace == "AWS/Lambda"
    error_message = "API error alarm must use the AWS/Lambda namespace"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.metric_name == "Errors"
    error_message = "API error alarm must watch the Errors metric"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.threshold == 1
    error_message = "Demo threshold must be >= 1"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.period == 300
    error_message = "Demo period must be 5 minutes"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.evaluation_periods == 1
    error_message = "Demo evaluation periods must be 1"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.statistic == "Sum"
    error_message = "Error count must use Sum"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.treat_missing_data == "notBreaching"
    error_message = "Idle demo must not alarm on missing data"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.dimensions["FunctionName"] == "incidentlens-dev-api"
    error_message = "Alarm must be scoped to the API function"
  }
}

run "dlq_depth_alarm_contract" {
  command = plan

  variables {
    alarm_name        = "incidentlens-dev-incident-candidates-dlq-depth"
    alarm_description = "Incident candidate DLQ has at least one visible message"
    namespace         = "AWS/SQS"
    metric_name       = "ApproximateNumberOfVisibleMessages"
    dimensions = {
      QueueName = "incidentlens-dev-incident-candidates-dlq"
    }
    alarm_actions = [
      "arn:aws:sns:us-east-1:123456789012:incidentlens-dev-incidents",
    ]
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.namespace == "AWS/SQS"
    error_message = "DLQ depth alarm must use the AWS/SQS namespace"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.metric_name == "ApproximateNumberOfVisibleMessages"
    error_message = "DLQ depth alarm must watch visible message count"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.threshold == 1
    error_message = "DLQ must alarm when at least one message is visible"
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.this.dimensions["QueueName"] == "incidentlens-dev-incident-candidates-dlq"
    error_message = "DLQ depth alarm must be scoped to the candidates DLQ"
  }
}
