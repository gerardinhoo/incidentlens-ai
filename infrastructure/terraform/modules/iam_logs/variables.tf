variable "role_name" {
  description = "Name of the processor Lambda execution role."
  type        = string
}

variable "log_group_arn" {
  description = "CloudWatch log group ARN this role may write to."
  type        = string
}

variable "incidents_table_arn" {
  description = "Optional DynamoDB incidents table ARN for PutItem. Null keeps logs-only."
  type        = string
  default     = null
  nullable    = true
}

variable "bedrock_invoke_resource_arns" {
  description = "Optional Bedrock model or inference-profile ARNs for Converse (bedrock:InvokeModel). Empty keeps Bedrock out of the policy."
  type        = list(string)
  default     = []
}

variable "sns_incident_topic_arn" {
  description = "Optional SNS topic ARN for sns:Publish. Null/empty keeps SNS out of the policy."
  type        = string
  default     = null
  nullable    = true
}

variable "sns_kms_key_arn" {
  description = "Optional CMK ARN for sns:Publish to an encrypted topic. Null keeps KMS out of the policy."
  type        = string
  default     = null
  nullable    = true
}

variable "sqs_send_queue_arn" {
  description = "Optional SQS queue ARN for sqs:SendMessage (ingest). Null keeps send out of the policy."
  type        = string
  default     = null
  nullable    = true
}

variable "sqs_consume_queue_arn" {
  description = "Optional SQS queue ARN for worker consume (Receive/Delete/GetQueueAttributes/ChangeMessageVisibility)."
  type        = string
  default     = null
  nullable    = true
}

variable "tags" {
  description = "Tags applied to the IAM role."
  type        = map(string)
  default     = {}
}
