# Requires AWS CLI to be installed and configured.
# Run with: .\fix-cors.ps1

# =================================================================
# !! HARDCODED CONFIGURATION VALUES !!
# =================================================================
$REGION = 'us-east-1'
# Fetch the API ID dynamically or set it based on your previous run
$API_BASE_URL = 'https://xclrs7i255.execute-api.us-east-1.amazonaws.com/prod' 

# Derive API_ID reliably (similar to setup-api-gateway.ps1)
$URI = [System.Uri]$API_BASE_URL
$API_ID = ($URI.Host.Split('.'))[0] 
# =================================================================

function Fix-CorsResource {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ResourceId
    )

    Write-Host "Fixing CORS for resource ID: $ResourceId"

    # --- 1. Put Method (OPTIONS) ---
    Write-Host "Setting OPTIONS Method..."
    aws apigateway put-method `
      --rest-api-id $API_ID `
      --resource-id $ResourceId `
      --http-method OPTIONS `
      --authorization-type NONE 2>$null

    # --- 2. Put Integration (MOCK) ---
    Write-Host "Setting OPTIONS Integration (MOCK)..."
    aws apigateway put-integration `
      --rest-api-id $API_ID `
      --resource-id $ResourceId `
      --http-method OPTIONS `
      --type MOCK `
      --request-templates '{"application/json":"{\"statusCode\": 200}"}' 2>$null

    # --- 3. Put Method Response (Needed for CORS headers) ---
    Write-Host "Setting OPTIONS Method Response..."
    aws apigateway put-method-response `
      --rest-api-id $API_ID `
      --resource-id $ResourceId `
      --http-method OPTIONS `
      --status-code 200 `
      --response-parameters 'method.response.header.Access-Control-Allow-Headers=true,method.response.header.Access-Control-Allow-Methods=true,method.response.header.Access-Control-Allow-Origin=true' 2>$null

    # --- 4. Put Integration Response (This is where the error occurred) ---
    Write-Host "Setting OPTIONS Integration Response..."
    
    # Define values with necessary surrounding quotes to be treated as literal strings
    $HeaderValue = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'"
    $MethodsValue = "'GET,POST,PUT,DELETE,OPTIONS'"
    $OriginValue = "'*'"
    
    # Use direct parameter passing to ensure correct quoting for the AWS CLI
    # The format 'header.name'="'literal value'" is essential here.
    aws apigateway put-integration-response `
      --rest-api-id $API_ID `
      --resource-id $ResourceId `
      --http-method OPTIONS `
      --status-code 200 `
      --response-parameters @{
          'method.response.header.Access-Control-Allow-Headers'=$HeaderValue;
          'method.response.header.Access-Control-Allow-Methods'=$MethodsValue;
          'method.response.header.Access-Control-Allow-Origin'=$OriginValue
      } 2>$null
      
    Write-Host "CORS setup complete for resource ID $ResourceId.`n"
}

# --- Main Execution ---

Write-Host "Getting resources..."

# Get Root ID
$ROOT_ID = (aws apigateway get-resources --rest-api-id $API_ID --query 'items[?path==`/`].id' --output text) -replace '\s',''

# Get /tasks ID
$TASKS_RESOURCE_ID = (aws apigateway get-resources --rest-api-id $API_ID --query 'items[?path==`/tasks`].id' --output text) -replace '\s',''
Write-Host "Tasks Resource ID: $TASKS_RESOURCE_ID"

# Get /tasks/{taskId} ID
$TASK_ID_RESOURCE = (aws apigateway get-resources --rest-api-id $API_ID --query 'items[?path==`/tasks/{taskId}`].id' --output text) -replace '\s',''
Write-Host "Task ID Resource: $TASK_ID_RESOURCE`n"


Fix-CorsResource -ResourceId $TASKS_RESOURCE_ID
Fix-CorsResource -ResourceId $TASK_ID_RESOURCE

Write-Host "Deploying API..."
aws apigateway create-deployment `
  --rest-api-id $API_ID `
  --stage-name prod `
  --description "CORS fix deployment" 

Write-Host "`n✅ CORS configuration complete! ✅"
