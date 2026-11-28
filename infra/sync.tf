locals {
  cloud_sync_minutes = var.enforced_username == "" ? var.cloud_sync_interval_minutes : 0
}

resource "aws_dynamodb_table" "accounts" {
  name         = "${local.name}-accounts"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "ownerId"
  range_key    = "id"

  attribute {
    name = "ownerId"
    type = "S"
  }

  attribute {
    name = "id"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }
}

resource "aws_dynamodb_table" "sync" {
  name         = "${local.name}-sync"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "ownerId"
  range_key    = "id"

  attribute {
    name = "ownerId"
    type = "S"
  }

  attribute {
    name = "id"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }
}

resource "random_password" "credentials_key" {
  length  = 48
  special = false
}

resource "aws_iam_role_policy" "lambda_account_owners" {
  name = "list-account-owners"
  role = aws_iam_role.lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "dynamodb:Scan"
      Resource = aws_dynamodb_table.accounts.arn
    }]
  })
}

data "archive_file" "sync" {
  type        = "zip"
  source_file = "${path.module}/../apps/api/dist/sync.mjs"
  output_path = "${path.module}/.build/sync.zip"
}

resource "aws_lambda_function" "sync" {
  count            = local.cloud_sync_minutes > 0 ? 1 : 0
  function_name    = "${local.name}-sync"
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs24.x"
  handler          = "sync.handle"
  filename         = data.archive_file.sync.output_path
  source_code_hash = data.archive_file.sync.output_base64sha256
  timeout          = 300
  memory_size      = 512

  environment {
    variables = {
      for name, value in local.api_environment : name => value
      if value != "" && name != "AWS_LAMBDA_NODEJS_ENTRYPOINT"
    }
  }
}

resource "aws_cloudwatch_event_rule" "sync" {
  count               = local.cloud_sync_minutes > 0 ? 1 : 0
  name                = "${local.name}-sync"
  schedule_expression = local.cloud_sync_minutes == 1 ? "rate(1 minute)" : "rate(${local.cloud_sync_minutes} minutes)"
}

resource "aws_cloudwatch_event_target" "sync" {
  count = local.cloud_sync_minutes > 0 ? 1 : 0
  rule  = aws_cloudwatch_event_rule.sync[0].name
  arn   = aws_lambda_function.sync[0].arn
}

resource "aws_lambda_permission" "sync" {
  count         = local.cloud_sync_minutes > 0 ? 1 : 0
  statement_id  = "AllowScheduledSync"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.sync[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.sync[0].arn
}
