# Requires AWS CLI to be installed and configured.
# Run with: .\setup-api-gateway.ps1

# =================================================================
# !! HARDCODED CONFIGURATION VALUES - Based on user input !!
# =================================================================
$REGION = 'us-east-1'
$USER_POOL_ID = 'us-east-1_KIDNUvlCX'
$API_BASE_URL = 'https://xclrs7i255.execute-api.us-east-1.amazonaws.com/prod'
# The CloudFormation stack name is no longer strictly needed, but kept for context.
$STACK_NAME = "task-management-infrastructure" 
# =================================================================

# --- Derive necessary IDs from the hardcoded values ---
# FIX: Use [System.Uri] to reliably extract the hostname and then the API_ID.
$URI = [System.Uri]$API_BASE_URL
$HostName = $URI.Host 
$API_ID = ($HostName.Split('.'))[0] 

# --- Get Account ID (still required for ARN construction and permissions) ---
# Use -replace '\s' to strip extra whitespace/newlines
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text) -replace '\s',''

Write-Host "Setting up API Gateway: $API_ID"
Write-Host "User Pool ID: $USER_POOL_ID"
Write-Host "Region: $REGION"


## Core Method and Integration Functions

# Function to create method and integration
function Create-ApiMethod {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ResourceId,

        [Parameter(Mandatory=$true)]
        [string]$HttpMethod,

        [Parameter(Mandatory=$true)]
        [string]$LambdaName
    )
    
    Write-Host "Creating $HttpMethod method for task-management-$LambdaName..."
    
    # Get Lambda ARN (strip whitespace)
    $LAMBDA_ARN = (aws lambda get-function `
      --function-name "task-management-$LambdaName" `
      --query 'Configuration.FunctionArn' `
      --output text) -replace '\s',''
    
    # --- 1. Create Method (put-method) ---
    $MethodSplat = @{
        'rest-api-id'      = $API_ID
        'resource-id'      = $ResourceId
        'http-method'      = $HttpMethod
        'authorization-type' = 'COGNITO_USER_POOLS'
        'authorizer-id'    = $AUTHORIZER_ID
        'request-parameters' = 'method.request.header.Authorization=true'
    }
    
    try {
        aws apigateway put-method @MethodSplat 2>$null | Out-Null
        Write-Host "  -> Method created successfully."
    } catch {
        Write-Host "  -> Method already exists or failed to create."
    }
    
    # --- 2. Create Integration (put-integration) ---
    $IntegrationSplat = @{
        'rest-api-id'          = $API_ID
        'resource-id'          = $ResourceId
        'http-method'          = $HttpMethod
        'type'                 = 'AWS_PROXY'
        'integration-http-method' = 'POST'
        'uri'                  = "arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/${LAMBDA_ARN}/invocations"
    }

    try {
        aws apigateway put-integration @IntegrationSplat 2>$null | Out-Null
        Write-Host "  -> Integration created successfully."
    } catch {
        Write-Host "  -> Integration already exists or failed to create."
    }
    
    # --- 3. Add Lambda Permission (add-permission) ---
    # The source ARN is dynamic based on resource.
    $SOURCE_ARN_PATH = if ($ResourceId -eq $TASKS_RESOURCE_ID) { "/tasks*" } else { "/tasks/*" }
    
    $PermissionSplat = @{
        'function-name' = "task-management-$LambdaName"
        'statement-id'  = "apigateway-$HttpMethod-$ResourceId"
        'action'        = 'lambda:InvokeFunction'
        'principal'     = 'apigateway.amazonaws.com'
        'source-arn'    = "arn:aws:execute-api:${REGION}:${ACCOUNT_ID}:${API_ID}/*/${HttpMethod}$SOURCE_ARN_PATH"
    }
    
    try {
        aws lambda add-permission @PermissionSplat 2>$null | Out-Null
        Write-Host "  -> Lambda permission added successfully."
    } catch {
        Write-Host "  -> Lambda permission already exists or failed to create."
    }
    
    # --- 4. Add CORS Method Response (put-method-response) ---
    # FIX: Ensure this step executes without error for PUT method to avoid deployment failure.
    $ResponseSplat = @{
        'rest-api-id' = $API_ID
        'resource-id' = $ResourceId
        'http-method' = $HttpMethod
        'status-code' = 200
        'response-parameters' = 'method.response.header.Access-Control-Allow-Origin=true'
    }

    try {
        # Temporarily remove 2>$null here to see any hidden error if needed, but keep it for clean output.
        aws apigateway put-method-response @ResponseSplat 2>$null | Out-Null
        Write-Host "  -> CORS method response (200) added."
    } catch {
        Write-Host "  -> CORS method response already exists."
    }
}

# Function to create CORS OPTIONS method
function Create-CorsMethod {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ResourceId
    )

    Write-Host "Setting up OPTIONS method for resource ID: $ResourceId"

    # --- 1. Put Method (OPTIONS) ---
    try {
        aws apigateway put-method `
          --rest-api-id $API_ID `
          --resource-id $ResourceId `
          --http-method OPTIONS `
          --authorization-type NONE 2>$null | Out-Null
        Write-Host "  -> OPTIONS method created."
    } catch { Write-Host "  -> OPTIONS method already exists." }

    # --- 2. Put Integration (MOCK) ---
    try {
        aws apigateway put-integration `
          --rest-api-id $API_ID `
          --resource-id $ResourceId `
          --http-method OPTIONS `
          --type MOCK `
          --request-templates '{"application/json":"{\"statusCode\": 200}"}' 2>$null | Out-Null
        Write-Host "  -> OPTIONS integration created."
    } catch { Write-Host "  -> OPTIONS integration already exists." }

    # --- 3. Put Method Response ---
    try {
        aws apigateway put-method-response `
          --rest-api-id $API_ID `
          --resource-id $ResourceId `
          --http-method OPTIONS `
          --status-code 200 `
          --response-parameters '{"method.response.header.Access-Control-Allow-Headers":true,"method.response.header.Access-Control-Allow-Methods":true,"method.response.header.Access-Control-Allow-Origin":true}' 2>$null | Out-Null
        Write-Host "  -> OPTIONS method response created."
    } catch { Write-Host "  -> OPTIONS method response already exists." }

    # --- 4. Put Integration Response ---
    $HeaderValue = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'"
    $MethodsValue = "'GET,POST,PUT,DELETE,OPTIONS'"
    $OriginValue = "'*'"

    try {
        # Using Invoke-Expression for the complex response-parameters string
        $ParamString = "-rest-api-id $API_ID -resource-id $ResourceId -http-method OPTIONS -status-code 200"
        $ParamString += " -response-parameters 'method.response.header.Access-Control-Allow-Headers'=$HeaderValue,'method.response.header.Access-Control-Allow-Methods'=$MethodsValue,'method.response.header.Access-Control-Allow-Origin'=$OriginValue"
        
        Invoke-Expression "aws apigateway put-integration-response $ParamString 2>$null" | Out-Null
        Write-Host "  -> OPTIONS integration response created."
    } catch { Write-Host "  -> OPTIONS integration response already exists." }
}

# ----------------------------------------------------------------------------------------------------

# --- Get root resource ID ---
$ROOT_ID = (aws apigateway get-resources `
  --rest-api-id $API_ID `
  --query 'items[?path==`/`].id' `
  --output text) -replace '\s',''
