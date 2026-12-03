data "archive_file" "sign_up" {
  type        = "zip"
  source_file = "${path.module}/../apps/api/dist/signup.mjs"
  output_path = "${path.module}/.build/signup.zip"
}

resource "aws_iam_role" "sign_up" {
  name = "${local.name}-sign-up"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "sign_up_logs" {
  role       = aws_iam_role.sign_up.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_lambda_function" "sign_up" {
  function_name    = "${local.name}-sign-up"
  role             = aws_iam_role.sign_up.arn
  runtime          = "nodejs24.x"
  handler          = "signup.handle"
  filename         = data.archive_file.sign_up.output_path
  source_code_hash = data.archive_file.sign_up.output_base64sha256
  timeout          = 5

  environment {
    variables = merge(
      { SELF_SERVICE_REGISTRATION = tostring(var.self_service_registration) },
      var.users == "" ? {} : { USERS = var.users },
    )
  }
}

resource "aws_lambda_permission" "sign_up" {
  statement_id  = "AllowCognitoPreSignUp"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.sign_up.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.main.arn
}
