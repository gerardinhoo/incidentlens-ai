output "topic_arn" {
  description = "Incident notification SNS topic ARN."
  value       = aws_sns_topic.incidents.arn
}

output "kms_key_arn" {
  description = "Customer-managed KMS key ARN encrypting the topic (required for CloudWatch alarm actions)."
  value       = aws_kms_key.sns.arn
}

output "topic_name" {
  description = "Incident notification SNS topic name."
  value       = aws_sns_topic.incidents.name
}

output "email_subscription_arn" {
  description = "Email subscription ARN when configured; null otherwise."
  value       = length(aws_sns_topic_subscription.email) > 0 ? aws_sns_topic_subscription.email[0].arn : null
}