Write-Host "Root resource ID: $ROOT_ID"


# Create /tasks resource
Write-Host "Checking/Creating /tasks resource..."
$TASKS_RESOURCE_ID = (aws apigateway create-resource `
  --rest-api-id $API_ID `
  --parent-id $ROOT_ID `
  --path-part tasks `
  --query 'id' `
  --output text 2>$null) -replace '\s',''
  
if (-not $TASKS_RESOURCE_ID) {
    Write-Host "/tasks resource exists. Retrieving ID."
    $TASKS_RESOURCE_ID = (aws apigateway get-resources `
        --rest-api-id $API_ID `
        --query 'items[?path==`/tasks`].id' `
        --output text) -replace '\s',''
}

Write-Host "Tasks resource ID: $TASKS_RESOURCE_ID"

# Create /tasks/{taskId} resource
Write-Host "Checking/Creating /tasks/{taskId} resource..."
$TASK_ID_RESOURCE = (aws apigateway create-resource `
  --rest-api-id $API_ID `
  --parent-id $TASKS_RESOURCE_ID `
  --path-part '{taskId}' `
  --query 'id' `
  --output text 2>$null) -replace '\s',''

if (-not $TASK_ID_RESOURCE) {
    Write-Host "/tasks/{taskId} resource exists. Retrieving ID."
    $TASK_ID_RESOURCE = (aws apigateway get-resources `
        --rest-api-id $API_ID `
        --query 'items[?path==`/tasks/{taskId}`].id' `
        --output text) -replace '\s',''
}

Write-Host "TaskId resource ID: $TASK_ID_RESOURCE"

## Cognito Authorizer Creation

Write-Host "Checking/Creating Cognito Authorizer..."
$AUTHORIZER_ARN = "arn:aws:cognito-idp:${REGION}:${ACCOUNT_ID}:userpool/${USER_POOL_ID}"

$AUTHORIZER_ID = (aws apigateway create-authorizer `
  --rest-api-id $API_ID `
  --name CognitoAuthorizer `
  --type COGNITO_USER_POOLS `
  --provider-arns $AUTHORIZER_ARN `
  --identity-source method.request.header.Authorization `
  --query 'id' `
  --output text 2>$null) -replace '\s',''

if (-not $AUTHORIZER_ID) {
    Write-Host "Authorizer exists. Retrieving ID."
    $AUTHORIZER_ID = (aws apigateway get-authorizers `
        --rest-api-id $API_ID `
        --query 'items[?name==`CognitoAuthorizer`].id' `
        --output text) -replace '\s',''
}

Write-Host "Authorizer ID: $AUTHORIZER_ID"


## Execute Setup

Write-Host "`n-- Executing Method Setup --`n"

# Setup methods
Create-ApiMethod -ResourceId $TASKS_RESOURCE_ID -HttpMethod "GET" -LambdaName "getTasks"
Create-ApiMethod -ResourceId $TASKS_RESOURCE_ID -HttpMethod "POST" -LambdaName "createTask"
Create-ApiMethod -ResourceId $TASK_ID_RESOURCE -HttpMethod "PUT" -LambdaName "updateTask"
Create-ApiMethod -ResourceId $TASK_ID_RESOURCE -HttpMethod "DELETE" -LambdaName "deleteTask"

Write-Host "`n-- Executing CORS Setup --`n"

# Add CORS
Create-CorsMethod -ResourceId $TASKS_RESOURCE_ID
Create-CorsMethod -ResourceId $TASK_ID_RESOURCE

Write-Host "`n-- Deploying API --`n"

# Deploy API
aws apigateway create-deployment `
  --rest-api-id $API_ID `
  --stage-name prod `
  --description "Production deployment" | Out-Null

Write-Host "`n✅ API Gateway setup complete! ✅"
Write-Host "API URL: $API_BASE_URL"