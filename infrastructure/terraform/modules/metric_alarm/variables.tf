variable "alarm_name" {
  description = "CloudWatch alarm name."
  type        = string
}

variable "alarm_description" {
  description = "Human-readable alarm description."
  type        = string
}

variable "namespace" {
  description = "CloudWatch metric namespace (for example AWS/Lambda)."
  type        = string
}

variable "metric_name" {
  description = "CloudWatch metric name (for example Errors)."
  type        = string
}

variable "dimensions" {
  description = "Metric dimensions."
  type        = map(string)
}

variable "statistic" {
  description = "Metric statistic."
  type        = string
  default     = "Sum"
}

variable "period" {
  description = "Period in seconds. Demo default is 5 minutes."
  type        = number
  default     = 300
}

variable "evaluation_periods" {
  description = "Consecutive periods that must breach before ALARM."
  type        = number
  default     = 1
}

variable "threshold" {
  description = "Alarm threshold."
  type        = number
  default     = 1
}

variable "comparison_operator" {
  description = "How the metric is compared to the threshold."
  type        = string
  default     = "GreaterThanOrEqualToThreshold"
}

variable "treat_missing_data" {
  description = "Missing-data behavior. notBreaching avoids noise on idle demo."
  type        = string
  default     = "notBreaching"
}

variable "alarm_actions" {
  description = "SNS topic ARNs (or other actions) when the alarm enters ALARM."
  type        = list(string)
}

variable "tags" {
  description = "Tags applied to the alarm."
  type        = map(string)
  default     = {}
}
