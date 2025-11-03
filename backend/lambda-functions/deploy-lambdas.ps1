# Navigate to the lambda-functions folder
cd $PSScriptRoot

# Install dependencies (if not already installed)
Write-Host "Installing Node.js dependencies..."
npm install uuid aws-sdk

# CloudFormation outputs
$TASKS_TABLE_NAME = (aws cloudformation describe-stacks `
    --stack-name task-management-infrastructure `
    --query 'Stacks[0].Outputs[?OutputKey==`TasksTableName`].OutputValue' `
    --output text)

$SNS_TOPIC_ARN = (aws sns list-topics `
    --query "Topics[?contains(TopicArn, 'task-management-notifications')].TopicArn" `
    --output text)

$LAMBDA_ROLE_ARN = "arn:aws:iam::080563426476:role/task-management-infrastructure-LambdaExecutionRole-Mq6GdqZ6gt85"
$FROM_EMAIL = "dharshini.b2023@vitstudent.ac.in"  # SES verified email

function Deploy-Lambda {
    param(
        [string]$FunctionNameSuffix,
        [string]$Handler,
        [hashtable]$EnvVariables
    )

    $FunctionName = "task-management-$FunctionNameSuffix"
    Write-Host "`nDeploying $FunctionName..." -ForegroundColor Cyan

    $ZipFile = "$FunctionName.zip"
    if (Test-Path $ZipFile) { Remove-Item $ZipFile -Force }

    # Zip the Lambda code (only the JS file and node_modules)
    & powershell -Command "Compress-Archive -Path '$FunctionNameSuffix.js', 'node_modules' -DestinationPath '$ZipFile' -Force"

    # Create environment JSON file
    $EnvJsonFile = "$FunctionName-env.json"
    $EnvData = @{ Variables = $EnvVariables }
    $EnvData | ConvertTo-Json -Compress | Out-File -Encoding ascii $EnvJsonFile

    # Try creating the Lambda function
    try {
        Write-Host "Attempting to create $FunctionName..."
        aws lambda create-function `
            --region us-east-1 `
            --function-name $FunctionName `
            --runtime nodejs18.x `
            --role $LAMBDA_ROLE_ARN `
            --handler $Handler `
            --zip-file "fileb://$ZipFile" `
            --timeout 30 `
            --memory-size 256 `
            --environment file://$EnvJsonFile

        Write-Host "✅ Successfully created $FunctionName." -ForegroundColor Green
    } catch {
        Write-Warning "Function $FunctionName may already exist. Updating code..."
        aws lambda update-function-code `
            --region us-east-1 `
            --function-name $FunctionName `
            --zip-file "fileb://$ZipFile"

        aws lambda update-function-configuration `
            --region us-east-1 `
            --function-name $FunctionName `
            --environment file://$EnvJsonFile

        Write-Host "🔄 Successfully updated $FunctionName." -ForegroundColor Yellow
    }

    # Clean up temporary files
    Remove-Item $ZipFile -Force
    Remove-Item $EnvJsonFile -Force
}

# -----------------------------
# Deploy all Lambda functions
# -----------------------------

# API Lambdas
$ApiEnv = @{ TASKS_TABLE_NAME = $TASKS_TABLE_NAME }
Deploy-Lambda "createTask" "createTask.handler" $ApiEnv
Deploy-Lambda "getTasks" "getTasks.handler" $ApiEnv
Deploy-Lambda "updateTask" "updateTask.handler" $ApiEnv
Deploy-Lambda "deleteTask" "deleteTask.handler" $ApiEnv

# Notification Lambda
$NotificationEnv = @{ SNS_TOPIC_ARN = $SNS_TOPIC_ARN; FROM_EMAIL = $FROM_EMAIL }
Deploy-Lambda "sendNotification" "sendNotification.handler" $NotificationEnv

Write-Host "`nAll Lambda functions deployed successfully! 🎉" -ForegroundColor Green
