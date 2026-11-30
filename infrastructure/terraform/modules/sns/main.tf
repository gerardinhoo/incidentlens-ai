data "aws_iam_policy_document" "sns_kms" {
  statement {
    sid    = "EnableAccountRoot"
    effect = "Allow"
    actions = [
      "kms:*",
    ]
    resources = ["*"]

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${var.aws_account_id}:root"]
    }
  }

  statement {
    sid    = "AllowSnsUseOfTheKey"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:DescribeKey",
      "kms:Encrypt",
      "kms:GenerateDataKey*",
    ]
    resources = ["*"]

    principals {
      type        = "Service"
      identifiers = ["sns.amazonaws.com"]
    }
  }

  # CloudWatch cannot publish to topics encrypted with alias/aws/sns.
  statement {
    sid    = "AllowCloudWatchAlarmsUseOfTheKey"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:GenerateDataKey*",
    ]
    resources = ["*"]

    principals {
      type        = "Service"
      identifiers = ["cloudwatch.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
  }
}

resource "aws_kms_key" "sns" {
  description             = "CMK for ${var.topic_name} so CloudWatch alarms can publish"
  deletion_window_in_days = 7
  enable_key_rotation     = true
  policy                  = data.aws_iam_policy_document.sns_kms.json
  tags                    = var.tags
}

resource "aws_kms_alias" "sns" {
  name          = "alias/${var.topic_name}"
  target_key_id = aws_kms_key.sns.key_id
}

resource "aws_sns_topic" "incidents" {
  name = var.topic_name

  kms_master_key_id = aws_kms_key.sns.arn

  tags = var.tags
}

data "aws_iam_policy_document" "sns_topic" {
  statement {
    sid    = "AllowCloudWatchAlarmsPublish"
    effect = "Allow"
    actions = [
      "sns:Publish",
    ]
    resources = [
      aws_sns_topic.incidents.arn,
    ]

    principals {
      type        = "Service"
      identifiers = ["cloudwatch.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
  }
}

resource "aws_sns_topic_policy" "incidents" {
  arn    = aws_sns_topic.incidents.arn
  policy = data.aws_iam_policy_document.sns_topic.json
}

resource "aws_sns_topic_subscription" "email" {
  count = var.notification_email != null && trimspace(var.notification_email) != "" ? 1 : 0

  topic_arn = aws_sns_topic.incidents.arn
  protocol  = "email"
  endpoint  = trimspace(var.notification_email)
}
